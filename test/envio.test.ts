import assert from "node:assert/strict";
import { test } from "node:test";

import { assinarEnvio, tipoPeloNome, verificarEnvio } from "../src/envio.ts";

test("link de envio: assina, confere, recusa vencido e adulterado", async () => {
  const exp = Date.now() + 60_000;
  const t = await assinarEnvio("segredo", { slug: "ana-souza", tipo: "recibos", nome: "Recibo-1.pdf", exp });
  assert.deepEqual(await verificarEnvio("segredo", t), { slug: "ana-souza", tipo: "recibos", nome: "Recibo-1.pdf", exp });
  assert.equal(await verificarEnvio("outro", t), null);
  assert.equal(await verificarEnvio(undefined, t), null);
  assert.equal(await verificarEnvio("segredo", t, exp + 1), null);
  const [c, s] = t.split(".");
  assert.equal(await verificarEnvio("segredo", `${c}x.${s}`), null);
  await assert.rejects(assinarEnvio(undefined, { slug: "a", tipo: "outros", nome: "a.pdf", exp }));
});

test("tipo pelo nome", () => {
  assert.equal(tipoPeloNome("Recibo-IRPF-369.414.26.00123.pdf"), "recibos");
  assert.equal(tipoPeloNome("2026-11-23-atestado-311290999.pdf"), "atestados");
  assert.equal(tipoPeloNome("foto.png"), "outros");
});
