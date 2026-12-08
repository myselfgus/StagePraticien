import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { MESA_SCRIPT } from "../src/mesa.ts";
import { SALA_SCRIPT } from "../src/sala.ts";

/** A função botaoFecharSala do script da página, rodada fora do navegador. */
function botaoFecharSala(): (h: unknown) => string {
  const m = /function botaoFecharSala\(h, classe\) \{[\s\S]*?\n  \}/.exec(SALA_SCRIPT);
  assert.ok(m, "botaoFecharSala existe no script da sala");
  const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Function("esc", "I", `${m[0]}; return botaoFecharSala;`)(esc, { fechar: "<svg></svg>" }) as (h: unknown) => string;
}

test("X Fechar sala: aparece com a sala do paciente aberta; some com a sala fechada ou sem sala", () => {
  const f = botaoFecharSala();
  const html = f({ id: "a1", salaFechada: false, linkSala: "https://tele.x/sala/ana" });
  assert.match(html, /class="fechar-sala"/);
  assert.match(html, /data-fechar-sala="a1"/);
  assert.match(html, /aria-label="Fechar a sala \(não foi usada\)"/);
  assert.equal(f({ id: "a1", salaFechada: true, linkSala: null }), "");
  assert.equal(f({ id: "a1", salaFechada: false, linkSala: null }), "");
  assert.equal(f(null), "");
});

test("X Fechar sala nos cartões Agora, como no main: lado direito e painéis Agenda/Ambiance do celular", () => {
  assert.match(MESA_SCRIPT, /function cartaoAgora\(ta\) \{[\s\S]*?Abrir consulta<\/span><\/button>' \+ botaoFecharSala\(ta\) \+ "<\/div>";/);
  const app = readFileSync(new URL("../src/app.ts", import.meta.url), "utf8");
  const agenda = /function renderAgenda[\s\S]*?class="cal agora"[^\n]*/.exec(app)?.[0] ?? "";
  assert.match(agenda, /Abrir consulta<\/button>' \+ botaoFecharSala\(ta\) \+ "<\/section>"/);
  const tele = /function renderTele\(\) \{[\s\S]*?<\/section>";/.exec(app)?.[0] ?? "";
  assert.match(tele, /Abrir consulta<\/button>' \+ botaoFecharSala\(ta\) \+ "<\/section>"/);
  // O clique continua tratado no script da sala (primeiro toque pergunta, segundo fecha) e Reabrir a sala segue no cartão.
  assert.match(SALA_SCRIPT, /\[data-fechar-sala\], \[data-reabrir-sala\]/);
  assert.match(MESA_SCRIPT, /data-reabrir-sala=/);
});

test("iframe do Ambiance (aba e janela flutuante) com a lista de permissões do Ambiance", () => {
  const app = readFileSync(new URL("../src/app.ts", import.meta.url), "utf8");
  assert.match(app, /<iframe class="tele-quadro" id="tele-quadro" title="Ambiance" src="about:blank" allow="\$\{AMBIANCE_ALLOW\}"><\/iframe>/);
  assert.match(MESA_SCRIPT, /f\.setAttribute\("allow", teleQuadro\.getAttribute\("allow"\) \|\| ""\);/);
});
