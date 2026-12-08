/**
 * Rotas da página do médico para a agenda (janela Agenda) e para a ficha do paciente (coluna, aba Ficha e Novo contato).
 *
 * Agenda: tudo passa pelo dr-agenda (AgendaRPC) — os mesmos caminhos da tela antiga da agenda, então Google Agenda,
 * sala de teleconsulta, cobrança e e-mail continuam como estão. Aqui só se repassa e se junta o slug do cadastro.
 * Ficha: o cadastro é do dr-clientes (ClientesRPC). Com CPF novo vai por upsert (mesma validação da ficha do paciente);
 * cadastro que já existe muda pelos dados de contato (contato), sem mexer em CPF, pasta nem sala; contato novo sem CPF
 * entra como provisório (o mesmo que a agenda faz ao marcar alguém sem cadastro).
 */

type J = Record<string, unknown>;

interface AgendaRpc {
  listAppointments(o: { from?: string; to?: string }): Promise<J[]>;
  getAppointment(id: string): Promise<J | null>;
  createAppointment(input: J): Promise<J | null>;
  updateAppointment(id: string, input: J): Promise<J | null>;
  deleteAppointment(id: string): Promise<J | null>;
  checkout(id: string): Promise<J | null>;
  syncPayment(id: string, paymentId?: string): Promise<J | null>;
  unlock(id: string, reason?: string): Promise<J | null>;
  lock(id: string): Promise<J | null>;
  sendEmail(id: string, personEmail?: string): Promise<J | null>;
  createMeeting(id: string): Promise<J | null>;
  closeRoom(id: string): Promise<J | null>;
  reopenRoom(id: string): Promise<J | null>;
  health(): Promise<J | null>;
  listClientes(q: string): Promise<J[]>;
}

interface ClientesRpc {
  upsert(input: J, userId?: string): Promise<{ ok: boolean; error?: string; userId?: string; slug?: string; [k: string]: unknown }>;
  provisorio(input: { nome: string; email: string; whatsapp?: string }): Promise<{ userId?: string; slug?: string; ok?: boolean; error?: string }>;
  contato(userId: string, campos: J): Promise<{ ok: boolean; error?: string }>;
}

const agenda = (env: Env) => (env as unknown as { AGENDA: AgendaRpc }).AGENDA;
const clientes = (env: Env) => (env as unknown as { CLIENTES: ClientesRpc }).CLIENTES;

const ACOES = new Set(["sala", "email", "pagamento", "conferir", "liberar", "bloquear", "fecharsala", "reabrirsala"]);
const ID = /^[A-Za-z0-9_-]{6,80}$/;
const CAMPOS = ["nome", "email", "whatsapp", "nascimento", "sexo", "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf"] as const;

function erro(e: unknown, status = 400): Response {
  const m = e instanceof Error ? e.message : String(e);
  return Response.json({ erro: m.replace(/^Error:\s*/, "").slice(0, 300) || "Não deu certo." }, { status });
}

