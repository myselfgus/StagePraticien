import assert from "node:assert/strict";
import { test } from "node:test";

import { contexto, montar, naoRealizadaDe, painel } from "../src/agenda.ts";

const env = { AGENDA_PUBLIC_BASE: "https://agenda.x", TELE_PUBLIC_BASE: "https://tele.x" } as unknown as Env;
const base = {
  person_email: "", person_whatsapp: "", require_payment: 1, amount_cents: 35000, pay_provider: "infinitepay", paid_at: null,
  pay_token: "tok", ip_receipt_url: null, ip_paid_amount_cents: null, join_url: null, series_index: 0, series_weeks: 1,
};

test("monta horários com nome do cadastro, link do paciente e situação do pagamento", () => {
  const clientes = new Map([["u1", { user_id: "u1", slug: "ana-souza", nome: "Ana Souza", meeting_id: "m-ana" }]]);
  const hs = montar(
    [
      { ...base, id: "a", person_name: "Ana", starts_at: "2026-11-13T19:00:00Z", ends_at: "2026-11-13T19:50:00Z", status: "confirmed", visit_kind: "therapy", modality: "online", payment_status: "unpaid", meeting_id: null, user_id: "u1" },
      { ...base, id: "b", person_name: "Bruno", starts_at: "2026-11-14T12:00:00Z", ends_at: "2026-11-14T12:50:00Z", status: "scheduled", visit_kind: "initial", modality: "presencial", payment_status: "paid", paid_at: "2026-11-10T12:00:00Z", ip_paid_amount_cents: 33000, meeting_id: null, user_id: null },
    ] as never,
    clientes,
    env,
  );
  assert.equal(hs[0]!.paciente, "Ana Souza");
  assert.equal(hs[0]!.slug, "ana-souza");
  assert.equal(hs[0]!.pagamento, "pendente");
  assert.equal("linkHost" in hs[0]!, false, "sem link do médico no tele: a consulta abre no Ambiance");
  assert.equal(hs[0]!.linkSala, "https://tele.x/sala/ana-souza");
  assert.equal(hs[0]!.linkPagamento, "https://agenda.x/p/tok");
  assert.equal(hs[1]!.paciente, "Bruno");
  assert.equal(hs[1]!.slug, null);
  assert.equal(hs[1]!.modalidade, "presencial");
  assert.equal(hs[1]!.valor, 33000, "pago pela InfinitePay: valor pago");

  const agora = new Date("2026-11-13T18:45:00Z");
  const p = painel(hs, "America/Sao_Paulo", agora);
  assert.equal(p.teleAgora?.id, "a", "30 minutos antes já fica em destaque");
  assert.equal(p.pendentes.length, 1);
  assert.equal(p.recebidoMes, 33000);
  const c = contexto(hs, "America/Sao_Paulo", agora);
  assert.match(c, /Ana Souza \[pasta ana-souza\]/);
  assert.match(c, /Bruno \[sem cadastro ligado\]/);
  assert.match(c, /PAGAMENTOS PENDENTES \(1,/);
});

test("modalidade não decide nada: horário presencial também fica em destaque Agora", () => {
  const hs = montar(
    [{ ...base, id: "p", person_name: "Bruno", starts_at: "2026-11-14T12:00:00Z", ends_at: "2026-11-14T12:50:00Z", status: "scheduled", visit_kind: "therapy", modality: "presencial", payment_status: "paid", meeting_id: null, user_id: null }] as never,
    new Map(),
    env,
  );
  const p = painel(hs, "America/Sao_Paulo", new Date("2026-11-14T12:10:00Z"));
  assert.equal(p.teleAgora?.id, "p");
  assert.equal(p.proximaTele?.id, "p");
});

test("sala fechada pelo médico: sem link do paciente, mas o horário continua em destaque (a consulta abre no Ambiance)", () => {
  const clientes = new Map([["u1", { user_id: "u1", slug: "ana-souza", nome: "Ana Souza", meeting_id: "m-ana" }]]);
  const hs = montar(
    [{ ...base, id: "a", person_name: "Ana", starts_at: "2026-11-13T19:00:00Z", ends_at: "2026-11-13T19:50:00Z", status: "confirmed", visit_kind: "therapy", modality: "online", payment_status: "paid", meeting_id: null, user_id: "u1", room_closed_at: "2026-11-13T19:20:00Z" }] as never,
    clientes,
    env,
  );
  assert.equal(hs[0]!.salaFechada, true);
  assert.equal(hs[0]!.linkSala, null);
  const p = painel(hs, "America/Sao_Paulo", new Date("2026-11-13T19:25:00Z"));
  assert.equal(p.teleAgora?.id, "a");
});

test("não realizada: só a partir de SESSAO_DESDE, dia já passado, sem abrir, nunca realizada nem cancelada", () => {
  const agora = new Date("2026-12-10T15:00:00Z");
  const comCorte = { ...env, SESSAO_DESDE: "2026-12-06" } as unknown as Env;
  const linha = { ...base, person_name: "Ana", ends_at: "2026-12-08T12:50:00Z", visit_kind: "therapy", modality: "online", payment_status: "paid", meeting_id: null, user_id: null };
  const rows = [
    { ...linha, id: "t", starts_at: "2026-12-08T12:00:00Z", status: "confirmed", nao_realizada: true },
    { ...linha, id: "um", starts_at: "2026-12-08T12:00:00Z", status: "confirmed", nao_realizada: 1 },
    { ...linha, id: "f", starts_at: "2026-12-08T12:00:00Z", status: "confirmed", session_opened_at: null, nao_realizada: false },
    { ...linha, id: "sem", starts_at: "2026-12-08T12:00:00Z", status: "confirmed" },
    { ...linha, id: "passou", starts_at: "2026-12-08T12:00:00Z", status: "confirmed", session_opened_at: null },
    { ...linha, id: "faltou", starts_at: "2026-12-08T12:00:00Z", status: "no_show", session_opened_at: null },
    { ...linha, id: "aberta", starts_at: "2026-12-08T12:00:00Z", status: "confirmed", session_opened_at: "2026-12-08T12:02:00Z" },
    { ...linha, id: "realizada", starts_at: "2026-12-08T12:00:00Z", status: "done", session_opened_at: null },
    { ...linha, id: "cancelada", starts_at: "2026-12-08T12:00:00Z", status: "cancelled", session_opened_at: null },
    { ...linha, id: "hoje", starts_at: "2026-12-10T11:00:00Z", status: "confirmed", session_opened_at: null },
    { ...linha, id: "antigo", starts_at: "2026-11-20T12:00:00Z", status: "confirmed", session_opened_at: null },
    { ...linha, id: "vespera", starts_at: "2026-12-05T12:00:00Z", status: "scheduled", session_opened_at: null },
    { ...linha, id: "corte", starts_at: "2026-12-06T12:00:00Z", status: "scheduled", session_opened_at: null },
  ];
  const nr = (e: Env) => Object.fromEntries(montar(rows as never, new Map(), e, agora).map((h) => [h.id, h.naoRealizada]));
  assert.deepEqual(nr(comCorte), {
    t: true, um: true, f: false, sem: false, passou: true, faltou: true, aberta: false, realizada: false, cancelada: false,
    hoje: false, antigo: false, vespera: false, corte: true,
  });
  // Sem SESSAO_DESDE (ou inválida): nada é marcado pelo cálculo local; o valor do dr-agenda (nao_realizada) ainda vale.
  const semCorte = nr(env);
  assert.equal(Object.entries(semCorte).filter(([, v]) => v).map(([k]) => k).join(","), "t,um");
  assert.equal(naoRealizadaDe({ status: "confirmed", starts_at: "2026-12-08T12:00:00Z", session_opened_at: null }, "06/12/2026", agora), false);
  // Dia de São Paulo: 02:30 UTC de 10/12 ainda é 09/12 em São Paulo (passou); 03:30 UTC já é 10/12 (hoje, não passou).
  assert.equal(naoRealizadaDe({ status: "confirmed", starts_at: "2026-12-10T02:30:00Z", session_opened_at: null }, "2026-12-06", agora), true);
  assert.equal(naoRealizadaDe({ status: "confirmed", starts_at: "2026-12-10T03:30:00Z", session_opened_at: null }, "2026-12-06", agora), false);
  // O corte também é dia de São Paulo: 06/12 01:00 UTC ainda é 05/12 lá, antes do corte.
  assert.equal(naoRealizadaDe({ status: "confirmed", starts_at: "2026-12-06T01:00:00Z", session_opened_at: null }, "2026-12-06", agora), false);
  assert.match(contexto(montar(rows as never, new Map(), comCorte, agora), "America/Sao_Paulo", agora), /não realizada/);
});
