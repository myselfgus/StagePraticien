/**
 * Gemini (Vertex AI, generateContent) para a conversa do médico.
 * Mesma chave e mesmo endereço do wsm/wtm/dr-clientes: GEMINI_API_KEY (Secrets Store) e aiplatform.googleapis.com.
 * Modelo: GEMINI_MODEL (gemini-4-carbon). Se a Vertex recusar o modelo (não encontrado ou sem acesso),
 * a mesma chamada vai para GEMINI_MODEL_RESERVA (gemini-4-argon) e isso fica no log.
 */

export interface Parte {
  text?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
  thought?: boolean;
  thoughtSignature?: string;
}

export interface Turno {
  role: "user" | "model";
  parts: Parte[];
}

/** Tipos que o Gemini (Vertex) lê como arquivo anexado. O resto passa por src/arquivos.ts. */
export const TIPOS_LIDOS =
  /^(image\/(png|jpeg|webp|heic|heif)|application\/pdf|text\/plain|audio\/(x-aac|aac|flac|mp3|m4a|mpeg|mpga|mp4|ogg|opus|pcm|wav|x-wav|webm|aiff)|video\/(x-flv|quicktime|mpeg|mpegs|mpg|mp4|webm|wmv|x-ms-wmv|3gpp|avi|x-msvideo))$/;

async function oauthDeContaDeServico(json: string): Promise<string> {
  const sa = JSON.parse(json) as { client_email: string; private_key: string; token_uri?: string };
  const agora = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) =>
    btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const cab = enc({ alg: "RS256", typ: "JWT" });
  const corpo = enc({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: sa.token_uri ?? "https://oauth2.googleapis.com/token",
    iat: agora,
    exp: agora + 3600,
  });
  const pem = sa.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${cab}.${corpo}`)));
  let s = "";
  for (const b of sig) s += String.fromCharCode(b);
  const jwt = `${cab}.${corpo}.${btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  const res = await fetch(sa.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const j = (await res.json()) as { access_token?: string; error_description?: string };
  if (!j.access_token) throw new Error(`OAuth Google: ${j.error_description ?? res.status}`);
  return j.access_token;
}

async function autenticacao(env: Env): Promise<Record<string, string>> {
  const k = (await env.GEMINI_API_KEY.get()).trim();
  if (k.startsWith("{")) return { Authorization: `Bearer ${await oauthDeContaDeServico(k)}` };
  if (k.startsWith("cfut_")) return { "cf-aig-authorization": `Bearer ${k}` };
  if (k.startsWith("ya29.")) return { Authorization: `Bearer ${k}` };
  return { "x-goog-api-key": k };
}

export function endereco(env: Env, metodo: "generateContent" | "streamGenerateContent", reserva = false, modeloPedido?: string): { url: string; modelo: string } {
  const base = (env.GEMINI_API_BASE || "https://aiplatform.googleapis.com").replace(/\/+$/, "");
  const modelo = ((reserva ? env.GEMINI_MODEL_RESERVA : modeloPedido || env.GEMINI_MODEL) || "gemini-4-argon").replace(/^models\//, "");
  const projeto = env.GCP_PROJECT_ID || "zerozero44";
  const sse = metodo === "streamGenerateContent" ? "?alt=sse" : "";
  return { url: `${base}/v1/projects/${projeto}/locations/global/publishers/google/models/${modelo}:${metodo}${sse}`, modelo };
}

export interface Fonte {
  titulo: string;
  url: string;
}

export interface Pedaco {
  texto?: string;
  fontes?: Fonte[];
  /** Nome da ferramenta que o modelo está usando (para a página mostrar). */
  ferramenta?: string;
  /** Modelo que respondeu (no fim). */
  modelo?: string;
  /** A resposta (ou parte dela) veio do modelo de reserva. */
  reserva?: boolean;
  /** O modelo está pensando (resumo do raciocínio chegando; não é mostrado). */
  pensando?: boolean;
}

/** Sem cota/capacidade agora (429), tempo esgotado esperando o primeiro byte (524/504) ou indisponível (503). */
export function semCapacidade(status: number): boolean {
  return status === 429 || status === 524 || status === 504 || status === 503;
}

/** Esperas antes de cada nova tentativa em 429/503 (com variação de ±25%). */
const ESPERAS_MS = [2_000, 5_000, 10_000, 20_000];

/**
 * Quanto esperar antes de tentar de novo; null = não tentar mais.
 * 429/503 (sem capacidade agora): até 4 novas tentativas, com espera crescente, ou o que o Retry-After pedir (até 30 s).
 * 524/504 (100 s sem o primeiro byte): uma nova tentativa só, porque cada uma pode levar mais 100 s.
 */
export function esperaParaTentar(status: number, tentativa: number, retryAfter: string | null): number | null {
  if (!semCapacidade(status)) return null;
  const limite = status === 524 || status === 504 ? 1 : ESPERAS_MS.length;
  if (tentativa >= limite) return null;
  const pedido = Number(retryAfter);
  if (Number.isFinite(pedido) && pedido > 0) return Math.min(pedido * 1000, 30_000);
  const base = ESPERAS_MS[Math.min(tentativa, ESPERAS_MS.length - 1)]!;
  return Math.round(base * (0.75 + Math.random() * 0.5));
}

function dormir(ms: number, sinal?: AbortSignal): Promise<void> {
  return new Promise((r) => {
    const t = setTimeout(r, ms);
    sinal?.addEventListener("abort", () => {
      clearTimeout(t);
      r();
    }, { once: true });
  });
}

/** Espera pela primeira resposta do modelo principal antes de ir para a reserva. */
const PRIMEIRO_BYTE_MS = 75_000;

/** A Vertex recusou o modelo (não existe neste projeto/região ou sem acesso)? */
export function modeloRecusado(status: number, corpo: string): boolean {
  return (status === 404 || status === 403 || status === 400) && /not found|not supported|does not have access|permission|is not available|unsupported model|was not found/i.test(corpo);
}

/** Ferramenta própria (function calling): declaração + quem executa. */
export interface Ferramenta {
  nome: string;
  descricao: string;
  parametros: Record<string, unknown>;
  executar: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

/** Busca no Google e leitura de páginas (ferramentas nativas do Gemini). */
const FERRAMENTAS_WEB = [{ googleSearch: {} }, { urlContext: {} }];
const MAX_PASSOS = 8;
/** Saída máxima por resposta em partes (Gemini 4: 65.536). */
const SAIDA_MAX = 65_536;

interface Chunk {
  candidates?: {
    content?: { parts?: Parte[] };
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string; domain?: string } }[] };
  }[];
  error?: { message?: string };
}

