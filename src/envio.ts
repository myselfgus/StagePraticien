/**
 * Link de envio de arquivo para a pasta do paciente (patients/<slug>/arquivos/<tipo>/).
 * O DoctorAgent (arquivos_paciente acao=receber) devolve um endereço assinado, válido por 30 minutos,
 * que aceita UM PUT com o arquivo no corpo; quem grava é o PatientAgent (wsk, guardarArquivo).
 * Assinatura: HMAC-SHA256 com o segredo ENVIO_ARQUIVOS_KEY. Sem o segredo, nada é aceito.
 */

export const TIPOS_ARQUIVO = ["receitas", "exames", "atestados", "recibos", "outros", "enviados"] as const;
export type TipoArquivo = (typeof TIPOS_ARQUIVO)[number];
export const ehTipoArquivo = (t: unknown): t is TipoArquivo => typeof t === "string" && (TIPOS_ARQUIVO as readonly string[]).includes(t);

/** Tipo pelo nome do arquivo (mesma regra do wsk, src/arquivos.ts de lá). */
export function tipoPeloNome(nome: string): TipoArquivo {
  const n = nome.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/recibo/.test(n)) return "recibos";
  if (/receita|prescri/.test(n)) return "receitas";
  if (/exame|pedido-de-exame|laboratori/.test(n)) return "exames";
  if (/atestado|encaminhamento|laudo|relatorio/.test(n)) return "atestados";
  return "outros";
}

export interface PedidoEnvio {
  slug: string;
  tipo: TipoArquivo;
  nome: string;
  /** Validade (ms desde 1970). */
  exp: number;
}

/** Até 100 MB por envio. */
export const MAX_ENVIO = 100 * 1024 * 1024;
export const VALIDADE_MS = 30 * 60 * 1000;

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function chave(segredo: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function assinarEnvio(segredo: string | undefined, p: PedidoEnvio): Promise<string> {
  if (!segredo) throw new Error("segredo ENVIO_ARQUIVOS_KEY ausente");
  const corpo = b64url(new TextEncoder().encode(JSON.stringify(p)));
  const sig = await crypto.subtle.sign("HMAC", await chave(segredo), new TextEncoder().encode(corpo));
  return `${corpo}.${b64url(sig)}`;
}

export async function verificarEnvio(segredo: string | undefined, token: string, agora = Date.now()): Promise<PedidoEnvio | null> {
  if (!segredo) return null;
  const [corpo, sig, extra] = token.split(".");
  if (!corpo || !sig || extra !== undefined) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify("HMAC", await chave(segredo), deB64url(sig), new TextEncoder().encode(corpo));
  } catch {
    return null;
  }
  if (!ok) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(deB64url(corpo))) as PedidoEnvio;
    if (typeof p.slug !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(p.slug) || !ehTipoArquivo(p.tipo) || typeof p.nome !== "string" || typeof p.exp !== "number") return null;
    if (p.exp < agora) return null;
    return p;
  } catch {
    return null;
  }
}
