/**
 * Marcar horário pela página do médico: janela pequena aberta pelo botão "Marcar horário" da Agenda
 * (lado direito no computador, painel Agenda no celular). Grava no dr-agenda pela rota /area/agenda (agendarotas.ts),
 * a mesma criação que o agente da conversa faz pela ferramenta agenda_alterar.
 * Paciente: busca no cadastro (dr-clientes) ou nome novo com e-mail e WhatsApp. A modalidade não é perguntada (vale o
 * padrão do dr-agenda); "Criar a sala" cria/usa a sala do paciente. A consulta abre no Ambiance (botão Abrir consulta).
 *
 * FORM_CSS: base dos campos de formulário da página (usada também pela aba Ficha).
 * MARCAR_SCRIPT roda dentro do script da página (app.ts), depois de MESA_SCRIPT e JANELAS_SCRIPT.
 */

export const FORM_CSS = `
.campos { display: grid; gap: 0.75rem; }
.campo { display: grid; gap: 0.3125rem; min-width: 0; }
.campo > span { font: 400 12px/1.2 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.campo input, .campo select, .campo textarea { width: 100%; min-width: 0; box-sizing: border-box; height: 2.5rem; padding: 0 0.75rem; border: 1px solid var(--zinco-200); border-radius: 0.75rem; background: #fff; color: var(--foreground); font: 400 14px/1.4 var(--font-body); outline: none; transition: border-color 0.15s, box-shadow 0.15s; }
.campo textarea { height: auto; min-height: 4.5rem; padding: 0.5rem 0.75rem; resize: vertical; }
.campo :is(input, select, textarea):focus { border-color: var(--acento-linha, var(--zinco-500)); box-shadow: var(--foco); }
.campos .dois { display: grid; grid-template-columns: 1fr 1fr; gap: 0.625rem; }
.campos .tres { display: grid; grid-template-columns: 1.35fr 1fr 1fr; gap: 0.625rem; }
.chips { display: flex; flex-wrap: wrap; gap: 0.375rem; }
.chips button { border: 1px solid var(--zinco-200); background: #fff; border-radius: 999px; padding: 0.4375rem 0.75rem; cursor: pointer; color: var(--foreground); font: 400 12.5px/1 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; }
.chips button[aria-pressed="true"] { border-color: var(--acento, var(--zinco-800)); background: var(--acento-suave, var(--zinco-100)); color: var(--acento, var(--foreground)); }
.achados { list-style: none; margin: -0.375rem 0 0; padding: 0.25rem; display: grid; gap: 1px; border: 1px solid var(--zinco-200); border-radius: 0.75rem; background: #fff; max-height: 12rem; overflow-y: auto; }
.achados[hidden] { display: none; }
.achados button { width: 100%; border: 0; background: none; text-align: left; padding: 0.4375rem 0.5rem; border-radius: 0.5rem; cursor: pointer; font: inherit; color: inherit; display: grid; gap: 1px; }
.achados button:hover { background: var(--zinco-100); }
.achados .nome { font: 400 14px/1.3 var(--font-body); }
.escolhido { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; padding: 0.375rem 0.375rem 0.375rem 0.75rem; border: 1px solid var(--acento-linha, var(--zinco-300)); border-radius: 0.75rem; background: #fff; min-width: 0; }
.escolhido .txt { display: grid; gap: 1px; min-width: 0; }
.escolhido strong { font: 500 14px/1.3 var(--font-body); }
.pe-form { display: flex; gap: 0.5rem; justify-content: flex-end; flex-wrap: wrap; padding-top: 0.25rem; }
:root:root .mc-marca { display: flex; align-items: center; gap: 0.5rem; font: 400 13px/1.3 var(--font-body); letter-spacing: 0; cursor: pointer; }
:root:root .mc-marca input { width: 1rem; height: 1rem; accent-color: var(--acento, #27272a); }
/* iOS: campo de digitação menor que 16 px faz o Safari dar zoom ao focar — no celular os campos (Marcar horário e
   Ficha) ficam em 16 px; no computador continuam no tamanho de sempre. */
@media (max-width: 767px) { :root:root .campo :is(input, select, textarea) { font-size: 16px; } }
`;

