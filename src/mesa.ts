/**
 * Página do médico no computador (≥ 1080 px) e cor de sinalização.
 *
 * Computador: três áreas lado a lado, abaixo do topo.
 *   Esquerda — coluna do paciente (busca; hoje, próximos 7 dias e todos; ao abrir um paciente: Arquivos, Receitas e
 *              Recibos da pasta). A seta recolhe a coluna para uma faixa de ícones. O paciente aberto vai junto com
 *              cada mensagem (campo "paciente"): a conversa passa a falar dele.
 *   Meio     — a conversa, como no celular.
 *   Direita  — duas abas. Agenda: horário de agora (quando há), mês com pontos, a lista do dia com a linha de agora e
 *              pagamentos (recebido no mês, pendentes). Ambiance: o iframe do Ambiance no mesmo endereço (/area/ambiance,
 *              a lista dele; ou /area/ambiance/consulta/<id>, vindo do botão Abrir consulta de um cartão), ao lado da
 *              conversa, e o paciente da consulta abre na coluna.
 * As duas bordas internas (coluna e lado direito) se arrastam para mudar a largura; o Ambiance pode flutuar numa janela
 * pequena por cima de tudo (Chrome e Edge). No celular e no tablet, Abrir consulta abre o Ambiance em outra aba.
 * No celular e no tablet nada disso aparece: a página continua com a conversa e a barra de baixo.
 *
 * Cor de sinalização (igual nas duas larguras): âmbar falta algo, verde agora ou em dia, vermelho deu errado, lilás
 * novo. Esfumado de canto (o que pede atenção, no máximo um por tela), fio de luz (estado de itens em lista) e ponto
 * (barra de baixo, calendário).
 *
 * MESA_SCRIPT roda dentro do script da página (app.ts), com acesso às funções de lá.
 */

