/**
 * Página do médico: topo compacto no computador, janelas de Arquivos e Perfil, e a cor da página.
 *
 * Topo (≥ 1080 px): só ícones — Arquivos (o wai-bucket inteiro, por pasta), Conversas, Nova conversa e o Perfil
 * (iniciais). "Sair" fica dentro do Perfil. No celular o topo continua como está.
 * Arquivos: navega pelas pastas do bucket (abre na pasta do paciente aberto na coluna), filtra pelo nome e mostra o
 * arquivo ao lado: texto, imagem e áudio na própria janela; o resto abre em outra aba.
 * Perfil: memória do agente desta página, briefings da manhã e encerramentos do dia (medico/briefings/ e
 * medico/encerramentos/), cor da página e a coluna de pacientes aberta ou recolhida.
 * Cor da página (data-cor no <html>): esmeralda (contraparte do índigo da página do paciente). Vale para o celular também.
 *
 * JANELAS_SCRIPT roda dentro do script da página (app.ts), depois de MESA_SCRIPT.
 */

export const CORES = {
  /** Contraparte verde do índigo da página do paciente: mesma luminosidade (50%), matiz esmeralda */
  esmeralda: "oklch(50% 0.113 162)",
} as const;

/** Vai no <head>: a cor é uma só (esmeralda); apaga a escolha antiga guardada no navegador. */
export const COR_CABECA = `<script>try{localStorage.removeItem("dr-cor")}catch(e){}</script>`;

