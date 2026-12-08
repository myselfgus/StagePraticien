/**
 * Agenda e pagamentos de todos os pacientes, para a página do médico.
 * Horários e pagamentos: D1 do dr-agenda (só SELECT). Nome e pasta do paciente: D1 do dr-clientes (só SELECT).
 * Marcar, remarcar, cancelar e cobrar continuam na agenda (agenda.exemplo.com) e no WhatsApp.
 */

export interface Horario {
  id: string;
  inicio: string;
  fim: string;
  paciente: string;
  /** Pasta do paciente (patients/{slug}/) quando há cadastro; null se o horário não está ligado a um cadastro. */
  slug: string | null;
  userId: string | null;
  tipo: string;
  modalidade: "presencial" | "online";
  situacao: string;
  pagamento: "pago" | "isento" | "estornado" | "pendente" | "sem cobrança";
  valor: number;
  meio: string;
  pagoEm: string | null;
  recibo: string | null;
  linkPagamento: string | null;
  /** Link que o paciente usa para entrar na sala. */
  linkSala: string | null;
  /** O médico fechou a sala deste horário sem uso (dr-agenda room_closed_at). */
  salaFechada: boolean;
  /** A consulta não foi aberta no Ambiance e o dia dela já passou (dr-agenda nao_realizada). */
  naoRealizada: boolean;
  sessao: string | null;
  email: string;
  whatsapp: string;
}

interface Appointment {
  id: string;
  person_name: string | null;
  person_email: string | null;
  person_whatsapp: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
  visit_kind: string;
  modality: string | null;
  require_payment: number;
  payment_status: string;
  amount_cents: number | null;
  pay_provider: string | null;
  paid_at: string | null;
  pay_token: string | null;
  ip_receipt_url: string | null;
  ip_paid_amount_cents: number | null;
  meeting_id: string | null;
  join_url: string | null;
  series_index: number | null;
  series_weeks: number | null;
  user_id: string | null;
  room_closed_at?: string | null;
  /** Quando o médico abriu a consulta no Ambiance (dr-agenda, migração 015). Ausente antes da migração. */
  session_opened_at?: string | null;
  /** Calculado pelo dr-agenda (AppointmentDto); nas linhas lidas direto do D1 ele não vem e sai de session_opened_at. */
  nao_realizada?: boolean | number | null;
}

interface ClienteMin {
  user_id: string;
  slug: string;
  nome: string;
  meeting_id: string | null;
}

const TIPOS: Record<string, string> = {
  initial: "Primeira consulta",
  return: "Retorno",
  therapy: "Terapia",
  test: "Teste",
};

const SITUACOES: Record<string, string> = {
  scheduled: "agendada",
  confirmed: "confirmada",
  done: "realizada",
  cancelled: "cancelada",
  no_show: "faltou",
  canceled: "cancelada",
};

export function pagamentoDe(a: Pick<Appointment, "payment_status" | "require_payment">): Horario["pagamento"] {
  return a.payment_status === "paid" || a.payment_status === "approved" ? "pago"
    : a.payment_status === "exempt" ? "isento"
    : a.payment_status === "refunded" ? "estornado"
    : a.require_payment ? "pendente"
    : "sem cobrança";
}

const base = (v: string | undefined, padrao: string) => (v || padrao).replace(/\/$/, "");

const diaSP = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/**
 * Não realizada: o mesmo critério do dr-agenda (nao_realizada) — horário de dia anterior (São Paulo), sem
 * session_opened_at, não cancelado e não realizado (done), e só a partir do dia de corte `desde` (var SESSAO_DESDE,
 * AAAA-MM-DD): o histórico de antes de a consulta passar a abrir no Ambiance não tem abertura e não é marcado.
 * Se a linha traz nao_realizada (calculado pelo dr-agenda), vale ela. Sem `desde` válido ou sem session_opened_at na
 * linha (dr-agenda antes da migração), false.
 */
export function naoRealizadaDe(
  a: Pick<Appointment, "nao_realizada" | "session_opened_at" | "status" | "starts_at">,
  desde: string | null | undefined,
  agora = new Date(),
): boolean {
  if (a.nao_realizada !== undefined && a.nao_realizada !== null) return a.nao_realizada === true || a.nao_realizada === 1;
  const corte = (desde || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(corte)) return false;
  if (a.session_opened_at === undefined) return false;
  if (a.session_opened_at || a.status === "cancelled" || a.status === "canceled" || a.status === "done") return false;
  if (Number.isNaN(new Date(a.starts_at).getTime())) return false;
  const dia = diaSP(a.starts_at);
  return dia >= corte && dia < diaSP(agora.toISOString());
}

