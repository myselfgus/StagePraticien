/**
 * DoctorAgent → agente do Ambiance (AmbiAgent do s-ambiance) por A2A (protocolo 0.3, JSON-RPC 2.0), pelo
 * service binding AMBIANCE (AmbianceRPC.a2a). Liberar e encerrar consulta vão como parte `data`
 * { acao, consultaId?, pacienteId? }; pergunta livre vai como texto. Se o A2A não responder (erro de
 * transporte, não de regra), cai no RPC direto (AmbianceRPC.liberarConsulta / encerrarConsulta): os dois
 * caminhos chegam ao mesmo comando do agente, que é idempotente.
 */

export const A2A_URL = "https://s-ambiance.internal/a2a";

export interface ResultadoAmbiance {
  ok: boolean;
  texto: string;
  aviso?: string;
  consultaId?: string;
  paciente?: string;
  link?: string;
  via: "a2a" | "rpc";
}

export interface ComandoAmbiance {
  acao: "liberar" | "encerrar";
  consultaId?: string;
  pacienteId?: string;
}

/** O que o s-ambiance expõe ao dr-doctor para isto. */
export interface AmbianceAgenteRpc {
  a2a(request: Request): Promise<Response>;
  liberarConsulta(a: { consultaId?: string; pacienteId?: string }): Promise<RespostaRpc>;
  encerrarConsulta(a: { consultaId: string }): Promise<RespostaRpc>;
}

interface RespostaRpc {
  ok: boolean;
  texto: string;
  aviso?: string;
  consulta?: { id?: string; pacienteNome?: string };
  link?: string;
}

const LINK_DOCTOR = "/area/ambiance/consulta/";

/** Pedido JSON-RPC message/send com o comando numa parte data. */
export function pedidoA2A(c: ComandoAmbiance | string, id: string = crypto.randomUUID()): Request {
  const parts =
    typeof c === "string"
      ? [{ kind: "text", text: c }]
      : [{ kind: "data", data: { acao: c.acao, ...(c.consultaId ? { consultaId: c.consultaId } : {}), ...(c.pacienteId ? { pacienteId: c.pacienteId } : {}) } }];
  return new Request(A2A_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "message/send",
      params: { message: { kind: "message", role: "user", messageId: crypto.randomUUID(), parts }, configuration: { blocking: true } },
    }),
  });
}

/** Lê a tarefa devolvida. Lança só se a resposta não é A2A (transporte). Erro JSON-RPC vira ok false. */
export function lerTarefa(corpo: unknown): Omit<ResultadoAmbiance, "via"> {
  const o = corpo && typeof corpo === "object" ? (corpo as Record<string, unknown>) : null;
  if (!o || o.jsonrpc !== "2.0") throw new Error("resposta A2A inválida");
  if (o.error && typeof o.error === "object") {
    const msg = (o.error as { message?: unknown }).message;
    return { ok: false, texto: typeof msg === "string" && msg ? msg : "O agente do Ambiance recusou o pedido." };
  }
  const t = o.result && typeof o.result === "object" ? (o.result as Record<string, unknown>) : null;
  if (!t || t.kind !== "task") throw new Error("resposta A2A sem tarefa");
  const status = (t.status ?? {}) as { state?: unknown; message?: { parts?: Array<{ kind?: string; text?: string }> } };
  const texto = (status.message?.parts ?? []).filter((p) => p?.kind === "text" && typeof p.text === "string").map((p) => p.text).join(" ").trim();
  const dados = (Array.isArray(t.artifacts) ? t.artifacts : [])
    .flatMap((a: { parts?: Array<{ kind?: string; data?: Record<string, unknown> }> }) => a?.parts ?? [])
    .find((p) => p?.kind === "data")?.data;
  const consulta = (dados?.consulta ?? null) as { id?: string; pacienteNome?: string } | null;
  const aviso = typeof dados?.aviso === "string" ? dados.aviso : undefined;
  return {
    ok: status.state === "completed",
    texto: texto || (status.state === "completed" ? "Feito." : "O agente do Ambiance não conseguiu."),
    ...(aviso ? { aviso } : {}),
    ...(consulta?.id ? { consultaId: consulta.id, link: LINK_DOCTOR + encodeURIComponent(consulta.id) } : {}),
    ...(consulta?.pacienteNome ? { paciente: consulta.pacienteNome } : {}),
  };
}

function deRpc(r: RespostaRpc): ResultadoAmbiance {
  return {
    ok: Boolean(r?.ok),
    texto: String(r?.texto ?? ""),
    ...(r?.aviso ? { aviso: r.aviso } : {}),
    ...(r?.consulta?.id ? { consultaId: r.consulta.id, link: r.link ?? LINK_DOCTOR + encodeURIComponent(r.consulta.id) } : {}),
    ...(r?.consulta?.pacienteNome ? { paciente: r.consulta.pacienteNome } : {}),
    via: "rpc",
  };
}

/** Pede ao agente do Ambiance: A2A primeiro; se o transporte falhar, RPC. */
export async function pedirAoAmbiance(amb: AmbianceAgenteRpc, c: ComandoAmbiance): Promise<ResultadoAmbiance> {
  try {
    const r = await amb.a2a(pedidoA2A(c));
    if (!r.ok) throw new Error(`A2A HTTP ${r.status}`);
    return { ...lerTarefa(await r.json()), via: "a2a" };
  } catch (e) {
    console.error(JSON.stringify({ evento: "ambiance_a2a_falhou", acao: c.acao, erro: e instanceof Error ? e.message : String(e) }));
  }
  if (c.acao === "liberar") return deRpc(await amb.liberarConsulta({ ...(c.consultaId ? { consultaId: c.consultaId } : {}), ...(c.pacienteId ? { pacienteId: c.pacienteId } : {}) }));
  return deRpc(await amb.encerrarConsulta({ consultaId: c.consultaId ?? "" }));
}
