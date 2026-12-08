/**
 * Entrada da página do médico: UAE (Users Access Entrance, worker `uae`, binding UAE).
 * O UAE mostra /entrar (botão "Entrar com Cloudflare": OAuth client privado da conta, só membros autorizam e o e-mail
 * ainda precisa estar em MEDICOS_EMAILS no UAE), abre a sessão (cookie "uae_medico", 12 horas) e encerra em /sair.
 * Aqui só se repassa /entrar* e /sair para ele e se pergunta, a cada pedido de /area*, se há sessão (RPC sessaoMedico).
 */

interface UaeRpc {
  fetch(request: Request): Promise<Response>;
  sessaoMedico(cabecalhoCookie: string | null): Promise<{ email: string } | null>;
}

const uae = (env: Env) => env.UAE as unknown as UaeRpc;

export async function logadoUae(env: Env, request: Request): Promise<boolean> {
  return !!(await uae(env).sessaoMedico(request.headers.get("Cookie")));
}

/** Sessão do médico com o e-mail (o Ambiance recebe o e-mail de quem está na página). */
export function sessaoUae(env: Env, request: Request): Promise<{ email: string } | null> {
  return uae(env).sessaoMedico(request.headers.get("Cookie"));
}

/** Páginas da entrada e /sair: respondidas pelo UAE, no endereço da página do médico. */
export function paginaUae(env: Env, request: Request): Promise<Response> {
  return uae(env).fetch(request);
}