async function* lerSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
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
        if (dados) yield JSON.parse(dados) as Chunk;
      }
      if (done) break;
    }
    if (buffer.trim().startsWith("data:")) yield JSON.parse(buffer.trim().slice(5)) as Chunk;
  } finally {
    reader.releaseLock();
  }
}

/**
 * Resposta em partes (SSE do Vertex), com busca na web e ferramentas próprias.
 * Quando o modelo chama uma ferramenta, ela é executada e a conversa continua (até 8 passos).
 * Devolve o texto aos pedaços e, no fim, as fontes da busca. Pensamento (thought) não é repassado.
 */
export async function* responderEmPartes(env: Env, instrucoes: string, conversa: Turno[], ferramentas: Ferramenta[] = [], sinal?: AbortSignal, modeloPedido?: string): AsyncGenerator<Pedaco> {
  let { url, modelo } = endereco(env, "streamGenerateContent", false, modeloPedido || env.CONVERSA_MODEL || "gemini-4-hydrogen");
  const nivel = env.CONVERSA_THINKING || "medium";
  let usouReserva = false;
  const contents: Turno[] = [...conversa];
  const fontes = new Map<string, Fonte>();
  const declaracoes = ferramentas.length
    ? [{ functionDeclarations: ferramentas.map((f) => ({ name: f.nome, description: f.descricao, parameters: f.parametros })) }]
    : [];
  let tools: unknown[] = [...FERRAMENTAS_WEB, ...declaracoes];
  let algum = false;

  for (let passo = 0; passo < MAX_PASSOS; passo++) {
    if (sinal?.aborted) return;
    const pedir = async () => {
      // O modelo principal tem PRIMEIRO_BYTE_MS para começar a responder; a reserva espera o normal.
      const ctrl = new AbortController();
      if (sinal?.aborted) ctrl.abort();
      sinal?.addEventListener("abort", () => ctrl.abort(), { once: true });
      const timer = usouReserva || !env.GEMINI_MODEL_RESERVA ? null : setTimeout(() => ctrl.abort(), PRIMEIRO_BYTE_MS);
      try {
        return await autenticacao(env).then((auth) =>
          fetch(url, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...auth },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: instrucoes }] },
            contents,
            tools,
            // includeThoughts: o resumo do raciocínio vem em partes desde o começo, e a ligação não fica parada
            // esperando o primeiro byte (com pensamento alto, a resposta pode demorar mais de 100 s para começar).
            generationConfig: { maxOutputTokens: SAIDA_MAX, thinkingConfig: { thinkingLevel: nivel, includeThoughts: true } },
          }),
        }),
        );
      } catch (e) {
        if (sinal?.aborted) throw e;
        if (ctrl.signal.aborted) return new Response("primeiro byte demorou demais", { status: 524 });
        throw e;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    let res = await pedir();
    // Modelo principal sem acesso, sem cota ou sem responder a tempo: segue com a reserva (fica no log e no fim da resposta).
    if (!res.ok && !usouReserva && env.GEMINI_MODEL_RESERVA) {
      const erro = await res.clone().text();
      if (modeloRecusado(res.status, erro) || semCapacidade(res.status)) {
        console.error("gemini_reserva", modelo, res.status, erro.slice(0, 300));
        ({ url, modelo } = endereco(env, "streamGenerateContent", true));
        usouReserva = true;
        res = await pedir();
      }
    }
    for (let tentativa = 0; ; tentativa++) {
      const espera = esperaParaTentar(res.status, tentativa, res.headers.get("retry-after"));
      if (espera === null || sinal?.aborted) break;
      console.error("gemini_tenta_de_novo", modelo, res.status, `tentativa ${tentativa + 1}`, `${espera} ms`);
      await res.body?.cancel().catch(() => {});
      await dormir(espera, sinal);
      if (sinal?.aborted) return;
      res = await pedir();
    }
    if (res.status === 400 && declaracoes.length && tools.length > declaracoes.length) {
      // Se a combinação busca + ferramentas próprias for recusada, segue só com as ferramentas próprias.
      const erro = await res.text();
      console.error("gemini_ferramentas_combinadas", erro.slice(0, 300));
      tools = declaracoes;
      res = await pedir();
    }
    if (!res.ok || !res.body) throw new Error(`Gemini ${modelo} ${res.status}: ${(await res.text()).slice(0, 500)}`);

    const partesDoModelo: Parte[] = [];
    const chamadas: NonNullable<Parte["functionCall"]>[] = [];
    let avisouPensando = false;
    for await (const j of lerSSE(res.body)) {
      if (sinal?.aborted) return;
      if (j.error) throw new Error(`Gemini ${modelo}: ${j.error.message}`);
      const c = j.candidates?.[0];
      for (const p of c?.content?.parts ?? []) {
        // Resumo do raciocínio: volta ao modelo como veio (com a assinatura) nos passos de ferramenta; não vai à página.
        if (p.thought) {
          partesDoModelo.push(p);
          if (!avisouPensando) {
            avisouPensando = true;
            yield { pensando: true };
          }
          continue;
        }
        partesDoModelo.push(p);
        if (p.functionCall) chamadas.push(p.functionCall);
        else if (p.text) {
          algum = true;
          yield { texto: p.text };
        }
      }
      for (const g of c?.groundingMetadata?.groundingChunks ?? []) {
        if (g.web?.uri) fontes.set(g.web.uri, { titulo: g.web.title || g.web.domain || g.web.uri, url: g.web.uri });
      }
    }
    if (!chamadas.length || sinal?.aborted) break;

    contents.push({ role: "model", parts: partesDoModelo });
    const respostas: Parte[] = [];
    for (const ch of chamadas) {
      const f = ferramentas.find((x) => x.nome === ch.name);
      yield { ferramenta: ch.name };
      let response: Record<string, unknown>;
      try {
        response = f ? await f.executar(ch.args ?? {}) : { erro: `Ferramenta desconhecida: ${ch.name}` };
      } catch (e) {
        response = { erro: e instanceof Error ? e.message : String(e) };
      }
      respostas.push({ functionResponse: { name: ch.name, response, ...(ch.id ? { id: ch.id } : {}) } });
    }
    contents.push({ role: "user", parts: respostas });
  }
  if (!algum) throw new Error(`Gemini ${modelo}: resposta vazia`);
  if (fontes.size) yield { fontes: [...fontes.values()] };
  yield { modelo, ...(usouReserva ? { reserva: true } : {}) };
}

