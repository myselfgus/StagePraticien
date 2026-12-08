import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-ignore node:sqlite (Node 22)
import { DatabaseSync } from "node:sqlite";

import { falhaDeLeitura, lerArquivo, naoLidos, preparar, textoDoPdf, type Sql } from "../src/conversa.ts";

function sqlEmMemoria(): { sql: Sql; db: any } {
  const db = new DatabaseSync(":memory:");
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    const q = strings.reduce((a, s, i) => a + s + (i < values.length ? "?" : ""), "");
    const st = db.prepare(q);
    return /^\s*(SELECT|INSERT[\s\S]*RETURNING|WITH)/i.test(q) ? st.all(...values) : (st.run(...values), []);
  }) as unknown as Sql;
  return { sql, db };
}

function comArquivos(sql: Sql, n: number): void {
  for (let i = 0; i < n; i++) {
    sql`INSERT INTO arquivos (key, conversa_id, nome, tipo, tamanho, texto, em)
        VALUES (${`medico/uploads/a${i}.pdf`}, 'c1', ${`a${i}.pdf`}, 'application/pdf', 1000, ${null}, ${`2026-12-0${i + 1}T10:00:00Z`})`;
  }
}

test("arquivo que falhou espera antes de voltar e sai da fila depois de 3 falhas", () => {
  const { sql } = sqlEmMemoria();
  preparar(sql);
  comArquivos(sql, 2);
  const agora = Date.parse("2026-12-04T12:00:00Z");
  assert.deepEqual(naoLidos(sql, 3, agora).map((a) => a.nome), ["a1.pdf", "a0.pdf"]);

  falhaDeLeitura(sql, "medico/uploads/a1.pdf", new Date(agora));
  assert.deepEqual(naoLidos(sql, 3, agora + 60_000).map((a) => a.nome), ["a0.pdf"], "logo depois da falha não volta");
  assert.deepEqual(naoLidos(sql, 3, agora + 31 * 60_000).map((a) => a.nome), ["a1.pdf", "a0.pdf"], "volta depois de 30 min");

  falhaDeLeitura(sql, "medico/uploads/a1.pdf", new Date(agora + 31 * 60_000));
  assert.deepEqual(naoLidos(sql, 3, agora + 62 * 60_000).map((a) => a.nome), ["a0.pdf"], "segunda falha: espera 2 h");
  falhaDeLeitura(sql, "medico/uploads/a1.pdf", new Date(agora + 4 * 3_600_000));
  assert.deepEqual(naoLidos(sql, 3, agora + 48 * 3_600_000).map((a) => a.nome), ["a0.pdf"], "3 falhas: não volta mais");
});

test("PDF com texto é lido pelo toMarkdown, sem chamar o Gemini", async () => {
  const { sql, db } = sqlEmMemoria();
  preparar(sql);
  comArquivos(sql, 1);
  const corpo = "Página 1. ".repeat(60);
  const env = {
    BUCKET: { get: async () => ({ arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer }) },
    AI: { toMarkdown: async () => ({ format: "markdown", data: `# a0.pdf\n\n${corpo}` }) },
    GEMINI_API_KEY: { get: async () => { throw new Error("não devia chamar o Gemini"); } },
  } as unknown as Env;
  await lerArquivo(sql, env, { key: "medico/uploads/a0.pdf", nome: "a0.pdf", tipo: "application/pdf", tamanho: 4 });
  const t = db.prepare("SELECT texto FROM arquivos WHERE key = 'medico/uploads/a0.pdf'").get().texto as string;
  assert.match(t, /Página 1\./);
});

test("PDF sem texto (só imagem) ou conversão com erro: toMarkdown devolve null", async () => {
  const pouco = { AI: { toMarkdown: async () => ({ format: "markdown", data: "# scan.pdf\n\n" }) } } as unknown as Env;
  assert.equal(await textoDoPdf(pouco, "scan.pdf", new Uint8Array([1])), null);
  const erro = { AI: { toMarkdown: async () => ({ format: "error", error: "falhou" }) } } as unknown as Env;
  assert.equal(await textoDoPdf(erro, "x.pdf", new Uint8Array([1])), null);
});
