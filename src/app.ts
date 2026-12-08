/**
 * Página do médico (doctor.exemplo.com/area): a mesma interface da página do paciente — conversa ocupando
 * a tela inteira, com barra de comandos (Agenda em calendário, Pagamentos, Conversas) e a aba Ambiance (consultas) —
 * com a agenda e os pagamentos de todos os pacientes.
 * Mesmo design system do site: tokens de html.ts (cores, fontes, raios, sombras).
 * No computador (≥ 1080 px) a página tem três áreas: coluna do paciente, conversa e o dia (src/mesa.ts).
 */

import { ICONES, ICONES_CSS } from "./icones";
import { botaoIcones, ICONES_TROCA_CABECA, ICONES_TROCA_CSS, ICONES_TROCA_JS } from "./icones-troca";
import { TOKENS } from "./html";
import { SETTLER_HTML_ATTRS, SETTLER_LINK, settlerScript } from "./settler";
import { MAPA } from "./settler-mapa";
import { MOVIMENTO_CSS, MOVIMENTO_SCRIPT } from "./movimento";
import { MESA_CSS, MESA_SCRIPT } from "./mesa";
import { COR_CABECA, JANELAS_CSS, JANELAS_SCRIPT } from "./janelas";
import { FICHA_CSS, FICHA_SCRIPT } from "./ficha";
import { SALA_CSS, SALA_SCRIPT } from "./sala";
import { AMBIANCE_ALLOW } from "./ambiancerotas";
import { FORM_CSS, MARCAR_CSS, MARCAR_SCRIPT } from "./marcar";
import { INICIO_CSS, INICIO_SCRIPT } from "./inicio-tela";
import { AGENTES_CSS, AGENTES_SCRIPT } from "./agentes";
import type { Horario, Painel } from "./agenda";
import type { ConversaInfo, Mensagem } from "./conversa";

export interface Estado {
  horarios: Horario[];
  painel: Painel;
  conversas: ConversaInfo[];
  conversaId: string | null;
  mensagens: Mensagem[];
  tz: string;
  /** agenda.exemplo.com (marcar, remarcar, cancelar). */
  agenda: string;
}