/**
 * Resposta inteira, pedida em partes (SSE) e juntada aqui. `auxiliar` = tarefa de apoio (resumo de conversa,
 * leitura de arquivo, texto para fala): vai direto ao modelo de reserva, quando houver, para não gastar a cota do principal.
 * Em partes porque a resposta inteira de uma vez (generateContent) só chega quando o modelo termina: numa leitura longa
 * passa de 125 s sem nenhum byte e o fetch do Worker devolve 524. Com o resumo do raciocínio incluído, os bytes começam
 * a chegar logo; o raciocínio não entra no texto devolvido.
 */
export async function responder(
  env: Env,
  instrucoes: string,
  conversa: Turno[],
  nivel: "low" | "medium" | "high" = "medium",
  auxiliar = false,
  modeloPedido?: string,
): Promise<string> {
  let { url, modelo } = endereco(env, "streamGenerateContent", auxiliar && !!env.GEMINI_MODEL_RESERVA, modeloPedido);
  const pedir = async () =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(await autenticacao(env)) },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instrucoes }] },
        contents: conversa,
        generationConfig: { maxOutputTokens: 32_768, thinkingConfig: { thinkingLevel: nivel, includeThoughts: true } },
      }),
    });
  let res = await pedir();
  if (!res.ok && !auxiliar && env.GEMINI_MODEL_RESERVA) {
    const texto = await res.clone().text();
    if (modeloRecusado(res.status, texto) || semCapacidade(res.status)) {
      console.error("gemini_modelo_recusado", modelo, res.status, texto.slice(0, 300));
      ({ url, modelo } = endereco(env, "streamGenerateContent", true));
      res = await pedir();
    }
  }
  for (let tentativa = 0; ; tentativa++) {
    const espera = esperaParaTentar(res.status, tentativa, res.headers.get("retry-after"));
    if (espera === null) break;
    console.error("gemini_tenta_de_novo", modelo, res.status, `tentativa ${tentativa + 1}`, `${espera} ms`);
    await res.body?.cancel().catch(() => {});
    await dormir(espera);
    res = await pedir();
  }
  if (!res.ok || !res.body) throw new Error(`Gemini ${modelo} ${res.status}: ${(await res.text()).slice(0, 500)}`);
  let resposta = "";
  for await (const j of lerSSE(res.body)) {
    if (j.error) throw new Error(`Gemini ${modelo}: ${j.error.message}`);
    for (const p of j.candidates?.[0]?.content?.parts ?? []) if (p.text && !p.thought) resposta += p.text;
  }
  resposta = resposta.trim();
  if (!resposta) throw new Error(`Gemini ${modelo}: resposta vazia`);
  return resposta;
}