/** Junta o slug do cadastro (pasta do paciente) em cada horário que tem user_id. */
async function comSlug(env: Env, hs: J[]): Promise<J[]> {
  const ids = [...new Set(hs.map((h) => String(h.user_id ?? "")).filter(Boolean))];
  const mapa = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 90) {
    const parte = ids.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT user_id, slug FROM clientes WHERE user_id IN (${parte.map(() => "?").join(",")})`)
      .bind(...parte)
      .all<{ user_id: string; slug: string }>();
    for (const r of results) mapa.set(r.user_id, r.slug);
  }
  return hs.map((h) => ({ ...h, slug: h.user_id ? mapa.get(String(h.user_id)) ?? null : null }));
}

async function corpo(request: Request): Promise<J> {
  const t = await request.text();
  if (t.length > 20000) throw new Error("Pedido grande demais.");
  const j = t ? JSON.parse(t) : {};
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("Pedido inválido.");
  return j as J;
}

function limpar(j: J): J {
  const o: J = {};
  for (const k of CAMPOS) if (j[k] !== undefined && j[k] !== null) o[k] = String(j[k]).slice(0, 200);
  return o;
}

/** Ficha do cadastro pelo slug, com a situação vinda da agenda (como chegou, ficha do agendamento, horários). */
async function ficha(env: Env, slug: string): Promise<Response> {
  const c = await env.DB.prepare("SELECT * FROM clientes WHERE slug = ?").bind(slug).first<Record<string, string | null>>();
  if (!c) return Response.json({ ficha: null });
  const ag = await env.AGENDA_DB.prepare(
    `SELECT COUNT(*) AS n, MIN(starts_at) AS primeiro, MAX(CASE WHEN status <> 'cancelled' THEN starts_at END) AS ultimo,
            (SELECT referral_source FROM appointments WHERE user_id = ?1 AND referral_source <> '' ORDER BY created_at LIMIT 1) AS veio,
            (SELECT lead_status FROM appointments WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 1) AS lead,
            SUM(CASE WHEN payment_status IN ('pending','unpaid') AND require_payment = 1 AND status <> 'cancelled' THEN 1 ELSE 0 END) AS pend
       FROM appointments WHERE user_id = ?1`,
  ).bind(c.user_id).first<{ n: number; primeiro: string | null; ultimo: string | null; veio: string | null; lead: string | null; pend: number | null }>().catch(() => null);
  return Response.json({
    ficha: {
      userId: c.user_id, slug: c.slug, nome: c.nome ?? "", cpf: c.cpf ?? "", email: c.email ?? "", whatsapp: c.whatsapp ?? "",
      nascimento: c.nascimento ?? "", sexo: c.sexo ?? "", cep: c.cep ?? "", logradouro: c.logradouro ?? "", numero: c.numero ?? "",
      complemento: c.complemento ?? "", bairro: c.bairro ?? "", cidade: c.cidade ?? "", uf: c.uf ?? "", origem: c.origem ?? "",
      criado: c.created_at ?? "", atualizado: c.updated_at ?? "", sala: !!c.meeting_id,
    },
    situacao: ag ? { horarios: ag.n || 0, primeiro: ag.primeiro, ultimo: ag.ultimo, veio: ag.veio || "", lead: ag.lead || "", pendentes: ag.pend || 0 } : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

/** Grava a ficha: CPF novo → upsert; cadastro existente → contato; contato novo sem CPF → provisório. */
async function gravarFicha(env: Env, j: J): Promise<Response> {
  const cli = clientes(env);
  const userId = typeof j.userId === "string" && /^[0-9a-f-]{36}$/i.test(j.userId) ? j.userId : "";
  const cpf = String(j.cpf ?? "").replace(/\D+/g, "");
  const campos = limpar(j);
  let alvo = userId;
  if (userId) {
    const atual = await env.DB.prepare("SELECT cpf FROM clientes WHERE user_id = ?").bind(userId).first<{ cpf: string | null }>();
    if (!atual) return erro("Cadastro não encontrado.", 404);
    if (cpf && !atual.cpf) {
      const r = await cli.upsert({ ...campos, cpf }, userId);
      if (!r.ok) return erro(r.error || "Não consegui gravar a ficha.");
      alvo = String(r.userId ?? userId);
    } else {
      const r = await cli.contato(userId, campos);
      if (!r.ok) return erro(r.error || "Não consegui gravar a ficha.");
    }
  } else if (cpf) {
    const r = await cli.upsert({ ...campos, cpf, origem: "medico" });
    if (!r.ok) return erro(r.error || "Não consegui criar o contato.");
    alvo = String(r.userId ?? "");
  } else {
    const nome = String(campos.nome ?? "").trim();
    if (nome.length < 3 || !nome.includes(" ")) return erro("Informe o nome completo.");
    const email = String(campos.email ?? "").trim();
    if (!email) return erro("Para cadastro novo, informe nome e e-mail.");
    const p = await cli.provisorio({ nome, email, whatsapp: String(campos.whatsapp ?? "") });
    if (p.ok === false || !p.userId) return erro(p.error || "Não consegui criar o contato.");
    alvo = p.userId;
    const resto = { ...campos };
    delete resto.nome; delete resto.email; delete resto.whatsapp;
    if (Object.keys(resto).length) {
      const r = await cli.contato(alvo, resto);
      if (!r.ok) return erro(r.error || "Contato criado, mas parte da ficha não foi gravada.");
    }
  }
  const c = alvo ? await env.DB.prepare("SELECT user_id, slug, nome FROM clientes WHERE user_id = ?").bind(alvo).first<{ user_id: string; slug: string; nome: string }>() : null;
  return Response.json({ ok: true, userId: c?.user_id ?? alvo, slug: c?.slug ?? "", nome: c?.nome ?? "" });
}

export async function rotasAgenda(env: Env, request: Request, url: URL): Promise<Response | null> {
  const { pathname } = url;
  if (!pathname.startsWith("/area/agenda") && !pathname.startsWith("/area/ficha")) return null;
  const metodo = request.method;
  if (metodo !== "GET") {
    const origem = request.headers.get("Origin");
    if (origem && origem !== url.origin) return erro("Origem não permitida.", 403);
  }
  try {
    const ag = agenda(env);
    if (pathname === "/area/agenda" && metodo === "GET") {
      const from = url.searchParams.get("from") || undefined, to = url.searchParams.get("to") || undefined;
      return Response.json({ horarios: await comSlug(env, await ag.listAppointments({ from, to })) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (pathname === "/area/agenda/config" && metodo === "GET") {
      const h = (await ag.health()) ?? {};
      return Response.json({ prices: h.prices ?? null, prices_infinitepay: h.prices_infinitepay ?? null, mercadoPago: !!h.mercadoPago, infinitePay: !!h.infinitePay, email: !!h.emailSending });
    }
    if (pathname === "/area/agenda/clientes" && metodo === "GET") {
      return Response.json({ clientes: await ag.listClientes((url.searchParams.get("q") ?? "").slice(0, 80)) });
    }
    if (pathname === "/area/agenda" && metodo === "POST") {
      const r = await ag.createAppointment(await corpo(request));
      return Response.json(r ?? {});
    }
    const m = /^\/area\/agenda\/([^/]+)(?:\/([a-z]+))?$/.exec(pathname);
    if (m && ID.test(m[1]!)) {
      const id = m[1]!, acao = m[2];
      if (!acao && metodo === "PATCH") return Response.json((await ag.updateAppointment(id, await corpo(request))) ?? { erro: "Horário não encontrado." });
      if (!acao && metodo === "DELETE") return Response.json((await ag.deleteAppointment(id)) ?? { erro: "Horário não encontrado." });
      if (acao && metodo === "POST" && ACOES.has(acao)) {
        const j = await corpo(request).catch(() => ({} as J));
        const r =
          acao === "sala" ? await ag.createMeeting(id)
          : acao === "email" ? await ag.sendEmail(id, typeof j.email === "string" ? j.email : undefined)
          : acao === "pagamento" ? await ag.checkout(id)
          : acao === "conferir" ? await ag.syncPayment(id)
          : acao === "liberar" ? await ag.unlock(id, typeof j.motivo === "string" ? j.motivo.slice(0, 200) : undefined)
          : acao === "fecharsala" ? await ag.closeRoom(id)
          : acao === "reabrirsala" ? await ag.reopenRoom(id)
          : await ag.lock(id);
        return Response.json(r ?? { erro: "Horário não encontrado." });
      }
    }
    const f = /^\/area\/ficha\/([a-z0-9-]{1,120})$/.exec(pathname);
    if (f && metodo === "GET") return ficha(env, f[1]!);
    if (pathname === "/area/ficha" && metodo === "POST") return gravarFicha(env, await corpo(request));
    return null;
  } catch (e) {
    return erro(e);
  }
}