export const JANELAS_CSS = `
/* ── Cor da página: ação principal, mensagem do médico, item escolhido, foco e o ícone do topo ── */
:root:root[data-cor] { --acento: ${CORES.esmeralda}; }
:root:root[data-cor] {
  --acento-hover: color-mix(in oklab, var(--acento) 86%, black);
  --acento-press: color-mix(in oklab, var(--acento) 74%, black);
  --acento-suave: color-mix(in oklab, var(--acento) 9%, white);
  --acento-linha: color-mix(in oklab, var(--acento) 38%, white);
  --foco: 0 0 0 3px color-mix(in oklab, var(--acento) 20%, transparent);
}
:root:root[data-cor] .fg-btn:is(.fg-btn--default, .fg-btn--graphite) { background: var(--acento); color: #fff; }
:root:root[data-cor] .fg-btn:is(.fg-btn--default, .fg-btn--graphite) svg { color: #fff; }
:root:root[data-cor] .fg-btn:is(.fg-btn--default, .fg-btn--graphite):hover { background: var(--acento-hover); }
:root:root[data-cor] .fg-btn:is(.fg-btn--default, .fg-btn--graphite):active { background: var(--acento-press); }
:root:root[data-cor] .fg-btn:is(.fg-btn--default, .fg-btn--graphite):disabled { background: var(--acento); color: #fff; }
:root:root[data-cor] .fg-msg-user { background: var(--acento); color: #fff; border-color: transparent; }
:root:root[data-cor] .fg-msg-user a { color: inherit; }
:root:root[data-cor] .fg-nav-item.fg-nav-item--active,
:root:root[data-cor] .fg-nav-item.fg-nav-item--active:hover { background: var(--acento-suave); color: var(--acento); }
:root:root[data-cor] .fg-nav-item.fg-nav-item--active svg { color: var(--acento); }
:root:root[data-cor] .dia.hoje { box-shadow: inset 0 0 0 1px var(--acento); }
:root:root[data-cor] .editando { border-color: var(--acento-linha); }
:root:root[data-cor] .fg-btn.fg-btn:focus-visible { outline-color: var(--acento); }
:root:root[data-cor] :is(button, a).fg-panel:focus-visible { box-shadow: var(--sombra-1), 0 0 0 3px color-mix(in oklab, var(--acento) 30%, transparent); }
:root:root[data-cor] .fg-composer-box.fg-composer-box:focus-within { border-color: var(--acento-linha); box-shadow: var(--foco); }
:root:root[data-cor] .busca:focus-within { border-color: var(--acento-linha); }
:root:root[data-cor] .quem-ic { color: var(--acento); }
:root:root[data-cor] :is(.aba, .lado-aba)[aria-selected="true"] { color: var(--acento); border-bottom-color: var(--acento); }
:root:root[data-cor] .pac.sel { box-shadow: 0 0 0 1px var(--acento-linha); }
:root:root[data-cor] :is(.pac.sel .ini, .ini.grande, button.ini, .perfil-ini, .perfil-btn) { background: var(--acento-suave); border-color: var(--acento-linha); color: var(--acento); }
:root:root[data-cor] .sobre { border-color: var(--acento-linha); }
:root:root[data-cor] .sobre strong { color: var(--acento); }
:root:root[data-cor] .migalhas button[aria-current="true"] { color: var(--acento); }
:root:root[data-cor] .doc[data-sel] { box-shadow: 0 0 0 1px var(--acento-linha); }

/* Fio de luz no topo da página, na cor da página */
.app-top { position: relative; }
.app-top::before { content: ""; position: absolute; top: 0; left: 15%; right: 15%; height: 1px; z-index: 1; pointer-events: none; background: linear-gradient(90deg, transparent, var(--acento, var(--zinco-400)) 22%, var(--acento, var(--zinco-400)) 78%, transparent); box-shadow: 0 0 6px color-mix(in oklab, var(--acento, #888) 40%, transparent); }
/* Coluna de pacientes com um toque da cor */
:root:root[data-cor] .coluna { background: color-mix(in oklab, var(--acento) 5%, #fcfcfc); }
:root:root[data-cor] .coluna :is(.pac, .doc):hover:not(:disabled) { background: color-mix(in oklab, var(--acento) 10%, #fff); }

@media (max-width: 767px) {
  :root:root .cmds { grid-template-columns: repeat(4, auto); justify-content: space-between; }
  :root:root .cmd { gap: 0.375rem; padding: 0 0.375rem; font-size: 0.78rem; }
}

/* ── Topo no computador: mais baixo, só ícones ── */
@media (min-width: 1080px) {
  :root:root .so-celular { display: none !important; }
  .app-top-inner { height: 3.5rem; }
  .quem .nome { font-size: 1.25rem; }
  :root:root .quem-ic svg { width: 8px; height: 23px; }
  .topo-acoes { gap: 0.125rem; }
  :root:root #nova { width: 2.25rem; height: 2.25rem; min-height: 2.25rem; padding: 0; justify-content: center; margin-left: 0.375rem; }
  :root:root #nova .rotulo { display: none; }
}
:root:root .topo-ic { width: 2.25rem; height: 2.25rem; color: var(--zinco-700); }
:root:root .topo-ic svg { width: 1.125rem; height: 1.125rem; }
.perfil-btn { align-items: center; justify-content: center; width: 2.25rem; height: 2.25rem; margin-left: 0.5rem; padding: 0; border-radius: 999px; border: 1px solid var(--zinco-200); background: #fff; color: var(--zinco-800); cursor: pointer; font: 500 11px/1 "Lexend", ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.04em; transition: background-color 0.15s, box-shadow 0.15s; }
.perfil-btn:hover { box-shadow: 0 0 0 3px var(--zinco-100); }
.perfil-btn:focus-visible { outline: 2px solid var(--zinco-400); outline-offset: 2px; }

/* ── Janela (Arquivos e Perfil): por cima da página, sombra grande ── */
.janela-veu { position: fixed; inset: 0; z-index: 60; background: rgb(250 250 250 / 0.6); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); opacity: 0; transition: opacity 0.2s; }
.janela-veu.aberto { opacity: 1; }
.janela { position: fixed; z-index: 61; left: 50%; top: 50%; width: min(72rem, calc(100vw - 2.5rem)); height: min(46rem, calc(100dvh - 2.5rem)); display: grid; grid-template-rows: auto minmax(0, 1fr); overflow: hidden; background: #fff; border: 1px solid var(--zinco-200); border-radius: 1.25rem; box-shadow: var(--sombra-2); opacity: 0; transform: translate(-50%, -48%) scale(0.985); transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.2s; }
.janela.aberto { opacity: 1; transform: translate(-50%, -50%); }
.janela.estreita { width: min(40rem, calc(100vw - 2.5rem)); }
.janela-topo { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.875rem 0.875rem 0.75rem 1.5rem; border-bottom: 1px solid var(--zinco-200); }
.janela-topo h2 { margin: 0; font: 300 18px/1.2 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.janela-corpo { min-height: 0; display: grid; overflow: hidden; }
@media (max-width: 767px) {
  .janela, .janela.estreita { left: 0; right: 0; top: auto; bottom: 0; width: 100%; height: calc(100dvh - 2.5rem); border-radius: 1.25rem 1.25rem 0 0; border-bottom: 0; opacity: 1; transform: translateY(100%); padding-bottom: env(safe-area-inset-bottom); }
  .janela.aberto { transform: none; }
  .arq { grid-template-columns: minmax(0, 1fr); }
  .arq-lista { border-right: 0; }
  .arq-ver { display: none; }
  .arq.vendo .arq-lista { display: none; }
  .arq.vendo .arq-ver { display: grid; }
  .perfil-cab { padding: 1rem 1.25rem 0.75rem; }
  .perfil .abas { margin: 0 1.25rem; }
  .perfil-corpo { padding: 1rem 1.25rem 1.25rem; }
  /* iOS: campo de digitação menor que 16 px faz o Safari dar zoom ao focar. */
  :root:root .busca input { font-size: 16px; }
}
.arq-voltar { display: none; }
@media (max-width: 767px) { .arq-voltar { display: inline-flex; } }
@media (prefers-reduced-motion: reduce) { .janela, .janela-veu { transition: none; } }

/* Arquivos */
.arq { display: grid; grid-template-columns: minmax(17rem, 25rem) minmax(0, 1fr); min-height: 0; }
.arq-lista { display: grid; grid-template-rows: auto auto minmax(0, 1fr); min-height: 0; background: #fcfcfc; border-right: 1px solid var(--zinco-200); }
.migalhas { display: flex; flex-wrap: wrap; align-items: center; gap: 0.125rem; padding: 0.875rem 0.875rem 0.25rem; color: var(--muted-foreground); font: 400 12px/1.3 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; }
.migalhas button { border: 0; background: none; padding: 0.25rem 0.375rem; border-radius: 0.5rem; cursor: pointer; color: inherit; font: inherit; overflow-wrap: anywhere; text-align: left; }
.migalhas button:hover { background: var(--zinco-100); color: var(--foreground); }
.migalhas button[aria-current="true"] { color: var(--foreground); font-weight: 500; }
.migalhas .sep { color: var(--zinco-300); }
.arq-lista .busca { margin: 0.375rem 0.875rem 0.5rem; }
.arq-itens { overflow-y: auto; overscroll-behavior: contain; padding: 0 0.625rem 1rem; align-content: start; }
.doc[data-sel] { background: #fff; box-shadow: 0 0 0 1px var(--zinco-200); }
.arq-itens .link-mini { margin: 0.5rem; }
.arq-ver { min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 1.25rem 1.5rem 2rem; display: grid; gap: 0.875rem; align-content: start; }
.arq-ver h3 { margin: 0; font: 500 17px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; overflow-wrap: anywhere; }
.arq-ver .leg { overflow-wrap: anywhere; }
.arq-ver img { display: block; max-width: 100%; height: auto; border-radius: 0.75rem; border: 1px solid var(--zinco-200); }
.arq-ver audio { width: 100%; }

/* Perfil */
.perfil { display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; min-height: 0; }
.perfil-cab { display: flex; align-items: center; gap: 0.875rem; padding: 1.25rem 1.5rem 1rem; }
.perfil-ini { flex: none; width: 3rem; height: 3rem; border-radius: 999px; display: grid; place-items: center; background: var(--zinco-100); border: 1px solid var(--zinco-200); color: var(--zinco-800); font: 500 14px/1 "Lexend", ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.04em; }
.perfil .abas { margin: 0 1.5rem; }
.perfil-corpo { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 1rem 1.5rem 1.5rem; display: grid; gap: 0.75rem; align-content: start; }
.perfil-corpo .col-sec { margin: 0.5rem 0 0; }
.perfil-corpo .agente .bolha { max-width: none; padding: 0; }
.perfil-pe { display: flex; justify-content: flex-end; align-items: center; gap: 0.75rem; padding: 0.875rem 1.5rem; border-top: 1px solid var(--zinco-200); }
.escolhas { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.escolha { display: inline-flex; align-items: center; gap: 0.625rem; padding: 0.5rem 0.875rem 0.5rem 0.625rem; border: 1px solid var(--zinco-200); border-radius: 0.875rem; background: #fff; cursor: pointer; color: var(--foreground); font: 400 13px/1 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; transition: border-color 0.15s, box-shadow 0.15s; }
.escolha i { width: 1.375rem; height: 1.375rem; border-radius: 999px; background: var(--c, var(--zinco-200)); }
.escolha:hover { border-color: var(--zinco-300); }
.escolha[aria-pressed="true"] { border-color: var(--zinco-800); box-shadow: 0 0 0 1px var(--zinco-800); }
.escolha:focus-visible { outline: 2px solid var(--zinco-400); outline-offset: 2px; }
`;