// ---------- Embeddings (gemini-embedding-2, 1536 dimensões — o máximo do Vectorize) ----------

/**
 * A Vertex serve o gemini-embedding-2 em `:embedContent` (v1), nas localizações us, eu e global.
 * O tamanho do vetor pode ser pedido menor (MRL); se o pedido não for aceito, o vetor de 3072 é cortado em 1536
 * (com distância por cosseno no Vectorize, o corte não precisa ser normalizado de novo).
 */
interface FormaDeEmbutir {
  local: "us" | "global";
  corpo: "outputDimensionality" | "embedContentConfig" | "padrao";
}
const FORMAS: FormaDeEmbutir[] = (["us", "global"] as const).flatMap((local) =>
  (["outputDimensionality", "embedContentConfig", "padrao"] as const).map((corpo) => ({ local, corpo })),
);
let formaQueFunciona: FormaDeEmbutir | null = null;

async function embutirUm(env: Env, texto: string, forma: FormaDeEmbutir, auth: Record<string, string>): Promise<number[]> {
  const projeto = env.GCP_PROJECT_ID || "zerozero44";
  const modelo = env.EMBEDDING_MODEL || "gemini-embedding-2";
  const base = forma.local === "us" ? "https://aiplatform.us.rep.googleapis.com" : (env.GEMINI_API_BASE || "https://aiplatform.googleapis.com").replace(/\/+$/, "");
  const res = await fetch(`${base}/v1/projects/${projeto}/locations/${forma.local}/publishers/google/models/${modelo}:embedContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...auth },
    body: JSON.stringify({
      content: { role: "user", parts: [{ text: texto }] },
      ...(forma.corpo === "outputDimensionality" ? { outputDimensionality: 1536 } : {}),
      ...(forma.corpo === "embedContentConfig" ? { embedContentConfig: { outputDimensionality: 1536 } } : {}),
    }),
  });
  const corpo = await res.text();
  if (!res.ok) throw new Error(`${forma.local}/${forma.corpo} ${res.status}: ${corpo.replace(/\s+/g, " ").slice(0, 160)}`);
  const j = JSON.parse(corpo) as { embedding?: { values?: number[] }; embeddings?: { values?: number[] }[] };
  const v = j.embedding?.values ?? j.embeddings?.[0]?.values;
  if (!v || v.length < 1536) throw new Error(`${forma.local}/${forma.corpo}: ${v ? `${v.length} dimensões` : "sem vetor"}`);
  return v.length === 1536 ? v : v.slice(0, 1536);
}

/**
 * Vetores de 1536 posições. "guardar" = texto que vai para o índice; "buscar" = a pergunta.
 * A instrução de tarefa vai no próprio texto, como o gemini-embedding-2 pede (não aceita task_type).
 */
let tokenDaConta: { valor: string; ate: number } | null = null;

/** Embeddings pedem OAuth: usa a conta de serviço (GCP_SERVICE_ACCOUNT); o token vale 1 hora e é reaproveitado. */
async function autenticacaoDeEmbedding(env: Env): Promise<Record<string, string>> {
  if (tokenDaConta && tokenDaConta.ate > Date.now()) return { Authorization: `Bearer ${tokenDaConta.valor}` };
  const conta = env.GCP_SERVICE_ACCOUNT ? (await env.GCP_SERVICE_ACCOUNT.get().catch(() => "")).trim() : "";
  if (!conta.startsWith("{")) return autenticacao(env);
  tokenDaConta = { valor: await oauthDeContaDeServico(conta), ate: Date.now() + 50 * 60_000 };
  return { Authorization: `Bearer ${tokenDaConta.valor}` };
}

/** OAuth da conta de serviço (Claude pelo Vertex pede OAuth; chave de API não serve). */
export const autenticacaoOAuth = autenticacaoDeEmbedding;

export async function embutir(env: Env, textos: string[], uso: "guardar" | "buscar"): Promise<number[][]> {
  const auth = await autenticacaoDeEmbedding(env);
  const preparado = textos.map((t) => (uso === "buscar" ? `task: search result | query: ${t}` : `title: none | text: ${t}`).slice(0, 20_000));
  const um = async (t: string): Promise<number[]> => {
    if (formaQueFunciona) return embutirUm(env, t, formaQueFunciona, auth);
    const erros: string[] = [];
    for (const forma of FORMAS) {
      try {
        const v = await embutirUm(env, t, forma, auth);
        formaQueFunciona = forma;
        console.log("embedding_forma", JSON.stringify(forma));
        return v;
      } catch (e) {
        erros.push(e instanceof Error ? e.message : String(e));
      }
    }
    throw new Error(`Embedding ${env.EMBEDDING_MODEL || "gemini-embedding-2"}: ${erros.join(" || ")}`);
  };
  const out: number[][] = [];
  if (preparado.length) out.push(await um(preparado[0]!));
  for (let i = 1; i < preparado.length; i += 8) out.push(...(await Promise.all(preparado.slice(i, i + 8).map(um))));
  return out;
}
