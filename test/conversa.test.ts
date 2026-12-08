import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-ignore node:sqlite (Node 22)
import { DatabaseSync } from "node:sqlite";

import {
  criarConversa,
  gravarAgente,
  gravarMedico,
  listarConversas,
  memoria,
  mensagens,
  preparar,
  semResumo,
  todasAsMensagens,
  turnos,
  type Sql,
} from "../src/conversa.ts";

/** Mesmo formato do `this.sql` do Agents SDK, sobre SQLite em memória. */
function sqlEmMemoria(): { sql: Sql; db: any } {
  const db = new DatabaseSync(":memory:");
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    const q = strings.reduce((a, s, i) => a + s + (i < values.length ? "?" : ""), "");
    const st = db.prepare(q);
    return /^\s*(SELECT|INSERT[\s\S]*RETURNING|WITH)/i.test(q) ? st.all(...values) : (st.run(...values), []);
  }) as unknown as Sql;
  return { sql, db };
}

const envSemArquivo = { BUCKET: { get: async () => null } } as unknown as Env;

test("mensagens antigas (sem conversa) viram a primeira conversa", () => {
  const { sql, db } = sqlEmMemoria();
  db.exec("CREATE TABLE conversa (id INTEGER PRIMARY KEY AUTOINCREMENT, papel TEXT NOT NULL, texto TEXT NOT NULL, arquivo TEXT, em TEXT NOT NULL)");
  db.exec("INSERT INTO conversa (papel, texto, em) VALUES ('medico', 'Quem eu atendo hoje?', '2026-11-12T10:00:00Z'), ('agente', 'Quinta, 19/11.', '2026-11-12T10:00:05Z')");
  preparar(sql);
  const cs = listarConversas(sql);
  assert.equal(cs.length, 1);
  assert.equal(cs[0]!.titulo, "Quem eu atendo hoje?");
  assert.equal(cs[0]!.mensagens, 2);
  assert.equal(mensagens(sql, cs[0]!.id).length, 2);
  preparar(sql); // de novo, sem duplicar
  assert.equal(listarConversas(sql).length, 1);
});

test("conversa nova, título, turnos alternados e memória das outras", async () => {
  const { sql } = sqlEmMemoria();
  preparar(sql);
  const a = criarConversa(sql);
  gravarMedico(sql, a, "Quais pagamentos estão pendentes?", null);
  gravarAgente(sql, a, "Não, está tudo em dia.", [{ titulo: "x", url: "https://x" }]);
  const b = criarConversa(sql);
  gravarMedico(sql, b, "", { key: "medico/uploads/2026-11-13/1_exame.pdf", nome: "exame.pdf", tipo: "application/pdf", tamanho: 1000 });
  gravarMedico(sql, b, "É o exame de ontem.", null);

  const t = await turnos(sql, envSemArquivo, b);
  assert.equal(t.length, 1, "mensagens seguidas do médico viram um turno");
  assert.equal(t[0]!.role, "user");
  assert.match(JSON.stringify(t[0]!.parts), /exame\.pdf/);

  const mem = memoria(sql, b);
  assert.match(mem, /Quais pagamentos estão pendentes\?/);
  assert.doesNotMatch(mem, /exame de ontem/);
  assert.deepEqual(semResumo(sql, b), [a]);
  assert.equal(listarConversas(sql).find((c) => c.id === b)!.titulo, "Arquivo: exame.pdf");
  assert.equal(mensagens(sql, a)[1]!.fontes[0]!.url, "https://x");
  assert.equal(todasAsMensagens(sql, 10).length, 4);
});