export const MARCAR_CSS = `
.marcar { padding: 1.25rem 1.5rem 1.5rem; overflow-y: auto; overscroll-behavior: contain; align-content: start; }
.marcar .aviso { margin: 0; padding: 0.5rem 0.75rem; border-radius: 0.75rem; border: 1px solid var(--zinco-200); background: var(--zinco-50); font: 400 12.5px/1.45 var(--font-body); }
.marcar .aviso.erro { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
.marcar .aviso.ok { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
@media (min-width: 768px) { .janela.estreita:has(.marcar) { height: auto; max-height: min(46rem, calc(100dvh - 2.5rem)); } }
/* Agenda completa (agenda.exemplo.com) aberta aqui dentro */
.janela:has(.ag-frame) { width: min(86rem, calc(100vw - 2.5rem)); height: calc(100dvh - 2.5rem); }
.ag-frame { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; }
.ag-frame-barra { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.375rem 1rem 0.375rem 1.5rem; border-bottom: 1px solid var(--zinco-200); background: #fcfcfc; }
.ag-frame-barra .leg { font: 300 12px/1.3 "Rethink Sans", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.ag-frame iframe { width: 100%; height: 100%; border: 0; background: #fff; }
.mc-cobranca .mc-sub { margin-top: 0.5rem; }
.mc-cobranca .mc-total { margin-top: 0.375rem; font: 400 13px/1.4 var(--font-body); color: var(--muted-foreground); }
.mc-cobranca .mc-total strong { color: var(--foreground); font-weight: 600; }
.mc-cobranca[hidden] { display: none; }
/* Painel Agenda (celular): topo fixo igual ao do computador */
.painel-corpo > .ag-fixo { position: sticky; top: -0.25rem; z-index: 3; margin: -0.25rem calc(-1 * var(--gutter)) 0; padding: 0.5rem var(--gutter) 0.75rem; display: grid; gap: 0.75rem; background: var(--background, #fff); border-bottom: 1px solid var(--zinco-200); }
.painel-corpo > .ag-lista { gap: 0.625rem; }
.agenda-pe { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.25rem; }
@media (max-width: 767px) { .marcar { padding: 1rem 1.25rem 1.5rem; } .campos .tres { grid-template-columns: 1fr 1fr; } .campos .tres > :last-child { grid-column: 1 / -1; } }
`;

