/**
 * Claude (API da Anthropic) pelo Cloudflare AI Gateway.
 *
 * Endereço: https://gateway.ai.cloudflare.com/v1/{CLOUDFLARE_ACCOUNT_ID}/{AI_GATEWAY_ID}/anthropic/v1/messages
 * A chave da Anthropic NÃO fica no Worker: fica guardada no próprio gateway (BYOK — "Provider keys" → Anthropic).
 * O Worker manda só o token do gateway (CF_AIG_TOKEN, Secrets Store) em cf-aig-authorization.
 * A chave guardada no gateway deve ser da organização do Claude Console vinculada ao Claude Max,
 * para o uso sair dos créditos mensais de API do plano.
 *
 * Cache de prompt: as instruções e a lista de ferramentas vão marcadas com cache_control, então nos passos
 * seguintes da mesma conversa (e nas mensagens seguintes, por 5 minutos) essa parte é lida do cache
 * (1/10 do preço da entrada).
 *
 * Pensamento adaptativo (Opus 5.5 sempre ligado; Sonnet/Haiku 5.5 adaptativo): os blocos de pensamento,
 * com a assinatura, voltam ao modelo junto com as chamadas de ferramenta, como a API exige.
 */

import type { Ferramenta, Parte, Turno } from "./gemini";

export interface PedacoClaude {
  texto?: string;
  /** Nome da ferramenta que o modelo está usando (para a página mostrar). */
  ferramenta?: string;
  /** O modelo está pensando (não é mostrado). */
  pensando?: boolean;
}

interface EnvClaude {
  CF_AIG_TOKEN: { get(): Promise<string> };
  AI_GATEWAY_ID?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
}

type Bloco =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string } }
  | { type: "thinking"; thinking: string; signature: string }
  | { type: "redacted_thinking"; data: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string };

interface Mensagem {
  role: "user" | "assistant";
  content: Bloco[];
}

const IMAGEM = /^image\/(png|jpeg|webp|gif)$/;
/** Resultado de ferramenta que vai de volta ao modelo (caracteres). */
const RESULTADO_ATE = 120_000;
const MAX_TOKENS = 32_000;

export function enderecoClaude(env: unknown): string {
  const e = env as EnvClaude;
  const conta = e.CLOUDFLARE_ACCOUNT_ID || "definido-na-implantacao";
  const gateway = e.AI_GATEWAY_ID || "default";
  return `https://gateway.ai.cloudflare.com/v1/${conta}/${gateway}/anthropic/v1/messages`;
}

function paraClaude(conversa: Turno[]): Mensagem[] {
  const out: Mensagem[] = [];
  for (const t of conversa) {
    const role = t.role === "model" ? "assistant" : "user";
    const blocos: Bloco[] = [];
    for (const p of t.parts as Parte[]) {
      if (p.text && !p.thought) blocos.push({ type: "text", text: p.text });
      else if (p.inlineData && role === "user") {
        if (IMAGEM.test(p.inlineData.mimeType)) blocos.push({ type: "image", source: { type: "base64", media_type: p.inlineData.mimeType, data: p.inlineData.data } });
        else if (p.inlineData.mimeType === "application/pdf") blocos.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: p.inlineData.data } });
        else blocos.push({ type: "text", text: `[arquivo anexado (${p.inlineData.mimeType}); o texto dele, quando já lido, está na MEMÓRIA; para ler, use a ferramenta de arquivos]` });
      }
    }
    if (!blocos.length) continue;
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.role === role) ultimo.content.push(...blocos);
    else out.push({ role, content: blocos });
  }
  if (out[0]?.role === "assistant") out.unshift({ role: "user", content: [{ type: "text", text: "(início da conversa)" }] });
  return out;
}

