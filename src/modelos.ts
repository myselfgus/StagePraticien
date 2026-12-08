/**
 * Modelos da conversa do DoctorAgent: o Dr. Gustavo escolhe na página (botão discreto acima da caixa de texto).
 *
 *   Gemini (Vertex, projeto GCP_PROJECT_ID)     → src/gemini.ts (responderEmPartes), com busca na web nativa
 *   Claude (API da Anthropic, AI Gateway)        → src/claude.ts (responderClaude), chave guardada no gateway (BYOK)
 *   Workers AI (binding AI)                      → env.AI.run com tools no formato de function calling da Cloudflare
 *   Gemma (Vertex, modelo aberto gerenciado)     → endpoints/openapi/chat/completions, OAuth da conta de serviço
 *
 * Todos recebem as mesmas instruções, a mesma conversa e as mesmas ferramentas (src/ferramentas.ts) e devolvem
 * pedaços no mesmo formato (Pedaco). Modelos com janela menor recebem a conversa e a MEMÓRIA cortadas no tamanho deles.
 */

import { autenticacaoOAuth, responder, responderEmPartes, type Ferramenta, type Pedaco, type Turno } from "./gemini";
import { responderClaude } from "./claude";

export type Provedor = "gemini" | "claude" | "workersai" | "vertexaberto";

export interface Modelo {
  id: string;
  nome: string;
  grupo: string;
  provedor: Provedor;
  /** Janela de contexto, em tokens. */
  janela: number;
  nota: string;
}

export const MODELOS: Modelo[] = [
  { id: "gemini-4-hydrogen", nome: "Gemini 4 Hydrogen", grupo: "Gemini · Vertex", provedor: "gemini", janela: 1_048_576, nota: "rápido, uso diário (padrão)" },
  { id: "gemini-4-argon", nome: "Gemini 4 Argon", grupo: "Gemini · Vertex", provedor: "gemini", janela: 1_048_576, nota: "análise e código" },
  { id: "gemini-4-carbon", nome: "Gemini 4 Carbon", grupo: "Gemini · Vertex", provedor: "gemini", janela: 1_048_576, nota: "o mais forte do Gemini 4" },
  { id: "claude-opus-5-5", nome: "Claude Opus 5.5", grupo: "Claude · Anthropic", provedor: "claude", janela: 1_000_000, nota: "API da Anthropic pelo AI Gateway" },
  { id: "claude-sonnet-5-5", nome: "Claude Sonnet 5.5", grupo: "Claude · Anthropic", provedor: "claude", janela: 1_000_000, nota: "API da Anthropic pelo AI Gateway" },
  { id: "gemma-4-26b-a4b-it-maas", nome: "Gemma 4 26B", grupo: "Gemma · Vertex", provedor: "vertexaberto", janela: 262_144, nota: "Google, aberto, gerenciado no Vertex" },
  { id: "@cf/deepseek-ai/deepseek-v4.1-flash-1017", nome: "DeepSeek V4.1 Flash", grupo: "Workers AI", provedor: "workersai", janela: 1_048_576, nota: "1M de contexto, lê imagem" },
  { id: "@cf/zai-org/glm-5.3", nome: "GLM-5.3", grupo: "Workers AI", provedor: "workersai", janela: 1_000_000, nota: "Z.ai, agentes e código" },
  { id: "@cf/thinkingmachines/inkling-2-small", nome: "Inkling 2 Small", grupo: "Workers AI", provedor: "workersai", janela: 1_000_000, nota: "Thinking Machines" },
];

export const MODELO_PADRAO = "gemini-4-hydrogen";

export function modeloDe(id: string | null | undefined): Modelo {
  return MODELOS.find((m) => m.id === id) ?? MODELOS.find((m) => m.id === MODELO_PADRAO)!;
}

const PASSOS = 8;
/** Resultado de ferramenta que vai de volta ao modelo (caracteres). */
const RESULTADO_ATE = 120_000;