export const MARCAR_SCRIPT = String.raw`
  /* ── Agenda completa (o site da agenda, para editar) aberta numa janela da página ── */
  function abrirAgendaCompleta(dia) {
    var base = String(E.agenda || "").replace(/\/$/, ""), url = base + "/" + (dia ? "?dia=" + encodeURIComponent(dia) : "");
    abrirJanela("agenda", "Agenda",
      '<div class="ag-frame"><div class="ag-frame-barra"><span class="leg">O que mudar aqui aparece na página ao fechar. Se ficar em branco, abra em outra aba uma vez para entrar.</span>' +
      '<a class="link-mini" href="' + esc(url) + '" target="_blank" rel="noopener">Abrir em outra aba</a></div>' +
      '<iframe src="' + esc(url) + '" title="Agenda" allow="clipboard-write"></iframe></div>');
  }
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("[data-agenda-completa]"); if (!a) return;
    ev.preventDefault(); ev.stopPropagation();
    if (painelAtual) fechar();
    abrirAgendaCompleta(typeof railDia === "string" && railDia ? railDia : "");
  }, true);
  /* Ao fechar a janela da agenda, a página relê horários e pagamentos */
  function aoFecharAgenda(ev) {
    if (janelaAtual !== "agenda") return;
    if (ev.type === "keydown" && ev.key !== "Escape") return;
    if (ev.type === "click" && !(ev.target.closest && ev.target.closest("#janela-fechar, #janela-veu"))) return;
    setTimeout(recarregarAgendaMc, 50);
  }
  document.addEventListener("click", aoFecharAgenda, true);
  document.addEventListener("keydown", aoFecharAgenda, true);

  /* ── Painel Agenda (celular): o mesmo conteúdo da aba Agenda do computador ── */
  function renderAgenda(diaInicial) {
    var hojeK = diaChave(new Date().toISOString());
    if (diaInicial) railDia = diaInicial;
    if (!railDia) railDia = hojeK;
    railMes = railDia.slice(0, 7);
    function desenhar() {
      var porDia = porDiaDe(), ta = teleAgora();
      painelCorpo.innerHTML = cabAgenda(porDia, hojeK) + (ta ? cartaoAgora(ta) : "") +
        '<section class="bloco ag-lista" aria-label="Horários do dia">' + listaDia(porDia[railDia] || [], railDia, hojeK) +
        '<a class="link-mini" href="' + esc(E.agenda) + '" target="_blank" rel="noopener" data-agenda-completa="1">Abrir a agenda completa</a></section>' + blocoPagamentos();
    }
    desenhar();
    painelCorpo.onclick = function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.rdia) { railDia = b.dataset.rdia; railMes = railDia.slice(0, 7); desenhar(); painelCorpo.scrollTop = 0; var n = painelCorpo.querySelector('[data-rdia="' + railDia + '"]'); if (n) n.focus(); return; }
      if (b.dataset.rsem) { var d0 = new Date(railDia + "T12:00:00Z"); d0.setUTCDate(d0.getUTCDate() + 7 * +b.dataset.rsem); railDia = d0.toISOString().slice(0, 10); railMes = railDia.slice(0, 7); desenhar(); var q = painelCorpo.querySelector('[data-rsem="' + b.dataset.rsem + '"]'); if (q) q.focus(); return; }
      if (b.dataset.pac) { fechar(); abrirPaciente(b.dataset.pac, b.dataset.nome); texto.focus(); return; }
      if (b.dataset.abrir) { abrir(b.dataset.abrir); return; }
    };
  }

  /* ── Marcar horário ── */
  var MC = null, mcAchados = [], mcBuscaT = null, mcBuscaN = 0, MC_CFG = null;
  var MC_TIPOS = [["initial", "Primeira consulta"], ["return", "Retorno"], ["therapy", "Terapia"], ["test", "Teste"]];
  /* Preços e meios do dr-agenda (os mesmos da tela da agenda): InfinitePay tem dois valores por tipo, Mercado Pago um */
  function carregarCfgMc() {
    if (MC_CFG) return;
    fetch("/area/agenda/config", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      MC_CFG = j || {};
      if (MC) { ajustarMeioMc(); var cb = $("mc-cobranca"); if (cb) cb.innerHTML = htmlCobranca(); }
    }).catch(function () {});
  }
  function meiosMc() {
    var c = MC_CFG || {}, m = [];
    if (c.mercadoPago) m.push(["mercadopago", "Mercado Pago"]);
    if (c.infinitePay) m.push(["infinitepay", "InfinitePay"]);
    return m.length ? m : [["mercadopago", "Mercado Pago"], ["infinitepay", "InfinitePay"]];
  }
  function ajustarMeioMc() { var m = meiosMc(); if (!m.some(function (x) { return x[0] === MC.meio; })) MC.meio = m[0][0]; }
  function precoMc() {
    var c = MC_CFG || {}, k = MC.tipo, sem = k === "therapy" ? Math.min(24, Math.max(1, +MC.semanas || 1)) : 1;
    if (MC.meio === "infinitepay") {
      var base = (c.prices_infinitepay || {})[k + "_cents"] || 0, op = k === "test" ? [base] : [base, base + 5000], u = op[MC.faixa] || op[0];
      return { opcoes: op, unit: u, total: u * sem, sem: sem };
    }
    var mp = (c.prices || {})[k + "_cents"] || 0;
    return { opcoes: [mp], unit: mp, total: mp * sem, sem: sem };
  }
  function htmlCobranca() {
    if (!MC_CFG) return '<span class="leg">Carregando os valores…</span>';
    var p = precoMc();
    return '<span>Meio</span><div class="chips">' + meiosMc().map(function (m) { return '<button type="button" data-mc-meio="' + m[0] + '" aria-pressed="' + (MC.meio === m[0]) + '">' + m[1] + "</button>"; }).join("") + "</div>" +
      (p.opcoes.length > 1 ? '<span class="mc-sub">Valor</span><div class="chips">' + p.opcoes.map(function (v, i) { return '<button type="button" data-mc-faixa="' + i + '" aria-pressed="' + (MC.faixa === i) + '">' + esc(reais(v)) + "</button>"; }).join("") + "</div>" : "") +
      '<span class="leg mc-total">' + (p.sem > 1 ? esc(reais(p.unit)) + " × " + p.sem + " sessões = " : "Valor: ") + "<strong>" + esc(reais(p.total)) + "</strong></span>";
  }
  function mcTel(w) { var d = String(w || "").replace(/\D+/g, ""); if (d.length >= 12 && d.indexOf("55") === 0) d = d.slice(2); if (d.length === 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7); if (d.length === 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6); return String(w || ""); }
  function abrirMarcar(dia) {
    var hoje = diaChave(new Date().toISOString());
    MC = { dia: dia && dia >= hoje ? dia : hoje, hora: "", duracao: 50, tipo: "therapy", semanas: 1, sala: true, cobrar: true, meio: "mercadopago", faixa: 0, email: false, pessoa: null, nome: pacienteAberto ? pacienteAberto.nome : "", contatoEmail: "", contatoWhats: "", notas: "" };
    if (MC_CFG) ajustarMeioMc(); else carregarCfgMc();
    abrirJanela("marcar", "Marcar horário", '<form class="marcar campos" id="mc-form" autocomplete="off" novalidate></form>', true);
    desenharMarcar(MC.nome ? null : "mc-busca");
    if (MC.nome) buscarMc(MC.nome);
  }
  function desenharMarcar(foco) {
    var f = $("mc-form"); if (!f || !MC) return;
    var p = MC.pessoa;
    var pes = p
      ? '<div class="campo"><span>Paciente</span><div class="escolhido"><span class="txt"><strong>' + esc(p.nome) + "</strong>" +
        ((p.email || p.whatsapp) ? '<span class="leg">' + esc([p.email, mcTel(p.whatsapp)].filter(Boolean).join(" · ")) + "</span>" : "") +
        '</span><button class="icone" type="button" data-mc-trocar="1" aria-label="Trocar o paciente">' + I.fechar + "</button></div></div>"
      : '<label class="campo"><span>Paciente</span><input name="mc-busca" value="' + esc(MC.nome) + '" placeholder="Buscar no cadastro ou escrever o nome" /></label><ul class="achados" id="mc-achados" hidden></ul>' +
        '<div class="dois" id="mc-contato"' + (MC.nome.trim() ? "" : " hidden") + '><label class="campo"><span>E-mail</span><input name="mc-email" type="email" value="' + esc(MC.contatoEmail) + '" /></label>' +
        '<label class="campo"><span>WhatsApp</span><input name="mc-whats" type="tel" value="' + esc(MC.contatoWhats) + '" /></label></div>';
    f.innerHTML = pes +
      '<div class="tres"><label class="campo"><span>Dia</span><input name="mc-dia" type="date" value="' + MC.dia + '" /></label>' +
      '<label class="campo"><span>Hora</span><input name="mc-hora" type="time" step="300" value="' + MC.hora + '" /></label>' +
      '<label class="campo"><span>Duração</span><select name="mc-duracao">' + [30, 50, 60, 90].map(function (d) { return '<option value="' + d + '"' + (MC.duracao === d ? " selected" : "") + ">" + d + " min</option>"; }).join("") + "</select></label></div>" +
      '<div class="campo"><span>Tipo</span><div class="chips">' + MC_TIPOS.map(function (t) { return '<button type="button" data-mc-tipo="' + t[0] + '" aria-pressed="' + (MC.tipo === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div></div>" +
      (MC.tipo === "therapy" ? '<label class="campo"><span>Semanas seguidas (uma sessão por semana)</span><input name="mc-semanas" type="number" min="1" max="24" inputmode="numeric" value="' + MC.semanas + '" /></label>' : "") +
      '<label class="mc-marca"><input type="checkbox" name="mc-sala"' + (MC.sala ? " checked" : "") + " /> Criar a sala de teleconsulta</label>" +
      '<label class="mc-marca"><input type="checkbox" name="mc-cobrar"' + (MC.cobrar ? " checked" : "") + " /> Cobrar antes da consulta</label>" +
      '<div class="campo mc-cobranca" id="mc-cobranca"' + (MC.cobrar ? "" : " hidden") + ">" + htmlCobranca() + "</div>" +
      '<label class="mc-marca"><input type="checkbox" name="mc-convite"' + (MC.email ? " checked" : "") + " /> Mandar o convite por e-mail</label>" +
      '<label class="campo"><span>Notas</span><textarea name="mc-notas" rows="2" maxlength="2000">' + esc(MC.notas) + "</textarea></label>" +
      '<p class="aviso" id="mc-aviso" hidden></p><div class="pe-form"><button class="btn-sm claro" type="button" data-mc-cancelar="1">Cancelar</button><button class="btn-sm" type="submit">Marcar</button></div>';
    if (foco) { var el = f.querySelector('[name="' + foco + '"]'); if (el) el.focus(); }
  }
  function avisoMc(t, tipo) { var a = $("mc-aviso"); if (!a) return; a.hidden = !t; a.textContent = t || ""; a.className = "aviso" + (tipo ? " " + tipo : ""); }
  function buscarMc(q) {
    clearTimeout(mcBuscaT);
    var ul = $("mc-achados"); if (!ul) return;
    if (q.trim().length < 2) { ul.hidden = true; ul.innerHTML = ""; return; }
    var n = ++mcBuscaN;
    mcBuscaT = setTimeout(function () {
      fetch("/area/agenda/clientes?q=" + encodeURIComponent(q.trim()), { headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var u = $("mc-achados"); if (!u || n !== mcBuscaN || !MC || MC.pessoa) return;
          mcAchados = (j && j.clientes) || [];
          u.hidden = !mcAchados.length;
          u.innerHTML = mcAchados.slice(0, 8).map(function (c, i) {
            return '<li><button type="button" data-mc-achado="' + i + '"><span class="nome">' + esc(c.nome) + '</span><span class="leg">' + esc([c.email, mcTel(c.whatsapp)].filter(Boolean).join(" · ") || "sem contato") + "</span></button></li>";
          }).join("");
        }).catch(function () {});
    }, 250);
  }
  function recarregarAgendaMc() {
    return fetch("/area/dados", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return;
      E.horarios = j.horarios; E.painel = j.painel; atualizarTele();
      if (typeof mesaHoje === "function") mesaHoje(true);
      if (painelAtual === "agenda") abrir("agenda");
      if (!conversaId && $("boas-vindas")) mostrarConversa([]);
    }).catch(function () {});
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-marcar]"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    abrirMarcar(b.dataset.marcar && b.dataset.marcar !== "1" ? b.dataset.marcar : (typeof railDia === "string" && railDia ? railDia : ""));
  }, true);
  janelaCorpo.addEventListener("click", function (ev) {
    if (janelaAtual !== "marcar" || !MC) return;
    var b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.mcCancelar) { fecharJanela(); return; }
    if (b.dataset.mcTipo) { MC.tipo = b.dataset.mcTipo; MC.faixa = 0; desenharMarcar(); return; }
    if (b.dataset.mcMeio) { MC.meio = b.dataset.mcMeio; MC.faixa = 0; var cb = $("mc-cobranca"); if (cb) cb.innerHTML = htmlCobranca(); return; }
    if (b.dataset.mcFaixa != null) { MC.faixa = +b.dataset.mcFaixa; var cb2 = $("mc-cobranca"); if (cb2) cb2.innerHTML = htmlCobranca(); return; }
    if (b.dataset.mcTrocar) { MC.pessoa = null; MC.nome = ""; desenharMarcar("mc-busca"); return; }
    if (b.dataset.mcAchado != null) {
      var c = mcAchados[+b.dataset.mcAchado]; if (!c) return;
      MC.pessoa = { userId: c.userId, nome: c.nome, email: c.email || "", whatsapp: c.whatsapp || "" };
      desenharMarcar("mc-hora");
    }
  });
  janelaCorpo.addEventListener("input", function (ev) {
    if (janelaAtual !== "marcar" || !MC) return;
    var t = ev.target;
    if (t.name === "mc-busca") { MC.nome = t.value; var ct = $("mc-contato"); if (ct) ct.hidden = !t.value.trim(); buscarMc(t.value); }
    else if (t.name === "mc-email") MC.contatoEmail = t.value;
    else if (t.name === "mc-whats") MC.contatoWhats = t.value;
    else if (t.name === "mc-dia") MC.dia = t.value;
    else if (t.name === "mc-hora") MC.hora = t.value;
    else if (t.name === "mc-notas") MC.notas = t.value;
    else if (t.name === "mc-semanas") { MC.semanas = t.value; var cb = $("mc-cobranca"); if (cb) cb.innerHTML = htmlCobranca(); }
  });
  janelaCorpo.addEventListener("change", function (ev) {
    if (janelaAtual !== "marcar" || !MC) return;
    var t = ev.target;
    if (t.name === "mc-duracao") MC.duracao = +t.value;
    else if (t.name === "mc-cobrar") { MC.cobrar = t.checked; var cb = $("mc-cobranca"); if (cb) cb.hidden = !t.checked; }
    else if (t.name === "mc-sala") MC.sala = t.checked;
    else if (t.name === "mc-convite") MC.email = t.checked;
    else if (t.name === "mc-dia") MC.dia = t.value;
    else if (t.name === "mc-hora") MC.hora = t.value;
  });
  janelaCorpo.addEventListener("submit", function (ev) {
    if (janelaAtual !== "marcar" || !MC) return;
    ev.preventDefault();
    var p = MC.pessoa, nome = p ? p.nome : MC.nome.trim();
    var email = p ? (p.email || "") : MC.contatoEmail.trim();
    if (nome.length < 3) { avisoMc("Escolha o paciente no cadastro ou escreva o nome.", "erro"); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(MC.dia) || !/^\d{2}:\d{2}$/.test(MC.hora)) { avisoMc("Informe o dia e a hora.", "erro"); return; }
    if (MC.email && !email) { avisoMc("Para mandar o convite, informe o e-mail.", "erro"); return; }
    var corpo = {
      title: nome, person_name: nome, person_email: email, person_whatsapp: p ? (p.whatsapp || "") : MC.contatoWhats.trim(),
      starts_at: MC.dia + "T" + MC.hora + ":00-03:00", duration_min: MC.duracao, visit_kind: MC.tipo,
      require_payment: MC.cobrar, pay_provider: MC.meio, create_meeting: MC.sala, send_email: MC.email, notes: MC.notas.trim()
    };
    if (MC.tipo === "therapy") corpo.weeks = Math.min(24, Math.max(1, +MC.semanas || 1));
    if (MC.cobrar && MC.meio === "infinitepay" && MC.tipo !== "test" && MC_CFG) corpo.amount_cents = precoMc().total;
    if (p && p.userId) corpo.user_id = p.userId;
    var bt = janelaCorpo.querySelector('button[type="submit"]'); if (bt) { bt.disabled = true; bt.textContent = "Marcando…"; }
    avisoMc("");
    fetch("/area/agenda", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(corpo) })
      .then(function (r) {
        if (r.status === 401) { location.href = "/"; throw new Error(""); }
        return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.erro) throw new Error(j.erro || "Não consegui marcar agora."); return j; });
      })
      .then(function () {
        avisoMc("Horário marcado: " + nome + ", " + quando(MC.dia + "T" + MC.hora + ":00-03:00") + ".", "ok");
        recarregarAgendaMc();
        setTimeout(function () { if (janelaAtual === "marcar") fecharJanela(); }, 1200);
      })
      .catch(function (e) { if (bt) { bt.disabled = false; bt.textContent = "Marcar"; } if (e && e.message) avisoMc(e.message, "erro"); });
  });
`;