export const MESA_CSS = `
/* ── Cor de sinalização ── */
:root { --sinal-am: #F59E0B; --sinal-vd: #22C55E; --sinal-vm: #EF4444; --sinal-li: #8B5CF6; }
.sinal-acento { --sinal: var(--acento, var(--sinal-vd)); } .sinal-am { --sinal: var(--sinal-am); } .sinal-vd { --sinal: var(--sinal-vd); } .sinal-vm { --sinal: var(--sinal-vm); } .sinal-li { --sinal: var(--sinal-li); }
.com-sinal { position: relative; isolation: isolate; }
.sinal-esf { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; z-index: -1; }
.sinal-esf::before { content: ""; position: absolute; inset: -10%; background: radial-gradient(120% 95% at 100% 0%, color-mix(in srgb, var(--sinal) 18%, transparent), transparent 62%); }
.sinal-esf.anda::before { animation: sinal-anda 7s ease-in-out infinite alternate; }
@keyframes sinal-anda { from { opacity: 0.7; transform: translate(6%, -5%); } to { opacity: 1; transform: translate(0, 0) scale(1.08); } }
.sinal-fio { position: absolute; top: 0; left: 12%; right: 12%; height: 2px; border-radius: 2px; background: linear-gradient(90deg, transparent, var(--sinal), transparent); pointer-events: none; }
.sinal-fio.lado { top: 18%; bottom: 18%; left: 0; right: auto; width: 2px; height: auto; background: linear-gradient(180deg, transparent, var(--sinal), transparent); }
:root:root .sinal-agora { border-color: rgb(239 68 68 / 0.6) !important; }
.cmd.vivo::after { background: #DC2626; animation: vivo-anel 1.6s ease-out infinite; }
.cmd.pend::after { content: ""; flex: none; position: absolute; top: 0.5rem; right: calc(50% - 1.25rem); width: 0.5rem; height: 0.5rem; border-radius: 999px; background: var(--sinal-am); }
@media (max-width: 767px) { :root:root .cmd.pend::after { position: static; order: -1; width: 0.4375rem; height: 0.4375rem; } }
@media (min-width: 768px) { .cmd.pend::after { position: static; order: -1; } }
.dia.marcado.pendente::after { background: var(--sinal-am); box-shadow: none; }
.dia.marcado.pago::after { background: var(--sinal-vd); }
.legenda i.p { background: var(--sinal-am); box-shadow: none; }
.legenda i.v { background: var(--sinal-vd); }
.estado { display: inline-flex; align-items: center; gap: 0.375rem; white-space: nowrap; font: 400 11px/1 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.estado i { width: 0.4375rem; height: 0.4375rem; border-radius: 999px; background: var(--sinal, var(--zinco-400)); }
/* Ao vivo (sala aberta agora): só o ícone, a palavra e o ponto em vermelho */
:root:root .ao-vivo { display: inline-flex; align-items: center; gap: 0.5rem; margin: 0; color: #DC2626; }
:root:root .ao-vivo svg { width: 1rem; height: 1rem; color: #DC2626; }
.vivo-ponto { display: inline-block; flex: none; width: 0.4375rem; height: 0.4375rem; border-radius: 999px; background: #DC2626; animation: vivo-anel 1.6s ease-out infinite; }
@keyframes vivo-anel { 0% { box-shadow: 0 0 0 0 rgb(220 38 38 / 0.55); } 70% { box-shadow: 0 0 0 0.375rem rgb(220 38 38 / 0); } 100% { box-shadow: 0 0 0 0 rgb(220 38 38 / 0); } }
/* Cartões da entrada (celular e tablet): duas colunas, do tamanho do conteúdo */
.cartoes { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: auto; }
.cartoes .cartao { padding: 0.875rem 1rem; gap: 0.25rem; }
:root:root .cartoes .cartao strong { font-size: 15px; line-height: 1.3; overflow-wrap: anywhere; }
.cartoes .cartao .s { line-height: 1.35; }
.cartao .eyebrow .ponto { width: 0.4375rem; height: 0.4375rem; }
@media (prefers-reduced-motion: reduce) { .sinal-esf.anda::before, .vivo-ponto, .cmd.vivo::after { animation: none; } }

/* ── Listas (horários e pagamentos): nome como título, data como legenda, valor como número à direita ── */
.num { font-family: var(--font-mono); font-weight: 400; font-size: 13px; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.nome { font: 500 15px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.leg { font: 400 11px/1.4 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.lista li.com-sinal { padding-left: 0.875rem; }
.lista li.hor { position: relative; gap: 0.1875rem; }
.lista li.hor > .sinal-fio { top: -1px; }
.lista li.hor.com-sinal:first-child { padding-top: 0.75rem; }
.lista li.hor.com-sinal:first-child > .sinal-fio { top: 0; }
.lista li.hor > .sinal-fio.lado, .lista li.hor.com-sinal:first-child > .sinal-fio.lado { top: 18%; }
.hor .l1, .hor-card .l1 { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.lista li.pag { position: relative; grid-template-columns: minmax(0, 1fr) auto; column-gap: 0.75rem; row-gap: 0.125rem; align-items: center; }
.pag .dir { grid-column: 2; grid-row: 1 / span 2; display: grid; justify-items: end; gap: 0.375rem; text-align: right; }
.pag .nome { grid-column: 1; grid-row: 1; min-width: 0; }
.pag .leg { grid-column: 1; grid-row: 2; }
.pag .valor { font-size: 15px; }
.nome-btn { all: unset; cursor: pointer; font: 500 15px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.nome-btn:hover { text-decoration: underline; text-underline-offset: 3px; }
.nome-btn:focus-visible { outline: 2px solid var(--zinco-400); outline-offset: 2px; border-radius: 4px; }

/* ── Leitura de arquivo (gaveta larga no computador) ── */
@media (min-width: 1024px) { .painel.largo { width: min(48rem, 62vw); } }
.leitor-acoes { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.texto-arq { white-space: pre-wrap; overflow-wrap: anywhere; font: 400 14px/1.75 var(--font-body); }
.leitor pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 400 12px/1.6 var(--font-mono); background: var(--zinco-50); border: 1px solid var(--zinco-200); border-radius: 0.75rem; padding: 0.875rem; }
.leitor .agente .bolha { max-width: none; }

/* ── Paciente aberto, junto da caixa de mensagem ── */
.sobre { display: flex; align-items: center; gap: 0.375rem; justify-self: start; max-width: 100%; border: 1px solid var(--zinco-200); border-radius: 999px; background: #fff; padding: 0.1875rem 0.25rem 0.1875rem 0.75rem; font: 400 12px/1.2 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.sobre strong { font-weight: 500; color: var(--foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root:root .sobre .icone { width: 1.75rem; height: 1.75rem; min-width: 0; min-height: 0; padding: 0; }
.sobre .icone svg { width: 1rem; height: 1rem; }

/* ── Computador ── */
:root:root .so-mesa { display: none !important; }
:root:root .coluna, :root:root .lado-dia { display: none; }
@media (min-width: 1080px) {
  body.app { grid-template-columns: var(--larg-col, var(--col-usuario, 18.5rem)) minmax(0, 1fr) var(--larg-lado, 23.5rem); grid-template-rows: auto minmax(0, 1fr) auto; }
  body.app.recolhida { --larg-col: 4rem; }
  body.app.sala-larga { grid-template-columns: var(--larg-col, var(--col-usuario, 18.5rem)) minmax(0, 1fr) var(--larg-sala, clamp(26rem, 40vw, 46rem)); }
  .app-top { grid-column: 1 / -1; grid-row: 1; }
  .app-top-inner { max-width: none; padding-inline: 1.25rem 1.5rem; }
  :root:root .so-mesa { display: inline-flex !important; }
  :root:root .coluna { display: grid; grid-column: 1; grid-row: 2 / 4; }
  .chat { grid-column: 2; grid-row: 2; }
  .dock { grid-column: 2; grid-row: 3; border-top: 0; background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; }
  :root:root .lado-dia { display: block; grid-column: 3; grid-row: 2 / 4; }
  :root:root .cmds { display: none; }
  .boas-vindas .cartoes .so-celular { display: none; }
  .chat-inner, .dock-inner { max-width: 46rem; }
  .dock-inner { padding-bottom: 1.25rem; }
  .boas-vindas { padding-top: clamp(1rem, 12vh, 7rem); }
}

/* Alças para mudar a largura das colunas (arrastar; dois cliques voltam ao normal; setas do teclado) */
.coluna, .lado-dia { position: relative; }
.alca { position: absolute; top: 0; bottom: 0; width: 9px; z-index: 6; cursor: col-resize; touch-action: none; outline: none; }
.alca-col { right: 0; }
.alca-lado { left: 0; }
.alca::after { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; margin-left: -1px; background: transparent; transition: background-color 0.15s; }
.alca:hover::after, .alca:focus-visible::after, .alca.ativa::after { background: var(--acento-linha, var(--zinco-300)); }
body.arrastando { cursor: col-resize; user-select: none; -webkit-user-select: none; }
body.arrastando iframe { pointer-events: none; }
body.recolhida .alca-col { display: none; }
@media (max-width: 1079px) { .alca { display: none; } }
.tele-aviso { display: grid; place-content: center; gap: 0.75rem; padding: 2rem 1.5rem; text-align: center; background: #fff; }
.tele-aviso .a { display: flex; justify-content: center; gap: 0.5rem; flex-wrap: wrap; }

/* Coluna do paciente */
.coluna { min-height: 0; overflow: hidden; background: #fcfcfc; border-right: 1px solid var(--zinco-200); }
.col-cheia { display: grid; grid-template-rows: auto auto minmax(0, 1fr); min-height: 0; min-width: 0; }
.col-tira { display: none; }
body.recolhida .col-cheia { display: none; }
body.recolhida .col-tira { display: grid; justify-items: center; align-content: start; gap: 0.5rem; padding: 0.875rem 0; }
.col-topo { display: flex; align-items: center; justify-content: space-between; padding: 0.75rem 0.625rem 0 1.25rem; }
.col-topo .eyebrow { margin: 0; }
.busca { display: flex; align-items: center; gap: 0.5rem; margin: 0.5rem 1rem 0.75rem; height: 2.5rem; padding: 0 0.75rem; border: 1px solid var(--zinco-200); border-radius: 0.75rem; background: #fff; color: var(--zinco-400); cursor: text; transition: border-color 0.15s, box-shadow 0.15s; }
.busca:focus-within { border-color: var(--zinco-500); box-shadow: var(--foco); }
.busca svg { width: 1rem; height: 1rem; }
.busca input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--foreground); font: 400 14px/1.4 var(--font-body); }
.busca input::placeholder { color: var(--zinco-400); }
.busca input::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; }
.col-corpo { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 0.625rem 1.5rem; display: grid; align-content: start; }
.col-sec { margin: 0.875rem 0.5rem 0.25rem; font: 500 11px/1.2 "Lexend", ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted-foreground); }
.pacs, .docs { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; }
.pac, .doc { width: 100%; border: 0; border-radius: 0.75rem; background: transparent; color: inherit; text-align: left; cursor: pointer; font: inherit; transition: background-color 0.15s; }
.pac { display: flex; align-items: center; gap: 0.625rem; padding: 0.4375rem 0.5rem; }
.pac:hover, .doc:hover:not(:disabled) { background: var(--zinco-100); }
.pac.sel { background: #fff; box-shadow: 0 0 0 1px var(--zinco-200); }
.pac:focus-visible, .doc:focus-visible, .aba:focus-visible, .voltar:focus-visible, .ini:focus-visible { outline: 2px solid var(--zinco-400); outline-offset: 2px; }
.ini { flex: none; width: 2rem; height: 2rem; border-radius: 999px; display: inline-grid; place-items: center; background: #fff; border: 1px solid var(--zinco-200); color: var(--zinco-700); font: 500 11px/1 "Lexend", ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.04em; }
button.ini { cursor: pointer; padding: 0; }
.ini.grande { width: 2.75rem; height: 2.75rem; font-size: 13px; }
.pac-txt { display: grid; gap: 1px; min-width: 0; }
.pac-nome { font: 500 14px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.voltar { justify-self: start; display: inline-flex; align-items: center; gap: 0.375rem; margin: 0.125rem 0 0.5rem; padding: 0.375rem 0.625rem 0.375rem 0.5rem; border: 0; border-radius: 999px; background: transparent; cursor: pointer; color: var(--muted-foreground); font: 400 12px/1 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; }
.voltar:hover { background: var(--zinco-100); color: var(--foreground); }
.voltar svg { width: 0.875rem; height: 0.875rem; }
.pac-cab { display: flex; align-items: center; gap: 0.75rem; padding: 0 0.5rem 1rem; }
.pac-titulo { font: 500 17px/1.25 "Mulish", ui-sans-serif, system-ui, sans-serif; overflow-wrap: anywhere; }
.abas { display: flex; gap: 1.125rem; margin: 0 0.5rem 0.25rem; border-bottom: 1px solid var(--zinco-200); }
.aba { border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: none; padding: 0.5rem 0; cursor: pointer; color: var(--muted-foreground); font: 300 13px/1 "League Spartan", ui-sans-serif, system-ui, sans-serif; }
.aba[aria-selected="true"] { font-weight: 500; color: var(--foreground); border-bottom-color: var(--foreground); }
.aba .n { font: 400 11px/1 var(--font-mono); letter-spacing: -0.03em; color: var(--muted-foreground); }
.aba-corpo { display: grid; align-content: start; }
.docs.fixo { margin-top: 0.5rem; }
.col-data { margin: 0.875rem 0.5rem 0.125rem; font: 300 12px/1.2 "Rethink Sans", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.doc { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.625rem; padding: 0.4375rem 0.5rem; }
.doc:disabled { cursor: default; }
.doc > svg { width: 1rem; height: 1rem; color: var(--zinco-400); }
.doc-ic { width: 2rem; height: 2rem; border-radius: 0.625rem; display: inline-grid; place-items: center; background: #fff; border: 1px solid var(--zinco-200); color: var(--zinco-700); }
.doc-ic svg { width: 1rem; height: 1rem; }
.doc-txt { display: grid; gap: 1px; min-width: 0; }
.doc-tit { font: 400 13px/1.3 "Rethink Sans", ui-sans-serif, system-ui, sans-serif; overflow-wrap: anywhere; }
.nota-vazia { margin: 0.5rem; font: 400 13px/1.5 var(--font-body); color: var(--muted-foreground); }

/* O dia, à direita (classe lado-dia: .hoje já é o dia de hoje no calendário) */
.lado-dia { min-height: 0; min-width: 0; overflow: hidden; grid-template-rows: auto minmax(0, 1fr); background: #fcfcfc; border-left: 1px solid var(--zinco-200); }
@media (min-width: 1080px) { :root:root .lado-dia { display: grid; } }
.lado-abas { display: flex; gap: 1.25rem; padding: 0.5rem 1.25rem 0; border-bottom: 1px solid var(--zinco-200); }
.lado-aba { display: inline-flex; align-items: center; gap: 0.4375rem; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: none; padding: 0.75rem 0 0.625rem; cursor: pointer; color: var(--muted-foreground); font: 300 14px/1 "League Spartan", ui-sans-serif, system-ui, sans-serif; }
.lado-aba svg { width: 1rem; height: 1rem; }
.lado-aba[aria-selected="true"] { font-weight: 500; color: var(--foreground); border-bottom-color: var(--foreground); }
.lado-aba:focus-visible { outline: 2px solid var(--zinco-400); outline-offset: 2px; }
.lado-aba .ponto { width: 0.4375rem; height: 0.4375rem; }
.ponto.vivo { animation: pulso 1.6s ease-in-out infinite; }
.lado-corpo { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 1.25rem 1.25rem 2rem; }
.lado-corpo > * + * { margin-top: 1.75rem; }
.lado-corpo > .cartao { width: 100%; padding: 1rem 1.125rem; }
.bloco { display: grid; gap: 0.75rem; }
/* Aba Agenda: topo fixo com o dia, Marcar horário e a semana */
.lado-corpo > .ag-fixo { position: sticky; top: -1.25rem; z-index: 3; margin: -1.25rem -1.25rem 0; padding: 1rem 1.25rem 0.75rem; display: grid; gap: 0.75rem; background: #fcfcfc; border-bottom: 1px solid var(--zinco-200); }
.lado-corpo > .ag-fixo + * { margin-top: 1.25rem; }
.ag-cab { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.ag-titulo { display: grid; gap: 0.1875rem; min-width: 0; }
.ag-titulo strong { font: 400 20px/1.15 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.ag-titulo .leg { font: 300 12px/1.3 "Rethink Sans", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.ag-hoje { border: 0; background: none; padding: 0; cursor: pointer; font: inherit; color: var(--acento, var(--foreground)); text-decoration: underline; text-underline-offset: 2px; }
.ag-botoes { display: inline-flex; align-items: center; gap: 0.25rem; flex: none; }
:root:root .ag-marcar { flex: none; gap: 0.375rem; padding: 0 0.875rem 0 0.625rem; }
:root:root .ag-marcar svg { width: 1rem; height: 1rem; }
.semana { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.125rem; }
:root:root .semana .icone { width: 1.75rem; height: 1.75rem; min-height: 0; }
.semana .icone svg { width: 0.9375rem; height: 0.9375rem; }
.semana-dias { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.125rem; }
.sd { display: grid; justify-items: center; gap: 0.25rem; padding: 0.375rem 0 0.375rem; border: 1px solid transparent; border-radius: 0.75rem; background: none; cursor: pointer; color: var(--foreground); font: inherit; }
.sd .sl { font: 400 10.5px/1 "Lexend", ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.04em; color: var(--muted-foreground); }
.sd b { font: 400 15px/1 var(--font-body); }
.sd i { width: 0.3125rem; height: 0.3125rem; border-radius: 999px; background: transparent; }
.sd.marcado i { background: var(--zinco-400); }
.sd.pendente i { background: var(--sinal-am); }
.sd.pago i { background: var(--sinal-vd); }
.sd:hover { background: var(--zinco-100); }
.sd.hoje b { color: var(--acento, var(--foreground)); font-weight: 600; }
.sd.sel { background: #fff; border-color: var(--acento-linha, var(--zinco-300)); box-shadow: var(--sombra-1); }
.sd:focus-visible { outline: 2px solid var(--zinco-400); outline-offset: 1px; }
.ag-lista > .dia-tit { display: none; }
.bloco-topo { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-height: 2rem; }
.pt { margin: 0; display: inline-flex; align-items: center; gap: 0.5rem; font: 300 18px/1.2 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.ponto { display: inline-block; width: 0.5rem; height: 0.5rem; border-radius: 999px; background: var(--sinal); }
:root:root .cal.mini { padding: 0.625rem 0.75rem 0.75rem; border-radius: 1rem; }
.cal.mini .cal-topo { margin-bottom: 0.125rem; }
.cal.mini .cal-topo strong { font-size: 13px; }
.cal.mini .icone { width: 2rem; height: 2rem; }
.cal.mini .icone svg { width: 1rem; height: 1rem; }
.cal.mini .cal-grade .sem { padding: 0.25rem 0; }
.cal.mini .dia { max-height: 2.125rem; font-size: 13px; }
.dia-tit { margin: 0.25rem 0 0; font: 300 12px/1.3 "Rethink Sans", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.dia-tit::first-letter { text-transform: uppercase; }
.hor-lista { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
.hor-card { position: relative; display: grid; gap: 0.1875rem; padding: 0.75rem 0.875rem; border-radius: 1rem; background: #fff; border: 1px solid #fff; box-shadow: var(--sombra-1); transition: border-color 0.15s, background-color 0.15s, opacity 0.2s; }
@media (hover: hover) { .hor-card.clicavel:hover { border-color: var(--zinco-300); } }
.hor-card.clicavel:active { background: var(--zinco-50); border-color: var(--zinco-300); }
.hor-card.passou { opacity: 0.55; }
.hor-card.passou:hover { opacity: 1; }
.hor-nome { all: unset; font: 500 15px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.hor-card.clicavel .hor-nome { cursor: pointer; }
.hor-card.clicavel .hor-nome::after { content: ""; position: absolute; inset: 0; border-radius: inherit; }
.hor-card.clicavel .hor-nome:focus-visible::after { outline: 2px solid var(--zinco-400); outline-offset: 2px; }
.hor-card .a { position: relative; z-index: 1; display: flex; flex-wrap: wrap; gap: 0.375rem; margin-top: 0.375rem; }
.agora-linha { position: relative; display: flex; align-items: center; height: 0.875rem; }
.agora-linha::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: var(--sinal-vd); }
.agora-linha::after { content: ""; position: absolute; left: -0.1875rem; top: 50%; width: 0.4375rem; height: 0.4375rem; margin-top: -0.21875rem; border-radius: 999px; background: var(--sinal-vd); }
.agora-linha span { position: relative; margin-left: 0.625rem; padding: 0 0.375rem; background: #fcfcfc; color: #15803d; font: 400 11px/1 var(--font-mono); letter-spacing: -0.02em; }
.totais { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; padding: 0.875rem 1rem; background: #fff; border: 1px solid var(--zinco-200); border-radius: 1rem; }
.totais > div { display: grid; gap: 0.125rem; }
.totais strong { font-size: 20px; line-height: 1.2; }
.lista.pags li:first-child { padding-top: 0.875rem; border-top: 1px solid var(--zinco-200); }
.bloco > .link-mini { justify-self: start; }
.tele-agora { display: grid; gap: 0.375rem; padding: 1rem 1.125rem; }
.tele-agora .eyebrow { margin: 0; display: flex; align-items: center; gap: 0.5rem; }
.tele-agora .eyebrow svg { width: 1rem; height: 1rem; }
.tele-agora .a, .lista li .a { display: flex; flex-wrap: wrap; gap: 0.375rem; margin-top: 0.375rem; }
.lado-tele.com-sala { padding: 0; overflow: hidden; }
.tele-sala { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; }
.tele-barra { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.625rem 0.75rem 0.625rem 1.25rem; background: #fff; border-bottom: 1px solid var(--zinco-200); }
.tele-barra .t { display: grid; gap: 1px; min-width: 0; }
.tele-barra .nome { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tele-barra .acoes { display: flex; align-items: center; gap: 0.375rem; flex: none; }
.tele-barra .acoes.pergunta { flex: 0 1 auto; min-width: 0; }
.tele-barra .acoes.pergunta .leg { white-space: normal; max-width: 34rem; }
.tele-quadro { display: block; width: 100%; height: 100%; border: 0; background: #0b0b0c; }
@media (prefers-reduced-motion: reduce) { .hor-card { transition: none; } .ponto.vivo { animation: none; } }
`;

