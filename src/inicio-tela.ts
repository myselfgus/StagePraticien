/**
 * Tela de entrada (lado da página): cartões curados (GET /area/inicio, src/inicio.ts) e a lista de ferramentas do agente
 * (barra "/" na caixa de texto ou Ctrl/⌘+K). O modelo da conversa se escolhe em Configurações (src/janelas.ts).
 * INICIO_SCRIPT roda dentro do script da página (app.ts) e substitui boasVindas, novaConversa e recarregarDados de lá.
 */

export const INICIO_CSS = `
/* Cartões da entrada: linhas que se completam (sem buraco), cada cartão do tamanho do conteúdo */
:root:root .boas-vindas .cartoes { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: stretch; }
:root:root .boas-vindas .cartoes > .cartao { flex: 1 1 10rem; min-width: 0; display: flex; flex-direction: column; gap: 0.25rem; padding: 0.875rem 1rem; }
:root:root .boas-vindas .cartoes > .cartao strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 15px; line-height: 1.3; }
.boas-vindas .cartoes > .cartao .s { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.cartao-acoes { display: flex; flex-wrap: wrap; gap: 0.375rem; margin-top: auto; padding-top: 0.375rem; position: relative; z-index: 1; }
div.cartao { cursor: default; }
/* Cores dos cartões da entrada (verde é a cor da página: nenhum cartão da entrada é verde) */
.cor-azul { --sinal: #3B82F6; } .cor-violeta { --sinal: #8B5CF6; } .cor-ambar { --sinal: #F59E0B; } .cor-rosa { --sinal: #EC4899; } .cor-ciano { --sinal: #06B6D4; } .cor-laranja { --sinal: #F97316; } .cor-vermelho { --sinal: #EF4444; } .cor-cinza { --sinal: #71717A; }
.leitor-md { font-size: 0.9375rem; line-height: 1.6; padding: 0.25rem var(--gutter, 1.25rem) 1.5rem; }
.leitor-md p { margin: 0 0 0.625rem; }
.leitor-md ul, .leitor-md ol { margin: 0 0 0.625rem; padding-left: 1.25rem; }
.leitor-md h3, .leitor-md h4 { margin: 0.875rem 0 0.375rem; font: 500 var(--text-subtitle)/1.3 var(--font-emphasis); }

/* Lista de ferramentas ("/" na caixa de texto): abre acima da caixa */
.escrever { position: relative; }
.paleta { position: absolute; left: 0; bottom: calc(100% + 0.375rem); z-index: 40; width: min(24rem, calc(100vw - 2rem)); max-height: min(24rem, 55vh); overflow-y: auto; padding: 0.375rem; border-radius: 1rem; background: #fff; border: 1px solid var(--border); box-shadow: 0 12px 32px rgb(0 0 0 / 0.12); }
.modelo-grupo { margin: 0.625rem 0.625rem 0.25rem; font: 400 10px/1 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted-foreground); }
.modelo-grupo:first-child { margin-top: 0.375rem; }
.paleta button, .cfg-item { display: grid; width: 100%; gap: 0.0625rem; text-align: left; border: 0; background: transparent; padding: 0.5rem 0.625rem; border-radius: 0.625rem; cursor: pointer; color: inherit; }
.paleta .n, .cfg-item .n { font: 500 14px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.paleta .n, .cfg-ferr .n { font-family: var(--font-mono); font-size: 13px; }
.paleta .d, .cfg-item .d { font: 400 11px/1.3 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.paleta button[aria-selected="true"], .cfg-item[aria-checked="true"] { background: var(--zinco-50, #fafafa); }
.cfg-item[aria-checked="true"] .n::after { content: " \\2713"; color: var(--acento, inherit); }
@media (hover: hover) { .paleta button:hover, .cfg-item:hover { background: var(--zinco-50, #fafafa); } }

/* Configurações */
.perfil .abas { overflow-x: auto; scrollbar-width: none; gap: 1rem; }
.perfil .abas::-webkit-scrollbar { display: none; }
.perfil .aba { flex: none; white-space: nowrap; }
@media (max-width: 420px) { :root:root:root .cmd { gap: 0.25rem; padding: 0 0.125rem; font-size: 0.72rem; } :root:root:root .cmd svg { width: 1.125rem; height: 1.125rem; } }
.cfg-lista { display: grid; gap: 0.125rem; }
.cfg-mem { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.25rem 0.75rem; align-items: center; padding: 0.625rem 0; border-bottom: 1px solid var(--zinco-100, #f4f4f5); }
.cfg-mem .t { font-size: 14px; line-height: 1.4; }
.cfg-mem .d { grid-column: 1; font: 400 11px/1.3 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.cfg-mem .btn-sm { grid-column: 2; grid-row: 1 / span 2; }
.cfg-con { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.125rem 0.625rem; align-items: baseline; padding: 0.5rem 0; border-bottom: 1px solid var(--zinco-100, #f4f4f5); }
.cfg-con i { width: 0.4375rem; height: 0.4375rem; border-radius: 999px; background: var(--sinal-vd, #22C55E); align-self: center; }
.cfg-con i.off { background: var(--zinco-300, #d4d4d8); }
.cfg-con .n { font: 500 14px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.cfg-con .d { grid-column: 2; font: 400 11px/1.3 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
`;