async function* lerSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<Record<string, unknown>> {
  let buffer = "";
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buffer += value;
      let m: RegExpExecArray | null;
      while ((m = /\r?\n\r?\n/.exec(buffer))) {
        const bloco = buffer.slice(0, m.index);
        buffer = buffer.slice(m.index + m[0].length);
        const dados = bloco
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim())
          .join("");
        if (dados && dados !== "[DONE]") yield JSON.parse(dados) as Record<string, unknown>;
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

const resultadoTexto = (r: unknown) => {
  const s = JSON.stringify(r) ?? "null";
  return s.length > RESULTADO_ATE ? `${s.slice(0, RESULTADO_ATE)}… [cortado]` : s;
};

async function executar(ferramentas: Ferramenta[], nome: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const f = ferramentas.find((x) => x.nome === nome);
  try {
    return f ? await f.executar(args) : { erro: `Ferramenta desconhecida: ${nome}` };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Resposta em partes do Claude, com ferramentas (até `passos` rodadas de chamada de ferramenta).
 * Lança erro se a API recusar (status e começo do corpo na mensagem).
 */
export async function* responderClaude(
  env: unknown,
  modelo: string,
  instrucoes: string,
  conversa: Turno[],
  ferramentas: Ferramenta[] = [],
  sinal?: AbortSignal,
  passos = 8,
): AsyncGenerator<PedacoClaude> {
  const e = env as EnvClaude;
  const token = (await e.CF_AIG_TOKEN.get()).trim();
  const url = enderecoClaude(env);
  const messages = paraClaude(conversa);
  const tools = ferramentas.map((f, i) => ({
    name: f.nome,
    description: f.descricao.slice(0, 4000),
    input_schema: f.parametros,
    ...(i === ferramentas.length - 1 ? { cache_control: { type: "ephemeral" } } : {}),
  }));
  const system = [{ type: "text", text: instrucoes, cache_control: { type: "ephemeral" } }];

  for (let passo = 0; passo < passos; passo++) {
    if (sinal?.aborted) return;
    const res = await fetch(url, {
      method: "POST",
      signal: sinal,
      headers: {
        "Content-Type": "application/json",
        "anthropic-version": "2023-06-01",
        "cf-aig-authorization": `Bearer ${token}`,
      },
      body: JSON.stringify({ model: modelo, system, messages, ...(tools.length ? { tools } : {}), max_tokens: MAX_TOKENS, stream: true }),
    });
    if (!res.ok || !res.body) throw new Error(`${modelo} ${res.status}: ${(await res.text()).slice(0, 500)}`);

    const blocos: Bloco[] = [];
    const json = new Map<number, string>();
    let parada = "";
    for await (const ev of lerSSE(res.body)) {
      if (sinal?.aborted) return;
      const tipo = ev.type as string;
      if (tipo === "error") throw new Error(`${modelo}: ${JSON.stringify(ev.error).slice(0, 400)}`);
      if (tipo === "content_block_start") {
        const i = ev.index as number;
        const b = ev.content_block as { type: string; id?: string; name?: string; text?: string; data?: string };
        if (b.type === "tool_use") {
          blocos[i] = { type: "tool_use", id: b.id ?? `t${i}`, name: b.name ?? "", input: {} };
          json.set(i, "");
          yield { ferramenta: b.name ?? "ferramenta" };
        } else if (b.type === "text") blocos[i] = { type: "text", text: b.text ?? "" };
        else if (b.type === "thinking") blocos[i] = { type: "thinking", thinking: "", signature: "" };
        else if (b.type === "redacted_thinking") blocos[i] = { type: "redacted_thinking", data: b.data ?? "" };
      } else if (tipo === "content_block_delta") {
        const i = ev.index as number;
        const d = ev.delta as { type: string; text?: string; partial_json?: string; thinking?: string; signature?: string };
        const b = blocos[i];
        if (d.type === "text_delta" && d.text) {
          if (b && b.type === "text") b.text += d.text;
          yield { texto: d.text };
        } else if (d.type === "input_json_delta") json.set(i, (json.get(i) ?? "") + (d.partial_json ?? ""));
        else if (d.type === "thinking_delta") {
          if (b && b.type === "thinking") b.thinking += d.thinking ?? "";
          yield { pensando: true };
        } else if (d.type === "signature_delta") {
          if (b && b.type === "thinking") b.signature += d.signature ?? "";
        }
      } else if (tipo === "content_block_stop") {
        const i = ev.index as number;
        const b = blocos[i];
        if (b && b.type === "tool_use") {
          try {
            b.input = json.get(i)?.trim() ? (JSON.parse(json.get(i)!) as Record<string, unknown>) : {};
          } catch {
            b.input = {};
          }
        }
      } else if (tipo === "message_delta") parada = String((ev.delta as { stop_reason?: string })?.stop_reason ?? "");
    }

    const feitos = blocos.filter(Boolean);
    const usos = feitos.filter((b): b is Extract<Bloco, { type: "tool_use" }> => b.type === "tool_use");
    if (!usos.length || parada !== "tool_use") return;
    messages.push({ role: "assistant", content: feitos.filter((b) => b.type !== "text" || b.text) });
    const resultados: Bloco[] = [];
    for (const u of usos) resultados.push({ type: "tool_result", tool_use_id: u.id, content: resultadoTexto(await executar(ferramentas, u.name, u.input)) });
    messages.push({ role: "user", content: resultados });
    if (feitos.some((b) => b.type === "text" && b.text)) yield { texto: "\n\n" };
  }
}