/** Corta instruções e conversa para caber na janela do modelo (~3 caracteres por token, metade para as instruções). */
function caberNaJanela(m: Modelo, instrucoes: string, conversa: Turno[]): { instrucoes: string; conversa: Turno[] } {
  const total = Math.floor(m.janela * 3 * 0.7);
  const paraInstrucoes = Math.floor(total * 0.45);
  const corte = instrucoes.length > paraInstrucoes ? `${instrucoes.slice(0, paraInstrucoes)}\n[… memória cortada para caber neste modelo]` : instrucoes;
  let resto = total - corte.length;
  const out: Turno[] = [];
  for (let i = conversa.length - 1; i >= 0; i--) {
    const t = conversa[i]!;
    const tam = t.parts.reduce((s, p) => s + (p.text?.length ?? 0) + (p.inlineData ? Math.min(p.inlineData.data.length, 400_000) : 0), 0);
    if (out.length && tam > resto) break;
    resto -= tam;
    out.unshift(t);
  }
  return { instrucoes: corte, conversa: out };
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

// ---------- Workers AI ----------

type MsgOpenAI =
  | { role: "system" | "user"; content: string | { type: string; text?: string; image_url?: { url: string } }[] }
  | { role: "assistant"; content: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; name?: string; content: string };

const IMAGEM = /^image\/(png|jpeg|webp|gif)$/;

function paraOpenAI(conversa: Turno[], comImagem: boolean): MsgOpenAI[] {
  return conversa.map((t) => {
    const textos: string[] = [];
    const imagens: string[] = [];
    for (const p of t.parts) {
      if (p.text && !p.thought) textos.push(p.text);
      else if (p.inlineData) {
        if (comImagem && t.role === "user" && IMAGEM.test(p.inlineData.mimeType)) imagens.push(`data:${p.inlineData.mimeType};base64,${p.inlineData.data}`);
        else textos.push(`[arquivo anexado (${p.inlineData.mimeType}); o texto dele, quando já lido, está na MEMÓRIA; para ler, use a ferramenta bucket]`);
      }
    }
    const texto = textos.join("\n\n") || "(vazio)";
    if (t.role === "model") return { role: "assistant", content: texto } as MsgOpenAI;
    if (!imagens.length) return { role: "user", content: texto } as MsgOpenAI;
    return { role: "user", content: [{ type: "text", text: texto }, ...imagens.map((url) => ({ type: "image_url", image_url: { url } }))] } as MsgOpenAI;
  });
}

interface ChamadaWai {
  id?: string;
  name?: string;
  arguments?: unknown;
  function?: { name?: string; arguments?: unknown };
}

function lerRespostaWai(r: unknown): { texto: string; chamadas: { id: string; nome: string; args: Record<string, unknown> }[] } {
  const o = (r ?? {}) as {
    response?: unknown;
    tool_calls?: ChamadaWai[];
    choices?: { message?: { content?: unknown; tool_calls?: ChamadaWai[] } }[];
  };
  const msg = o.choices?.[0]?.message;
  const bruto = msg ? msg.content : o.response;
  const texto = typeof bruto === "string" ? bruto : bruto == null ? "" : JSON.stringify(bruto);
  const lista = (msg?.tool_calls ?? o.tool_calls ?? []) as ChamadaWai[];
  const chamadas = lista.map((c, i) => {
    const nome = c.function?.name ?? c.name ?? "";
    const a = c.function?.arguments ?? c.arguments ?? {};
    let args: Record<string, unknown> = {};
    if (typeof a === "string") {
      try {
        args = a.trim() ? (JSON.parse(a) as Record<string, unknown>) : {};
      } catch {
        args = {};
      }
    } else if (a && typeof a === "object") args = a as Record<string, unknown>;
    return { id: c.id || `chamada-${Date.now()}-${i}`, nome, args };
  });
  return { texto: texto.replace(/<think>[\s\S]*?<\/think>/g, "").trim(), chamadas: chamadas.filter((c) => c.nome) };
}

/** Modelo aberto gerenciado no Vertex (Model Garden, MaaS): API de chat completions, mesmo formato do Workers AI. */
async function vertexAberto(env: Env, id: string, messages: MsgOpenAI[], tools: unknown[], sinal?: AbortSignal): Promise<unknown> {
  const base = (env.GEMINI_API_BASE || "https://aiplatform.googleapis.com").replace(/\/+$/, "");
  const url = `${base}/v1/projects/${env.GCP_PROJECT_ID || "zerozero44"}/locations/global/endpoints/openapi/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    signal: sinal,
    headers: { "Content-Type": "application/json", ...(await autenticacaoOAuth(env)) },
    body: JSON.stringify({ model: `google/${id}`, messages, tools, max_tokens: 16_384 }),
  });
  const t = await res.text();
  if (!res.ok) throw new Error(`Gemma (Vertex) ${res.status}: ${t.slice(0, 500)}`);
  return JSON.parse(t) as unknown;
}

async function* workersAi(env: Env, m: Modelo, instrucoes: string, conversa: Turno[], ferramentas: Ferramenta[], sinal?: AbortSignal): AsyncGenerator<Pedaco> {
  const cabe = caberNaJanela(m, instrucoes, conversa);
  const messages: MsgOpenAI[] = [{ role: "system", content: cabe.instrucoes }, ...paraOpenAI(cabe.conversa, /deepseek-v4\.1|glm-5\.3|inkling|gemma-4/.test(m.id))];
  const tools = ferramentas.map((f) => ({ type: "function", function: { name: f.nome, description: f.descricao.slice(0, 4000), parameters: f.parametros } }));
  let algum = false;
  for (let passo = 0; passo < PASSOS; passo++) {
    if (sinal?.aborted) return;
    const r =
      m.provedor === "vertexaberto"
        ? await vertexAberto(env, m.id, messages, tools, sinal)
        : await (env.AI as unknown as { run(m: string, b: unknown): Promise<unknown> }).run(m.id, { messages, tools, max_tokens: 16_384 });
    const { texto, chamadas } = lerRespostaWai(r);
    if (texto) {
      algum = true;
      yield { texto: chamadas.length ? `${texto}\n\n` : texto };
    }
    if (!chamadas.length || sinal?.aborted) break;
    messages.push({
      role: "assistant",
      content: texto,
      tool_calls: chamadas.map((c) => ({ id: c.id, type: "function", function: { name: c.nome, arguments: JSON.stringify(c.args) } })),
    });
    for (const c of chamadas) {
      yield { ferramenta: c.nome };
      messages.push({ role: "tool", tool_call_id: c.id, name: c.nome, content: resultadoTexto(await executar(ferramentas, c.nome, c.args)) });
    }
  }
  if (!algum) throw new Error(`${m.nome}: resposta vazia`);
  yield { modelo: m.id };
}

// ---------- Claude (API da Anthropic pelo AI Gateway) ----------

async function* claude(env: Env, m: Modelo, instrucoes: string, conversa: Turno[], ferramentas: Ferramenta[], sinal?: AbortSignal): AsyncGenerator<Pedaco> {
  const cabe = caberNaJanela(m, instrucoes, conversa);
  let algum = false;
  for await (const p of responderClaude(env, m.id, cabe.instrucoes, cabe.conversa, ferramentas, sinal, PASSOS)) {
    if (p.texto) algum = true;
    yield p;
  }
  if (sinal?.aborted) return;
  if (!algum) throw new Error(`${m.nome}: resposta vazia`);
  yield { modelo: m.id };
}

/** Resposta em partes com o modelo escolhido. */
export function responderCom(env: Env, modeloId: string, instrucoes: string, conversa: Turno[], ferramentas: Ferramenta[], sinal?: AbortSignal): AsyncGenerator<Pedaco> {
  const m = modeloDe(modeloId);
  if (m.provedor === "workersai" || m.provedor === "vertexaberto") return workersAi(env, m, instrucoes, conversa, ferramentas, sinal);
  if (m.provedor === "claude") return claude(env, m, instrucoes, conversa, ferramentas, sinal);
  return responderEmPartes(env, instrucoes, conversa, ferramentas, sinal, m.id);
}

/** Teste curto de um modelo (sem ferramentas): responde "ok"? */
export async function testarModelo(env: Env, id: string): Promise<{ id: string; nome: string; ok: boolean; ms: number; resposta?: string; erro?: string }> {
  const m = modeloDe(id);
  const inicio = Date.now();
  try {
    let texto = "";
    if (m.provedor === "gemini") texto = await responder(env, "Responda só com a palavra ok.", [{ role: "user", parts: [{ text: "ok?" }] }], "low", false, m.id);
    else for await (const p of responderCom(env, m.id, "Responda só com a palavra ok.", [{ role: "user", parts: [{ text: "ok?" }] }], [])) if (p.texto) texto += p.texto;
    return { id: m.id, nome: m.nome, ok: true, ms: Date.now() - inicio, resposta: texto.slice(0, 60) };
  } catch (e) {
    return { id: m.id, nome: m.nome, ok: false, ms: Date.now() - inicio, erro: String(e instanceof Error ? e.message : e).slice(0, 500) };
  }
}