export const JANELAS_SCRIPT = String.raw`
  /* ── Janelas do topo: Arquivos e Perfil ── */
  var janela = $("janela"), janelaVeu = $("janela-veu"), janelaTitulo = $("janela-titulo"), janelaCorpo = $("janela-corpo"), janelaAtual = null, janelaFoco = null;
  var AUDIO_RE = /\.(m4a|mp3|wav|webm|ogg|oga|opus|aac|flac)$/i, TEXTO_RE = /\.(md|markdown|txt|json|csv|log|ya?ml)$/i, IMG_RE = /\.(png|jpe?g|webp|gif)$/i;
  function abrirJanela(tipo, titulo, html, estreita) {
    janelaAtual = tipo; janelaFoco = document.activeElement;
    janelaTitulo.textContent = titulo; janelaCorpo.innerHTML = html;
    janela.classList.toggle("estreita", !!estreita);
    janelaVeu.hidden = false; janela.hidden = false;
    requestAnimationFrame(function () { janelaVeu.classList.add("aberto"); janela.classList.add("aberto"); $("janela-fechar").focus(); });
  }
  function fecharJanela() {
    if (!janelaAtual) return;
    janelaAtual = null; janelaVeu.classList.remove("aberto"); janela.classList.remove("aberto");
    setTimeout(function () { if (!janelaAtual) { janelaVeu.hidden = true; janela.hidden = true; janelaCorpo.innerHTML = ""; } }, 230);
    if (janelaFoco && janelaFoco.focus) janelaFoco.focus();
  }
  function textoDoArquivo(key, t) {
    if (/\.json$/i.test(key)) { var bonito = t; try { bonito = JSON.stringify(JSON.parse(t), null, 2); } catch (e) {} return "<pre>" + esc(bonito) + "</pre>"; }
    if (/\.(md|markdown)$/i.test(key)) return '<div class="agente"><div class="bolha">' + md(t) + "</div></div>";
    return '<div class="texto-arq">' + esc(t) + "</div>";
  }
  function tamanho(n) { n = n || 0; return n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1).replace(".", ",") + " MB"; }
  function nomeDe(key) { var p = key.replace(/\/$/, "").split("/"); return p[p.length - 1] || key; }

  /* Arquivos. Em modo de escolha (escolher = true, aberto pelo botão + da caixa), tocar num arquivo o anexa à mensagem
     em vez de abrir a visualização; fora dele a janela fica exatamente como sempre. */
  var arqPrefixo = "", arqItens = [], arqCursor = null, arqSel = null, arqEscolha = false;
  function notaArq() { return arqEscolha ? "Toque num arquivo para anexá-lo à mensagem." : "Escolha um arquivo para ver aqui."; }
  function abrirArquivos(prefixo, escolher) {
    arqEscolha = !!escolher;
    abrirJanela("arquivos", arqEscolha ? "Anexar do wai-bucket" : "Arquivos",
      '<div class="arq" id="arq-raiz"><div class="arq-lista"><nav class="migalhas" id="arq-migalhas" aria-label="Pasta"></nav>' +
      '<label class="busca"><span class="sr">Filtrar nesta pasta</span>' + I.buscar + '<input id="arq-filtro" type="search" placeholder="Filtrar nesta pasta" autocomplete="off" spellcheck="false" /></label>' +
      '<ul class="arq-itens docs" id="arq-itens"></ul></div><div class="arq-ver" id="arq-ver"><p class="nota-vazia">' + notaArq() + "</p></div></div>");
    $("arq-filtro").addEventListener("input", desenharArq);
    irPara(prefixo || "");
  }
  function irPara(prefixo, mais) {
    if (!mais) {
      var raiz = $("arq-raiz"); if (raiz) raiz.classList.remove("vendo");
      arqPrefixo = prefixo; arqItens = []; arqCursor = null; arqSel = null;
      var f = $("arq-filtro"); if (f) f.value = "";
      var v = $("arq-ver"); if (v) v.innerHTML = '<p class="nota-vazia">' + notaArq() + "</p>";
      var l = $("arq-itens"); if (l) l.innerHTML = '<li><p class="nota-vazia">Carregando…</p></li>';
    }
    desenharMigalhas();
    var alvo = arqPrefixo;
    fetch("/area/bucket?prefix=" + encodeURIComponent(arqPrefixo) + (mais && arqCursor ? "&cursor=" + encodeURIComponent(arqCursor) : ""), { headers: { Accept: "application/json" } })
      .then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.ok ? r.json() : null; })
      .then(function (j) {
        if (alvo !== arqPrefixo || janelaAtual !== "arquivos") return;
        if (!j) { var l = $("arq-itens"); if (l) l.innerHTML = '<li><p class="nota-vazia">Não consegui abrir esta pasta agora.</p></li>'; return; }
        arqItens = arqItens.concat((j.pastas || []).map(function (p) { return { pasta: true, key: p }; }),
          (j.arquivos || []).map(function (a) { return { pasta: false, key: a.key, tamanho: a.tamanho, data: a.data }; }));
        arqCursor = j.cursor || null; desenharArq();
      })
      .catch(function () { var l = $("arq-itens"); if (l) l.innerHTML = '<li><p class="nota-vazia">Não consegui abrir esta pasta agora.</p></li>'; });
  }
  function desenharMigalhas() {
    var m = $("arq-migalhas"); if (!m) return;
    var partes = arqPrefixo.split("/").filter(Boolean), acc = "";
    var h = '<button type="button" data-ir=""' + (partes.length ? "" : ' aria-current="true"') + ">Tudo</button>";
    partes.forEach(function (p, i) { acc += p + "/"; h += '<span class="sep" aria-hidden="true">/</span><button type="button" data-ir="' + esc(acc) + '"' + (i === partes.length - 1 ? ' aria-current="true"' : "") + ">" + esc(p) + "</button>"; });
    m.innerHTML = h;
  }
  function icArq(key) { return IMG_RE.test(key) ? I.imagem : AUDIO_RE.test(key) ? I.mic : I.documento; }
  function desenharArq() {
    var l = $("arq-itens"); if (!l) return;
    var q = semAcento(($("arq-filtro") || { value: "" }).value.trim());
    var vis = [];
    arqItens.forEach(function (x, i) { if (!q || semAcento(nomeDe(x.key)).indexOf(q) >= 0) vis.push(i); });
    if (!vis.length) { l.innerHTML = '<li><p class="nota-vazia">' + (arqItens.length ? "Nada com esse nome nesta pasta." : "Pasta vazia.") + "</p></li>"; return; }
    l.innerHTML = vis.map(function (i) {
      var x = arqItens[i];
      if (x.pasta) return linhaDoc('data-arq="' + i + '"', I.pasta, nomeDe(x.key), "pasta", I.prox);
      var d = x.data ? fmt(x.data, { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
      return linhaDoc('data-arq="' + i + '"' + (arqSel === x.key ? " data-sel" : ""), icArq(x.key), nomeDe(x.key), [tamanho(x.tamanho), d].filter(Boolean).join(" · "), "");
    }).join("") + (arqCursor ? '<li><button class="link-mini" type="button" data-mais="1">Mostrar mais</button></li>' : "");
  }
  function verArq(x) {
    arqSel = x.key; desenharArq();
    var v = $("arq-ver"); if (!v) return;
    var url = "/area/arquivo?k=" + encodeURIComponent(x.key);
    var pasta = x.key.slice(0, x.key.lastIndexOf("/") + 1);
    var meta = [pasta, tamanho(x.tamanho), x.data ? fmt(x.data, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""].filter(Boolean).join(" · ");
    var raiz = $("arq-raiz"); if (raiz) raiz.classList.add("vendo");
    var h = '<button class="voltar arq-voltar" type="button" data-arq-voltar="1">' + I.voltar + "<span>" + esc(nomeDe(arqPrefixo) || "Tudo") + "</span></button>" +
      "<h3>" + esc(nomeDe(x.key)) + '</h3><p class="leg">' + esc(meta) + "</p>" +
      '<div class="leitor-acoes"><a class="btn-sm claro" href="' + esc(url) + '" target="_blank" rel="noopener">Abrir em outra aba</a><button class="btn-sm claro" type="button" data-perguntar-key="1">Perguntar sobre este arquivo</button></div>';
    if (IMG_RE.test(x.key)) h += '<img alt="" src="' + esc(url) + '" />';
    else if (AUDIO_RE.test(x.key)) h += '<audio controls preload="metadata" src="' + esc(url) + '"></audio>';
    else if (TEXTO_RE.test(x.key) && (x.tamanho || 0) <= 3000000) h += '<div class="leitor" id="arq-texto"><p class="nota">Carregando…</p></div>';
    else h += '<p class="nota-vazia">Este arquivo abre em outra aba.</p>';
    v.innerHTML = h; v.scrollTop = 0;
    if (!$("arq-texto")) return;
    fetch(url).then(function (r) { if (!r.ok) throw new Error("falha"); return r.text(); })
      .then(function (t) { var el = $("arq-texto"); if (el && arqSel === x.key) el.innerHTML = textoDoArquivo(x.key, t); })
      .catch(function () { var el = $("arq-texto"); if (el) el.innerHTML = '<p class="nota">Não consegui abrir o arquivo agora.</p>'; });
  }
  /* Modo de escolha (botão + da caixa): o arquivo tocado vira o anexo da mensagem — só a chave vai ao servidor. */
  function escolherArqBucket(x) {
    escolherAnexoBucket({ key: x.key, nome: nomeDe(x.key), tamanho: x.tamanho || 0 });
    fecharJanela();
  }

  /* Configurações (antes Perfil) */
  var perfilAba = "modelo", briefings = null, perfilLendo = null;
  function abrirPerfil() {
    perfilLendo = null;
    abrirJanela("perfil", "Configurações",
      '<div class="perfil"><div class="perfil-cab"><span class="perfil-ini" aria-hidden="true">GM</span><span class="pac-txt"><strong class="pac-titulo">Dr. Gustavo Mendes e Silva</strong>' +
      '<span class="leg">Página do médico · CRM 218133/SP</span></span></div><div class="abas" role="tablist" id="perfil-abas"></div><div class="perfil-corpo" id="perfil-corpo"></div>' +
      '<div class="perfil-pe"><form method="post" action="/sair" style="margin:0"><button class="btn-sm claro" type="submit">Sair</button></form></div></div>', true);
    desenharPerfil();
  }
  function carregarBriefings() {
    Promise.all(["medico/briefings/", "medico/encerramentos/"].map(function (p) {
      return fetch("/area/bucket?prefix=" + encodeURIComponent(p), { headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : { arquivos: [] }; }).catch(function () { return { arquivos: [] }; });
    })).then(function (rs) {
      briefings = [];
      rs.forEach(function (j, i) {
        (j.arquivos || []).forEach(function (a) {
          var m = /(\d{4}-\d{2}-\d{2})\.md$/.exec(a.key);
          if (m) briefings.push({ key: a.key, dia: m[1], tipo: i ? "Encerramento do dia" : "Briefing da manhã", ordem: i });
        });
      });
      briefings.sort(function (a, b) { return b.dia.localeCompare(a.dia) || b.ordem - a.ordem; });
      if (janelaAtual === "perfil" && perfilAba === "briefings") desenharPerfil();
    });
  }
  function desenharPerfil() {
    var a = $("perfil-abas"), c = $("perfil-corpo"); if (!a || !c) return;
    a.innerHTML = [["modelo", "Modelo"], ["ferramentas", "Ferramentas"], ["memoria", "Memória"], ["conexoes", "Conexões"], ["sncr", "SNCR"], ["briefings", "Briefings"], ["pagina", "Esta página"]].map(function (x) {
      return '<button class="aba" type="button" role="tab" data-perfil="' + x[0] + '" aria-selected="' + (perfilAba === x[0]) + '">' + x[1] + "</button>";
    }).join("");
    if (perfilAba === "modelo") {
      c.innerHTML = '<p class="leg">O modelo que responde na conversa desta página. Vale para todas as conversas, no celular e no computador.</p><div class="cfg-lista" id="cfg-modelos" role="radiogroup"><p class="nota">Carregando…</p></div>' +
        '<p class="modelo-grupo">Página do paciente</p><p class="leg">O modelo que responde na conversa da página do paciente (paciente.exemplo.com). Vale para todos os pacientes.</p><div class="cfg-lista" id="cfg-modelos-clientes" role="radiogroup"><p class="nota">Carregando…</p></div>';
      fetch("/area/modelos", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var el = $("cfg-modelos"); if (!el || perfilAba !== "modelo") return;
        if (!j) { el.innerHTML = '<p class="nota-vazia">Não consegui ler os modelos agora.</p>'; return; }
        var h = "", g = "";
        j.modelos.forEach(function (m) {
          if (m.grupo !== g) { g = m.grupo; h += '<p class="modelo-grupo">' + esc(g) + "</p>"; }
          h += '<button class="cfg-item" type="button" role="radio" aria-checked="' + (m.id === j.atual) + '" data-cfg-modelo="' + esc(m.id) + '"><span class="n">' + esc(m.nome) + '</span><span class="d">' + esc(m.nota) + "</span></button>";
        });
        el.innerHTML = h;
        var ec = $("cfg-modelos-clientes");
        if (ec) {
          if (!j.clientes) ec.innerHTML = '<p class="nota-vazia">Não consegui ler o modelo da página do paciente agora.</p>';
          else ec.innerHTML = j.clientes.modelos.map(function (m) {
            return '<button class="cfg-item" type="button" role="radio" aria-checked="' + (m.id === j.clientes.atual) + '" data-cfg-modelo-cliente="' + esc(m.id) + '"><span class="n">' + esc(m.nome) + '</span><span class="d">' + esc(m.nota) + "</span></button>";
          }).join("");
        }
      }).catch(function () {});
      return;
    }
    if (perfilAba === "ferramentas") {
      c.innerHTML = '<p class="leg">O que o agente desta página alcança. Toque numa ferramenta para pedir com ela. Na caixa de texto, / abre esta lista.</p><div class="cfg-lista cfg-ferr" id="cfg-ferr"><p class="nota">Carregando…</p></div>';
      fetch("/area/ferramentas", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var el = $("cfg-ferr"); if (!el || perfilAba !== "ferramentas" || !j) return;
        el.innerHTML = j.ferramentas.map(function (f) { return '<button class="cfg-item" type="button" data-cfg-ferr="' + esc(f.nome) + '"><span class="n">/' + esc(f.nome) + '</span><span class="d">' + esc(f.resumo) + "</span></button>"; }).join("");
      }).catch(function () {});
      return;
    }
    if (perfilAba === "conexoes") {
      c.innerHTML = '<p class="leg">Workers e serviços que o agente desta página alcança.</p><div class="cfg-lista" id="cfg-con"><p class="nota">Carregando…</p></div>';
      fetch("/area/conexoes", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var el = $("cfg-con"); if (!el || perfilAba !== "conexoes" || !j) return;
        el.innerHTML = j.conexoes.map(function (x) { return '<div class="cfg-con"><i class="' + (x.ligado ? "" : "off") + '" aria-label="' + (x.ligado ? "ligado" : "sem ligação") + '"></i><span class="n">' + esc(x.nome) + '</span><span class="d">' + esc(x.oQue) + "</span></div>"; }).join("");
      }).catch(function () {});
      return;
    }
    if (perfilAba === "sncr") {
      c.innerHTML = '<p class="leg">Numeração de receitas de controle especial e notificações (Anvisa). A Anvisa não deixa a conta ficar ligada: o acesso pelo gov.br vale minutos. Por isso cada entrada já traz um estoque grande de números, e as receitas saem sozinhas até ele acabar. Quando estiver acabando, chega um aviso.</p><div id="cfg-sncr"><p class="nota">Carregando…</p></div>';
      fetch("/area/sncr", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var el = $("cfg-sncr"); if (!el || perfilAba !== "sncr") return;
        if (!j || j.erro) { el.innerHTML = '<p class="nota-vazia">' + esc((j && j.erro) || "Não consegui ler a numeração agora.") + "</p>"; return; }
        var tipos = ["RCE", "RET", "NRA", "NRB", "NRB2", "NRR", "NRT"];
        var linhas = tipos.map(function (t) { return '<div class="cfg-con"><i class="' + (j.saldo[t] > 0 ? "" : "off") + '"></i><span class="n">' + esc(j.nomes[t] || t) + '</span><span class="d">' + (j.saldo[t] || 0) + " números</span></div>"; }).join("");
        var ult = j.ultima_entrada && j.ultima_entrada.erros && j.ultima_entrada.erros.length ? '<p class="leg">Resposta do SNCR na última entrada (' + esc(fmt(j.ultima_entrada.em, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })) + '):</p><ul class="leg">' + j.ultima_entrada.erros.map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul>" : "";
        var espera = j.esperando ? '<p class="leg"><strong>' + j.esperando + " documento(s) esperando numeração.</strong></p>" : "";
        el.innerHTML = espera + ult + '<div class="cfg-lista">' + linhas + '</div><p style="margin:16px 0 0"><a class="btn-sm" href="' + esc(j.entrar) + '">Entrar com gov.br e trazer números</a></p>';
      }).catch(function () { var el = $("cfg-sncr"); if (el) el.innerHTML = '<p class="nota-vazia">Não consegui ler a numeração agora.</p>'; });
      return;
    }
    if (perfilAba === "memoria") {
      c.innerHTML = '<p class="leg">O que o agente desta página guardou das conversas. Para guardar algo de propósito, peça na conversa.</p><div class="leitor" id="perfil-memoria"><p class="nota">Carregando…</p></div>' +
        '<h3 class="col-sec">Memórias guardadas</h3><div class="cfg-lista" id="cfg-memorias"><p class="nota">Carregando…</p></div>';
      fetch("/area/memorias", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var el = $("cfg-memorias"); if (!el || perfilAba !== "memoria") return;
        if (!j || !j.memorias) { el.innerHTML = '<p class="nota-vazia">Não consegui ler as memórias agora.</p>'; return; }
        if (!j.memorias.length) { el.innerHTML = '<p class="nota-vazia">Nenhuma memória guardada.</p>'; return; }
        el.innerHTML = j.memorias.map(function (m) {
          return '<div class="cfg-mem" data-mem="' + esc(m.id) + '"><span class="t">' + esc(m.resumo) + '</span><span class="d">' + esc(m.em ? fmt(m.em, { day: "2-digit", month: "2-digit", year: "numeric" }) : "") + '</span><button class="btn-sm claro" type="button" data-mem-apagar="' + esc(m.id) + '">Apagar</button></div>';
        }).join("");
      }).catch(function () {});
      fetch("/area/memoria", { headers: { Accept: "application/json" } }).then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.ok ? r.json() : null; })
        .then(function (j) { var el = $("perfil-memoria"); if (!el || perfilAba !== "memoria") return; el.innerHTML = j && j.memoria ? '<div class="agente"><div class="bolha">' + md(j.memoria) + "</div></div>" : '<p class="nota-vazia">Nada guardado ainda.</p>'; })
        .catch(function () { var el = $("perfil-memoria"); if (el) el.innerHTML = '<p class="nota-vazia">Não consegui ler a memória agora.</p>'; });
      return;
    }
    if (perfilAba === "briefings") {
      if (perfilLendo) {
        var b = perfilLendo;
        c.innerHTML = '<button class="voltar" type="button" data-briefings="1">' + I.voltar + "<span>Briefings</span></button><h3 class=\"pac-titulo\" style=\"margin:0\">" + esc(b.tipo) + '</h3><p class="leg">' + esc(dataLonga(b.dia)) + '</p><div class="leitor" id="perfil-briefing"><p class="nota">Carregando…</p></div>';
        fetch("/area/arquivo?k=" + encodeURIComponent(b.key)).then(function (r) { if (!r.ok) throw new Error("falha"); return r.text(); })
          .then(function (t) { var el = $("perfil-briefing"); if (el && perfilLendo === b) el.innerHTML = textoDoArquivo(b.key, t); })
          .catch(function () { var el = $("perfil-briefing"); if (el) el.innerHTML = '<p class="nota-vazia">Não consegui abrir agora.</p>'; });
        return;
      }
      if (!briefings) { c.innerHTML = '<p class="nota-vazia">Carregando…</p>'; carregarBriefings(); return; }
      if (!briefings.length) { c.innerHTML = '<p class="nota-vazia">Nenhum briefing ainda.</p>'; return; }
      var h = "", dia = null;
      briefings.slice(0, 40).forEach(function (x, i) {
        if (x.dia !== dia) { h += (dia !== null ? "</ul>" : "") + '<h4 class="col-data">' + esc(dataLonga(x.dia)) + '</h4><ul class="docs">'; dia = x.dia; }
        h += linhaDoc('data-briefing="' + i + '"', I.documento, x.tipo, "", I.prox);
      });
      c.innerHTML = h + "</ul>";
      return;
    }
    var rec = document.body.classList.contains("recolhida");
    c.innerHTML =       '<h3 class="col-sec">Coluna de pacientes</h3><div class="escolhas">' +
      '<button class="escolha" type="button" data-coluna-escolha="aberta" aria-pressed="' + !rec + '">Aberta</button>' +
      '<button class="escolha" type="button" data-coluna-escolha="recolhida" aria-pressed="' + rec + '">Recolhida</button></div>';
  }

  janelaCorpo.addEventListener("click", function (ev) {
    var b = ev.target.closest("button"); if (!b) return;
    if (janelaAtual === "arquivos") {
      if (b.dataset.ir != null) { irPara(b.dataset.ir); return; }
      if (b.dataset.mais) { irPara(arqPrefixo, true); return; }
      if (b.dataset.arqVoltar) { var raiz = $("arq-raiz"); if (raiz) raiz.classList.remove("vendo"); return; }
      if (b.dataset.arq != null) { var x = arqItens[+b.dataset.arq]; if (!x) return; if (x.pasta) irPara(x.key); else if (arqEscolha) escolherArqBucket(x); else verArq(x); return; }
      if (b.dataset.perguntarKey && arqSel) { var k = arqSel; fecharJanela(); texto.value = 'Sobre o arquivo "' + k + '": '; ajustar(); texto.focus(); }
      return;
    }
    if (janelaAtual === "perfil") {
      if (b.dataset.perfil) { perfilAba = b.dataset.perfil; perfilLendo = null; desenharPerfil(); var t = janelaCorpo.querySelector('[data-perfil="' + perfilAba + '"]'); if (t) t.focus(); return; }
      if (b.dataset.briefing != null && briefings) { perfilLendo = briefings[+b.dataset.briefing] || null; desenharPerfil(); return; }
      if (b.dataset.briefings) { perfilLendo = null; desenharPerfil(); return; }
      if (b.dataset.colunaEscolha) { recolher(b.dataset.colunaEscolha === "recolhida"); desenharPerfil(); }
      if (b.dataset.cfgModeloCliente) {
        var fdc = new FormData(); fdc.append("modelo", b.dataset.cfgModeloCliente);
        janelaCorpo.querySelectorAll("[data-cfg-modelo-cliente]").forEach(function (x) { x.setAttribute("aria-checked", String(x === b)); });
        fetch("/area/modelos-clientes", { method: "POST", body: fdc }).then(function () { if (janelaAtual === "perfil" && perfilAba === "modelo") desenharPerfil(); });
        return;
      }
      if (b.dataset.cfgModelo) {
        var fdm = new FormData(); fdm.append("modelo", b.dataset.cfgModelo);
        janelaCorpo.querySelectorAll("[data-cfg-modelo]").forEach(function (x) { x.setAttribute("aria-checked", String(x === b)); });
        fetch("/area/modelos", { method: "POST", body: fdm }).then(function () { if (janelaAtual === "perfil" && perfilAba === "modelo") desenharPerfil(); });
        return;
      }
      if (b.dataset.cfgFerr) { fecharJanela(); texto.value = "/" + b.dataset.cfgFerr + " "; ajustar(); texto.focus(); return; }
      if (b.dataset.memApagar) {
        if (b.dataset.confirmar !== "1") { b.dataset.confirmar = "1"; b.textContent = "Confirmar"; return; }
        b.disabled = true;
        fetch("/area/memorias/" + encodeURIComponent(b.dataset.memApagar) + "/apagar", { method: "POST" }).then(function (r) {
          if (r.ok) { var row = b.closest(".cfg-mem"); if (row) row.remove(); } else { b.disabled = false; b.textContent = "Não apagou"; }
        }).catch(function () { b.disabled = false; b.textContent = "Não apagou"; });
        return;
      }
    }
  });
  var CORES = ${JSON.stringify(CORES)};
  $("janela-fechar").addEventListener("click", fecharJanela);
  janelaVeu.addEventListener("click", fecharJanela);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && janelaAtual) { e.stopImmediatePropagation(); fecharJanela(); } }, true);
  var topoArquivos = $("topo-arquivos"), topoPerfil = $("topo-perfil");
  if (topoArquivos) topoArquivos.addEventListener("click", function () { abrirArquivos(pacienteAberto ? "patients/" + pacienteAberto.slug + "/" : ""); });
  if (topoPerfil) topoPerfil.addEventListener("click", abrirPerfil);
  document.querySelectorAll(".cmd[data-janela]").forEach(function (c) {
    c.addEventListener("click", function () {
      if (painelAtual) fechar();
      if (c.dataset.janela === "perfil") abrirPerfil(); else abrirArquivos(pacienteAberto ? "patients/" + pacienteAberto.slug + "/" : "");
    });
  });
`;
