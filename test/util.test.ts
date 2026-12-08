import assert from "node:assert/strict";
import { test } from "node:test";

import { caber, chaveLimpa, lerMensagemUI, paraSlug } from "../src/util.ts";

test("slug como o do wtm/wsk", () => {
  assert.equal(paraSlug("Laura Mendes Cardoso"), "laura-mendes-cardoso");
  assert.equal(paraSlug("João  Ávila"), "joao-avila");
});

test("chave do bucket sem .., sem barra inicial", () => {
  assert.equal(chaveLimpa("/patients/a/b.md"), "patients/a/b.md");
  assert.equal(chaveLimpa("patients/../x"), null);
  assert.equal(chaveLimpa("patients//x"), null);
  assert.equal(chaveLimpa(""), null);
});

test("resposta de ferramenta grande é cortada", () => {
  const r = caber({ t: "x".repeat(100) }, 50);
  assert.equal(r.cortado, true);
  assert.deepEqual(caber([1, 2]), { resultado: [1, 2] });
});

test("mensagem do PatientAgent: texto, ferramentas e o que espera confirmação", () => {
  const r = lerMensagemUI({
    id: "1",
    role: "assistant",
    parts: [
      { type: "text", text: "Vou remarcar." },
      { type: "tool-transcricao", state: "output-available" },
      { type: "tool-agenda_alterar", state: "approval-requested", input: { acao: "remarcar" } },
    ],
  });
  assert.equal(r.texto, "Vou remarcar.");
  assert.deepEqual(r.ferramentas, ["transcricao", "agenda_alterar"]);
  assert.deepEqual(r.aguardandoConfirmacao, [{ ferramenta: "agenda_alterar", entrada: { acao: "remarcar" } }]);
});
