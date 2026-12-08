/**
 * Ambiance dentro da página do médico: /area/ambiance e /area/ambiance/* vão para o dr-ambiance (AmbianceRPC.medico),
 * no mesmo endereço da página. O iframe da aba Ambiance, a janela flutuante e a outra aba carregam daqui, com a sessão
 * do médico (UAE) desta página; o dr-ambiance põe a base "/area/ambiance" na frente de cada link e de cada pedido.
 * Sem sessão: 401, como o resto de /area/*. Pedido que não é GET/HEAD vindo de outro site: 403 (a mesma regra da agenda).
 *
 * O pedido segue sem Cookie e sem Authorization: medico() recebe o e-mail do médico, não precisa da sessão desta página.
 * O corpo segue como chegou, em streaming (o arquivo de áudio e os pedaços da cópia não são lidos inteiros aqui), com o
 * content-length original, que o dr-ambiance confere.
 * A resposta volta em streaming, com os cabeçalhos dela, menos Set-Cookie (o Ambiance não grava cookie no endereço da
 * página do médico); X-Frame-Options DENY vira SAMEORIGIN e frame-ancestors 'none' vira 'self' (o iframe é do mesmo
 * site). Isso só vale para as respostas de /area/ambiance*: o resto da página continua com X-Frame-Options DENY.
 */

export interface SalaAberta {
  id: string;
  nome: string;
  desde: string;
  link: string;
}

export interface LinhaGravacao {
  slug: string | null;
  consulta: string | null;
  quando: string;
  estado: string;
  temDocumentos: boolean;
  nome: string;
}

export interface AmbianceRpc {
  medico(request: Request, email: string, base: string): Promise<Response>;
  salasAbertas(): Promise<SalaAberta[]>;
  abrirSala(a: { userId: string }): Promise<{ consultaId: string; link: string }>;
  gravacoes(a: { slug?: string; limite?: number }): Promise<LinhaGravacao[]>;
  /** Liberar e encerrar pelo agente do Ambiance (ver ambiance-a2a.ts; o A2A vai por a2a()). */
  a2a(request: Request): Promise<Response>;
  liberarConsulta(a: { consultaId?: string; pacienteId?: string; userId?: string }): Promise<{ ok: boolean; texto: string }>;
  encerrarConsulta(a: { consultaId: string }): Promise<{ ok: boolean; texto: string }>;
}

export const AMBIANCE_BASE = "/area/ambiance";

/** Permissões do iframe do Ambiance (aba e janela flutuante): câmera, microfone, tela, som, tela acesa e tela cheia. */
export const AMBIANCE_ALLOW = "camera; microphone; display-capture; autoplay; screen-wake-lock; fullscreen; clipboard-write; picture-in-picture";

/** Cabeçalhos do pedido que não vão ao dr-ambiance (a sessão desta página fica aqui). */
const SEM_REPASSE = ["cookie", "authorization"];

type Sessao = (env: Env, request: Request) => Promise<{ email: string } | null>;

export function ehAmbiance(pathname: string): boolean {
  return pathname === AMBIANCE_BASE || pathname.startsWith(AMBIANCE_BASE + "/");
}

/** O pedido que vai ao dr-ambiance: mesmo método, endereço e corpo (sem ler), sem os cabeçalhos da sessão. */
export function pedidoParaAmbiance(request: Request): Request {
  const headers = new Headers(request.headers);
  for (const h of SEM_REPASSE) headers.delete(h);
  return new Request(request, { headers });
}

/** Cabeçalhos da resposta do dr-ambiance como saem pela página do médico. */
export function cabecalhosDaResposta(origem: Headers): Headers {
  const headers = new Headers(origem);
  headers.delete("Set-Cookie");
  if (/^\s*deny\s*$/i.test(headers.get("X-Frame-Options") ?? "")) headers.set("X-Frame-Options", "SAMEORIGIN");
  const csp = headers.get("Content-Security-Policy");
  if (csp && /frame-ancestors\s+'none'/i.test(csp)) headers.set("Content-Security-Policy", csp.replace(/frame-ancestors\s+'none'/gi, "frame-ancestors 'self'"));
  return headers;
}

export async function rotaAmbiance(request: Request, env: Env, url: URL, sessao: Sessao): Promise<Response | null> {
  if (!ehAmbiance(url.pathname)) return null;
  const s = await sessao(env, request);
  if (!s) return Response.json({ erro: "Entre de novo." }, { status: 401 });
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origem = request.headers.get("Origin");
    if (origem && origem !== url.origin) return Response.json({ erro: "Origem não permitida." }, { status: 403 });
  }
  const r = await (env as unknown as { AMBIANCE: AmbianceRpc }).AMBIANCE.medico(pedidoParaAmbiance(request), s.email, AMBIANCE_BASE);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: cabecalhosDaResposta(r.headers) });
}