const CSS = `
/* Cabeçalho igual ao da teleconsulta: ícone da página num círculo, nome e uma linha embaixo. */
:root:root .quem { display: flex; align-items: center; gap: 10px; min-width: 0; }
:root:root .quem-ic { flex: none; width: auto; height: auto; border: 0; border-radius: 0; background: none; box-shadow: none; display: inline-flex; align-items: center; justify-content: center; color: var(--foreground); }
:root:root .quem-ic svg { width: 8.4px; height: 24.2px; stroke-width: 1.25; }
@media (max-width: 767px) { :root:root .quem-ic svg { width: 7.9px; height: 22.2px; } }
:root:root .quem-txt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.3rem; min-width: 0; line-height: 1; }
/* Nome no topo: a marca do site (Lexend Marca), "Dr." em 150 e cinza, o nome em 200, −0,065em, uma linha só. */
:root:root .quem-txt .nome { font-family: "Lexend Marca", "Lexend", ui-sans-serif, system-ui, sans-serif; font-weight: 200; font-size: 18px; letter-spacing: -0.065em; line-height: 1; white-space: nowrap; overflow: hidden; color: #0a0a0a; -webkit-font-smoothing: antialiased; }
:root:root .quem-txt .nome > span:first-child { font-weight: 150; color: #52525b; }
@media (min-width: 768px) { :root:root .quem-txt .nome { font-size: 20px; } }
:root:root .quem-txt .eyebrow { margin: 0; font-family: "Lexend", ui-sans-serif, system-ui, sans-serif; font-weight: 500; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

html, body { height: 100%; }
[hidden] { display: none !important; }
h1 { font-family: var(--font-serif); font-weight: 700; font-size: clamp(2.5rem, 1.6rem + 3.4vw, 3.6875rem); letter-spacing: -0.04em; line-height: 1.05; text-wrap: balance; }
/* --alt-vv: altura visível do window.visualViewport (teclado aberto no iPhone), gravada pelo script; sem ele, 100dvh. */
body.app { min-height: 0; height: var(--alt-vv, 100dvh); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; }
svg { width: 1.25rem; height: 1.25rem; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; flex: none; }
button { font: inherit; color: inherit; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* Topo: o nome da pessoa no lugar da marca (mesma topbar do site). */
.app-top {
  padding-top: env(safe-area-inset-top);
  background: oklch(0.99 0 0 / 0.8);
  -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
  border-bottom: 1px solid oklch(0.88 0 0 / 0.6);
  z-index: 20;
}
.app-top-inner { max-width: 48rem; margin-inline: auto; padding: 0 var(--gutter); height: 4rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.quem { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.quem .eyebrow { margin: 0; font-size: 0.625rem; }
@media (min-width: 768px) { .app-top-inner { height: 4.5rem; } }
.topo-acoes { display: flex; align-items: center; gap: 0.5rem; flex: none; }
.btn-linha {
  display: inline-flex; align-items: center; gap: 0.5rem; min-height: 2.5rem; padding: 0 1rem;
  border: 1px solid var(--border); border-radius: 999px; background: var(--card);
  font-family: var(--font-emphasis); font-size: 0.875rem; cursor: pointer; text-decoration: none;
  transition: border-color 0.15s, background-color 0.15s;
}
.btn-linha.so-icone { width: 2.5rem; padding: 0; justify-content: center; }
.link-sair { cursor: pointer; }
@media (max-width: 639px) { .btn-linha .rotulo { display: none; } .btn-linha.com-rotulo { width: 2.5rem; padding: 0; justify-content: center; } }

/* Conversa */
.chat { overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scroll-behavior: smooth; }
.chat-inner { grid-template-columns: minmax(0, 1fr); max-width: 48rem; margin-inline: auto; padding: clamp(1.5rem, 5vw, 3rem) var(--gutter) 1.5rem; display: grid; gap: 1rem; align-content: start; min-height: 100%; }
.boas-vindas { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(1.25rem, 3vw, 1.75rem); padding-top: clamp(0.5rem, 4vh, 3rem); }
.boas-vindas h1 { margin: 0; }
.boas-vindas p.lead { margin: -0.5rem 0 0; color: var(--muted-foreground); }
.cartoes { display: grid; gap: 0.75rem; grid-template-columns: minmax(0, 1fr); grid-auto-rows: 1fr; }
.cartao {
  display: grid; gap: 0.375rem; align-content: start; text-align: left; cursor: pointer;
  padding: 1.125rem 1.25rem;
}
.cartoes .cartao, .painel-corpo .cal { border-radius: var(--radius-xl); }
.cal.agora { display: grid; gap: 0.75rem; }
.cal.agora .t { margin: 0; font: 500 1.0625rem/1.3 var(--font-emphasis); }
.cartao .eyebrow { margin: 0; display: flex; align-items: center; gap: 0.5rem; }
.cartao .eyebrow svg { width: 1rem; height: 1rem; }
.cartao strong { font: 500 1.0625rem/1.3 var(--font-emphasis); }
.cartao span.s { font-size: var(--text-meta); color: var(--ink-muted-on-light); }
.sugestoes { display: flex; flex-wrap: wrap; gap: 0.5rem; }
:root:root .sugestoes .sug.sug { white-space: normal !important; height: auto !important; min-height: 2.25rem; max-width: 100%; text-align: left; justify-content: flex-start; line-height: 1.35; padding-block: 0.5rem; }
.sug { white-space: normal; max-width: 100%; overflow-wrap: anywhere; border: 1px solid var(--border); border-radius: 999px; background: transparent; padding: 0.5rem 0.875rem; font-family: var(--font-emphasis); font-size: 0.875rem; cursor: pointer; text-align: left; }

.msg-linha { display: grid; gap: 0.375rem; }
.bolha { max-width: min(85%, 40rem); padding: 0.75rem 1rem; border-radius: var(--radius-md); font-size: 0.9375rem; line-height: 1.6; overflow-wrap: anywhere; }
.medico .bolha { justify-self: end; white-space: pre-wrap; }
.agente .bolha { justify-self: start; max-width: min(92%, 44rem); padding-inline: 0; }
.agente .bolha p { margin: 0 0 0.625rem; } .agente .bolha p:last-child { margin-bottom: 0; }
.agente .bolha ul, .agente .bolha ol { margin: 0 0 0.625rem; padding-left: 1.25rem; }
.agente .bolha a { text-underline-offset: 3px; }
.agente .bolha strong { font-weight: 600; }
.agente .bolha h3, .agente .bolha h4 { margin: 0.875rem 0 0.375rem; font: 500 var(--text-subtitle)/1.3 var(--font-emphasis); }
.agente .bolha h3:first-child, .agente .bolha h4:first-child { margin-top: 0; }
.agente .bolha code { font-family: var(--font-mono); font-size: 0.8125rem; background: oklch(0.15 0 0 / 0.05); padding: 0.0625rem 0.3125rem; border-radius: 0.375rem; }
.agente .bolha .tabela { overflow-x: auto; margin: 0 0 0.625rem; }
.agente .bolha table { border-collapse: collapse; font-size: 0.875rem; min-width: 100%; }
.agente .bolha th, .agente .bolha td { border-bottom: 1px solid var(--border); padding: 0.375rem 0.625rem 0.375rem 0; text-align: left; vertical-align: top; }
.agente .bolha th { font-family: var(--font-emphasis); font-weight: 700; font-size: 0.8125rem; }
.bolha .arq { display: flex; align-items: center; gap: 0.375rem; font-family: var(--font-mono); font-size: 0.75rem; opacity: 0.8; margin-bottom: 0.25rem; }
.bolha .arq svg { width: 0.875rem; height: 0.875rem; }
.escrevendo { color: var(--muted-foreground); }
.escrevendo::after { content: "…"; animation: pisca 1.2s steps(4) infinite; display: inline-block; width: 1em; overflow: hidden; vertical-align: bottom; }
@keyframes pisca { from { width: 0; } to { width: 1em; } }
.fontes { justify-self: start; display: flex; flex-wrap: wrap; gap: 0.375rem 0.75rem; font-family: var(--font-mono); font-size: 0.6875rem; color: var(--muted-foreground); padding-left: 0.25rem; }
.fontes a { color: inherit; }

/* Base: escrever + barra de comandos */
.dock { border-top: 1px solid oklch(0.88 0 0 / 0.6); background: oklch(0.99 0 0 / 0.92); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); padding-bottom: env(safe-area-inset-bottom); z-index: 20; }
.dock-inner { grid-template-columns: minmax(0, 1fr); max-width: 48rem; margin-inline: auto; padding: 0.75rem var(--gutter) 0.5rem; display: grid; gap: 0.625rem; }
.escrever { margin: 0; display: grid; gap: 0.5rem; }
.caixa { min-width: 0; display: flex; align-items: flex-end; gap: 0.375rem; border: 1px solid var(--input); border-radius: var(--radius-2xl); background: var(--card); padding: 0.375rem; box-shadow: 0 1px 2px rgba(26, 26, 26, 0.04); transition: border-color 0.15s, box-shadow 0.15s; }
.caixa:focus-within { border-color: var(--ring); box-shadow: 0 0 0 3px oklch(0.15 0 0 / 0.1); }
.caixa textarea { flex: 1; min-width: 0; border: 0; outline: none; resize: none; background: transparent; color: inherit; font: inherit; font-size: 1rem; font-weight: 400; line-height: 1.5; padding: 0.5rem 0.25rem; max-height: 10.5rem; }
.caixa textarea::placeholder { color: var(--muted-foreground); opacity: 0.8; }
.icone { width: 2.5rem; height: 2.5rem; flex: none; border-radius: 999px; border: 0; background: transparent; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; color: var(--muted-foreground); }
.icone.enviar { background: var(--foreground); color: var(--background); }
.icone.enviar:disabled { opacity: 0.35; cursor: default; }
.anexo-chip { display: flex; align-items: center; gap: 0.5rem; justify-self: start; max-width: 100%; border: 1px solid var(--border); border-radius: 999px; padding: 0.25rem 0.375rem 0.25rem 0.875rem; font-family: var(--font-mono); font-size: 0.75rem; }
.anexo-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.anexo-chip .icone { width: 1.75rem; height: 1.75rem; }
.anexo-chip .icone svg { width: 1rem; height: 1rem; }
/* Menu do botão + da caixa: a paleta (src/inicio-tela.ts), mais estreita. */
#anexar-menu { width: min(16rem, calc(100vw - 2rem)); }

.cmds { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.25rem; }
.cmd { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.25rem; min-height: 3.25rem; border: 0; border-radius: var(--radius-md); background: transparent; cursor: pointer; font-family: var(--font-emphasis); font-size: 0.75rem; color: var(--muted-foreground); position: relative; }
.cmd.vivo { color: var(--foreground); }
.cmd.vivo::after { content: ""; position: absolute; top: 0.5rem; right: calc(50% - 1.25rem); width: 0.5rem; height: 0.5rem; border-radius: 999px; background: currentColor; animation: pulso 1.6s ease-in-out infinite; }
@keyframes pulso { 50% { opacity: 0.25; } }
/* Celular: barra de baixo e campo de mensagem mais baixos; ícone e nome na mesma linha. */
@media (max-width: 767px) {
  :root:root .dock-inner { padding: 0.5rem var(--gutter) 0.25rem; gap: 0.25rem; }
  :root:root .caixa.caixa { padding: 0.25rem; align-items: center; }
  :root:root .caixa .icone { width: 2.25rem; height: 2.25rem; }
  :root:root .caixa .icone svg { width: 1.125rem; height: 1.125rem; }
  /* iOS: campo de digitação menor que 16 px faz o Safari dar zoom ao focar. */
  :root:root .caixa textarea { padding: 0.375rem 0.25rem; line-height: 1.4; font-size: 16px; }
  #busca { font-size: 16px; }
  :root:root .cmd { flex-direction: row; min-height: 2.5rem; gap: 0.5rem; font-size: 0.8125rem; }
  :root:root .cmd svg { width: 1.125rem; height: 1.125rem; }
  :root:root .cmd.vivo::after { position: static; order: -1; width: 0.4375rem; height: 0.4375rem; }
}
@media (min-width: 768px) {
  .cmds { display: flex; justify-content: center; gap: 0.5rem; }
  .cmd { flex-direction: row; min-height: 2.5rem; padding: 0 1rem; border: 1px solid var(--border); border-radius: 999px; font-size: 0.875rem; gap: 0.5rem; }
  .cmd svg { width: 1.125rem; height: 1.125rem; }
  .cmd.vivo { border-color: var(--foreground); }
  .cmd.vivo::after { position: static; order: -1; }
  .dock-inner { padding-bottom: 0.875rem; }
}

/* Painéis: folha de baixo no celular, gaveta lateral no computador. */
.veu { position: fixed; inset: 0; background: rgb(255 255 255 / 0.55); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); z-index: 40; opacity: 0; transition: opacity 0.2s; }
.veu.aberto { opacity: 1; }
.painel {
  position: fixed; z-index: 50; background: var(--surface-overlay); display: grid; grid-template-rows: auto minmax(0, 1fr);
  left: 0; right: 0; bottom: 0; max-height: 88dvh; border-radius: var(--radius-2xl) var(--radius-2xl) 0 0;
  box-shadow: var(--shadow-overlay); transform: translateY(100%); transition: transform 0.25s ease;
  padding-bottom: env(safe-area-inset-bottom);
}
.painel.aberto { transform: none; }
@media (min-width: 1024px) {
  .painel { left: auto; top: 0; width: 28rem; max-height: none; border-radius: 0; transform: translateX(100%); box-shadow: var(--shadow-overlay); }
}
.painel-topo { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.25rem var(--gutter) 0.75rem; }
.painel-topo h2 { margin: 0; font: 500 var(--text-title)/1.2 var(--font-emphasis); }
.painel-corpo { overflow-y: auto; padding: 0.25rem var(--gutter) 1.5rem; display: grid; gap: 1.25rem; align-content: start; }
.painel-corpo h3 { margin: 0; }
.nota { margin: 0; font-size: 0.875rem; color: var(--muted-foreground); }
.nota a { color: var(--foreground); text-underline-offset: 3px; }

/* Calendário */
.cal { border: 1px solid var(--border); border-radius: var(--radius-2xl); background: var(--card); box-shadow: var(--shadow-card); padding: 1rem; }
.cal-topo { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem; }
.cal-topo strong { font: 500 var(--text-subtitle)/1.2 var(--font-emphasis); }
.cal-grade { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.125rem; text-align: center; }
.cal-grade .sem { font-size: var(--text-meta); color: var(--ink-muted-on-light); padding: 0.375rem 0; }
.dia { position: relative; aspect-ratio: 1; max-height: 3rem; width: 100%; border: 0; border-radius: 999px; background: transparent; cursor: pointer; font-family: var(--font-emphasis); font-size: 0.9375rem; display: grid; place-items: center; }
.dia.fora { color: var(--muted-foreground); opacity: 0.4; }
.dia.hoje { box-shadow: inset 0 0 0 1px var(--foreground); }
.dia.marcado::after { content: ""; position: absolute; bottom: 14%; left: 50%; width: 0.3125rem; height: 0.3125rem; margin-left: -0.15625rem; border-radius: 999px; background: currentColor; }
.dia.marcado.pendente::after { background: transparent; box-shadow: inset 0 0 0 1px currentColor; }
.legenda { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; margin-top: 0.75rem; font-size: 0.75rem; color: var(--muted-foreground); }
.legenda i { display: inline-block; width: 0.375rem; height: 0.375rem; border-radius: 999px; background: var(--foreground); margin-right: 0.375rem; vertical-align: middle; }
.legenda i.p { background: transparent; box-shadow: inset 0 0 0 1px var(--foreground); }

.lista { list-style: none; margin: 0; padding: 0; display: grid; }
.lista li { display: grid; gap: 0.25rem; padding: 0.875rem 0; border-top: 1px solid var(--border); }
.lista li:first-child { border-top: 0; padding-top: 0; }
.lista .t { font-family: var(--font-emphasis); font-weight: 400; }
.lista .s { font-size: 0.875rem; color: var(--muted-foreground); }
.lista .p { font: 500 var(--text-subtitle)/1.3 var(--font-emphasis); }
.total { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; align-items: baseline; }
.total strong { font: 500 var(--text-title)/1.2 var(--font-emphasis); }
.total span { font-size: 0.875rem; color: var(--muted-foreground); }
.lista .a { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.375rem; align-items: center; }
.btn-sm { display: inline-flex; align-items: center; justify-content: center; min-height: 2.25rem; padding: 0 1rem; border-radius: 999px; font-family: var(--font-emphasis); font-size: 0.875rem; font-weight: 700; text-decoration: none; border: 1px solid var(--foreground); background: var(--foreground); color: var(--background); cursor: pointer; }
.btn-sm.claro { background: transparent; color: var(--foreground); border-color: var(--border); }
.conv-item { width: 100%; text-align: left; border: 0; background: transparent; cursor: pointer; padding: 0; display: grid; gap: 0.125rem; }
.conv-item:hover .t { text-decoration: underline; text-underline-offset: 3px; }
.conv-item.atual .t { font-weight: 700; }
.gerada { justify-self: start; display: block; max-width: min(24rem, 85%); }
.gerada img { display: block; width: 100%; height: auto; border-radius: var(--radius-md); border: 1px solid var(--border); background: var(--card); }
.medico .acoes-msg { justify-self: end; padding-left: 0; }
.msg-linha.medico .acoes-msg { opacity: 0.75; }
.editando { display: flex; align-items: center; gap: 0.5rem; justify-self: start; max-width: 100%; border: 1px solid var(--foreground); border-radius: 999px; padding: 0.25rem 0.375rem 0.25rem 0.875rem; font-family: var(--font-emphasis); font-size: 0.8125rem; }
.editando .icone { width: 1.75rem; height: 1.75rem; }
.editando .icone svg { width: 1rem; height: 1rem; }
.conv-linha { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; align-items: center; }
.conv-linha .confirma { display: flex; gap: 0.375rem; align-items: center; font-size: 0.8125rem; color: var(--muted-foreground); }
.acoes-msg { display: flex; gap: 0.25rem; padding-left: 0.125rem; }
.acao { display: inline-flex; align-items: center; gap: 0.375rem; min-height: 2rem; padding: 0 0.625rem; border: 0; border-radius: 999px; background: transparent; cursor: pointer; font-family: var(--font-emphasis); font-size: 0.75rem; color: var(--muted-foreground); }
.acao svg { width: 1rem; height: 1rem; }
.acao:disabled { opacity: 0.6; cursor: default; }
.bolha audio { display: block; width: min(16rem, 62vw); height: 2.25rem; margin: 0.125rem 0; }
.bolha img.previa { display: block; max-width: min(15rem, 60vw); max-height: 15rem; border-radius: 0.5rem; margin-bottom: 0.375rem; }
.bolha a.arq-link { color: inherit; }
.icone.gravando { background: var(--foreground); color: var(--background); }
.gravacao { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.625rem; padding: 0.5rem 0.25rem; font-family: var(--font-mono); font-size: 0.875rem; }
.gravacao::before { content: ""; width: 0.5rem; height: 0.5rem; border-radius: 999px; background: var(--foreground); animation: pulso 1.2s ease-in-out infinite; }
.gravacao button { margin-left: auto; font-family: var(--font-emphasis); font-size: 0.8125rem; color: var(--muted-foreground); background: none; border: 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .painel, .veu { transition: none; } .cmd.vivo::after, .escrevendo::after, .gravacao::before { animation: none; } .chat { scroll-behavior: auto; } }
`;

