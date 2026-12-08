import assert from "node:assert/strict";
import { test } from "node:test";

import { MESA_SCRIPT } from "../src/mesa.ts";

/** Uma função do script da mesa (fecha com "\n  }", o recuo das funções de MESA_SCRIPT). */
function trecho(nome: string): string {
  const m = new RegExp(`function ${nome}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`).exec(MESA_SCRIPT);
  assert.ok(m, `${nome} existe no script da mesa`);
  return m[0];
}

/**
 * barraSala, consultaNoAmbiance, confirmarTroca e abrirConsulta rodadas fora do navegador, com o iframe, a barra e
 * abrirSala falsos. `onde` é o endereço em que o iframe do Ambiance está; `flutuante` o da janela flutuante (se houver).
 */
function montar(o: { onde: string | null; flutuante?: string | null; ladoTeleOculto?: boolean }) {
  const barra = { innerHTML: "", classes: new Set<string>(), classList: null as unknown, querySelector: () => null };
  barra.classList = { toggle: (c: string, v: boolean) => (v ? barra.classes.add(c) : barra.classes.delete(c)) };
  const feito: string[] = [];
  const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const corpo = [
    "var salaAberta = { id: 'atual', paciente: 'Ana' };",
    "var flutuando = o.flutuante !== undefined && o.flutuante !== null ? {} : null, urlFlutuante = o.flutuante || null;",
    "var painelAtual = null;",
    "var ladoTele = { hidden: !!o.ladoTeleOculto };",
    "function $(id) { return id === 'tele-acoes' ? barra : null; }",
    "function ondeEsta() { return o.onde; }",
    "function urlAmbiance(h) { return h ? '/area/ambiance/consulta/' + encodeURIComponent(h.id) : '/area/ambiance'; }",
    "function horarioDe(id) { return { id: id, paciente: 'P ' + id }; }",
    "function mesa() { return true; }",
    "function fechar() {}",
    "function trocarLado(q) { feito.push('lado:' + q); ladoTele.hidden = q !== 'tele'; }",
    "function abrirSala(h) { feito.push('abrir:' + h.id); }",
    "function fecharSala() { feito.push('fechar'); }",
    trecho("barraSala").replace(/^/, "var pendente = null;\n"),
    trecho("consultaNoAmbiance"),
    trecho("confirmarTroca"),
    trecho("abrirConsulta"),
    "return { abrirConsulta: abrirConsulta, confirmarTroca: confirmarTroca, barraSala: barraSala, sim: function () { var a = pendente; barraSala(false); if (a) a(); } };",
  ].join("\n");
  const f = new Function("o", "barra", "feito", "esc", "window", corpo)(o, barra, feito, esc, {}) as {
    abrirConsulta(id: string): void;
    confirmarTroca(acao: () => void, sim: string): void;
    barraSala(p: unknown): void;
    sim(): void;
  };
  return { ...f, barra, feito };
}

test("o clique em Sim da barra roda a ação pendente; Fechar a tela pergunta antes (script)", () => {
  assert.match(MESA_SCRIPT, /if \(b\.dataset\.sair\) \{ confirmarTroca\(fecharSala, "Fechar a tela"\); return; \}/);
  assert.match(MESA_SCRIPT, /if \(b\.dataset\.sairSim\) \{ var acao = pendente; barraSala\(false\); if \(acao\) acao\(\); return; \}/);
  assert.doesNotMatch(MESA_SCRIPT, /Sair da consulta/);
  assert.match(MESA_SCRIPT, /data-sair="1">Fechar a tela<\/button>/);
});

test("consulta aberta no iframe: Abrir consulta de outro horário pergunta e só troca no Sim", () => {
  const t = montar({ onde: "/area/ambiance/consulta/atual" });
  t.abrirConsulta("outra");
  assert.deepEqual(t.feito, [], "nada trocou antes da resposta");
  assert.match(t.barra.innerHTML, /Há uma consulta aberta no Ambiance\. Trocar de consulta interrompe a gravação neste navegador; a consulta continua aberta\./);
  assert.match(t.barra.innerHTML, /data-sair-sim="1">Trocar de consulta<\/button>/);
  assert.match(t.barra.innerHTML, /data-sair-nao="1">Ficar<\/button>/);
  assert.ok(t.barra.classes.has("pergunta"));
  t.sim();
  assert.deepEqual(t.feito, ["abrir:outra"]);
  assert.ok(!t.barra.classes.has("pergunta"));
});

test("Ficar desfaz a pergunta e nada é trocado", () => {
  const t = montar({ onde: "/area/ambiance/consulta/atual" });
  t.abrirConsulta("outra");
  t.barraSala(false); // Ficar
  t.sim(); // um Sim atrasado não roda a ação descartada
  assert.deepEqual(t.feito, []);
  assert.match(t.barra.innerHTML, /Fechar a tela/);
});

test("mesma consulta que já está no iframe: abre sem perguntar", () => {
  const t = montar({ onde: "/area/ambiance/consulta/atual" });
  t.abrirConsulta("atual");
  assert.deepEqual(t.feito, ["abrir:atual"]);
});

test("iframe na lista do Ambiance (sem consulta): troca sem perguntar", () => {
  for (const onde of ["/area/ambiance", null]) {
    const t = montar({ onde });
    t.abrirConsulta("outra");
    assert.deepEqual(t.feito, ["abrir:outra"], String(onde));
  }
});

test("consulta na janela flutuante também pergunta; com a aba Agenda na frente, mostra a aba Ambiance para perguntar", () => {
  const t = montar({ onde: null, flutuante: "/area/ambiance/consulta/atual", ladoTeleOculto: true });
  t.abrirConsulta("outra");
  assert.deepEqual(t.feito, ["lado:tele"]);
  assert.match(t.barra.innerHTML, /Trocar de consulta interrompe a gravação/);
  t.sim();
  assert.deepEqual(t.feito, ["lado:tele", "abrir:outra"]);
});

test("Fechar a tela com consulta aberta pergunta; sem consulta fecha direto", () => {
  const t = montar({ onde: "/area/ambiance/consulta/atual" });
  let fechou = 0;
  t.confirmarTroca(() => fechou++, "Fechar a tela");
  assert.equal(fechou, 0);
  assert.match(t.barra.innerHTML, /Fechar a tela interrompe a gravação neste navegador; a consulta continua aberta\./);
  t.sim();
  assert.equal(fechou, 1);
  const l = montar({ onde: "/area/ambiance" });
  l.confirmarTroca(() => fechou++, "Fechar a tela");
  assert.equal(fechou, 2);
});