/** Converte as linhas do dr-agenda + cadastros em horários. Função pura (testada). */
export function montar(rows: Appointment[], clientes: Map<string, ClienteMin>, env: Pick<Env, "AGENDA_PUBLIC_BASE" | "TELE_PUBLIC_BASE"> & { SESSAO_DESDE?: string }, agora = new Date()): Horario[] {
  const agenda = base(env.AGENDA_PUBLIC_BASE, "https://agenda.exemplo.com");
  const tele = base(env.TELE_PUBLIC_BASE, "https://tele.exemplo.com");
  return rows.map((a) => {
    const c = a.user_id ? clientes.get(a.user_id) : undefined;
    const pagamento = pagamentoDe(a);
    const ativa = a.status !== "cancelled" && a.status !== "canceled" && a.status !== "done";
    const fechada = !!a.room_closed_at;
    return {
      id: a.id,
      inicio: a.starts_at,
      fim: a.ends_at,
      paciente: c?.nome || a.person_name?.trim() || "Sem nome",
      slug: c?.slug ?? null,
      userId: a.user_id,
      tipo: TIPOS[a.visit_kind] ?? a.visit_kind,
      modalidade: a.modality === "presencial" ? "presencial" : "online",
      situacao: SITUACOES[a.status] ?? a.status,
      pagamento,
      valor: (a.payment_status === "paid" && a.ip_paid_amount_cents) || a.amount_cents || 0,
      meio: a.pay_provider === "infinitepay" ? "InfinitePay" : "Mercado Pago",
      pagoEm: a.paid_at,
      recibo: a.ip_receipt_url,
      linkPagamento: pagamento === "pendente" && ativa && a.pay_token ? `${agenda}/p/${a.pay_token}` : null,
      linkSala: ativa && !fechada ? a.join_url || (c ? `${tele}/sala/${c.slug}` : null) : null,
      salaFechada: fechada,
      naoRealizada: naoRealizadaDe(a, env.SESSAO_DESDE, agora),
      sessao: (a.series_weeks ?? 0) > 1 ? `${(a.series_index ?? 0) + 1} de ${a.series_weeks}` : null,
      email: a.person_email ?? "",
      whatsapp: a.person_whatsapp ?? "",
    };
  });
}

const COLUNAS = `id, person_name, person_email, person_whatsapp, starts_at, ends_at, status, visit_kind, modality, require_payment,
  payment_status, amount_cents, pay_provider, paid_at, pay_token, ip_receipt_url, ip_paid_amount_cents, meeting_id, join_url,
  series_index, series_weeks, user_id, room_closed_at`;
/** session_opened_at só existe depois da migração 015 do dr-agenda; antes dela a leitura sai sem a coluna. */
const COLUNAS_SESSAO = `${COLUNAS}, session_opened_at`;

