import assert from "node:assert/strict";
import { test } from "node:test";

import { acrescentarNaSecao, chavesDeContexto, nomeDocumento, relativoSeguro, SECAO } from "../src/pasta.ts";

test("arquivos de contexto na ordem do wsk: MEMORY, raiz, documentos, um transcript por sessão", () => {
  const b = "patients/ana/";
  const ks = chavesDeContexto("ana", [
    `${b}2026-05-04/transcript.txt`,
    `${b}2026-05-04/normalization-revisions/r1/transcript.txt`,
    `${b}2026-05-04/normalization-revisions/r2/transcript.txt`,
    `${b}2026-05-11/transcript-gemini.txt`,
    `${b}2026-05-11/status.json`,
    `${b}.agents/MEMORY.md`,
    `${b}documentos/2026-05-12-laudo.md`,
    `${b}2026-05-11/audio.m4a`,
    "patients/outra/x.md",
  ]);
  assert.deepEqual(ks.map((k) => k.slice(b.length)), [
    ".agents/MEMORY.md",
    "documentos/2026-05-12-laudo.md",
    "2026-05-04/normalization-revisions/r2/transcript.txt",
    "2026-05-11/transcript-gemini.txt",
  ]);
});

test("nota entra no fim da seção de registro sem mexer no resto", () => {
  const novo = acrescentarNaSecao("", "- a", "Ana");
  assert.match(novo, new RegExp(`^# Memória — Ana\\n\\n${SECAO}\\n\\n- a\\n$`));
  const doc = `# M\n\n${SECAO}\n\n- a\n\n## Outra\n\nx\n`;
  const r = acrescentarNaSecao(doc, "- b", "Ana");
  assert.ok(r.indexOf("- b") < r.indexOf("## Outra"));
  assert.ok(r.includes("## Outra\n\nx"));
});

test("chave de documento e caminho relativo seguro", () => {
  assert.equal(nomeDocumento("Relatório de Alta", "2026-11-13", "pdf"), "2026-11-13-relatorio-de-alta.pdf");
  assert.equal(nomeDocumento("—!", "2026-11-13", "md"), "2026-11-13-documento.md");
  assert.equal(relativoSeguro("../x"), null);
  assert.equal(relativoSeguro("/2026-05-04/a.txt"), "2026-05-04/a.txt");
});