export const INICIO_SCRIPT = `
  /* ── Entrada: cartões curados ao longo do dia (src/inicio.ts) ── */
  var INI = null, iniPedido = 0;
  function carregarInicio() {
    var n = ++iniPedido;
    fetch("/area/inicio", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || n !== iniPedido) return; INI = j;
      if (!conversaId && $("boas-vindas")) mostrarConversa([]);
    }).catch(function () {});
  }
  var IC_TIPO = { briefing: "documento", dia: "pessoas", transcricoes: "transcricao", gravacao: "mic", conversa: "conversas", erro: "transcricao" };
  function cartaoIni(k) {
    var ic = I[IC_TIPO[k.tipo]] || "";
    return '<div class="cartao com-sinal cor-' + esc(k.cor) + (k.soCelular ? " so-celular" : "") + '"><i class="sinal-esf" aria-hidden="true"></i><span class="eyebrow">' + ic + esc(k.rotulo) + "</span>" +
      "<strong>" + esc(k.titulo) + "</strong>" + (k.detalhe ? '<span class="s">' + esc(k.detalhe) + "</span>" : "") +
      (k.acoes && k.acoes.length ? '<span class="cartao-acoes">' + k.acoes.map(function (a) {
        return '<button class="btn-sm claro" type="button" data-ini="' + esc(a.acao) + '" data-valor="' + esc(a.valor || "") + '" data-nome="' + esc(a.nome || "") + '">' + esc(a.rotulo) + "</button>";
      }).join("") + "</span>" : "") + "</div>";
  }
  function boasVindas() {
    var prox = futuros()[0], ta = teleAgora(), ini = INI || {};
    var c = "";
    if (ta) c += '<button class="cartao vivo com-sinal sinal-vm so-celular" type="button" data-consulta="' + esc(ta.id) + '"><i class="sinal-esf anda" aria-hidden="true"></i>' + rotuloAgora() + "<strong>" + esc(ta.paciente) + '</strong><span class="s">' + esc(hora(ta.inicio) + " · " + ta.tipo) + '</span><span class="s">Abrir consulta</span></button>';
    else if (prox) {
      var deHoje = diaChave(prox.inicio) === diaChave(new Date().toISOString());
      c += '<div class="cartao com-sinal cor-azul so-celular"><i class="sinal-esf" aria-hidden="true"></i><span class="eyebrow">' + I.agenda + "Próximo horário</span>" +
        "<strong>" + esc((deHoje ? hora(prox.inicio) : quando(prox.inicio)) + " · " + prox.paciente) + '</strong><span class="s">' + esc(prox.tipo + " · " + prox.modalidade) + "</span>" +
        '<span class="cartao-acoes"><button class="btn-sm claro" type="button" data-consulta="' + esc(prox.id) + '">Abrir consulta</button>' +
        '<button class="btn-sm claro" type="button" data-abrir="agenda" data-dia="' + diaChave(prox.inicio) + '">Ver agenda</button></span></div>';
    }
    (ini.cartoes || []).forEach(function (k) { c += cartaoIni(k); });
    var sugIni = ini.texto && ini.texto.sugestoes && ini.texto.sugestoes.length ? ini.texto.sugestoes.concat(["Ler um arquivo"]) : null;
    var sug = sugBV() || sugIni || ["Quem eu atendo hoje?", "O que tenho do próximo paciente?", "Ler um arquivo"];
    var lead = pacienteAberto ? leadBV() : (ini.texto && ini.texto.lead ? esc(ini.texto.lead) : leadBV());
    return '<section class="boas-vindas" id="boas-vindas"><h1>Olá, Gustavo.</h1><p class="lead">' + lead + "</p>" +
      (c ? '<div class="cartoes">' + c + "</div>" : "") + '<div class="sugestoes">' + sug.map(function (s) { return '<button class="sug" type="button">' + esc(s) + "</button>"; }).join("") + "</div></section>";
  }
  function abrirBriefing(key) {
    abrirJanela("briefing", "Briefing de hoje", '<div class="leitor-md" id="briefing-texto"><p class="nota">Carregando…</p></div>');
    fetch("/area/arquivo?k=" + encodeURIComponent(key)).then(function (r) { if (!r.ok) throw new Error(); return r.text(); }).then(function (t) {
      var el = $("briefing-texto"); if (el) el.innerHTML = md(t);
    }).catch(function () { var el = $("briefing-texto"); if (el) el.innerHTML = '<p class="nota">Não consegui abrir o briefing agora.</p>'; });
  }
  log.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ini]"); if (!b) return;
    var a = b.dataset.ini, v = b.dataset.valor;
    if (a === "mandar") mandar(v);
    else if (a === "escrever") { texto.value = v; ajustar(); texto.focus(); }
    else if (a === "paciente") abrirPaciente(v, b.dataset.nome);
    else if (a === "briefing") abrirBriefing(v);
    else if (a === "agenda") abrir("agenda");
  });
  function novaConversa() { if (ocupado) return; conversaId = null; marcarUrl(); mostrarConversa([]); texto.focus(); carregarInicio(); }
  function recarregarDados() {
    fetch("/area/dados", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return; E.horarios = j.horarios; E.painel = j.painel; atualizarTele();
      if (!conversaId && $("boas-vindas")) mostrarConversa([]);
    }).catch(function () {});
    carregarInicio();
  }
  carregarInicio();

  /* ── Ferramentas do agente: "/" no começo da mensagem ou Ctrl/⌘+K (a lista completa fica em Configurações) ── */
  var FERR = null, palItens = [], palSel = 0;
  function carregarFerramentas(depois) {
    fetch("/area/ferramentas", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j) { FERR = j.ferramentas; if (depois) depois(); }
    }).catch(function () {});
  }
  function fecharPaleta() { var p = $("paleta"); if (p && !p.hidden) p.hidden = true; }
  function paletaAberta() { var p = $("paleta"); return !!(p && !p.hidden); }
  function desenharPaleta() {
    var p = $("paleta");
    p.innerHTML = '<p class="modelo-grupo">Ferramentas do agente</p>' + palItens.map(function (f, i) {
      return '<button type="button" role="option" aria-selected="' + (i === palSel) + '" data-ferr="' + esc(f.nome) + '"><span class="n">/' + esc(f.nome) + '</span><span class="d">' + esc(f.resumo) + "</span></button>";
    }).join("");
    p.hidden = false;
    var s = p.querySelector('[aria-selected="true"]'); if (s && s.scrollIntoView) s.scrollIntoView({ block: "nearest" });
  }
  function atualizarPaleta() {
    var m = /^\\/([^\\s]*)$/.exec(texto.value);
    if (!m) { fecharPaleta(); return; }
    if (!FERR) { carregarFerramentas(atualizarPaleta); return; }
    var q = m[1].toLowerCase();
    palItens = FERR.filter(function (f) { return !q || f.nome.indexOf(q) >= 0 || f.resumo.toLowerCase().indexOf(q) >= 0; });
    if (!palItens.length) { fecharPaleta(); return; }
    palSel = Math.min(palSel, palItens.length - 1);
    desenharPaleta();
  }
  function escolherFerramenta(nome) { texto.value = "/" + nome + " "; ajustar(); fecharPaleta(); texto.focus(); atualizarEnviar(); }
  function abrirPaleta() { texto.value = "/"; ajustar(); texto.focus(); palSel = 0; atualizarPaleta(); }
  texto.addEventListener("input", function () { palSel = 0; atualizarPaleta(); });
  texto.addEventListener("keydown", function (e) {
    if (!paletaAberta()) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); palSel = (palSel + (e.key === "ArrowDown" ? 1 : palItens.length - 1)) % palItens.length; desenharPaleta(); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); if (palItens[palSel]) escolherFerramenta(palItens[palSel].nome); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); fecharPaleta(); }
  }, true);
  $("paleta").addEventListener("mousedown", function (e) { e.preventDefault(); });
  $("paleta").addEventListener("click", function (e) { var b = e.target.closest("[data-ferr]"); if (b) escolherFerramenta(b.dataset.ferr); });
  document.addEventListener("keydown", function (e) {
    if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); abrirPaleta(); }
    else if (e.key === "Escape") fecharPaleta();
  });
  document.addEventListener("click", function (e) { if (!e.target.closest("#paleta") && e.target !== texto) fecharPaleta(); });
`;