async function clientesPorId(env: Env, ids: string[]): Promise<Map<string, ClienteMin>> {
  const m = new Map<string, ClienteMin>();
  const unicos = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 90) {
    const lote = unicos.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT user_id, slug, nome, meeting_id FROM clientes WHERE user_id IN (${lote.map(() => "?").join(",")})`,
    )
      .bind(...lote)
      .all<ClienteMin>();
    for (const r of results) m.set(r.user_id, r);
  }
  return m;
}

/** Todos os horários (de 120 dias atrás em diante, até 3000), do mais antigo para o mais novo. */
export async function horarios(env: Env, filtro: { desde?: string; ate?: string; userId?: string; limite?: number } = {}): Promise<Horario[]> {
  const desde = filtro.desde ?? new Date(Date.now() - 120 * 86_400_000).toISOString();
  const conds = ["starts_at >= ?"];
  const binds: (string | number)[] = [desde];
  if (filtro.ate) { conds.push("starts_at < ?"); binds.push(filtro.ate); }
  if (filtro.userId) { conds.push("user_id = ?"); binds.push(filtro.userId); }
  binds.push(Math.min(Math.max(filtro.limite ?? 3000, 1), 5000));
  const ler = (colunas: string) =>
    env.AGENDA_DB.prepare(`SELECT ${colunas} FROM appointments WHERE ${conds.join(" AND ")} ORDER BY starts_at ASC LIMIT ?`)
      .bind(...binds)
      .all<Appointment>();
  const { results } = await ler(COLUNAS_SESSAO).catch((e: unknown) => {
    if (/session_opened_at/.test(String(e))) return ler(COLUNAS);
    throw e;
  });
  return montar(results, await clientesPorId(env, results.map((r) => r.user_id ?? "")), env);
}

export function quando(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function dia(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Antecedência com que o horário fica em destaque (cartão Agora). Não decide se a consulta pode ser aberta. */
export const TELE_ANTES_MS = 30 * 60_000;

export interface Painel {
  proximo: Horario | null;
  /** Horário acontecendo agora ou começando em até 30 minutos (qualquer modalidade). */
  teleAgora: Horario | null;
  proximaTele: Horario | null;
  pendentes: Horario[];
  /** Recebido no mês corrente (centavos). */
  recebidoMes: number;
}

const mesDe = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" }).format(new Date(iso));

export function painel(hs: Horario[], tz: string, agora = new Date()): Painel {
  const t = agora.getTime();
  const ativos = hs.filter((h) => h.situacao !== "cancelada" && new Date(h.fim).getTime() >= t);
  const mes = mesDe(agora.toISOString(), tz);
  return {
    proximo: ativos[0] ?? null,
    teleAgora: ativos.find((h) => new Date(h.inicio).getTime() - TELE_ANTES_MS <= t) ?? null,
    proximaTele: ativos[0] ?? null,
    pendentes: hs.filter((h) => h.pagamento === "pendente" && h.situacao !== "cancelada"),
    recebidoMes: hs.filter((h) => h.pagamento === "pago" && h.pagoEm && mesDe(h.pagoEm, tz) === mes).reduce((a, h) => a + h.valor, 0),
  };
}

function linha(h: Horario, tz: string): string {
  return (
    `- [id ${h.id}] ${quando(h.inicio, tz)} · ${h.paciente}${h.slug ? ` [pasta ${h.slug}]` : " [sem cadastro ligado]"} · ${h.tipo} (${h.modalidade})` +
    `${h.sessao ? ` · sessão ${h.sessao}` : ""} · ${h.situacao} · pagamento ${h.pagamento}` +
    `${h.pagamento !== "sem cobrança" ? ` (${reais(h.valor)}, ${h.meio}${h.pagoEm ? `, pago em ${dia(h.pagoEm, tz)}` : ""})` : ""}` +
    `${h.linkPagamento ? ` · link de pagamento: ${h.linkPagamento}` : ""}${h.naoRealizada ? " · não realizada" : ""}`
  );
}

/** Texto que o DoctorAgent recebe a cada mensagem: agenda próxima, pendências e recebimentos. */
export function contexto(hs: Horario[], tz: string, agora = new Date()): string {
  const t = agora.getTime();
  const ativos = hs.filter((h) => h.situacao !== "cancelada");
  const proximos = ativos.filter((h) => new Date(h.fim).getTime() >= t && new Date(h.inicio).getTime() <= t + 21 * 86_400_000);
  const ultimos = ativos.filter((h) => new Date(h.fim).getTime() < t && new Date(h.inicio).getTime() >= t - 14 * 86_400_000);
  const pendentes = hs.filter((h) => h.pagamento === "pendente" && h.situacao !== "cancelada");
  const pagos30 = hs.filter((h) => h.pagamento === "pago" && h.pagoEm && new Date(h.pagoEm).getTime() >= t - 30 * 86_400_000);
  const p = painel(hs, tz, agora);
  return [
    `Agora: ${quando(agora.toISOString(), tz)} (horário de Brasília).`,
    "",
    "PRÓXIMOS 21 DIAS",
    proximos.length ? proximos.map((h) => linha(h, tz)).join("\n") : "Nenhum horário.",
    "",
    "ÚLTIMOS 14 DIAS",
    ultimos.length ? ultimos.map((h) => linha(h, tz)).join("\n") : "Nenhum horário.",
    "",
    `PAGAMENTOS PENDENTES (${pendentes.length}, ${reais(pendentes.reduce((a, h) => a + h.valor, 0))})`,
    pendentes.length ? pendentes.map((h) => linha(h, tz)).join("\n") : "Nenhum.",
    "",
    `RECEBIDOS NOS ÚLTIMOS 30 DIAS (${pagos30.length}, ${reais(pagos30.reduce((a, h) => a + h.valor, 0))}); no mês corrente: ${reais(p.recebidoMes)}`,
    "",
    "Horários mais antigos, de um paciente só ou de outro período: ferramenta agenda.",
  ].join("\n");
}