export const MESA_SCRIPT = String.raw`
  /* ── Sinais e listas (celular e computador) ── */
  function sinalDe(h) {
    if (h.situacao === "faltou" || h.pagamento === "estornado") return "vm";
    if (h.pagamento === "pendente") return "am";
    if (h.tipo === "Primeira consulta") return "li";
    if (h.pagamento === "pago") return "vd";
    return "";
  }
  function estadoChip(h) {
    var t = h.situacao === "faltou" ? "faltou" : h.pagamento === "sem cobrança" ? "" : h.pagamento;
    if (!t) return "";
    var s = h.situacao === "faltou" || h.pagamento === "estornado" ? "vm" : h.pagamento === "pendente" ? "am" : h.pagamento === "pago" ? "vd" : "";
    return '<span class="estado' + (s ? " sinal-" + s : "") + '"><i aria-hidden="true"></i>' + esc(t) + "</span>";
  }
  /* Consulta que não foi aberta no Ambiance e cujo dia já passou (âmbar: falta algo). */
  function chipNaoRealizada(h) { return h.naoRealizada ? '<span class="estado sinal-am"><i aria-hidden="true"></i>não realizada</span>' : ""; }
  /* Abrir consulta (Ambiance): em todo horário que não foi cancelado, a qualquer hora, qualquer modalidade. */
  function botaoConsulta(h) {
    return !h || h.situacao === "cancelada" ? "" : '<button class="btn-sm claro" type="button" data-consulta="' + esc(h.id) + '">Abrir consulta</button>';
  }
  function rotuloAgora() { return '<span class="eyebrow ao-vivo">' + I.tele + '<span>Agora</span><i class="vivo-ponto" aria-hidden="true"></i></span>'; }
  function legHorario(h) {
    return [h.tipo, h.modalidade, h.pagamento !== "sem cobrança" && h.valor ? reais(h.valor) : "", h.sessao ? "sessão " + h.sessao : ""].filter(Boolean).join(" · ");
  }
  /* Topo fixo da aba Agenda: dia escolhido, Marcar horário e a semana (no lugar do mês inteiro) */
  function cabAgenda(porDia, hojeK) {
    var d = new Date(railDia + "T12:00:00Z"), ini = new Date(d.getTime()); ini.setUTCDate(d.getUTCDate() - d.getUTCDay());
    var L = ["D", "S", "T", "Q", "Q", "S", "S"], dias = "", hsSel = porDia[railDia] || [];
    for (var i = 0; i < 7; i++) {
      var x = new Date(ini.getTime()); x.setUTCDate(ini.getUTCDate() + i);
      var k = x.toISOString().slice(0, 10), hs = porDia[k] || [];
      var cls = "sd" + (k === hojeK ? " hoje" : "") + (k === railDia ? " sel" : "") + (hs.length ? " marcado" : "") +
        (hs.some(function (h) { return h.pagamento === "pendente"; }) ? " pendente" : emDia(hs) ? " pago" : "");
      var rot = fmt(x.toISOString(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) + (hs.length ? ", " + hs.length + (hs.length > 1 ? " horários" : " horário") : "");
      dias += '<button type="button" class="' + cls + '" data-rdia="' + k + '" aria-label="' + esc(rot) + '"' + (k === railDia ? ' aria-pressed="true"' : "") + '><span class="sl">' + L[i] + "</span><b>" + x.getUTCDate() + "</b><i></i></button>";
    }
    var nomeDia = fmt(railDia + "T12:00:00Z", { weekday: "long", timeZone: "UTC" }), data = fmt(railDia + "T12:00:00Z", { day: "numeric", month: "long", timeZone: "UTC" });
    var titulo = railDia === hojeK ? "Hoje" : nomeDia.charAt(0).toUpperCase() + nomeDia.slice(1);
    var leg = (railDia === hojeK ? nomeDia + ", " : "") + data + " · " + (hsSel.length ? hsSel.length + (hsSel.length > 1 ? " horários" : " horário") : "sem horários");
    return '<div class="ag-fixo"><div class="ag-cab"><div class="ag-titulo"><strong>' + esc(titulo) + '</strong><span class="leg">' + esc(leg) +
      (railDia !== hojeK ? ' · <button class="ag-hoje" type="button" data-rdia="' + hojeK + '">voltar para hoje</button>' : "") + "</span></div>" +
      '<span class="ag-botoes"><button class="icone" type="button" data-agenda-completa="1" aria-label="Abrir a agenda completa para editar" title="Agenda completa">' + I.expandir + '</button>' +
      '<button class="btn-sm ag-marcar" type="button" data-marcar="' + esc(railDia) + '">' + I.nova + "<span>Marcar horário</span></button></span></div>" +
      '<div class="semana"><button class="icone" type="button" data-rsem="-1" aria-label="Semana anterior">' + I.ant + '</button><div class="semana-dias">' + dias +
      '</div><button class="icone" type="button" data-rsem="1" aria-label="Próxima semana">' + I.prox + "</button></div></div>";
  }
  function emDia(hs) {
    return hs.some(function (h) { return h.pagamento === "pago"; }) && !hs.some(function (h) { return h.pagamento === "pendente"; });
  }
  function itemHorario(h, comData) {
    var s = sinalDe(h), a = "";
    a += botaoConsulta(h);
    if (h.linkPagamento) a += '<a class="btn-sm claro" href="' + esc(h.linkPagamento) + '" target="_blank" rel="noopener">Link de pagamento</a>';
    if (h.slug) a += '<button class="btn-sm claro" type="button" data-perguntar="' + esc(h.slug) + '" data-nome="' + esc(h.paciente) + '">Perguntar</button>';
    var q = comData ? quando(h.inicio) : hora(h.inicio) + "–" + hora(h.fim);
    var leg = legHorario(h) + (h.situacao && h.situacao !== "faltou" ? " · " + h.situacao : "");
    return '<li class="hor' + (s ? " com-sinal sinal-" + s : "") + '">' + (s ? '<i class="sinal-fio lado" aria-hidden="true"></i>' : "") +
      '<span class="l1"><span class="num">' + esc(q) + "</span>" + chipNaoRealizada(h) + estadoChip(h) + "</span>" +
      '<span class="nome">' + esc(h.paciente) + '</span><span class="leg">' + esc(leg) + "</span>" + (a ? '<span class="a">' + a + "</span>" : "") + "</li>";
  }
  function itemPagamento(h, curto) {
    var s = h.pagamento === "pendente" ? "am" : h.pagamento === "pago" ? "vd" : h.pagamento === "estornado" ? "vm" : "";
    var dir = '<span class="num valor">' + esc(reais(h.valor)) + "</span>";
    if (h.linkPagamento) dir += '<a class="btn-sm claro" href="' + esc(h.linkPagamento) + '" target="_blank" rel="noopener">' + (curto ? "Link" : "Link de pagamento") + "</a>";
    else if (h.recibo) dir += '<a class="btn-sm claro" href="' + esc(h.recibo) + '" target="_blank" rel="noopener">Recibo</a>';
    else dir += estadoChip(h);
    var leg = h.tipo + " · " + quando(h.inicio) + " · " + h.meio + (h.pagoEm ? " · pago em " + fmt(h.pagoEm, { day: "2-digit", month: "2-digit" }) : "");
    var nome = curto && h.slug && mesa()
      ? '<button class="nome nome-btn" type="button" data-pac="' + esc(h.slug) + '" data-nome="' + esc(h.paciente) + '">' + esc(h.paciente) + "</button>"
      : '<span class="nome">' + esc(h.paciente) + "</span>";
    return '<li class="pag' + (s ? " com-sinal sinal-" + s : "") + '">' + (s ? '<i class="sinal-fio lado" aria-hidden="true"></i>' : "") +
      nome + '<span class="dir">' + dir + '</span><span class="leg">' + esc(leg) + "</span></li>";
  }

  /* ── Computador (≥ 1080 px): coluna do paciente, conversa e o dia à direita ── */
  var MESA = window.matchMedia("(min-width: 1080px)");
  function mesa() { return MESA.matches; }
  var pacienteAberto = null, pacientes = null, carregandoPacientes = false;
  var colAba = "arquivos", colDados = null, colPedido = 0;
  var coluna = $("coluna"), colCorpo = $("col-corpo"), busca = $("busca"), hojeEl = $("hoje");
  var ladoAgenda = $("lado-agenda"), ladoTele = $("lado-tele"), teleSala = $("tele-sala"), teleQuadro = $("tele-quadro"), salaAberta = null;
  var railMes = null, railDia = null;
  var ICDOC = { transcricao: I.transcricao, nota: I.documento, documento: I.documento, receita: I.receita, audio: I.mic, enviado: I.enviado };

  function semAcento(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function iniciais(nome) {
    var p = String(nome || "").split(/\s+/).filter(function (w) { return w && !/^(da|das|de|do|dos|e)$/i.test(w); });
    if (!p.length) return "·";
    return (p[0].charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "")).toUpperCase();
  }
  function dataCurta(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : (d || ""); }
  function dataLonga(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "Sem data";
    var t = fmt(d + "T12:00:00Z", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function leadBV() { return pacienteAberto ? "A conversa passa a falar de " + esc(pacienteAberto.nome) + "." : "Pergunte sobre a agenda, os pagamentos e qualquer paciente."; }
  function sugBV() { return pacienteAberto ? ["Resumo da última consulta", "O que mudou desde a consulta anterior?", "Que arquivos chegaram na pasta?", "Há pagamento pendente?"] : null; }

  /* O dia, à direita */
  function porDiaDe() {
    var m = {};
    E.horarios.forEach(function (h) { if (h.situacao === "cancelada") return; var k = diaChave(h.inicio); (m[k] = m[k] || []).push(h); });
    return m;
  }
  function cartaoAgora(ta) {
    return '<div class="agora-wrap"><button class="cartao vivo" type="button" data-consulta="' + esc(ta.id) + '">' + rotuloAgora() + "<strong>" + esc(ta.paciente) +
      '</strong><span class="s">' + esc(hora(ta.inicio) + "–" + hora(ta.fim) + " · " + ta.tipo) + '</span><span class="s">Abrir consulta</span></button>' + botaoFecharSala(ta) + "</div>";
  }
  function miniCal(porDia, hojeK) {
    var p = railMes.split("-"), ano = +p[0], mes = +p[1] - 1;
    var primeiro = new Date(Date.UTC(ano, mes, 1, 12)), ini = primeiro.getUTCDay();
    var nome = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(primeiro);
    nome = nome.charAt(0).toUpperCase() + nome.slice(1);
    var g = ["D", "S", "T", "Q", "Q", "S", "S"].map(function (s) { return '<span class="sem" aria-hidden="true">' + s + "</span>"; }).join("");
    for (var i = 0; i < 42; i++) {
      var d = new Date(Date.UTC(ano, mes, 1 - ini + i, 12)), k = d.toISOString().slice(0, 10), hs = porDia[k] || [];
      var cls = "dia" + (d.getUTCMonth() !== mes ? " fora" : "") + (k === hojeK ? " hoje" : "") + (hs.length ? " marcado" : "") +
        (hs.some(function (h) { return h.pagamento === "pendente"; }) ? " pendente" : emDia(hs) ? " pago" : "") + (k === railDia ? " sel" : "");
      var rot = fmt(d.toISOString(), { day: "numeric", month: "long", timeZone: "UTC" }) + (hs.length ? ", " + hs.length + (hs.length > 1 ? " horários" : " horário") : "");
      g += '<button type="button" class="' + cls + '" data-rdia="' + k + '" aria-label="' + esc(rot) + '"' + (k === railDia ? ' aria-pressed="true"' : "") + ">" + d.getUTCDate() + "</button>";
      if (i === 34 && new Date(Date.UTC(ano, mes, 1 - ini + 35, 12)).getUTCMonth() !== mes) break;
    }
    return '<div class="cal mini"><div class="cal-topo"><button class="icone" type="button" data-rmes="-1" aria-label="Mês anterior">' + I.ant + "</button><strong>" + esc(nome) +
      '</strong><button class="icone" type="button" data-rmes="1" aria-label="Próximo mês">' + I.prox + '</button></div><div class="cal-grade">' + g + "</div></div>";
  }
  function cartaoHorario(h, passou) {
    var s = sinalDe(h), a = "";
    a += botaoConsulta(h);
    if (h.linkPagamento) a += '<a class="btn-sm claro" href="' + esc(h.linkPagamento) + '" target="_blank" rel="noopener">Link de pagamento</a>';
    if (h.salaFechada) a += '<button class="btn-sm claro" type="button" data-reabrir-sala="' + esc(h.id) + '">Reabrir a sala</button>';
    return '<li class="hor-card' + (h.slug ? " clicavel" : "") + (s ? " com-sinal sinal-" + s : "") + (passou ? " passou" : "") + '">' + (s ? '<i class="sinal-fio lado" aria-hidden="true"></i>' : "") +
      '<span class="l1"><span class="num">' + esc(hora(h.inicio) + "–" + hora(h.fim)) + "</span>" + (h.salaFechada ? '<span class="estado fechada"><i aria-hidden="true"></i>sala fechada</span>' : "") + chipNaoRealizada(h) + estadoChip(h) + "</span>" +
      (h.slug ? '<button class="hor-nome" type="button" data-pac="' + esc(h.slug) + '" data-nome="' + esc(h.paciente) + '">' + esc(h.paciente) + "</button>" : '<span class="hor-nome">' + esc(h.paciente) + "</span>") +
      '<span class="leg">' + esc(legHorario(h)) + "</span>" + (a ? '<span class="a">' + a + "</span>" : "") + "</li>";
  }
  function linhaAgora() { return '<li class="agora-linha" aria-hidden="true"><span>agora · ' + esc(hora(new Date().toISOString())) + "</span></li>"; }
  function listaDia(hs, k, hojeK) {
    var nomeDia = fmt(k + "T12:00:00Z", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    var out = '<h3 class="dia-tit">' + esc(k === hojeK ? "Hoje · " + nomeDia : nomeDia) + "</h3>";
    if (!hs.length) {
      var prox = futuros()[0];
      return out + '<p class="nota-vazia">Nenhum horário neste dia.' + (k === hojeK && prox ? " Próximo: " + esc(quando(prox.inicio) + " · " + prox.paciente) + "." : "") + "</p>";
    }
    var agora = Date.now(), linha = k !== hojeK;
    out += '<ul class="hor-lista">';
    hs.forEach(function (h) {
      if (!linha && new Date(h.inicio).getTime() > agora) { out += linhaAgora(); linha = true; }
      out += cartaoHorario(h, k === hojeK && new Date(h.fim).getTime() < agora);
    });
    if (!linha) out += linhaAgora();
    return out + "</ul>";
  }
  function blocoPagamentos() {
    var pend = pendentes().slice().sort(function (a, b) { return String(a.inicio).localeCompare(String(b.inicio)); });
    var total = pend.reduce(function (a, h) { return a + h.valor; }, 0);
    var qtd = pend.length + (pend.length > 1 ? " pendentes" : " pendente");
    var h = '<section class="bloco" aria-labelledby="h-pag"><div class="bloco-topo"><h2 class="pt" id="h-pag">Pagamentos' +
      (pend.length ? '<i class="ponto sinal-am" title="' + qtd + '"></i>' : "") + '</h2><button class="link-mini" type="button" data-abrir="pagamentos">Ver tudo</button></div>' +
      '<div class="totais"><div><strong class="num">' + esc(reais(E.painel.recebidoMes)) + '</strong><span class="leg">recebido no mês</span></div>' +
      '<div><strong class="num">' + esc(reais(total)) + '</strong><span class="leg">' + (pend.length ? qtd : "nada pendente") + "</span></div></div>";
    if (pend.length) {
      h += '<ul class="lista pags">' + pend.slice(0, 6).map(function (x) { return itemPagamento(x, true); }).join("") + "</ul>";
      if (pend.length > 6) h += '<button class="link-mini" type="button" data-abrir="pagamentos">Mais ' + (pend.length - 6) + "</button>";
    }
    return h + "</section>";
  }
  function mesaHoje(forcar) {
    if (!hojeEl || !mesa()) return;
    var hojeK = diaChave(new Date().toISOString());
    if (!railDia) railDia = hojeK;
    if (!railMes) railMes = railDia.slice(0, 7);
    var ta = teleAgora(), ponto = $("tele-ponto");
    if (ponto) ponto.hidden = !ta;
    if (forcar || !ladoAgenda.contains(document.activeElement)) {
      var porDia = porDiaDe();
      ladoAgenda.innerHTML = cabAgenda(porDia, hojeK) + (ta ? cartaoAgora(ta) : "") + '<section class="bloco ag-lista" aria-label="Horários do dia">' + listaDia(porDia[railDia] || [], railDia, hojeK) +
        '<a class="link-mini" href="' + esc(E.agenda) + '" target="_blank" rel="noopener" data-agenda-completa="1">Abrir a agenda completa</a></section>' + blocoPagamentos();
      if (ladoAgenda.dataset.dia !== railDia) { ladoAgenda.dataset.dia = railDia; ladoAgenda.scrollTop = 0; }
    }
  }
  function trocarLado(qual) {
    $("aba-agenda").setAttribute("aria-selected", String(qual === "agenda"));
    $("aba-tele").setAttribute("aria-selected", String(qual === "tele"));
    ladoAgenda.hidden = qual !== "agenda"; ladoTele.hidden = qual !== "tele";
    if (qual === "tele" && !flutuando && teleQuadro.getAttribute("src") === "about:blank") teleQuadro.setAttribute("src", urlAmbiance(salaAberta));
    document.body.classList.toggle("sala-larga", qual === "tele" && !!salaAberta);
  }
  /* Ambiance no mesmo endereço da página: a lista (/area/ambiance) ou uma consulta (/area/ambiance/consulta/<id>).
     salaAberta é a consulta que está no Ambiance (null na lista). */
  function urlAmbiance(h) { return h ? "/area/ambiance/consulta/" + encodeURIComponent(h.id) : "/area/ambiance"; }
  /* Onde o Ambiance de um iframe está agora (o médico pode ter aberto outra consulta dentro dele). */
  function ondeEsta(f) {
    try { var l = (f || teleQuadro).contentWindow.location; return /^\/area\/ambiance(\/|$)/.test(l.pathname) ? l.pathname + l.search : null; } catch (e) { return null; }
  }
  function urlAtual(f) { return ondeEsta(f) || urlAmbiance(salaAberta); }
  function horarioDe(id) {
    return E.horarios.filter(function (h) { return h.id === id; })[0] || { id: id, paciente: "Consulta", inicio: "", fim: "", tipo: "", slug: null };
  }
  function tituloSala() {
    var h = salaAberta;
    $("tele-nome").textContent = h ? h.paciente : "Ambiance";
    $("tele-hora").textContent = h ? (h.inicio ? hora(h.inicio) + "–" + hora(h.fim) + " · " + h.tipo : "") : "Consultas de hoje e próximas";
  }
  /* barraSala(pergunta): sem pergunta, os botões da barra; com pergunta { texto, sim }, a confirmação na própria barra
     (texto, botão "sim" e Ficar), e o "sim" faz o que está em pendente. */
  var pendente = null;
  function barraSala(pergunta) {
    var a = $("tele-acoes"); if (!a) return;
    if (!pergunta) pendente = null;
    a.classList.toggle("pergunta", !!pergunta);
    a.innerHTML = pergunta
      ? '<span class="leg">' + esc(pergunta.texto) + '</span><button class="btn-sm" type="button" data-sair-sim="1">' + esc(pergunta.sim) + '</button><button class="btn-sm claro" type="button" data-sair-nao="1">Ficar</button>'
      : (flutuando ? '<button class="btn-sm claro" type="button" data-trazer="1">Trazer para cá</button>' : (window.documentPictureInPicture ? '<button class="btn-sm claro" type="button" data-flutuar="1">Flutuar</button>' : "")) +
        '<a class="btn-sm claro" id="tele-fora" href="' + esc(urlAmbiance(salaAberta)) + '" target="_blank" rel="noopener">Outra aba</a>' +
        (salaAberta ? '<button class="btn-sm claro" type="button" data-sair="1">Fechar a tela</button>' : "");
    if (pergunta) { var s = a.querySelector("[data-sair-nao]"); if (s) s.focus(); }
  }
  /* Uma consulta aberta no Ambiance (na aba ou na janela flutuante) grava neste navegador: trocar o endereço do iframe
     interrompe essa gravação. A consulta continua aberta no servidor. */
  function consultaNoAmbiance() {
    var u = flutuando ? urlFlutuante : ondeEsta();
    return !!u && /^\/area\/ambiance\/consulta\//.test(u);
  }
  /* Antes de trocar o que está no iframe: com uma consulta aberta nele, pergunta na barra do Ambiance; senão, faz já. */
  function confirmarTroca(acao, sim) {
    if (!consultaNoAmbiance()) { acao(); return; }
    if (ladoTele.hidden) trocarLado("tele");
    barraSala({ texto: "Há uma consulta aberta no Ambiance. " + sim + " interrompe a gravação neste navegador; a consulta continua aberta.", sim: sim });
    pendente = acao;
  }
  function abrirSala(h) {
    if (!h) return;
    if (flutuando && salaAberta && salaAberta.id === h.id) { trocarLado("tele"); return; }
    if (flutuando) trazerSala();
    salaAberta = h;
    var u = urlAmbiance(h);
    if (ondeEsta() !== u) teleQuadro.setAttribute("src", u);
    tituloSala(); barraSala(false);
    trocarLado("tele");
    if (h.slug) abrirPaciente(h.slug, h.paciente);
  }
  /* O médico abriu outra consulta (ou voltou à lista) dentro do Ambiance: o topo, Outra aba e a coluna acompanham. */
  teleQuadro.addEventListener("load", function () {
    if (flutuando) return;
    var u = ondeEsta(); if (!u) return;
    var m = /^\/area\/ambiance\/consulta\/([^/?]+)/.exec(u), id = m ? decodeURIComponent(m[1]) : null;
    if ((salaAberta ? salaAberta.id : null) === id) return;
    salaAberta = id ? horarioDe(id) : null;
    tituloSala(); barraSala(false);
    document.body.classList.toggle("sala-larga", !ladoTele.hidden && !!salaAberta);
    if (salaAberta && salaAberta.slug) abrirPaciente(salaAberta.slug, salaAberta.paciente);
  });
  /* Janela flutuante: o Ambiance sai da aba e vai para uma janela pequena que fica por cima de tudo. O da aba é
     esvaziado antes, para a mesma consulta não ficar aberta duas vezes. */
  var flutuando = null, urlFlutuante = null;
  function avisoSala(mostrar) {
    var av = $("tele-aviso");
    if (!av) {
      av = document.createElement("div"); av.id = "tele-aviso"; av.className = "tele-aviso"; av.hidden = true;
      av.innerHTML = '<p class="nota-vazia">O Ambiance está na janela flutuante.</p><div class="a"><button class="btn-sm" type="button" data-trazer="1">Trazer para cá</button></div>';
      teleSala.appendChild(av);
    }
    av.hidden = !mostrar; teleQuadro.hidden = !!mostrar;
  }
  function flutuarSala() {
    if (!window.documentPictureInPicture || flutuando) return;
    var h = salaAberta, u = urlAtual();
    window.documentPictureInPicture.requestWindow({ width: 520, height: 390 }).then(function (w) {
      flutuando = w; urlFlutuante = u;
      w.document.title = h ? "Ambiance · " + h.paciente : "Ambiance";
      w.document.body.style.cssText = "margin:0;background:#0b0b0c;overflow:hidden";
      var f = w.document.createElement("iframe");
      f.src = u; f.title = "Ambiance";
      f.setAttribute("allow", teleQuadro.getAttribute("allow") || "");
      f.style.cssText = "border:0;width:100vw;height:100vh;display:block";
      f.addEventListener("load", function () { var x = ondeEsta(f); if (x) urlFlutuante = x; });
      w.document.body.appendChild(f);
      teleQuadro.setAttribute("src", "about:blank");
      avisoSala(true); barraSala(false);
      w.addEventListener("pagehide", function () { if (flutuando === w) { flutuando = null; barraSala(false); } });
    }).catch(function () {});
  }
  function trazerSala() {
    var w = flutuando, u = urlFlutuante || urlAmbiance(salaAberta); flutuando = null; urlFlutuante = null;
    if (w) { try { w.close(); } catch (e) {} }
    teleQuadro.setAttribute("src", u);
    avisoSala(false); barraSala(false);
  }
  function fecharSala() {
    if (flutuando) { var w = flutuando; flutuando = null; try { w.close(); } catch (e) {} }
    urlFlutuante = null;
    avisoSala(false);
    salaAberta = null;
    teleQuadro.setAttribute("src", ladoTele.hidden ? "about:blank" : urlAmbiance(null));
    tituloSala(); barraSala(false);
    document.body.classList.remove("sala-larga");
    mesaHoje(true);
  }
  tituloSala(); barraSala(false);

  /* Abrir consulta (botão em todo cartão de horário): no computador, a aba Ambiance com a consulta e o paciente na
     coluna; no celular e no tablet, o Ambiance da consulta em outra aba. */
  function abrirConsulta(id) {
    if (!id) return;
    if (!mesa()) { window.open(urlAmbiance({ id: id }), "_blank", "noopener"); return; }
    if (painelAtual) fechar();
    var h = horarioDe(id);
    /* A mesma consulta que já está no Ambiance: só mostra (abrirSala não recarrega). Outra: pergunta antes. */
    if ((flutuando ? urlFlutuante : ondeEsta()) === urlAmbiance(h)) { abrirSala(h); return; }
    confirmarTroca(function () { abrirSala(h); }, "Trocar de consulta");
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-consulta]"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    abrirConsulta(b.dataset.consulta);
  }, true);

  /* Coluna do paciente */
  function carregarPacientes() {
    if (pacientes || carregandoPacientes) return;
    carregandoPacientes = true;
    fetch("/area/pacientes", { headers: { Accept: "application/json" } })
      .then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.ok ? r.json() : null; })
      .then(function (j) { pacientes = (j && j.pacientes) || []; carregandoPacientes = false; colRender(); })
      .catch(function () { pacientes = []; carregandoPacientes = false; colRender(); });
  }
  function colRender() {
    if (!colCorpo) return;
    if (novoContato) { colNovo(); return; }
    if (busca.value.trim()) colBusca(); else if (pacienteAberto) colPaciente(); else colLista();
  }
  function linhaPaciente(slug, nome, leg) {
    var sel = pacienteAberto && pacienteAberto.slug === slug;
    return '<li><button class="pac' + (sel ? " sel" : "") + '" type="button" data-pac="' + esc(slug) + '" data-nome="' + esc(nome) + '"><span class="ini" aria-hidden="true">' + esc(iniciais(nome)) +
      '</span><span class="pac-txt"><span class="pac-nome">' + esc(nome) + "</span>" + (leg ? '<span class="leg">' + esc(leg) + "</span>" : "") + "</span></button></li>";
  }
  function proximaDe(slug) { var h = futuros().filter(function (x) { return x.slug === slug; })[0]; return h ? "próxima " + quando(h.inicio) : ""; }
  function colLista() {
    var hojeK = diaChave(new Date().toISOString()), limite = Date.now() + 7 * 864e5, vistos = {}, hj = [], prox = [];
    E.horarios.forEach(function (h) {
      if (!h.slug || h.situacao === "cancelada" || vistos[h.slug] || diaChave(h.inicio) !== hojeK) return;
      vistos[h.slug] = 1; hj.push(h);
    });
    futuros().forEach(function (h) {
      if (!h.slug || vistos[h.slug] || new Date(h.inicio).getTime() > limite) return;
      vistos[h.slug] = 1; prox.push(h);
    });
    var html = "";
    if (hj.length) html += '<h3 class="col-sec">Hoje</h3><ul class="pacs">' + hj.map(function (h) { return linhaPaciente(h.slug, h.paciente, hora(h.inicio) + " · " + h.tipo); }).join("") + "</ul>";
    if (prox.length) html += '<h3 class="col-sec">Próximos 7 dias</h3><ul class="pacs">' + prox.map(function (h) { return linhaPaciente(h.slug, h.paciente, quando(h.inicio)); }).join("") + "</ul>";
    html += '<h3 class="col-sec">Todos</h3>' + (pacientes
      ? (pacientes.length ? '<ul class="pacs">' + pacientes.map(function (p) { return linhaPaciente(p.slug, p.nome, ""); }).join("") + "</ul>" : '<p class="nota-vazia">Nenhum cadastro.</p>')
      : '<p class="nota-vazia">Carregando…</p>');
    colCorpo.innerHTML = html;
  }
  function colBusca() {
    if (!pacientes) { colCorpo.innerHTML = '<p class="nota-vazia">Carregando…</p>'; carregarPacientes(); return; }
    var q = semAcento(busca.value.trim()), qs = q.replace(/\s+/g, "-");
    var achados = pacientes.filter(function (p) { return semAcento(p.nome).indexOf(q) >= 0 || p.slug.indexOf(qs) >= 0; }).slice(0, 80);
    colCorpo.innerHTML = '<h3 class="col-sec">' + (achados.length ? achados.length + (achados.length > 1 ? " pacientes" : " paciente") : "Busca") + "</h3>" +
      (achados.length ? '<ul class="pacs">' + achados.map(function (p) { return linhaPaciente(p.slug, p.nome, proximaDe(p.slug)); }).join("") + "</ul>" : '<p class="nota-vazia">Nenhum paciente com esse nome.</p>') +
      '<button class="link-mini" type="button" data-novo-busca="1" style="margin:0.25rem 0.5rem">Novo contato' + (achados.length ? "" : ": " + esc(busca.value.trim())) + "</button>";
  }
  function abaBtn(id, rot, n) {
    return '<button class="aba" type="button" role="tab" data-aba="' + id + '" aria-selected="' + (colAba === id) + '">' + rot + (n ? ' <span class="n">' + n + "</span>" : "") + "</button>";
  }
  function linhaDoc(attr, icone, titulo, leg, seta) {
    return '<li><button class="doc" type="button" ' + attr + '><span class="doc-ic">' + icone + '</span><span class="doc-txt"><span class="doc-tit">' + esc(titulo) + "</span>" +
      (leg ? '<span class="leg">' + esc(leg) + "</span>" : "") + "</span>" + (seta || "") + "</button></li>";
  }
  function corpoAba() {
    if (colAba === "ficha") return corpoFicha();
    var d = colDados;
    if (!d) return '<p class="nota-vazia">Abrindo a pasta…</p>';
    if (d.erro) return '<p class="nota-vazia">Não consegui abrir a pasta agora.</p>';
    if (colAba === "recibos") {
      if (!d.recibos.length) return '<p class="nota-vazia">Nenhum horário pago.</p>';
      return '<ul class="docs fixo">' + d.recibos.map(function (r, i) {
        return linhaDoc('data-recibo="' + i + '"' + (r.link ? "" : " disabled"), I.recibo, r.titulo, reais(r.valor) + " · " + r.meio + (r.link ? "" : " · sem recibo"), r.link ? I.abrir : "");
      }).join("") + "</ul>";
    }
    var itens = colAba === "receitas" ? d.receitas : d.arquivos, h = "";
    if (colAba === "arquivos" && d.leitura) {
      h += '<ul class="docs fixo">' + linhaDoc('data-leitura="1"', I.leitura, "Leitura do caso", d.leitura.atualizada ? "atualizada em " + fmt(d.leitura.atualizada, { day: "2-digit", month: "2-digit", year: "numeric" }) : "", I.abrir) + "</ul>";
    }
    if (!itens.length) return h + '<p class="nota-vazia">' + (colAba === "receitas" ? "Nenhuma receita na pasta." : "Nenhum arquivo na pasta.") + "</p>";
    var grupo = null;
    itens.forEach(function (x, i) {
      if (x.data !== grupo) { h += (grupo !== null ? "</ul>" : "") + '<h4 class="col-data">' + esc(dataLonga(x.data)) + '</h4><ul class="docs">'; grupo = x.data; }
      h += linhaDoc('data-doc="' + i + '"', ICDOC[x.tipo] || I.documento, x.titulo, x.legenda, x.abre === "texto" ? I.prox : I.abrir);
    });
    return h + "</ul>";
  }
  function colPaciente() {
    var p = pacienteAberto, d = colDados && !colDados.erro ? colDados : null;
    var leg = d ? [d.consultas ? d.consultas + (d.consultas > 1 ? " consultas" : " consulta") : "", d.proxima ? "próxima " + quando(d.proxima.inicio) : ""].filter(Boolean).join(" · ") : "";
    colCorpo.innerHTML = '<button class="voltar" type="button" data-voltar="1">' + I.voltar + "<span>Pacientes</span></button>" +
      '<div class="pac-cab"><span class="ini grande" aria-hidden="true">' + esc(iniciais(p.nome)) + '</span><span class="pac-txt"><strong class="pac-titulo">' + esc(p.nome) + "</strong>" +
      (leg ? '<span class="leg">' + esc(leg) + "</span>" : "") + "</span></div>" +
      '<div class="abas" role="tablist" aria-label="Pasta de ' + esc(p.nome) + '">' + abaBtn("arquivos", "Arquivos", d && d.arquivos.length) + abaBtn("receitas", "Receitas", d && d.receitas.length) +
      abaBtn("recibos", "Recibos", d && d.recibos.length) + abaBtn("ficha", "Ficha") + '</div><div class="aba-corpo" role="tabpanel">' + corpoAba() + "</div>";
  }
  function nomeDoSlug(slug) {
    var h = E.horarios.filter(function (x) { return x.slug === slug; })[0];
    if (h) return h.paciente;
    var p = (pacientes || []).filter(function (x) { return x.slug === slug; })[0];
    return p ? p.nome : slug.split(/[-_]+/).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(" ");
  }
  function marcarPaciente() {
    var u = new URL(location.href);
    if (pacienteAberto) u.searchParams.set("p", pacienteAberto.slug); else u.searchParams.delete("p");
    history.replaceState(null, "", u.pathname + u.search);
  }
  function atualizarSobre() {
    var s = $("sobre"), ini = $("col-ini");
    if (s) { s.hidden = !pacienteAberto; $("sobre-nome").textContent = pacienteAberto ? pacienteAberto.nome : ""; }
    texto.placeholder = pacienteAberto ? "Pergunte sobre " + pacienteAberto.nome : "Escreva sua mensagem";
    if (ini) {
      ini.hidden = !pacienteAberto; ini.textContent = pacienteAberto ? iniciais(pacienteAberto.nome) : "";
      ini.setAttribute("aria-label", pacienteAberto ? "Abrir a coluna: " + pacienteAberto.nome : "Abrir a coluna");
    }
  }
  function abrirPaciente(slug, nome) {
    if (!slug) return;
    var mesmo = !!(pacienteAberto && pacienteAberto.slug === slug);
    pacienteAberto = { slug: slug, nome: nome || nomeDoSlug(slug) };
    if (!mesmo) { colAba = "arquivos"; colDados = null; }
    if (busca.value) busca.value = "";
    marcarPaciente(); atualizarSobre(); colRender();
    if (!conversaId && $("boas-vindas")) mostrarConversa([]);
    if (mesmo && colDados && !colDados.erro) return;
    var n = ++colPedido;
    fetch("/area/pasta/" + encodeURIComponent(slug), { headers: { Accept: "application/json" } })
      .then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.ok ? r.json() : { erro: true }; })
      .then(function (j) { if (!j || n !== colPedido) return; colDados = j; if (j.nome && pacienteAberto) pacienteAberto.nome = j.nome; atualizarSobre(); colRender(); })
      .catch(function () { if (n === colPedido) { colDados = { erro: true }; colRender(); } });
  }
  function fecharPaciente() {
    pacienteAberto = null; colDados = null; colPedido++;
    marcarPaciente(); atualizarSobre(); colRender();
    if (!conversaId && $("boas-vindas")) mostrarConversa([]);
  }
  function recolher(sim) {
    document.body.classList.toggle("recolhida", sim);
    try { localStorage.setItem("dr-coluna-recolhida", sim ? "1" : "0"); } catch (e) {}
  }
  function avisoColuna(t) {
    var c = coluna && coluna.querySelector(".aba-corpo");
    if (c) c.insertAdjacentHTML("afterbegin", '<p class="nota-vazia">' + esc(t) + "</p>");
  }
  function abrirLeitura() {
    if (!pacienteAberto) return;
    var w = window.open("about:blank", "_blank");
    fetch("/area/leitura/" + encodeURIComponent(pacienteAberto.slug), { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.link) { if (w) { w.opener = null; w.location.href = j.link; } else window.open(j.link, "_blank", "noopener"); }
        else { if (w) w.close(); avisoColuna("Não consegui abrir a Leitura do caso agora."); }
      })
      .catch(function () { if (w) w.close(); avisoColuna("Não consegui abrir a Leitura do caso agora."); });
  }
  function abrirLeitor(x) {
    painelAtual = "arquivo"; ultimoFoco = document.activeElement;
    document.querySelectorAll(".cmd").forEach(function (c) { c.setAttribute("aria-expanded", "false"); });
    painelTitulo.textContent = x.titulo + (x.data ? " · " + dataCurta(x.data) : "");
    var url = "/area/arquivo?k=" + encodeURIComponent(x.key);
    painelCorpo.innerHTML = '<p class="leg">' + esc((pacienteAberto ? pacienteAberto.nome + " · " : "") + x.legenda) + "</p>" +
      '<div class="leitor-acoes"><a class="btn-sm claro" href="' + esc(url) + '" target="_blank" rel="noopener">Abrir em outra aba</a><button class="btn-sm claro" type="button" data-perguntar-arq="1">Perguntar sobre este arquivo</button></div>' +
      '<div class="leitor" id="leitor"><p class="nota">Carregando…</p></div>';
    painelCorpo.onclick = function (ev) {
      var b = ev.target.closest("button"); if (!b || !b.dataset.perguntarArq) return;
      fechar();
      texto.value = "Sobre " + x.titulo.charAt(0).toLowerCase() + x.titulo.slice(1) + (x.data ? " de " + dataCurta(x.data) : "") + ": ";
      ajustar(); texto.focus();
    };
    veu.hidden = false; painel.hidden = false;
    requestAnimationFrame(function () { painel.classList.add("largo"); veu.classList.add("aberto"); painel.classList.add("aberto"); $("painel-fechar").focus(); });
    fetch(url).then(function (r) { if (!r.ok) throw new Error("falha"); return r.text(); }).then(function (t) {
      var el = $("leitor"); if (!el || painelAtual !== "arquivo") return;
      if (/\.json$/i.test(x.key)) { var bonito = t; try { bonito = JSON.stringify(JSON.parse(t), null, 2); } catch (e) {} el.innerHTML = "<pre>" + esc(bonito) + "</pre>"; }
      else if (/\.(md|markdown)$/i.test(x.key)) el.innerHTML = '<div class="agente"><div class="bolha">' + md(t) + "</div></div>";
      else el.innerHTML = '<div class="texto-arq">' + esc(t) + "</div>";
    }).catch(function () { var el = $("leitor"); if (el) el.innerHTML = '<p class="nota">Não consegui abrir o arquivo agora.</p>'; });
  }

  if (coluna) coluna.addEventListener("click", function (ev) {
    var b = ev.target.closest("button"); if (!b || b.disabled) return;
    if (b.id === "col-recolher") { recolher(true); return; }
    if (b.dataset.expandir) { recolher(false); if (b.dataset.expandir === "busca") busca.focus(); return; }
    if (b.dataset.pac) { abrirPaciente(b.dataset.pac, b.dataset.nome); return; }
    if (b.dataset.voltar) { fecharPaciente(); busca.focus(); return; }
    if (b.dataset.aba) { colAba = b.dataset.aba; colRender(); var t = coluna.querySelector('[data-aba="' + colAba + '"]'); if (t) t.focus(); return; }
    if (b.dataset.leitura) { abrirLeitura(); return; }
    if (b.dataset.recibo && colDados) { var r = colDados.recibos[+b.dataset.recibo]; if (r && r.link) window.open(r.link, "_blank", "noopener"); return; }
    if (b.dataset.doc && colDados) {
      var x = (colAba === "receitas" ? colDados.receitas : colDados.arquivos)[+b.dataset.doc]; if (!x) return;
      if (x.abre === "texto") abrirLeitor(x); else window.open("/area/arquivo?k=" + encodeURIComponent(x.key), "_blank", "noopener");
    }
  });
  if (busca) {
    busca.addEventListener("focus", carregarPacientes);
    busca.addEventListener("input", function () { colRender(); });
    busca.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && busca.value) { e.stopPropagation(); busca.value = ""; colRender(); }
      if (e.key === "Enter") { var f = colCorpo.querySelector("[data-pac]"); if (f && busca.value.trim()) { e.preventDefault(); abrirPaciente(f.dataset.pac, f.dataset.nome); } }
    });
  }
  if (hojeEl) hojeEl.addEventListener("click", function (ev) {
    var b = ev.target.closest("button, a"); if (!b) return;
    if (b.id === "tele-fora") { b.href = urlAtual(); setTimeout(fecharSala, 300); return; }
    if (b.tagName === "A") return;
    if (b.dataset.lado) { trocarLado(b.dataset.lado); return; }
    if (b.dataset.sair) { confirmarTroca(fecharSala, "Fechar a tela"); return; }
    if (b.dataset.sairSim) { var acao = pendente; barraSala(false); if (acao) acao(); return; }
    if (b.dataset.sairNao) { barraSala(false); return; }
    if (b.dataset.flutuar) { flutuarSala(); return; }
    if (b.dataset.trazer) { trazerSala(); return; }
    if (b.dataset.rsem) {
      var d0 = new Date(railDia + "T12:00:00Z"); d0.setUTCDate(d0.getUTCDate() + 7 * +b.dataset.rsem);
      railDia = d0.toISOString().slice(0, 10); railMes = railDia.slice(0, 7); mesaHoje(true);
      var q = hojeEl.querySelector('[data-rsem="' + b.dataset.rsem + '"]'); if (q) q.focus(); return;
    }
    if (b.dataset.rmes) {
      var p = railMes.split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1 + +b.dataset.rmes, 1)), qual = b.dataset.rmes;
      railMes = d.toISOString().slice(0, 7); mesaHoje(true);
      var m = hojeEl.querySelector('[data-rmes="' + qual + '"]'); if (m) m.focus(); return;
    }
    if (b.dataset.rdia) { railDia = b.dataset.rdia; railMes = railDia.slice(0, 7); mesaHoje(true); var n = hojeEl.querySelector('[data-rdia="' + railDia + '"]'); if (n) n.focus(); return; }
    if (b.dataset.pac) { abrirPaciente(b.dataset.pac, b.dataset.nome); texto.focus(); return; }
    if (b.dataset.abrir) abrir(b.dataset.abrir);
  });
  var topoConversas = $("topo-conversas");
  if (topoConversas) topoConversas.addEventListener("click", function () { if (painelAtual === "conversas") fechar(); else abrir("conversas"); });
  var sobreTirar = $("sobre-tirar");
  if (sobreTirar) sobreTirar.addEventListener("click", function () { fecharPaciente(); texto.focus(); });

  try { if (localStorage.getItem("dr-coluna-recolhida") === "1") document.body.classList.add("recolhida"); } catch (e) {}
  function alca(classe, lado, rotulo) {
    var a = document.createElement("div");
    a.className = "alca " + classe; a.tabIndex = 0;
    a.setAttribute("role", "separator"); a.setAttribute("aria-orientation", "vertical"); a.setAttribute("aria-label", rotulo);
    a.title = "Arraste para mudar a largura. Dois cliques voltam ao normal.";
    function sala() { return lado === "lado" && document.body.classList.contains("sala-larga"); }
    function prop() { return lado === "col" ? "--col-usuario" : sala() ? "--larg-sala" : "--larg-lado"; }
    function chave() { return lado === "col" ? "dr-larg-col" : sala() ? "dr-larg-sala" : "dr-larg-lado"; }
    function limitar(w) {
      var min = lado === "col" ? 224 : 300;
      var max = lado === "col" ? Math.min(560, innerWidth * 0.35) : innerWidth - 360 - (coluna ? coluna.getBoundingClientRect().width : 0);
      return Math.max(min, Math.min(Math.max(min, max), w));
    }
    function por(w) { w = Math.round(limitar(w)); document.body.style.setProperty(prop(), w + "px"); try { localStorage.setItem(chave(), String(w)); } catch (e) {} }
    a.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      e.preventDefault(); a.setPointerCapture(e.pointerId); a.classList.add("ativa"); document.body.classList.add("arrastando");
      function mover(ev) { por(lado === "col" ? ev.clientX : innerWidth - ev.clientX); }
      function soltar() {
        a.classList.remove("ativa"); document.body.classList.remove("arrastando");
        a.removeEventListener("pointermove", mover); a.removeEventListener("pointerup", soltar); a.removeEventListener("pointercancel", soltar);
      }
      a.addEventListener("pointermove", mover); a.addEventListener("pointerup", soltar); a.addEventListener("pointercancel", soltar);
    });
    a.addEventListener("dblclick", function () { document.body.style.removeProperty(prop()); try { localStorage.removeItem(chave()); } catch (e) {} });
    a.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      var w = (lado === "col" ? coluna : hojeEl).getBoundingClientRect().width;
      por(w + (e.key === "ArrowRight" ? 16 : -16) * (lado === "col" ? 1 : -1));
    });
    return a;
  }
  if (coluna) coluna.appendChild(alca("alca-col", "col", "Largura da coluna de pacientes"));
  if (hojeEl) hojeEl.appendChild(alca("alca-lado", "lado", "Largura da agenda e da teleconsulta"));
  try {
    [["dr-larg-col", "--col-usuario"], ["dr-larg-lado", "--larg-lado"], ["dr-larg-sala", "--larg-sala"]].forEach(function (x) {
      var v = +localStorage.getItem(x[0]); if (v > 0) document.body.style.setProperty(x[1], v + "px");
    });
  } catch (e) {}
  function entrarMesa() { if (!mesa()) return; carregarPacientes(); colRender(); mesaHoje(true); }
  if (MESA.addEventListener) MESA.addEventListener("change", entrarMesa); else if (MESA.addListener) MESA.addListener(entrarMesa);
  (function () { var p = new URL(location.href).searchParams.get("p"); if (p && mesa()) abrirPaciente(p, nomeDoSlug(p)); })();
  entrarMesa();
`;
