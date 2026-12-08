/** Funções puras usadas pelas ferramentas e pelo worker (sem I/O, testadas). */

/** Teto de cada resposta de ferramenta devolvida ao modelo (caracteres). */
const MAX_RESPOSTA = 250_000;

export function caber(valor: unknown, max = MAX_RESPOSTA): Record<string, unknown> {
  const texto = JSON.stringify(valor) ?? "null";
  if (texto.length <= max) return (valor && typeof valor === "object" && !Array.isArray(valor) ? valor : { resultado: valor }) as Record<string, unknown>;
  return { cortado: true, de: texto.length, json: texto.slice(0, max) };
}

/** Slug como o wtm e o wsk usam (minúsculas, sem acento, palavras separadas por hífen). */
export function paraSlug(v: string): string {
  return v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** Chave R2 sem barra inicial e sem segmentos vazios, "." ou "..". */
export function chaveLimpa(key: string): string | null {
  const k = String(key ?? "").trim().replace(/^\/+/, "");
  if (!k || k.length > 1000 || /[\\\u0000-\u001f\u007f]/.test(k)) return null;
  return k.split("/").some((p) => !p || p === "." || p === "..") ? null : k;
}

/** Partes de uma mensagem do Think/AI SDK (UIMessage). */
export interface ParteUI {
  type: string;
  text?: string;
  state?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}
export interface MensagemUI {
  id: string;
  role: string;
  parts?: ParteUI[];
}
/** Texto de uma mensagem do Think: texto + ferramentas usadas + o que espera confirmação. */
export function lerMensagemUI(m: MensagemUI | undefined | null): { texto: string; ferramentas: string[]; aguardandoConfirmacao: { ferramenta: string; entrada: unknown }[] } {
  const partes = m?.parts ?? [];
  const texto = partes.filter((p) => p.type === "text" && p.text).map((p) => p.text).join("\n\n").trim();
  const tools = partes.filter((p) => p.type.startsWith("tool-") || p.type === "dynamic-tool");
  const nome = (p: ParteUI) => p.toolName ?? p.type.replace(/^tool-/, "");
  return {
    texto,
    ferramentas: [...new Set(tools.map(nome))],
    aguardandoConfirmacao: tools.filter((p) => p.state === "approval-requested").map((p) => ({ ferramenta: nome(p), entrada: p.input })),
  };
}