/** JSON seguro dentro de <script>. */
function dados(e: Estado): string {
  return JSON.stringify(e).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

const SCRIPT = String.raw`
(function () {
  var E = JSON.parse(document.getElementById("estado").textContent);
  var I = JSON.parse(document.getElementById("icones").textContent);
  var $ = function (id) { return document.getElementById(id); };
  var log = $("log"), chat = $("chat"), form = $("escrever"), texto = $("texto"), arquivo = $("arquivo");
  var chip = $("anexo-chip"), chipNome = $("anexo-nome"), enviar = $("enviar");
  var veu = $("veu"), painel = $("painel"), painelTitulo = $("painel-titulo"), painelCorpo = $("painel-corpo");
  var conversaId = E.conversaId, ocupado = false, painelAtual = null, ultimoFoco = null;
  var anexoBucket = null; /* anexo escolhido no wai-bucket: { key, nome, tamanho } — só a chave vai ao servidor */
  var tz = E.tz;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(iso, o) { try { return new Intl.DateTimeFormat("pt-BR", Object.assign({ timeZone: tz }, o)).format(new Date(iso)); } catch (e) { return iso; } }
  function quando(iso) { return fmt(iso, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
  function hora(iso) { return fmt(iso, { hour: "2-digit", minute: "2-digit" }); }
  function diaChave(iso) { return fmt(iso, { year: "numeric", month: "2-digit", day: "2-digit" }).split("/").reverse().join("-"); }
  function reais(c) { return (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }

  /* Markdown simples e seguro: parágrafos, listas, negrito, links. */
  function inline(s) {
    s = esc(s);
    s = s.replace(/\`([^\`]+)\`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\[([^\]]+)\]\((\/area\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    return s;
  }
  function celulas(l) { return l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); }); }
  function md(t) {
    var linhas = String(t || "").replace(/\r/g, "").split("\n"), out = "", lista = null, par = [], tab = null;
    function fechaPar() { if (par.length) { out += "<p>" + par.map(inline).join("<br>") + "</p>"; par = []; } }
    function fechaLista() { if (lista) { out += "</" + lista + ">"; lista = null; } }
    function fechaTab() {
      if (!tab) return;
      var cab = tab[0], corpo = tab.slice(1).filter(function (r) { return !/^\s*:?-{2,}/.test(r[0] || ""); });
      out += '<div class="tabela"><table><thead><tr>' + cab.map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        corpo.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + inline(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
      tab = null;
    }
    linhas.forEach(function (l) {
      var m;
      if (/^\s*\|.*\|\s*$/.test(l)) { fechaPar(); fechaLista(); (tab = tab || []).push(celulas(l)); return; }
      fechaTab();
      if ((m = /^\s*(#{1,6})\s+(.*)$/.exec(l))) { fechaPar(); fechaLista(); out += (m[1].length <= 2 ? "<h3>" : "<h4>") + inline(m[2]) + (m[1].length <= 2 ? "</h3>" : "</h4>"); }
      else if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) { fechaPar(); if (lista !== "ul") { fechaLista(); out += "<ul>"; lista = "ul"; } out += "<li>" + inline(m[1]) + "</li>"; }
      else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { fechaPar(); if (lista !== "ol") { fechaLista(); out += "<ol>"; lista = "ol"; } out += "<li>" + inline(m[1]) + "</li>"; }
      else if (!l.trim()) { fechaPar(); fechaLista(); }
      else { fechaLista(); par.push(l); }
    });
    fechaTab(); fechaPar(); fechaLista();
    return out;
  }

  function fim() { chat.scrollTop = chat.scrollHeight; }

  /* arq = {key, nome, tipo} (salvo) ou {nome, tipo, url} (acabou de ser enviado, ainda local). */
  function blocoArquivo(arq) {
    var url = arq.url || ("/area/arquivo?k=" + encodeURIComponent(arq.key));
    var tipo = arq.tipo || "";
    var voz = /^mensagem-de-voz/.test(arq.nome || "");
    var w = document.createElement("div");
    if (/^audio\//.test(tipo)) {
      if (!voz) { var n = document.createElement("span"); n.className = "arq"; n.innerHTML = I.anexo; n.appendChild(document.createTextNode(arq.nome)); w.appendChild(n); }
      else { var v = document.createElement("span"); v.className = "arq"; v.innerHTML = I.mic; v.appendChild(document.createTextNode("Mensagem de voz")); w.appendChild(v); }
      var au = document.createElement("audio"); au.controls = true; au.preload = "none"; au.src = url; w.appendChild(au);
    } else if (/^image\/(png|jpeg|webp|gif)$/.test(tipo)) {
      var im = document.createElement("img"); im.className = "previa"; im.alt = arq.nome; im.loading = "lazy"; im.src = url; w.appendChild(im);
    } else {
      var a = document.createElement("a"); a.className = "arq arq-link"; a.href = url; a.target = "_blank"; a.rel = "noopener"; a.innerHTML = I.anexo; a.appendChild(document.createTextNode(arq.nome)); w.appendChild(a);
    }
    return w;
  }
  function botaoAcao(icone, rotulo, chave, valor) {
    var b = document.createElement("button"); b.type = "button"; b.className = "acao"; b.dataset[chave] = String(valor);
    b.innerHTML = icone + "<span>" + rotulo + "</span>"; return b;
  }
  /* Ações da mensagem de quem escreve: copiar e editar (editar refaz a conversa a partir dali). */
  function acoesEu(linha, id) {
    if (!id || linha.querySelector(".acoes-msg")) return;
    linha.dataset.id = String(id);
    var w = document.createElement("div"); w.className = "acoes-msg";
    if (linha._texto) { w.appendChild(botaoAcao(I.copiar, "Copiar", "copiar", 1)); w.appendChild(botaoAcao(I.editar, "Editar", "editar", id)); }
    if (w.children.length) linha.appendChild(w);
  }
  function bolhaMedico(t, arq, id) {
    var d = document.createElement("div"); d.className = "msg-linha medico"; d._texto = t || "";
    var b = document.createElement("div"); b.className = "bolha";
    if (arq) b.appendChild(blocoArquivo(arq));
    if (t) b.appendChild(document.createTextNode(t));
    d.appendChild(b); log.appendChild(d); acoesEu(d, id); return d;
  }
  function imagemGerada(key) {
    var a = document.createElement("a"); a.className = "gerada"; a.href = "/area/imagem?k=" + encodeURIComponent(key); a.target = "_blank"; a.rel = "noopener";
    var im = document.createElement("img"); im.alt = "Imagem gerada"; im.loading = "lazy"; im.src = a.href; a.appendChild(im);
    return a;
  }
  function bolhaAgente(t, fontes, id, imagens) {
    var d = document.createElement("div"); d.className = "msg-linha agente"; d._texto = t || "";
    var b = document.createElement("div"); b.className = "bolha"; b.innerHTML = md(t);
    d.appendChild(b);
    (imagens || []).forEach(function (k) { d.appendChild(imagemGerada(k)); });
    if (fontes && fontes.length) d.appendChild(blocoFontes(fontes));
    if (id) d.appendChild(acoesAgente(id));
    log.appendChild(d); return d;
  }

  /* ── Ouvir a resposta (TTS do WMM) ── */
  var tocando = null;
  function acoesAgente(id) {
    var w = document.createElement("div"); w.className = "acoes-msg";
    var b = document.createElement("button"); b.type = "button"; b.className = "acao"; b.dataset.ouvir = String(id); b.setAttribute("aria-pressed", "false");
    b.innerHTML = I.ouvir + "<span>Ouvir</span>";
    w.appendChild(b);
    w.appendChild(botaoAcao(I.copiar, "Copiar", "copiar", 1));
    w.appendChild(botaoAcao(I.refazer, "Refazer", "refazer", id));
    return w;
  }
  /* Refazer só vale para a última resposta da conversa. */
  function atualizarRefazer() {
    var bs = log.querySelectorAll("[data-refazer]"), ultima = log.lastElementChild;
    for (var i = 0; i < bs.length; i++) bs[i].hidden = ocupado || bs[i].closest(".msg-linha") !== ultima;
    var es = log.querySelectorAll("[data-editar]");
    for (var k = 0; k < es.length; k++) es[k].disabled = ocupado;
  }
  function copiar(botao) {
    var linha = botao.closest(".msg-linha"), t = (linha && linha._texto) || "";
    var feito = function () { var s = botao.querySelector("span"); s.textContent = "Copiado"; setTimeout(function () { s.textContent = "Copiar"; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(feito, function () {});
    else { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); feito(); } catch (e) {} ta.remove(); }
  }
  function pararFala() {
    if (!tocando) return;
    tocando.audio.pause(); tocando.botao.setAttribute("aria-pressed", "false"); tocando.botao.innerHTML = I.ouvir + "<span>Ouvir</span>"; tocando = null;
  }
  function ouvir(botao) {
    if (tocando && tocando.botao === botao) { pararFala(); return; }
    pararFala();
    var audio = new Audio("/area/falar/" + botao.dataset.ouvir);
    tocando = { audio: audio, botao: botao };
    botao.disabled = true; botao.innerHTML = I.ouvir + "<span>Preparando…</span>";
    audio.addEventListener("playing", function () { botao.disabled = false; botao.setAttribute("aria-pressed", "true"); botao.innerHTML = I.parar + "<span>Parar</span>"; });
    audio.addEventListener("ended", function () { if (tocando && tocando.audio === audio) pararFala(); });
    audio.addEventListener("error", function () { botao.disabled = false; if (tocando && tocando.audio === audio) tocando = null; botao.setAttribute("aria-pressed", "false"); botao.innerHTML = I.ouvir + "<span>Não deu para ouvir agora</span>"; });
    audio.play().catch(function () {});
  }
  function blocoFontes(fontes) {
    var f = document.createElement("div"); f.className = "fontes";
    f.innerHTML = "<span>Fontes:</span>" + fontes.slice(0, 6).map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.titulo) + "</a>"; }).join("");
    return f;
  }

  /* ── Resumo clicável (conversa nova) ── */
  function teleAgora() {
    var t = Date.now();
    return E.horarios.filter(function (h) {
      return h.situacao !== "cancelada" &&
        new Date(h.inicio).getTime() - 30 * 60000 <= t && new Date(h.fim).getTime() >= t;
    })[0] || null;
  }
  function futuros() { var t = Date.now(); return E.horarios.filter(function (h) { return h.situacao !== "cancelada" && new Date(h.fim).getTime() >= t; }); }
  function pendentes() { return E.horarios.filter(function (h) { return h.pagamento === "pendente" && h.situacao !== "cancelada"; }); }
  function hoje() { var k = diaChave(new Date().toISOString()); return futuros().filter(function (h) { return diaChave(h.inicio) === k; }); }

  function boasVindas() {
    var prox = futuros()[0], ta = teleAgora(), pend = pendentes(), hj = hoje();
    var c = "";
    if (ta) c += '<button class="cartao vivo com-sinal sinal-vm" type="button" data-consulta="' + esc(ta.id) + '"><i class="sinal-esf anda" aria-hidden="true"></i>' + rotuloAgora() + "<strong>" + esc(ta.paciente) + '</strong><span class="s">' + esc(hora(ta.inicio) + " · " + ta.tipo) + '</span><span class="s">Abrir consulta</span></button>';
    else c += '<div class="cartao com-sinal sinal-acento"><i class="sinal-esf" aria-hidden="true"></i><span class="eyebrow">' + I.agenda + "Próximo horário</span>" +
      (prox ? "<strong>" + esc(quando(prox.inicio)) + '</strong><span class="s">' + esc(prox.paciente + " · " + prox.tipo + " · " + prox.modalidade) + "</span>" + (hj.length ? '<span class="s">Hoje: ' + hj.length + (hj.length > 1 ? " horários" : " horário") + "</span>" : "")
            : "<strong>Nenhum horário marcado</strong>") +
      '<span class="cartao-acoes">' + (prox ? '<button class="btn-sm claro" type="button" data-consulta="' + esc(prox.id) + '">Abrir consulta</button>' : "") +
      '<button class="btn-sm claro" type="button" data-abrir="agenda"' + (prox ? ' data-dia="' + diaChave(prox.inicio) + '"' : "") + ">Ver agenda</button></span></div>";
    c += '<button class="cartao com-sinal ' + (pend.length ? "sinal-am" : "sinal-vd") + '" type="button" data-abrir="pagamentos"><i class="sinal-esf" aria-hidden="true"></i><span class="eyebrow">' + I.pagamentos + "Pagamentos" + (pend.length ? '<i class="ponto sinal-am" aria-hidden="true"></i>' : "") + "</span>" +
      (pend.length ? "<strong>" + esc(reais(pend.reduce(function (a, h) { return a + h.valor; }, 0))) + '</strong><span class="s">' + pend.length + (pend.length > 1 ? " pendentes" : " pendente") + '</span><span class="s">recebido no mês: ' + esc(reais(E.painel.recebidoMes)) + "</span>"
                   : '<strong>Nada pendente</strong><span class="s">Recebido no mês: ' + esc(reais(E.painel.recebidoMes)) + "</span>") + "</button>";
    var sug = sugBV() || ["Quem eu atendo hoje?", "Quais pagamentos estão pendentes?", "O que tenho do próximo paciente?", "Que conversas os pacientes tiveram na página deles esta semana?", "Ler um arquivo"];
    return '<section class="boas-vindas" id="boas-vindas"><h1>Olá, Gustavo.</h1><p class="lead">' + leadBV() + '</p>' +
      '<div class="cartoes">' + c + '</div><div class="sugestoes">' + sug.map(function (s) { return '<button class="sug" type="button">' + esc(s) + "</button>"; }).join("") + "</div></section>";
  }

  function mostrarConversa(msgs) {
    log.innerHTML = "";
    if (!msgs.length) { log.innerHTML = boasVindas(); return; }
    msgs.forEach(function (m) {
      if (m.papel === "medico") bolhaMedico(m.texto, m.arquivo, m.id);
      else bolhaAgente(m.texto, m.fontes, m.id, m.imagens);
    });
    atualizarRefazer();
    requestAnimationFrame(fim);
  }

  function marcarUrl() {
    var u = new URL(location.href);
    if (conversaId) u.searchParams.set("c", conversaId); else u.searchParams.delete("c");
    history.replaceState(null, "", u.pathname + u.search);
  }

  /* ── Horário de agora em destaque ── */
  function atualizarTele() {
    var b = $("cmd-agenda"), ta = teleAgora();
    b.classList.toggle("vivo", !!ta);
    b.setAttribute("aria-label", ta ? "Agenda: consulta agora com " + ta.paciente : "Agenda");
    var np = pendentes().length;
    b.classList.toggle("pend", !ta && np > 0);
    if (!ta && np) b.setAttribute("aria-label", "Agenda: " + np + (np > 1 ? " pagamentos pendentes" : " pagamento pendente"));
    mesaHoje();
  }

  /* ── Painéis ── */
  function abrir(tipo, opt) {
    painelAtual = tipo; ultimoFoco = document.activeElement;
    if (painel.classList.contains("largo")) painel.classList.remove("largo");
    document.querySelectorAll(".cmd").forEach(function (c) { c.setAttribute("aria-expanded", String(c.dataset.abrir === tipo)); });
    painelTitulo.textContent = { agenda: "Agenda", tele: "Ambiance", pagamentos: "Pagamentos", conversas: "Conversas" }[tipo];
    painelCorpo.innerHTML = "";
    if (tipo === "agenda") renderAgenda(opt && opt.dia);
    if (tipo === "tele") renderTele();
    if (tipo === "pagamentos") renderPagamentos();
    if (tipo === "conversas") renderConversas();
    veu.hidden = false; painel.hidden = false;
    requestAnimationFrame(function () { veu.classList.add("aberto"); painel.classList.add("aberto"); $("painel-fechar").focus(); });
  }
  function fechar() {
    if (!painelAtual) return;
    painelAtual = null;
    document.querySelectorAll(".cmd").forEach(function (c) { c.setAttribute("aria-expanded", "false"); });
    veu.classList.remove("aberto"); painel.classList.remove("aberto");
    setTimeout(function () { if (!painelAtual) { veu.hidden = true; painel.hidden = true; } }, 260);
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }

  function perguntarSobre(b) {
    fechar();
    if (mesa()) { abrirPaciente(b.dataset.perguntar, b.dataset.nome); texto.focus(); return; }
    texto.value = "Sobre " + b.dataset.nome + " (pasta " + b.dataset.perguntar + "): ";
    ajustar(); texto.focus();
  }


  var mesVisto = null, diaSel = null;
  function renderAgenda(diaInicial) {
    var porDia = {};
    E.horarios.forEach(function (h) { if (h.situacao === "cancelada") return; var k = diaChave(h.inicio); (porDia[k] = porDia[k] || []).push(h); });
    var hojeK = diaChave(new Date().toISOString());
    var prox = futuros()[0];
    diaSel = diaInicial || diaSel || (prox ? diaChave(prox.inicio) : hojeK);
    if (!mesVisto || diaInicial) mesVisto = diaSel.slice(0, 7);
    function desenhar() {
      var p = mesVisto.split("-"), ano = +p[0], mes = +p[1] - 1;
      var primeiro = new Date(Date.UTC(ano, mes, 1, 12)), inicioSem = primeiro.getUTCDay();
      var nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(primeiro);
      nomeMes = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1);
      var g = ["D", "S", "T", "Q", "Q", "S", "S"].map(function (s) { return '<span class="sem" aria-hidden="true">' + s + "</span>"; }).join("");
      for (var i = 0; i < 42; i++) {
        var d = new Date(Date.UTC(ano, mes, 1 - inicioSem + i, 12));
        var k = d.toISOString().slice(0, 10), hs = porDia[k] || [];
        var cls = "dia" + (d.getUTCMonth() !== mes ? " fora" : "") + (k === hojeK ? " hoje" : "") + (hs.length ? " marcado" : "") +
          (hs.some(function (h) { return h.pagamento === "pendente"; }) ? " pendente" : emDia(hs) ? " pago" : "") + (k === diaSel ? " sel" : "");
        var rot = fmt(d.toISOString(), { day: "numeric", month: "long", timeZone: "UTC" }) + (hs.length ? ", " + hs.length + (hs.length > 1 ? " horários" : " horário") : "");
        g += '<button type="button" class="' + cls + '" data-dia="' + k + '" aria-label="' + esc(rot) + '"' + (k === diaSel ? ' aria-pressed="true"' : "") + ">" + d.getUTCDate() + "</button>";
        if (i === 34 && new Date(Date.UTC(ano, mes, 1 - inicioSem + 35, 12)).getUTCMonth() !== mes) break;
      }
      var lista = porDia[diaSel] || [];
      var tituloDia = fmt(diaSel + "T12:00:00Z", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
      var proximos = futuros().slice(0, 6), ta = teleAgora();
      painelCorpo.innerHTML =
        (ta ? '<section class="cal agora">' + rotuloAgora() + '<p class="t">' + esc(ta.paciente) + '</p><p class="nota">' + esc(quando(ta.inicio) + " · " + ta.tipo) + (ta.pagamento === "pendente" ? " · pagamento pendente" : "") + '</p><button class="btn-sm" type="button" data-consulta="' + esc(ta.id) + '">Abrir consulta</button>' + botaoFecharSala(ta) + "</section>" : "") +
        '<div class="cal"><div class="cal-topo"><button class="icone" type="button" data-mes="-1" aria-label="Mês anterior">' + I.ant + "</button><strong>" + esc(nomeMes) +
        '</strong><button class="icone" type="button" data-mes="1" aria-label="Próximo mês">' + I.prox + '</button></div><div class="cal-grade">' + g +
        '</div><div class="legenda"><span><i></i>horário</span><span><i class="p"></i>pagamento pendente</span><span><i class="v"></i>pago</span></div></div>' +
        '<section><h3>' + esc(tituloDia) + "</h3>" + (lista.length ? '<ul class="lista" style="margin-top:0.75rem">' + lista.map(itemHorario).join("") + "</ul>" : '<p class="nota" style="margin-top:0.5rem">Nenhum horário neste dia.</p>') + '<button class="btn-sm" type="button" data-marcar="' + diaSel + '" style="margin-top:0.75rem">Marcar horário</button></section>' + blocoPagamentos() +
        (proximos.length ? '<section><h3>Próximos</h3><ul class="lista" style="margin-top:0.75rem">' + proximos.map(function (h) { return itemHorario(h, true); }).join("") + "</ul></section>" : "") +
        '<p class="nota">Marcar, remarcar e cancelar: <a href="' + esc(E.agenda) + '" target="_blank" rel="noopener" data-agenda-completa="1">' + esc(E.agenda.replace(/^https:\/\//, "")) + "</a>.</p>";
    }
    desenhar();
    painelCorpo.onclick = function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.perguntar) { perguntarSobre(b); return; }
      if (b.dataset.abrir) { abrir(b.dataset.abrir); return; }
      if (b.dataset.mes) { var p = mesVisto.split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1 + +b.dataset.mes, 1)); mesVisto = d.toISOString().slice(0, 7); desenhar(); }
      else if (b.dataset.dia) { diaSel = b.dataset.dia; if (diaSel.slice(0, 7) !== mesVisto) mesVisto = diaSel.slice(0, 7); desenhar(); var n = painelCorpo.querySelector('[data-dia="' + diaSel + '"]'); if (n) n.focus(); }
    };
  }

  function renderTele() {
    var ta = teleAgora(), prox = futuros().filter(function (h) { return !ta || h.id !== ta.id; });
    var h = "";
    if (ta) h += '<section class="cal" style="display:grid;gap:0.75rem">' + rotuloAgora() + '<p style="margin:0;font-family:var(--font-serif);font-size:1.25rem">' + esc(ta.paciente) + '</p><p class="nota">' + esc(quando(ta.inicio)) + " · " + esc(ta.tipo) + (ta.pagamento === "pendente" ? " · pagamento pendente" : "") + "</p>" +
      '<button class="btn-sm" type="button" data-consulta="' + esc(ta.id) + '" style="min-height:3rem">Abrir consulta</button>' + botaoFecharSala(ta) + "</section>";
    h += "<section><h3>Próximas consultas</h3>" + (prox.length ? '<ul class="lista" style="margin-top:0.75rem">' + prox.slice(0, 20).map(function (x) { return itemHorario(x, true); }).join("") + "</ul>" : '<p class="nota" style="margin-top:0.5rem">Nenhuma consulta marcada.</p>') + "</section>";
    painelCorpo.innerHTML = h;
    painelCorpo.onclick = function (ev) { var b = ev.target.closest("button"); if (b && b.dataset.perguntar) perguntarSobre(b); };
  }

  function renderPagamentos() {
    var cobrados = E.horarios.filter(function (h) { return h.pagamento !== "sem cobrança" && h.situacao !== "cancelada"; });
    var pend = cobrados.filter(function (h) { return h.pagamento === "pendente"; });
    var pagos = cobrados.filter(function (h) { return h.pagamento === "pago"; }).sort(function (a, b) { return String(b.pagoEm || b.inicio).localeCompare(String(a.pagoEm || a.inicio)); });
    var outros = cobrados.filter(function (h) { return h.pagamento === "isento" || h.pagamento === "estornado"; }).reverse();
    function soma(x) { return x.reduce(function (a, h) { return a + h.valor; }, 0); }
    function item(h) { return itemPagamento(h); }
    painelCorpo.innerHTML =
      '<section class="cal" style="display:grid;gap:0.75rem"><div class="total"><strong>' + esc(reais(E.painel.recebidoMes)) + "</strong><span>recebido no mês</span></div>" +
      '<div class="total"><strong>' + esc(reais(soma(pend))) + "</strong><span>" + pend.length + (pend.length === 1 ? " pendente" : " pendentes") + "</span></div></section>" +
      "<section><h3>Pendentes</h3>" + (pend.length ? '<ul class="lista" style="margin-top:0.75rem">' + pend.map(item).join("") + "</ul>" : '<p class="nota" style="margin-top:0.5rem">Nenhum pagamento pendente.</p>') + "</section>" +
      (pagos.length ? '<section><h3>Recebidos</h3><ul class="lista" style="margin-top:0.75rem">' + pagos.map(item).join("") + "</ul></section>" : "") +
      (outros.length ? '<section><h3>Isentos e estornados</h3><ul class="lista" style="margin-top:0.75rem">' + outros.map(item).join("") + "</ul></section>" : "");
    painelCorpo.onclick = null;
  }

  function renderConversas() {
    painelCorpo.innerHTML = '<p class="nota">Carregando…</p>';
    fetch("/area/conversas", { headers: { Accept: "application/json" } }).then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.json(); }).then(function (j) {
      if (!j || painelAtual !== "conversas") return;
      E.conversas = j.conversas;
      var itens = j.conversas.filter(function (c) { return c.mensagens > 0; });
      painelCorpo.innerHTML = secaoAgentes() + '<div class="a" style="display:flex;gap:0.5rem;flex-wrap:wrap"><button class="btn-sm" type="button" data-nova="1">Nova conversa</button></div>' +
        (itens.length ? '<ul class="lista">' + itens.map(function (c) {
          return '<li><div class="conv-linha"><button type="button" class="conv-item' + (c.id === conversaId ? " atual" : "") + '" data-conversa="' + esc(c.id) + '"><span class="t">' + esc(c.titulo) + '</span><span class="s">' + esc(fmt(c.atualizada, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })) + '</span></button><button type="button" class="icone" data-apagar="' + esc(c.id) + '" aria-label="Apagar a conversa ' + esc(c.titulo) + '">' + I.lixo + "</button></div></li>";
        }).join("") + "</ul>" : '<p class="nota">Nenhuma conversa ainda.</p>');
      agAposConversas();
    });
    painelCorpo.onclick = function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.memoria) { mostrarMemoria(); return; }
      if (b.dataset.apagar) {
        var cx = document.createElement("span"); cx.className = "confirma";
        cx.innerHTML = 'Apagar? <button type="button" class="btn-sm" data-apagar-sim="' + esc(b.dataset.apagar) + '">Sim</button><button type="button" class="btn-sm claro" data-apagar-nao="1">Não</button>';
        b.replaceWith(cx); cx.querySelector("button").focus(); return;
      }
      if (b.dataset.apagarNao) { renderConversas(); return; }
      if (b.dataset.apagarSim) {
        var idA = b.dataset.apagarSim;
        fetch("/area/conversas/" + encodeURIComponent(idA) + "/apagar", { method: "POST" }).then(function () {
          if (idA === conversaId) { conversaId = null; marcarUrl(); mostrarConversa([]); }
          if (painelAtual === "conversas") renderConversas();
        });
        return;
      }
      if (b.dataset.nova) { novaConversa(); fechar(); }
      else if (b.dataset.conversa) { carregarConversa(b.dataset.conversa); fechar(); }
    };
  }

  function mostrarMemoria() {
    painelTitulo.textContent = "Memória";
    painelCorpo.innerHTML = '<p class="nota">Carregando…</p>';
    painelCorpo.onclick = null;
    fetch("/area/memoria", { headers: { Accept: "application/json" } }).then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.json(); }).then(function (j) {
      if (!j) return;
      painelCorpo.innerHTML = '<p class="nota">O que o DoctorAgent guardou das conversas desta página (Agent Memory). Toda conversa entra sozinha; para guardar algo de propósito, peça na conversa.</p><div class="agente"><div class="bolha" style="max-width:none">' + md(j.memoria || "") + "</div></div>";
    });
  }

  function carregarConversa(id) {
    if (ocupado) return;
    fetch("/area/conversas/" + encodeURIComponent(id), { headers: { Accept: "application/json" } }).then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.json(); }).then(function (j) {
      if (!j) return; conversaId = id; marcarUrl(); mostrarConversa(j.mensagens || []);
    });
  }
  function novaConversa() { if (ocupado) return; conversaId = null; marcarUrl(); mostrarConversa([]); texto.focus(); }

  var USANDO = { memoria_central: "Consultando a memória central", 
    pacientes: "Procurando o paciente", cadastro: "Lendo o cadastro", agenda: "Lendo a agenda",
    patient_agent: "Consultando o paciente", cliente_agent: "Lendo as conversas do paciente",
    transcricao: "Lendo as transcrições", documentacao: "Lendo a documentação", painel_linguistico: "Lendo o painel de linguagem",
    memoria_paciente: "Consultando as memórias", bucket: "Lendo os arquivos", gerar_imagem: "Gerando a imagem",
    wmm: "Gerando a mídia", minha_memoria: "Consultando a memória", pensando: "Pensando"
  };

  /* ── Enviar ── */
  function ajustar() { texto.style.height = "auto"; texto.style.height = Math.min(texto.scrollHeight, 168) + "px"; atualizarEnviar(); }
  function atualizarEnviar() {
    enviar.disabled = !ocupado && !texto.value.trim() && !(arquivo.files && arquivo.files[0]) && !anexoBucket;
    if (enviar._ocupado !== ocupado) {
      enviar._ocupado = ocupado; var dockF = document.querySelector(".dock"); if (dockF) dockF.classList.toggle("pensando", ocupado);
      enviar.innerHTML = ocupado ? I.parar : I.enviar;
      enviar.setAttribute("aria-label", ocupado ? "Parar a resposta" : "Enviar");
    }
    mic.disabled = ocupado;
  }
  function limparAnexo() { arquivo.value = ""; anexoBucket = null; chip.hidden = true; atualizarEnviar(); }
  function escolherAnexo(f) {
    if (f.size > 25 * 1024 * 1024) { bolhaAgente("O arquivo passa de 25 MB. Envie um arquivo menor."); fim(); return; }
    var dt = new DataTransfer(); dt.items.add(f); arquivo.files = dt.files;
    anexoBucket = null;
    chipNome.textContent = f.name; chip.hidden = false; atualizarEnviar();
  }
  /* Arquivo que já está no wai-bucket (janela Arquivos em modo de escolha): guarda só a chave, sem baixar o arquivo. */
  function escolherAnexoBucket(a) { anexoBucket = a; arquivo.value = ""; chipNome.textContent = a.nome; chip.hidden = false; atualizarEnviar(); }

  /* ── Parar, editar, refazer ── */
  var pedido = null, editando = null;
  function parar() {
    if (!ocupado) return;
    var fd = new FormData(); fd.append("conversa", conversaId || "");
    fetch("/area/parar", { method: "POST", body: fd }).catch(function () {});
    // Se o servidor não fechar a resposta em 4 s, a página corta a leitura.
    var p = pedido; setTimeout(function () { if (p && pedido === p) p.abort(); }, 4000);
  }
  function cancelarEdicao() { editando = null; $("editando").hidden = true; }
  function comecarEdicao(botao) {
    var linha = botao.closest(".msg-linha"); if (!linha || ocupado) return;
    editando = { id: Number(botao.dataset.editar), linha: linha };
    $("editando").hidden = false;
    texto.value = linha._texto || ""; ajustar(); texto.focus();
  }
  function refazer() {
    if (ocupado || !conversaId) return;
    var ultima = log.lastElementChild;
    if (ultima && ultima.classList.contains("agente")) ultima.remove();
    mandar("", null, { refazer: true });
  }

  async function mandar(t, fVoz, opt) {
    opt = opt || {};
    var f = opt.refazer ? null : (fVoz || (arquivo.files && arquivo.files[0]));
    var bk = opt.refazer ? null : anexoBucket; /* anexo do wai-bucket: manda a chave no lugar do arquivo */
    t = (t == null ? texto.value : t).trim();
    if (ocupado || (!t && !f && !bk && !opt.refazer)) return;
    var ed = opt.refazer ? null : editando;
    ocupado = true; atualizarEnviar();
    var bv = $("boas-vindas"); if (bv) bv.remove();
    if (ed) { while (ed.linha.nextSibling) ed.linha.nextSibling.remove(); ed.linha.remove(); cancelarEdicao(); }
    pararFala();
    var minha = opt.refazer ? null : bolhaMedico(t, f ? { nome: f.name, tipo: f.type.split(";")[0], url: URL.createObjectURL(f) } : bk ? { nome: bk.nome, key: bk.key, tipo: "" } : null);
    var fd = new FormData(); fd.append("texto", t); if (conversaId) fd.append("conversa", conversaId);
    if (f) fd.append("arquivo", f); else if (bk) fd.append("bucketKey", bk.key);
    if (opt.refazer) fd.append("refazer", "1");
    if (ed) fd.append("editar", String(ed.id));
    if (pacienteAberto) { fd.append("paciente", pacienteAberto.slug); fd.append("pacienteNome", pacienteAberto.nome); }
    atualizarRefazer();
    texto.value = ""; ajustar(); if (!fVoz) limparAnexo();
    var linha = bolhaAgente(""), bolha = linha.querySelector(".bolha"), acumulado = "";
    bolha.innerHTML = '<span class="escrevendo">' + (fVoz ? "Ouvindo" : (f || bk) ? "Lendo o arquivo" : "Escrevendo") + "</span>";
    fim();
    try {
      pedido = new AbortController();
      var r = await fetch("/area/mensagem", { method: "POST", body: fd, signal: pedido.signal });
      if (r.status === 401) { location.href = "/"; return; }
      if (!r.ok || !r.body) { var j = await r.json().catch(function () { return {}; }); throw new Error(j.erro || "falha"); }
      var leitor = r.body.pipeThrough(new TextDecoderStream()).getReader(), buf = "", terminou = false, parouAqui = false;
      while (!terminou) {
        var x = await leitor.read(); if (x.value) buf += x.value;
        var k;
        while ((k = buf.indexOf("\n\n")) >= 0) {
          var bloco = buf.slice(0, k); buf = buf.slice(k + 2);
          var dado = bloco.split("\n").filter(function (l) { return l.indexOf("data:") === 0; }).map(function (l) { return l.slice(5).trim(); }).join("");
          if (!dado) continue;
          var ev = JSON.parse(dado);
          if (ev.conversaId) { conversaId = ev.conversaId; marcarUrl(); }
          if (ev.eu && minha) acoesEu(minha, ev.eu);
          if (ev.usando && !acumulado) bolha.innerHTML = '<span class="escrevendo">' + esc(USANDO[ev.usando] || "Consultando") + "</span>";
          if (ev.t) { acumulado += ev.t; bolha.innerHTML = md(acumulado); fim(); }
          if (ev.erro && !acumulado) { acumulado = ev.erro; bolha.innerHTML = md(acumulado); }
          if (ev.imagem) { linha.insertBefore(imagemGerada(ev.imagem), bolha.nextSibling); fim(); }
          if (ev.fontes) linha.appendChild(blocoFontes(ev.fontes));
          if (ev.fim && ev.fim.parado) parouAqui = true;
          if (ev.fim) {
            terminou = true;
            if (ev.fim.reserva) { var nota = document.createElement("div"); nota.className = "fontes"; nota.textContent = "Respondido pelo " + (ev.fim.modelo || "modelo de reserva") + ": o gemini-4-carbon não respondeu a tempo ou estava sem capacidade."; linha.appendChild(nota); }
            if (ev.fim.id) linha.appendChild(acoesAgente(ev.fim.id));
            fim();
          }
        }
        if (x.done) break;
      }
      if (!acumulado && !linha.querySelector(".gerada")) { if (parouAqui) linha.remove(); else bolha.innerHTML = md("Não consegui responder agora. Tente de novo em alguns minutos."); }
      leitor.cancel().catch(function () {});
    } catch (e) {
      if (e && e.name === "AbortError") { if (!acumulado) linha.remove(); }
      else bolha.innerHTML = md(acumulado || (e && e.message && e.message !== "falha" ? e.message : "Não consegui enviar. Confira a internet e tente de novo."));
    } finally {
      linha._texto = acumulado;
      pedido = null; ocupado = false; atualizarEnviar(); atualizarRefazer(); fim();
    }
  }

  /* ── Mensagem de voz: grava no navegador e manda o áudio (o modelo ouve direto, sem transcrever antes). ── */
  var mic = $("mic"), caixaTexto = texto, gravacao = $("gravacao"), gravTempo = $("grav-tempo");
  var rec = null, pedacos = [], inicioGrav = 0, relogio = null, cancelado = false;
  var MAX_GRAV = 5 * 60 * 1000;
  function tipoGravacao() {
    var op = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    for (var i = 0; i < op.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(op[i])) return op[i];
    return "";
  }
  function mostrarGravando(sim) {
    gravacao.hidden = !sim; caixaTexto.hidden = sim; $("anexar").hidden = sim;
    mic.classList.toggle("gravando", sim);
    mic.innerHTML = sim ? I.parar : I.mic;
    mic.setAttribute("aria-label", sim ? "Parar e enviar a mensagem de voz" : "Gravar mensagem de voz");
  }
  async function comecarGravacao() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { bolhaAgente("Este navegador não grava áudio. Você pode anexar um arquivo de áudio."); fim(); return; }
    var stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { bolhaAgente("Não consegui usar o microfone. Confira se o navegador tem permissão para o microfone."); fim(); return; }
    var tipo = tipoGravacao();
    rec = tipo ? new MediaRecorder(stream, { mimeType: tipo }) : new MediaRecorder(stream);
    pedacos = []; cancelado = false; inicioGrav = Date.now();
    rec.ondataavailable = function (e) { if (e.data && e.data.size) pedacos.push(e.data); };
    rec.onstop = function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      clearInterval(relogio); mostrarGravando(false);
      if (cancelado || !pedacos.length) return;
      var mime = (rec.mimeType || pedacos[0].type || "audio/webm").split(";")[0];
      var ext = /mp4/.test(mime) ? "m4a" : /ogg/.test(mime) ? "ogg" : "webm";
      var arq = new File(pedacos, "mensagem-de-voz-" + Date.now() + "." + ext, { type: mime });
      despacharVoz(texto.value, arq);
    };
    rec.start(1000);
    mostrarGravando(true);
    gravTempo.textContent = "0:00";
    relogio = setInterval(function () {
      var s = Math.floor((Date.now() - inicioGrav) / 1000);
      gravTempo.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      if (Date.now() - inicioGrav >= MAX_GRAV) rec.stop();
    }, 500);
  }
  mic.addEventListener("click", function () { if (rec && rec.state === "recording") rec.stop(); else comecarGravacao(); });
  $("grav-cancelar").addEventListener("click", function () { cancelado = true; if (rec && rec.state === "recording") rec.stop(); });

  form.addEventListener("submit", function (e) { e.preventDefault(); despacharEnvio(); });
  $("editando-cancelar").addEventListener("click", function () { cancelarEdicao(); texto.value = ""; ajustar(); });
  texto.addEventListener("input", ajustar);
  texto.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); if (modoPatient()) despacharEnvio(); else if (!ocupado) mandar(); }
  });
  /* Botão + da caixa: menu acima com o seletor de arquivo (do aparelho) e a escolha no wai-bucket (janela Arquivos). */
  var anexarMenu = $("anexar-menu");
  $("anexar").addEventListener("click", function () { anexarMenu.hidden = !anexarMenu.hidden; });
  anexarMenu.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    anexarMenu.hidden = true;
    if (b.dataset.anexo === "arquivo") arquivo.click();
    else abrirArquivos("", true);
  });
  document.addEventListener("click", function (e) { if (!anexarMenu.hidden && !e.target.closest("#anexar-menu, #anexar")) anexarMenu.hidden = true; });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !anexarMenu.hidden) anexarMenu.hidden = true; });
  arquivo.addEventListener("change", function () { if (arquivo.files[0]) escolherAnexo(arquivo.files[0]); });
  $("anexo-tirar").addEventListener("click", limparAnexo);
  chat.addEventListener("dragover", function (e) { e.preventDefault(); });
  chat.addEventListener("drop", function (e) { e.preventDefault(); var f = e.dataTransfer.files[0]; if (f) escolherAnexo(f); });

  /* Teclado aberto no iPhone: a altura visível do visualViewport vira --alt-vv (body.app usa) e a página não rola para
     cima, com o topo e a conversa na tela; ao focar a caixa, a conversa rola até o fim. Sem visualViewport, nada muda. */
  var vv = window.visualViewport;
  function aoMudarVv() { document.documentElement.style.setProperty("--alt-vv", vv.height + "px"); window.scrollTo(0, 0); }
  if (vv) { vv.addEventListener("resize", aoMudarVv); vv.addEventListener("scroll", aoMudarVv); aoMudarVv(); }
  texto.addEventListener("focus", fim);

  log.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.ouvir) { ouvir(b); return; }
    if (b.dataset.copiar) { copiar(b); return; }
    if (b.dataset.refazer) { refazer(); return; }
    if (b.dataset.editar) { comecarEdicao(b); return; }
    if (b.classList.contains("sug")) {
      if (/^ler um arquivo$/i.test(b.textContent)) { arquivo.click(); return; }
      mandar(b.textContent);
    } else if (b.dataset.abrir) abrir(b.dataset.abrir, { dia: b.dataset.dia });
  });
  document.querySelectorAll(".cmd").forEach(function (c) {
    c.addEventListener("click", function () {
      if (!c.dataset.abrir) return;
      if (painelAtual === c.dataset.abrir) fechar(); else abrir(c.dataset.abrir);
    });
  });
  $("nova").addEventListener("click", novaConversa);
  $("painel-fechar").addEventListener("click", fechar);
  veu.addEventListener("click", fechar);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") fechar(); });

  function recarregarDados() {
    fetch("/area/dados", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return; E.horarios = j.horarios; E.painel = j.painel; atualizarTele();
      if (!conversaId && $("boas-vindas")) mostrarConversa([]);
    }).catch(function () {});
  }
  setInterval(atualizarTele, 30000);
  setInterval(recarregarDados, 5 * 60000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) recarregarDados(); });

${MESA_SCRIPT}
${JANELAS_SCRIPT}
${FICHA_SCRIPT}
${SALA_SCRIPT}
${MARCAR_SCRIPT}
${INICIO_SCRIPT}
${AGENTES_SCRIPT}
  mostrarConversa(E.mensagens);
  atualizarTele(); atualizarEnviar();
  /* Nome do médico no topo (base 17px no celular, 19px no computador): sempre inteiro; se não couber, a fonte diminui. */
  (function () {
    var n = $("nome-topo"); if (!n) return;
    function cabe() { var r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().width <= n.getBoundingClientRect().width + 0.01; }
    function ajustar() { n.style.fontSize = ""; var t = parseFloat(getComputedStyle(n).fontSize) || 17; while (!cabe() && t > 12) { t -= 0.5; n.style.fontSize = t + "px"; } }
    ajustar();
    if (document.fonts) { if (document.fonts.ready) document.fonts.ready.then(ajustar); document.fonts.addEventListener && document.fonts.addEventListener("loadingdone", ajustar); }
    setTimeout(ajustar, 600); setTimeout(ajustar, 1800);
    var t; window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(ajustar, 100); });
  })();
})();
`;

export function appPage(e: Estado): Response {
  const cmd = (id: string, abrir: string, icone: string, rotulo: string) =>
    `<button class="cmd" type="button" id="${id}" data-abrir="${abrir}" aria-expanded="false" aria-controls="painel">${icone}<span>${rotulo}</span></button>`;
  const html = `<!doctype html>
<html lang="pt-BR" ${SETTLER_HTML_ATTRS} data-cor="esmeralda">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
<meta name="theme-color" content="#fcfcfc" />
<meta name="robots" content="noindex, nofollow" />
<title>Página do médico · Dr. Gustavo Mendes e Silva</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
${ICONES_TROCA_CABECA}
<style>${TOKENS}${ICONES_CSS}${ICONES_TROCA_CSS}${CSS}${MOVIMENTO_CSS}${MESA_CSS}${JANELAS_CSS}${FORM_CSS}${FICHA_CSS}${SALA_CSS}${MARCAR_CSS}${INICIO_CSS}${AGENTES_CSS}</style>
${COR_CABECA}
${SETTLER_LINK}
</head>
<body class="app">
${settlerScript(MAPA)}
<header class="app-top">
  <div class="app-top-inner">
    <div class="quem"><span class="quem-ic">${ICONES.asclepio}</span><span class="quem-txt"><span class="nome" id="nome-topo"><span>Dr.</span> <span>Gustavo Mendes e Silva</span></span></span></div>
    <div class="topo-acoes">
      <button class="icone topo-ic so-mesa" type="button" id="topo-arquivos" aria-label="Arquivos" title="Arquivos">${ICONES.pasta}</button>
      <button class="icone topo-ic so-mesa" type="button" id="topo-conversas" aria-label="Conversas" title="Conversas" aria-controls="painel">${ICONES.conversas}</button>
      <button class="btn-linha com-rotulo" type="button" id="nova" aria-label="Nova conversa" title="Nova conversa">${ICONES.nova}<span class="rotulo">Nova conversa</span></button>
      ${botaoIcones(ICONES.config, "icone topo-ic")}
      <button class="perfil-btn so-mesa" type="button" id="topo-perfil" aria-label="Configurações" title="Configurações">GM</button>
    </div>
  </div>
</header>
<aside class="coluna" id="coluna" aria-label="Pacientes">
  <div class="col-tira">
    <button class="icone" type="button" data-expandir="1" aria-label="Abrir a coluna de pacientes">${ICONES.expandir}</button>
    <button class="icone" type="button" data-expandir="busca" aria-label="Buscar paciente">${ICONES.buscar}</button>
    <button class="ini" type="button" id="col-ini" data-expandir="1" hidden></button>
  </div>
  <div class="col-cheia">
    <div class="col-topo"><span class="eyebrow">Pacientes</span><span class="acoes-col"><button class="link-mini" type="button" id="col-novo">Novo contato</button><button class="icone" type="button" id="col-recolher" aria-label="Recolher a coluna">${ICONES.recolher}</button></span></div>
    <label class="busca"><span class="sr">Buscar paciente</span>${ICONES.buscar}<input id="busca" type="search" placeholder="Buscar paciente" autocomplete="off" spellcheck="false" /></label>
    <div class="col-corpo" id="col-corpo"></div>
  </div>
</aside>
<main class="chat" id="chat">
  <div class="agente-barra" id="agente-barra" hidden>
    <span class="quem-ag">${ICONES.pessoas}<span>PatientAgent · <strong id="agente-nome"></strong></span></span>
    <label class="agente-modelo"><span class="sr">Modelo do PatientAgent</span><select id="agente-modelo" data-agente-modelo></select></label>
    <span class="acoes">
      <button class="btn-sm claro" type="button" id="agente-limpar">Limpar</button>
      <button class="btn-sm claro" type="button" id="agente-janela">Janela</button>
      <button class="btn-sm claro" type="button" id="agente-voltar">Voltar ao DoctorAgent</button>
    </span>
  </div>
  <div class="chat-inner" id="log" aria-live="polite"></div>
</main>
<footer class="dock">
  <div class="dock-inner">
    <form class="escrever" id="escrever">
      <div class="editando" id="editando" hidden>${ICONES.editar}<span>Editando a mensagem</span><button class="icone" type="button" id="editando-cancelar" aria-label="Cancelar a edição">${ICONES.fechar}</button></div>
      <div class="anexo-chip" id="anexo-chip" hidden>${ICONES.anexo}<span id="anexo-nome"></span><button class="icone" type="button" id="anexo-tirar" aria-label="Tirar o arquivo">${ICONES.fechar}</button></div>
      <div class="sobre" id="sobre" hidden><span>Sobre <strong id="sobre-nome"></strong></span><button class="icone" type="button" id="sobre-tirar" aria-label="Parar de falar deste paciente">${ICONES.fechar}</button></div>
      <div class="paleta" id="paleta" role="listbox" aria-label="Ferramentas do agente" hidden></div>
      <div class="paleta" id="anexar-menu" role="menu" aria-label="Anexar arquivo" hidden>
        <button type="button" role="menuitem" data-anexo="arquivo"><span class="n">Do celular ou computador</span></button>
        <button type="button" role="menuitem" data-anexo="bucket"><span class="n">Do wai-bucket</span></button>
      </div>
      <div class="caixa">
        <button class="icone" type="button" id="anexar" aria-label="Anexar arquivo" aria-haspopup="menu" aria-controls="anexar-menu">${ICONES.mais}</button>
        <input class="sr" type="file" id="arquivo" name="arquivo" tabindex="-1" />
        <label class="sr" for="texto">Mensagem</label>
        <textarea id="texto" rows="1" maxlength="20000" placeholder="Escreva sua mensagem" enterkeyhint="send"></textarea>
        <div class="gravacao" id="gravacao" hidden role="status"><span>Gravando</span><span id="grav-tempo">0:00</span><button type="button" id="grav-cancelar">Cancelar</button></div>
        <button class="icone" type="button" id="mic" aria-label="Gravar mensagem de voz">${ICONES.mic}</button>
        <button class="icone enviar" type="submit" id="enviar" aria-label="Enviar" disabled>${ICONES.enviar}</button>
      </div>
    </form>
    <nav class="cmds" aria-label="Comandos">
      ${cmd("cmd-agenda", "agenda", ICONES.agenda, "Agenda")}
      <button class="cmd" type="button" id="cmd-arquivos" data-janela="arquivos" aria-haspopup="dialog">${ICONES.pasta}<span>Arquivos</span></button>
      ${cmd("cmd-conversas", "conversas", ICONES.conversas, "Conversas")}
      <button class="cmd" type="button" id="cmd-perfil" data-janela="perfil" aria-haspopup="dialog">${ICONES.config}<span>Configurações</span></button>
    </nav>
  </div>
</footer>
<aside class="lado-dia" id="hoje" aria-label="Agenda e Ambiance">
  <div class="lado-abas" role="tablist" aria-label="Agenda e Ambiance">
    <button class="lado-aba" type="button" role="tab" id="aba-agenda" data-lado="agenda" aria-selected="true" aria-controls="lado-agenda">${ICONES.agenda}<span>Agenda</span></button>
    <button class="lado-aba" type="button" role="tab" id="aba-tele" data-lado="tele" aria-selected="false" aria-controls="lado-tele">${ICONES.ambiance}<span>Ambiance</span><i class="vivo-ponto" id="tele-ponto" hidden></i></button>
  </div>
  <div class="lado-corpo" id="lado-agenda" role="tabpanel" aria-labelledby="aba-agenda"></div>
  <div class="lado-corpo lado-tele com-sala" id="lado-tele" role="tabpanel" aria-labelledby="aba-tele" hidden>
    <div class="tele-sala" id="tele-sala">
      <div class="tele-barra"><span class="t"><strong class="nome" id="tele-nome"></strong><span class="leg" id="tele-hora"></span></span><span class="acoes" id="tele-acoes"></span></div>
      <iframe class="tele-quadro" id="tele-quadro" title="Ambiance" src="about:blank" allow="${AMBIANCE_ALLOW}"></iframe>
    </div>
  </div>
</aside>
<div class="veu" id="veu" hidden></div>
<div class="janela-veu" id="janela-veu" hidden></div>
<section class="janela" id="janela" role="dialog" aria-modal="true" aria-labelledby="janela-titulo" hidden>
  <div class="janela-topo"><h2 id="janela-titulo"></h2><button class="icone" type="button" id="janela-fechar" aria-label="Fechar">${ICONES.fechar}</button></div>
  <div class="janela-corpo" id="janela-corpo"></div>
</section>
<section class="painel" id="painel" role="dialog" aria-modal="true" aria-labelledby="painel-titulo" hidden>
  <div class="painel-topo"><h2 id="painel-titulo"></h2><button class="icone" type="button" id="painel-fechar" aria-label="Fechar">${ICONES.fechar}</button></div>
  <div class="painel-corpo" id="painel-corpo"></div>
</section>
<section class="flutua" id="flutua" role="dialog" aria-labelledby="flutua-titulo" hidden>
  <div class="flutua-topo" id="flutua-topo">
    <h2 id="flutua-titulo"></h2>
    <label class="agente-modelo"><span class="sr">Modelo do PatientAgent</span><select id="flutua-modelo" data-agente-modelo></select></label>
    <button class="icone" type="button" id="flutua-limpar" aria-label="Apagar a conversa">${ICONES.lixo}</button>
    <button class="icone" type="button" id="flutua-fechar" aria-label="Fechar">${ICONES.fechar}</button>
  </div>
  <div class="flutua-corpo" id="flutua-log" aria-live="polite"></div>
  <form class="flutua-pe" id="flutua-form">
    <button class="icone" type="button" id="flutua-anexar" aria-label="Anexar arquivo">${ICONES.mais}</button>
    <input class="sr" type="file" id="flutua-arquivo" tabindex="-1" />
    <label class="sr" for="flutua-texto">Mensagem</label>
    <textarea id="flutua-texto" rows="1" maxlength="20000" placeholder="Mensagem" enterkeyhint="send"></textarea>
    <button class="icone enviar" type="submit" id="flutua-enviar" aria-label="Enviar" disabled>${ICONES.enviar}</button>
  </form>
</section>
<script type="application/json" id="estado">${dados(e)}</script>
<script type="application/json" id="icones">${JSON.stringify(ICONES).replace(/</g, "\\u003c")}</script>
<script>${SCRIPT}</script>
${MOVIMENTO_SCRIPT}
${ICONES_TROCA_JS}
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "same-origin",
    },
  });
}
