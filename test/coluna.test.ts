import assert from "node:assert/strict";
import { test } from "node:test";

import { montarColuna, nomeLegivel } from "../src/coluna.ts";
import type { Horario } from "../src/agenda.ts";

const b = "patients/ana/";
const o = (rel: string, uploaded = "2026-11-03T15:00:00.000Z") => ({ key: b + rel, uploaded });

function horario(p: Partial<Horario>): Horario {
  return {
    id: "h", inicio: "2026-11-05T13:00:00.000Z", fim: "2026-11-05T13:50:00.000Z", paciente: "Ana", slug: "ana", userId: "u",
    tipo: "Terapia", modalidade: "online", situacao: "realizada", pagamento: "pago", valor: 30000, meio: "InfinitePay",
    pagoEm: "2026-11-05T12:00:00.000Z", recibo: "https://recibo/1", linkPagamento: null, linkHost: null, linkSala: null, salaFechada: false,
    sessao: null, email: "", whatsapp: "", ...p,
  };
}

test("uma transcrição por consulta: a do formato atual vence a antiga", () => {
  const c = montarColuna("ana", [
    o("2026-11-12_1/wtm/transcricao.txt"),
    o("2026-11-12_1/transcript.txt"),
    o("2026-11-12_1/Ana C3.m4a"),
    o("2026-10-29_1/normalization-revisions/nrv-2026-10-29-v1/transcript.txt"),
    o("2026-10-29_1/transcript-gemini.txt"),
  ], [], "America/Sao_Paulo");
  const tr = c.arquivos.filter((x) => x.tipo === "transcricao");
  assert.deepEqual(tr.map((x) => x.key), [b + "2026-11-12_1/wtm/transcricao.txt", b + "2026-10-29_1/normalization-revisions/nrv-2026-10-29-v1/transcript.txt"]);
  assert.equal(tr[0]!.abre, "texto");
  assert.equal(c.consultas, 2);
  const audio = c.arquivos.find((x) => x.tipo === "audio")!;
  assert.equal(audio.abre, "arquivo");
  assert.equal(audio.data, "2026-11-12");
});

test("notas da consulta, receitas, documentos e envios; .agents e análises ficam de fora", () => {
  const c = montarColuna("ana", [
    o(".agents/MEMORY.md"),
    o("2026-11-12_1/wsm/nota-soap.md"),
    o("2026-11-12_1/wsm/manifest.json"),
    o("2026-11-12_1/wsm/receitas/receita-1.pdf"),
    o("2026-11-12_1/wsm/receitas/sertralina.md"),
    o("2026-11-12_1/asl-vdlp-gem/AT_2026-11-12_ASL.json"),
    o("2026-11-12_1/wtm/extracao.json"),
    o("documentos/2026-11-10-relatorio-escola.pdf"),
    o("uploads/093000_exame-sangue.pdf", "2026-11-03T12:30:00.000Z"),
  ], [], "America/Sao_Paulo");
  assert.deepEqual(c.arquivos.map((x) => [x.titulo, x.data, x.tipo]), [
    ["Nota SOAP", "2026-11-12", "nota"],
    ["Relatorio escola", "2026-11-10", "documento"],
    ["exame-sangue.pdf", "2026-11-03", "enviado"],
  ]);
  assert.deepEqual(c.receitas.map((x) => [x.titulo, x.legenda, x.abre]), [
    ["Receita", "consulta de 12/11 · PDF", "arquivo"],
    ["Sertralina", "consulta de 12/11 · MD", "texto"],
  ]);
});

test("recibos: horários pagos, do mais novo para o mais antigo, no dia de Brasília", () => {
  const c = montarColuna("ana", [], [
    horario({ inicio: "2026-10-29T13:00:00.000Z", meio: "Mercado Pago", recibo: null }),
    horario({ inicio: "2026-11-06T01:30:00.000Z" }),
    horario({ inicio: "2026-11-12T13:00:00.000Z", pagamento: "pendente" }),
    horario({ inicio: "2026-11-01T13:00:00.000Z", situacao: "cancelada" }),
  ], "America/Sao_Paulo");
  assert.deepEqual(c.recibos.map((r) => [r.titulo, r.meio, r.link]), [
    ["Sessão de 05/11", "InfinitePay", "https://recibo/1"],
    ["Sessão de 29/10", "Mercado Pago", null],
  ]);
});

test("nome legível", () => {
  assert.equal(nomeLegivel("2026-11-21-orientacoes-de-sono.md"), "Orientacoes de sono");
  assert.equal(nomeLegivel("093000_foto_receita.jpg"), "Foto receita");
});

test("pasta arquivos/<tipo>/: receitas na aba Receitas, enviados como do paciente, o resto em Arquivos", () => {
  const c = montarColuna("ana", [
    o("arquivos/receitas/2026-12-01-rec_1.pdf"),
    o("arquivos/recibos/Recibo-IRPF-369.414.26.00123.pdf"),
    o("arquivos/atestados/2026-11-23-atestado-1.pdf"),
    o("arquivos/enviados/2026-12-02/101010_exame.pdf"),
  ], [], "America/Sao_Paulo");
  assert.deepEqual(c.receitas.map((i) => i.key), [b + "arquivos/receitas/2026-12-01-rec_1.pdf"]);
  const por = Object.fromEntries(c.arquivos.map((i) => [i.key.slice(b.length), i]));
  assert.equal(por["arquivos/enviados/2026-12-02/101010_exame.pdf"]!.tipo, "enviado");
  assert.equal(por["arquivos/enviados/2026-12-02/101010_exame.pdf"]!.titulo, "exame.pdf");
  assert.match(por["arquivos/recibos/Recibo-IRPF-369.414.26.00123.pdf"]!.legenda, /^recibo/);
  assert.match(por["arquivos/atestados/2026-11-23-atestado-1.pdf"]!.legenda, /^atestado/);
});
