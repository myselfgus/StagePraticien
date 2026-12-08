/**
 * Conversar com o PatientAgent de um paciente aqui na página do médico: a mesma conversa que ele tem
 * em ask.exemplo.dev, direto pelo Durable Object (o servidor repassa /area/agente/<slug> em
 * src/agenterotas.ts). O protocolo é o do Think (frames cf_agent_*), lido no cliente do SDK
 * (agents/chat/react + ws-chat-transport): histórico ao conectar (cf_agent_chat_messages), envio
 * (cf_agent_use_chat_request com {messages, model} no body), resposta aos pedaços
 * (cf_agent_use_chat_response com chunks text-delta/tool-*), parar (cf_agent_chat_request_cancel),
 * aprovação de ferramenta (cf_agent_tool_approval) e retomada depois de queda (resume_request/ack).
 *
 * Onde entra: aba Agentes no painel Conversas (escolhe DoctorAgent ou PatientAgent; o paciente aberto
 * na coluna vem marcado), barra acima da conversa mostrando com quem se fala, e janela flutuante
 * (arrastável, sem véu) para conversar com um segundo PatientAgent sem sair da conversa atual.
 * Anexo do aparelho vai para a pasta do paciente (como no wsk) e o caminho entra citado na mensagem.
 */

export const AGENTES_CSS = `
/* ── Barra do agente em uso: acima da conversa, presa no topo do chat ── */
.agente-barra { position: sticky; top: 0; z-index: 6; display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; max-width: 48rem; margin-inline: auto; padding: 0.5rem var(--gutter); background: oklch(0.99 0 0 / 0.94); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); border-bottom: 1px solid var(--border); font: 400 0.8125rem/1.3 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; }
.agente-barra .quem-ag { display: inline-flex; align-items: center; gap: 0.375rem; min-width: 0; color: var(--foreground); }
.agente-barra .quem-ag svg { width: 1rem; height: 1rem; color: var(--acento); }
.agente-barra .quem-ag strong { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agente-barra .acoes { margin-left: auto; display: flex; gap: 0.375rem; flex: none; }
.agente-modelo { display: inline-flex; align-items: center; gap: 0.375rem; }
.agente-modelo select { border: 1px solid var(--border); border-radius: 999px; background: var(--card); color: inherit; font: 400 0.75rem/1 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; padding: 0.375rem 0.625rem; max-width: 11rem; }

/* ── Aba Agentes no painel Conversas ── */
.agente-abas { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.agente-abas .escolha svg { color: var(--acento); }
.agente-lista { display: grid; gap: 0.375rem; }
.agente-lista .busca { margin: 0; }
.ag-pac { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.375rem 0.5rem; align-items: center; padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: 0.875rem; background: var(--card); }
.ag-pac .n { font-family: var(--font-emphasis); font-size: 0.9375rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-marca { font-size: 0.6875rem; color: var(--muted-foreground); }
.ag-pac .botoes { display: flex; gap: 0.375rem; }
.ag-pac .btn-sm { min-height: 2rem; padding: 0 0.75rem; font-size: 0.75rem; }
.ag-pac.atual { border-color: var(--acento-linha); box-shadow: 0 0 0 1px var(--acento-linha); }

/* ── Conversa do PatientAgent: ferramentas, aprovação, notas ── */
.ag-nota { margin: 0; padding: 0.375rem 0.5rem; border-radius: var(--radius-md); background: color-mix(in oklab, var(--acento) 6%, #fff); border: 1px solid var(--acento-linha); color: var(--foreground); font: 400 0.8125rem/1.4 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; }
.ag-ferr { display: flex; align-items: baseline; gap: 0.5rem; margin: 0.375rem 0; font: 400 0.8125rem/1.4 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; color: var(--muted-foreground); }
.ag-ferr i { flex: none; width: 0.375rem; height: 0.375rem; border-radius: 999px; background: var(--acento); align-self: center; }
.ag-ferr .nome { color: var(--foreground); font-weight: 500; }
.ag-ferr .rot { font-size: 0.75rem; }
.ag-ferr.feito i { background: var(--acento); }
.ag-ferr.erro i { background: oklch(58% 0.19 27); }
.ag-aprov { display: grid; gap: 0.5rem; margin: 0.5rem 0; padding: 0.75rem 0.875rem; border: 1px solid var(--acento-linha); border-radius: 0.875rem; background: color-mix(in oklab, var(--acento) 5%, #fff); }
.ag-aprov .t { font: 500 0.875rem/1.3 "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif; }
.ag-aprov .ent { font-family: var(--font-mono); font-size: 0.75rem; color: var(--muted-foreground); overflow-wrap: anywhere; max-height: 7.5rem; overflow-y: auto; }
.ag-aprov .botoes { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.ag-pensando { color: var(--muted-foreground); }

/* ── Janela flutuante: por cima da página, sem véu, arrastável pelo topo ── */
.flutua { position: fixed; z-index: 55; left: 1.5rem; top: 5.5rem; width: min(24rem, calc(100vw - 3rem)); height: min(34rem, calc(100dvh - 8rem)); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: #fff; border: 1px solid var(--zinco-200); border-radius: 1.25rem; box-shadow: var(--sombra-2); overflow: hidden; }
.flutua-topo { display: flex; align-items: center; gap: 0.5rem; padding: 0.625rem 0.625rem 0.625rem 1rem; border-bottom: 1px solid var(--zinco-200); cursor: grab; touch-action: none; }
.flutua-topo:active { cursor: grabbing; }
.flutua-topo h2 { margin: 0; font: 300 15px/1.2 "Mulish", ui-sans-serif, system-ui, sans-serif; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.flutua-topo .agente-modelo { margin-left: auto; }
.flutua-topo .agente-modelo select { max-width: 8rem; }
.flutua-corpo { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0.875rem 0.875rem 0.625rem; display: grid; gap: 0.75rem; align-content: start; }
.flutua-corpo .msg-linha .bolha { max-width: 100%; font-size: 0.875rem; }
.flutua-pe { display: flex; align-items: flex-end; gap: 0.375rem; border-top: 1px solid var(--zinco-200); background: #fcfcfc; padding: 0.5rem; padding-bottom: calc(0.5rem + env(safe-area-inset-bottom)); }
.flutua-pe textarea { flex: 1; min-width: 0; border: 1px solid var(--zinco-200); border-radius: 999px; background: #fff; color: inherit; font: 400 16px/1.4 inherit; padding: 0.5rem 0.75rem; max-height: 6rem; resize: none; outline: none; }
.flutua-pe textarea:focus { border-color: var(--acento-linha); }
@media (max-width: 767px) {
  /* Celular: a janela vira folha de baixo, sem véu; a página continua atrás. */
  .flutua { left: 0; top: auto; bottom: 0; width: 100%; height: min(42rem, 78dvh); border-radius: 1.25rem 1.25rem 0 0; border-bottom: 0; }
}
@media (prefers-reduced-motion: reduce) { .flutua { transition: none; } }
`;

export const AGENTES_SCRIPT = String.raw`
  /* ── Agentes: DoctorAgent ou PatientAgent de um paciente, na mesma conversa do wsk ── */
  var AGCR = "\u0060";
  var agAbaPaciente = false; /* a aba PatientAgent está aberta (a lista de pacientes aparecendo) */
  var agenteAtivo = { tipo: "doctor", slug: null, nome: null }; /* quem fala na área principal */
  var agModelos = null; /* lista de modelos do PatientAgent (WskRPC.models) */
  var agModeloKey = null; /* escolha do modelo (localStorage) */
  var agPacientes = null; /* lista de pacientes para a aba Agentes */
  var CHAVE_MODELO_PAC = "dr-modelo-paciente";
  function modoPatient() { return agenteAtivo.tipo === "patient"; }
  function agId() { return crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10); }
  function agModeloLido() {
    if (agModeloKey !== null) return agModeloKey;
    try { agModeloKey = localStorage.getItem(CHAVE_MODELO_PAC) || ""; } catch (e) { agModeloKey = ""; }
    return agModeloKey;
  }
  function agModeloGuardado(k) {
    agModeloKey = k || "";
    try { k ? localStorage.setItem(CHAVE_MODELO_PAC, k) : localStorage.removeItem(CHAVE_MODELO_PAC); } catch (e) {}
    document.querySelectorAll("select[data-agente-modelo]").forEach(function (s) { s.value = agModeloKey; });
  }
  function agCarregarModelos(depois) {
    if (agModelos) { depois && depois(); return; }
    fetch("/area/agente/modelos", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { agModelos = (j && j.modelos) || []; depois && depois(); })
      .catch(function () { agModelos = []; depois && depois(); });
  }
  function agPreencherModelos(select) {
    if (!select) return;
    if (!agModelos) { select.innerHTML = '<option value="">Modelos…</option>'; return; }
    if (!agModelos.length) { select.innerHTML = '<option value="">Sem modelos</option>'; select.disabled = true; return; }
    var atual = agModeloLido() || (agModelos[0] && agModelos[0].key) || "";
    select.innerHTML = agModelos.map(function (m) { return '<option value="' + esc(m.key) + '">' + esc(m.label) + "</option>"; }).join("");
    select.value = atual;
    if (!agModeloLido()) agModeloGuardado(atual);
  }
  function agAtualizarModelos() {
    document.querySelectorAll("select[data-agente-modelo]").forEach(function (s) {
      var tinha = s.value;
      agPreencherModelos(s);
      if (tinha && agModelos && agModelos.some(function (m) { return m.key === tinha; })) s.value = tinha;
    });
  }

  /*
   * Um chat com o PatientAgent, no protocolo do Think. raiz = os elementos deste chat:
   * { log, texto, enviar, modelo, arquivo?, janela? }. A área principal usa o log e a caixa da página;
   * a janela flutuante traz os dela. Só troca de mensagens com o PatientAgent do slug aberto.
   */
  function ChatPaciente(raiz) {
    var C = { slug: null, nome: "", ws: null, aberto: false, mens: [], ocupado: false, reqId: null, assist: null, tentativas: 0, relogio: null, nota: null };
    var fala = { ativo: false, msgId: null, trechos: [], chaves: {}, pedidos: {}, atual: -1, tocando: false, els: null };
    function send(o) { if (C.ws && C.ws.readyState === 1) { try { C.ws.send(JSON.stringify(o)); } catch (e) {} } }

    /* Ouvir a resposta em trechos: o primeiro toca assim que chega, os próximos são gerados na frente. */
    function dividirTrechos(t) {
      var ps = String(t || "").split(/\n{2,}/).map(function (s) { return s.trim(); }).filter(Boolean), out = [];
      ps.forEach(function (p) {
        if (p.length <= 900) { out.push(p); return; }
        var fr = p.match(/[^.!?…]+[.!?…]+["”')\]]*\s*|[^.!?…]+$/g) || [p], acc = "";
        fr.forEach(function (f) {
          if (acc && (acc + " " + f).length > 900) { out.push(acc.trim()); acc = f; }
          else acc = acc ? acc + " " + f : f;
        });
        if (acc.trim()) out.push(acc.trim());
      });
      return out;
    }
    function pedirTrecho(n) {
      if (!fala.ativo || n >= fala.trechos.length || fala.chaves[n] || fala.pedidos[n]) return;
      fala.pedidos[n] = true;
      fetch("/area/agente/" + encodeURIComponent(C.slug) + "/falar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto: fala.trechos[n] }) })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (j) {
          fala.pedidos[n] = false;
          if (!fala.ativo) return;
          if (!j || !j.chave) { falhaFala(); return; }
          fala.chaves[n] = j.chave;
          /* Só dispara o play se nada está tocando e este é o próximo da fila; senão fica pronto para o fim do atual. */
          if (n === fala.atual + 1 && !fala.tocando) tocarTrecho(n);
        })
        .catch(function () { fala.pedidos[n] = false; if (fala.ativo) falhaFala(); });
    }
    function tocarTrecho(n) {
      if (!fala.ativo) return;
      if (n >= fala.trechos.length) { pararFala(); return; }
      if (!fala.chaves[n]) { pedirTrecho(n); return; }
      fala.atual = n;
      var el = fala.els[n % 2];
      el.onended = function () { if (fala.ativo && fala.atual === n) { fala.tocando = false; tocarTrecho(n + 1); } };
      el.src = "/area/arquivo?k=" + encodeURIComponent(fala.chaves[n]);
      fala.tocando = true;
      el.play().catch(function () { falhaFala(); });
      pedirTrecho(n + 2); /* o próximo já vem enquanto este toca */
    }
    function falhaFala() { pararFala(); aviso("Não consegui ouvir agora."); }
    function pararFala() {
      fala.ativo = false; fala.msgId = null; fala.atual = -1; fala.tocando = false; fala.pedidos = {}; fala.chaves = {}; fala.trechos = [];
      if (fala.els) fala.els.forEach(function (el) { el.pause(); el.removeAttribute("src"); el.onended = null; el.onerror = null; });
      desenhar();
    }
    function iniciarFala(m) {
      var t = textoDe(m);
      if (!t.trim()) return;
      pararFala();
      fala.els = fala.els || [new Audio(), new Audio()];
      fala.els.forEach(function (el) { el.preload = "auto"; });
      fala.trechos = dividirTrechos(t); fala.chaves = {}; fala.pedidos = {}; fala.atual = -1; fala.tocando = false;
      fala.ativo = true; fala.msgId = m.id;
      desenhar();
      pedirTrecho(0);
      pedirTrecho(1);
    }
    /* Limpar a conversa (começar nova): o mesmo comando do wsk; a memória do PatientAgent fica. */
    function limpar() {
      if (C.ocupado) { aviso("Aguarde a resposta terminar."); return; }
      pararFala();
      send({ type: "cf_agent_chat_clear" });
      C.mens = []; C.assist = null;
      desenhar();
    }
    function rolar() { var l = raiz.log; if (l) l.scrollTop = l.scrollHeight; }
    function aviso(t) { /* nota curta no fim do log; some no próximo desenho */
      if (!raiz.log) return;
      var n = document.createElement("p"); n.className = "ag-nota"; n.textContent = t;
      raiz.log.appendChild(n); rolar(); C.nota = t;
    }
    function textoCorrente() {
      if (!C.assist) { C.assist = { id: agId(), role: "assistant", parts: [] }; C.mens.push(C.assist); }
      var p = C.assist.parts.filter(function (x) { return x.type === "text"; })[0];
      if (!p) { p = { type: "text", text: "" }; C.assist.parts.push(p); }
      return p;
    }
    function acharParte(toolCallId) {
      if (!C.assist) return null;
      return C.assist.parts.filter(function (x) { return x.toolCallId === toolCallId; })[0] || null;
    }
    function desenharFerramenta(p) {
      var nome = /^tool-(.+)/.test(p.type) ? p.type.slice(5) : p.type;
      var rot = { "input-available": "consultando", "approval-requested": "pede confirmação", "approval-responded": "confirmado", "output-available": "feito", "output-error": "erro" }[p.state] || p.state || "";
      var w = document.createElement("div");
      w.className = "ag-ferr" + (p.state === "output-error" ? " erro" : p.state === "output-available" || p.state === "approval-responded" ? " feito" : "");
      w.innerHTML = "<i aria-hidden='true'></i><span class='nome'>" + esc(nome) + "</span><span class='rot'>" + esc(rot) + "</span>";
      return w;
    }
    function entrada(p) {
      var e = document.createElement("div"); e.className = "ag-aprov";
      e.innerHTML = "<span class='t'>" + esc(p.toolName || (/^tool-(.+)/.test(p.type) ? p.type.slice(5) : "ferramenta")) + " pede a confirmação do Dr. Gustavo.</span>" +
        "<pre class='ent'>" + esc(typeof p.input === "string" ? p.input : JSON.stringify(p.input ?? {}, null, 1)) + "</pre>" +
        "<span class='botoes'><button type='button' class='btn-sm' data-ag-aprovar='" + esc(p.toolCallId) + "'>Aprovar</button>" +
        "<button type='button' class='btn-sm claro' data-ag-recusar='" + esc(p.toolCallId) + "'>Recusar</button></span>";
      return e;
    }
    function textoDe(m) {
      return (m.parts || []).filter(function (p) { return p.type === "text" && p.text; }).map(function (p) { return p.text; }).join("\n\n");
    }
    function ultimoTextoDeUsuario() {
      for (var i = C.mens.length - 1; i >= 0; i--) {
        if (C.mens[i].role === "user") { var t = textoDe(C.mens[i]); if (t.trim()) return t; }
      }
      return "";
    }
    function botaoAg(icone, rotulo, chave, valor) {
      var b = document.createElement("button"); b.type = "button"; b.className = "acao"; b.dataset[chave] = String(valor);
      b.innerHTML = icone + "<span>" + rotulo + "</span>"; return b;
    }
    function linha(m, indice) {
      var d = document.createElement("div");
      var t = textoDe(m);
      d._texto = t;
      if (m.role === "user") {
        d.className = "msg-linha medico";
        var b = document.createElement("div"); b.className = "bolha";
        b.appendChild(document.createTextNode(t));
        d.appendChild(b);
        var wu = document.createElement("div"); wu.className = "acoes-msg";
        wu.appendChild(botaoAg(I.copiar, "Copiar", "agCopiar", indice));
        wu.appendChild(botaoAg(I.editar, "Editar", "agEditar", indice));
        d.appendChild(wu);
        return d;
      }
      d.className = "msg-linha agente";
      var bb = document.createElement("div"); bb.className = "bolha";
      if (t.trim()) bb.innerHTML = md(t);
      d.appendChild(bb);
      (m.parts || []).forEach(function (p) {
        if (p.type && p.type.indexOf("tool") === 0) {
          if (p.state === "approval-requested") d.appendChild(entrada(p));
          else d.appendChild(desenharFerramenta(p));
        }
      });
      if (C.ocupado && indice === C.mens.length - 1 && !t.trim()) {
        var pe = document.createElement("div"); pe.className = "ag-pensando escrevendo"; bb.appendChild(pe);
      }
      if (t.trim()) {
        var wa = document.createElement("div"); wa.className = "acoes-msg";
        var tocandoEsta = fala.ativo && fala.msgId === m.id;
        var ouvirB = document.createElement("button"); ouvirB.type = "button"; ouvirB.className = "acao"; ouvirB.dataset.agOuvir = String(indice);
        ouvirB.innerHTML = (tocandoEsta ? I.parar : I.ouvir) + "<span>" + (tocandoEsta ? "Parar" : "Ouvir") + "</span>";
        wa.appendChild(ouvirB);
        wa.appendChild(botaoAg(I.copiar, "Copiar", "agCopiar", indice));
        if (indice === C.mens.length - 1 && !C.ocupado && ultimoTextoDeUsuario()) wa.appendChild(botaoAg(I.refazer, "Refazer", "agRefazer", indice));
        d.appendChild(wa);
      }
      return d;
    }
    function desenhar() {
      var l = raiz.log; if (!l) return;
      l.innerHTML = "";
      if (!C.aberto) return;
      if (!C.mens.length) l.innerHTML = '<p class="nota-vazia">' + (C.slug ? "Conversa vazia com o PatientAgent de " + esc(C.nome) + "." : "") + "</p>";
      C.mens.forEach(function (m, i) { l.appendChild(linha(m, i)); });
      if (C.nota && !C.ocupado) { var n = document.createElement("p"); n.className = "ag-nota"; n.textContent = C.nota; l.appendChild(n); }
      rolar();
    }
    function notaTempo() { C.nota = null; }
    function receber(f) {
      if (!f || !f.type) return;
      if (f.type === "cf_agent_chat_messages") {
        C.mens = (f.messages || []).map(function (m) { return { id: m.id, role: m.role, parts: m.parts || [] }; });
        C.nota = null; desenhar();
        return;
      }
      if (f.type === "cf_agent_chat_clear") {
        pararFala();
        C.mens = []; C.assist = null; C.nota = "Conversa apagada.";
        desenhar();
        return;
      }
      if (f.type === "cf_agent_message_updated") {
        var u = f.message; if (!u) return;
        var i = C.mens.findIndex(function (m) { return m.id === u.id; });
        if (i < 0) { i = C.mens.findIndex(function (m) { return (m.parts || []).some(function (p) { return p.toolCallId && (u.parts || []).some(function (q) { return q.toolCallId === p.toolCallId; }); }); }); }
        if (i >= 0) C.mens[i] = { id: C.mens[i] && C.mens[i].id || u.id, role: u.role, parts: u.parts || [] };
        else C.mens.push({ id: u.id, role: u.role, parts: u.parts || [] });
        desenhar();
        return;
      }
      if (f.type === "cf_agent_chat_recovering") { if (f.recovering) aviso("Recuperando a resposta interrompida…"); return; }
      if (f.type === "cf_agent_stream_pending") { return; }
      if (f.type === "cf_agent_stream_resuming") {
        C.reqId = f.id; C.ocupado = true;
        send({ type: "cf_agent_stream_resume_ack", id: f.id });
        if (!C.assist) { C.assist = { id: agId(), role: "assistant", parts: [] }; C.mens.push(C.assist); }
        C.nota = null; desenhar(); agBotao();
        return;
      }
      if (f.type === "cf_agent_stream_resume_none") {
        if (C.ocupado && C.reqId === null) { C.ocupado = false; desenhar(); agBotao(); }
        return;
      }
      if (f.type !== "cf_agent_use_chat_response" || f.id !== C.reqId) return;
      if (f.error) { fim(); aviso(String(f.body || "Não consegui responder agora.")); return; }
      if (f.body && f.body.trim()) {
        try { pedaco(JSON.parse(f.body)); } catch (e) {}
      }
      if (f.done) fim();
    }
    function pedaco(c) {
      if (!c || !c.type) return;
      var t = c.type;
      if (t === "start") { C.assist = { id: c.messageId || agId(), role: "assistant", parts: [] }; C.mens.push(C.assist); }
      else if (t === "text-delta") { if (c.text) textoCorrente().text += c.text; }
      else if (t === "tool-input-start" || t === "tool-input-available") {
        var p = acharParte(c.toolCallId);
        if (!p && C.assist) { p = { type: "tool-" + (c.toolName || "ferramenta"), toolCallId: c.toolCallId, toolName: c.toolName, state: "input-available", input: c.input }; C.assist.parts.push(p); }
        else if (p) { p.state = "input-available"; if (c.input !== undefined) p.input = c.input; }
      } else if (t === "tool-approval-request") {
        var pa = acharParte(c.toolCallId);
        if (pa) { pa.state = "approval-requested"; pa.approval = { id: c.approvalId }; }
        else if (C.assist) { C.assist.parts.push({ type: "tool-ferramenta", toolCallId: c.toolCallId, state: "approval-requested", approval: { id: c.approvalId } }); }
      } else if (t === "tool-approval-response") {
        var pr = C.mens.reduce(function (acc, m) { return acc || (m.parts || []).filter(function (x) { return x.approval && x.approval.id === c.approvalId; })[0]; }, null);
        if (pr) { pr.state = "approval-responded"; pr.approval = { id: c.approvalId, approved: !!c.approved }; }
      } else if (t === "tool-output-available") {
        var po = acharParte(c.toolCallId) || (function () { var x = null; C.mens.forEach(function (m) { (m.parts || []).forEach(function (q) { if (q.toolCallId === c.toolCallId) x = q; }); }); return x; })();
        if (po) { po.state = "output-available"; po.output = c.output; }
      } else if (t === "tool-output-error") {
        var pe = acharParte(c.toolCallId);
        if (pe) { pe.state = "output-error"; pe.errorText = c.errorText; }
      } else if (t === "error") { fim(); aviso(String(c.errorText || "Não consegui responder agora.")); return; }
      desenhar();
    }
    function fim() {
      var tinhaTexto = C.assist && C.assist.parts.some(function (p) { return p.type === "text" && p.text && p.text.trim(); });
      if (C.assist && !tinhaTexto && !(C.assist.parts || []).length) C.mens.pop();
      C.ocupado = false; C.reqId = null; C.assist = null;
      desenhar(); agBotao();
    }
    function conectar() {
      if (!C.aberto || !C.slug || C.ws) return;
      var proto = location.protocol === "https:" ? "wss" : "ws";
      var ws = new WebSocket(proto + "://" + location.host + "/area/agente/" + encodeURIComponent(C.slug));
      C.ws = ws;
      ws.onopen = function () {
        C.tentativas = 0;
        /* Se uma resposta ficou pela metade, o servidor avisa (resuming) ou diz que não há (resume_none). */
        send({ type: "cf_agent_stream_resume_request", probeId: agId() });
      };
      ws.onmessage = function (ev) { try { receber(JSON.parse(ev.data)); } catch (e) {} };
      ws.onclose = function () {
        if (C.ws !== ws) return;
        C.ws = null;
        if (!C.aberto) return;
        C.tentativas++;
        aviso("Reconectando…");
        clearTimeout(C.relogio);
        C.relogio = setTimeout(conectar, Math.min(15000, 500 * Math.pow(2, C.tentativas)));
      };
    }
    function abrir(slug, nome) {
      if (C.slug === slug && C.aberto) return;
      if (C.ws) { try { C.ws.close(); } catch (e) {} C.ws = null; }
      clearTimeout(C.relogio);
      pararFala();
      C.slug = slug;
      C.nome = nome || (typeof nomeDoSlug === "function" ? nomeDoSlug(slug) : slug);
      C.aberto = true;
      C.mens = []; C.ocupado = false; C.reqId = null; C.assist = null; C.tentativas = 0; C.nota = null;
      agCarregarModelos(function () { agPreencherModelos(raiz.modelo); });
      aviso("Abrindo a conversa de " + C.nome + "…");
      agBotao();
      conectar();
    }
    function fechar() {
      C.aberto = false; C.slug = null; C.mens = []; C.ocupado = false; C.reqId = null; C.assist = null;
      clearTimeout(C.relogio);
      pararFala();
      if (C.ws) { try { C.ws.close(); } catch (e) {} C.ws = null; }
      desenhar();
    }
    function enviar(t) {
      if (!C.aberto || !C.slug) return;
      t = (t == null ? "" : String(t)).trim();
      if (!t || C.ocupado) return;
      C.mens.push({ id: agId(), role: "user", parts: [{ type: "text", text: t }] });
      C.nota = null;
      C.ocupado = true; C.reqId = agId(); C.assist = null;
      desenhar(); agBotao();
      send({
        id: C.reqId,
        init: { method: "POST", body: JSON.stringify({ messages: C.mens, model: agModeloLido() }) },
        type: "cf_agent_use_chat_request",
      });
    }
    function parar() {
      if (C.reqId) send({ type: "cf_agent_chat_request_cancel", id: C.reqId });
      C.ocupado = false; C.reqId = null; C.assist = null;
      desenhar(); agBotao();
    }
    function aprovar(toolCallId, ok) {
      send({ type: "cf_agent_tool_approval", toolCallId: toolCallId, approved: !!ok });
      var p = acharParte(toolCallId);
      if (p) { p.state = "approval-responded"; p.approval = { id: p.approval && p.approval.id, approved: !!ok }; }
      desenhar();
    }
    /* Anexo do aparelho: vai para a pasta do paciente (como no wsk) e o caminho entra citado na mensagem. */
    function anexoArquivo(f) {
      if (!C.slug) return Promise.reject(new Error("sem paciente"));
      return fetch("/area/agente/" + encodeURIComponent(C.slug) + "/anexo?nome=" + encodeURIComponent(f.name), {
        method: "PUT", headers: { "content-type": f.type || "application/octet-stream" }, body: f,
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.caminho) throw new Error(j.erro || "erro " + r.status);
          return j;
        });
      });
    }
    function citar(caminho) {
      var t = raiz.texto; if (!t) return;
      t.value = (t.value ? t.value + " " : "") + AGCR + caminho + AGCR + " ";
      t.focus();
      if (typeof ajustar === "function" && raiz.texto === texto) ajustar();
      agBotao();
    }
    function clicar(ev) {
      var b = ev.target.closest("[data-ag-aprovar],[data-ag-recusar],[data-ag-ouvir],[data-ag-copiar],[data-ag-refazer],[data-ag-editar]"); if (!b) return;
      if (b.dataset.agAprovar) { aprovar(b.dataset.agAprovar, true); return; }
      if (b.dataset.agRecusar) { aprovar(b.dataset.agRecusar, false); return; }
      if (b.dataset.agOuvir != null) {
        var om = C.mens[+b.dataset.agOuvir];
        if (!om) return;
        if (fala.ativo && fala.msgId === om.id) pararFala();
        else iniciarFala(om);
        return;
      }
      if (b.dataset.agCopiar != null) {
        var linhaEl = b.closest(".msg-linha"), t = (linhaEl && linhaEl._texto) || "";
        var feito = function () { var s = b.querySelector("span"); s.textContent = "Copiado"; setTimeout(function () { s.textContent = "Copiar"; }, 1500); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(feito, function () {});
        else { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); feito(); } catch (e) {} ta.remove(); }
        return;
      }
      if (b.dataset.agRefazer != null) {
        if (C.ocupado) return;
        var rt = ultimoTextoDeUsuario();
        if (rt) enviar(rt);
        return;
      }
      if (b.dataset.agEditar != null) {
        var em = C.mens[+b.dataset.agEditar];
        var et = em ? textoDe(em) : "";
        if (!raiz.texto) return;
        raiz.texto.value = et;
        if (raiz.texto === texto && typeof ajustar === "function") ajustar();
        raiz.texto.focus();
        agBotao();
        return;
      }
    }
    if (raiz.log) raiz.log.addEventListener("click", clicar);
    return { abrir: abrir, fechar: fechar, enviar: enviar, parar: parar, limpar: limpar, anexoArquivo: anexoArquivo, citar: citar, aviso: aviso, estado: C };
  }

  /* Instâncias: a área principal (log e caixa da página) e a janela flutuante. */
  var chatPaciente = ChatPaciente({ log: log, texto: texto, enviar: enviar, modelo: null });
  var chatJanela = ChatPaciente({ log: $("flutua-log"), texto: $("flutua-texto"), enviar: $("flutua-enviar"), modelo: $("flutua-modelo") });

  function agBotao() {
    if (modoPatient()) {
      var oc = chatPaciente.estado.ocupado;
      enviar.disabled = !oc && !texto.value.trim();
      if (enviar._ocupado !== oc) { enviar._ocupado = oc; enviar.innerHTML = oc ? I.parar : I.enviar; enviar.setAttribute("aria-label", oc ? "Parar a resposta" : "Enviar"); }
      mic.disabled = oc;
      return;
    }
    enviar.disabled = !ocupado && !texto.value.trim() && !(arquivo.files && arquivo.files[0]) && !anexoBucket;
    if (enviar._ocupado !== ocupado) { enviar._ocupado = ocupado; enviar.innerHTML = ocupado ? I.parar : I.enviar; enviar.setAttribute("aria-label", ocupado ? "Parar a resposta" : "Enviar"); }
    mic.disabled = ocupado;
  }
  var _atualizarEnviar = atualizarEnviar;
  atualizarEnviar = function () { agBotao(); var dk = document.querySelector(".dock"); if (dk) dk.classList.toggle("pensando", !!enviar._ocupado); };
  var _atualizarSobre = atualizarSobre;
  atualizarSobre = function () { _atualizarSobre(); if (modoPatient()) texto.placeholder = "Mensagem para o PatientAgent de " + agenteAtivo.nome; };

  /* Despacho da caixa da página: DoctorAgent (como hoje) ou PatientAgent. */
  function despacharEnvio() {
    if (modoPatient()) {
      if (chatPaciente.estado.ocupado) { chatPaciente.parar(); return; }
      var t = texto.value, tr = t.trim();
      if (/^\/limpar\b/i.test(tr)) { texto.value = ""; ajustar(); chatPaciente.limpar(); return; }
      chatPaciente.enviar(t);
      if (texto.value === t) { texto.value = ""; ajustar(); }
      return;
    }
    if (ocupado) parar(); else mandar();
  }
  function despacharVoz(t, arq) {
    if (modoPatient()) {
      chatPaciente.anexoArquivo(arq).then(function (j) {
        chatPaciente.enviar((t ? t + "\n" : "") + AGCR + j.caminho + AGCR);
      }, function (e) { chatPaciente.aviso("Não consegui enviar a mensagem de voz: " + (e && e.message ? e.message : "erro")); });
      return;
    }
    mandar(t, arq);
  }
  var _escolherAnexo = escolherAnexo, _escolherAnexoBucket = escolherAnexoBucket;
  escolherAnexo = function (f) {
    if (!modoPatient()) { _escolherAnexo(f); return; }
    arquivo.value = "";
    if (f.size > 25 * 1024 * 1024) { chatPaciente.aviso("O arquivo passa de 25 MB. Envie um arquivo menor."); return; }
    chatPaciente.anexoArquivo(f).then(function (j) { chatPaciente.citar(j.caminho); }, function (e) {
      chatPaciente.aviso("Não consegui enviar " + f.name + ": " + (e && e.message ? e.message : "erro"));
    });
  };
  escolherAnexoBucket = function (a) {
    if (!modoPatient()) { _escolherAnexoBucket(a); return; }
    chatPaciente.citar(a.key);
  };

  /* Barra do agente em uso + troca de agente. */
  var barraAgente = $("agente-barra");
  function agMostrarBarra() {
    barraAgente.hidden = !modoPatient();
    if (modoPatient()) {
      $("agente-nome").textContent = agenteAtivo.nome || "";
      if (!raizModeloBarra) raizModeloBarra = $("agente-modelo");
      agPreencherModelos(raizModeloBarra);
      texto.placeholder = "Mensagem para o PatientAgent de " + (agenteAtivo.nome || "");
    }
    agBotao(); atualizarSobre();
  }
  var raizModeloBarra = null;
  function trocarPatient(slug, nome) {
    if (chatPaciente.estado.ocupado || ocupado) { bolhaAgente("Espera a resposta terminar antes de trocar de agente."); fim(); return; }
    agenteAtivo = { tipo: "patient", slug: slug, nome: nome || "" };
    chatPaciente.abrir(slug, nome);
    agMostrarBarra();
  }
  function voltarDoctor(recarregar) {
    if (chatPaciente.estado.ocupado) chatPaciente.parar();
    chatPaciente.fechar();
    agenteAtivo = { tipo: "doctor", slug: null, nome: null };
    agAbaPaciente = false;
    agMostrarBarra();
    if (recarregar !== false) { if (conversaId) _carregarConversa(conversaId); else mostrarConversa([]); }
  }
  var _carregarConversa = carregarConversa;
  carregarConversa = function (id) { if (modoPatient()) voltarDoctor(false); _carregarConversa(id); };
  var _novaConversa = novaConversa;
  novaConversa = function () { if (modoPatient()) voltarDoctor(false); _novaConversa(); };

  /* Aba Agentes do painel Conversas. */
  function agSecaoPacientes() {
    var abertos = modoPatient() || agAbaPaciente;
    var h = '<div class="agente-lista" id="ag-lista" style="margin-top:0.75rem">' +
      '<label class="busca"><span class="sr">Buscar paciente</span>' + I.buscar + '<input id="ag-busca" type="search" placeholder="Buscar paciente" autocomplete="off" spellcheck="false" /></label>' +
      '<div id="ag-corpo">' + (agPacientes === null ? '<p class="nota">Carregando…</p>' : "") + "</div>";
    if (abertos) h += '<p class="nota">Conversando com o PatientAgent de ' + esc(agenteAtivo.nome || agenteAtivo.slug) + ".</p>";
    h += '<p class="nota">A conversa é a mesma que o paciente tem em ask.exemplo.dev; as confirmações (agenda e pagamento) aparecem aqui e no wsk.</p></div>';
    return h;
  }
  function secaoAgentes() {
    var pat = modoPatient() || agAbaPaciente;
    return '<section class="agente-abas">' +
      '<button class="escolha" type="button" data-agt="doctor" aria-pressed="' + !pat + '">' + I.medico + "<span>DoctorAgent</span></button>" +
      '<button class="escolha" type="button" data-agt="patient" aria-pressed="' + pat + '">' + I.pessoas + "<span>PatientAgent</span></button>" +
      "</section>" +
      (pat ? agSecaoPacientes() : '<p class="nota">O PatientAgent de um paciente conversa aqui, na mesma conversa que ele tem em ask.exemplo.dev.</p>');
  }
  /* Depois que o painel Conversas desenha, prepara a lista de pacientes da aba. */
  function agAposConversas() {
    if (painelAtual !== "conversas") return;
    var corpo = $("ag-corpo");
    if (corpo) { agCarregarPacientes(); agDesenharPacientes(); }
  }
  function agLinhaPaciente(p) {
    var atual = modoPatient() && agenteAtivo.slug === p.slug;
    var naColuna = pacienteAberto && pacienteAberto.slug === p.slug;
    return '<div class="ag-pac' + (atual ? " atual" : "") + '"><span class="n">' + esc(p.nome) + (naColuna && !atual ? ' <span class="ag-marca">aberto na coluna</span>' : "") + "</span>" +
      '<span class="botoes"><button class="btn-sm" type="button" data-agt-ir="' + esc(p.slug) + '" data-nome="' + esc(p.nome) + '">Conversar</button>' +
      '<button class="btn-sm claro" type="button" data-agt-janela="' + esc(p.slug) + '" data-nome="' + esc(p.nome) + '" aria-label="Abrir ' + esc(p.nome) + ' em janela">Janela</button></span></div>';
  }
  function agDesenharPacientes() {
    var corpo = $("ag-corpo"); if (!corpo) return;
    if (agPacientes === null) { corpo.innerHTML = '<p class="nota">Carregando…</p>'; return; }
    var q = semAcento((($("ag-busca") || { value: "" }).value || "").trim());
    var lista = agPacientes.filter(function (p) { return !q || semAcento(p.nome).indexOf(q) >= 0 || p.slug.indexOf(q) >= 0; });
    /* O paciente aberto na coluna vem primeiro (pré-selecionado). */
    if (pacienteAberto) {
      var i = lista.findIndex(function (p) { return p.slug === pacienteAberto.slug; });
      if (i > 0) { var x = lista.splice(i, 1)[0]; lista.unshift(x); }
    }
    corpo.innerHTML = lista.length ? lista.map(agLinhaPaciente).join("") : '<p class="nota">Nenhum paciente' + (q ? " com esse nome" : "") + ".</p>";
  }
  function agCarregarPacientes() {
    if (agPacientes !== null) return;
    fetch("/area/pacientes", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { agPacientes = (j && j.pacientes) || []; agDesenharPacientes(); })
      .catch(function () { agPacientes = []; agDesenharPacientes(); });
  }
  painelCorpo.addEventListener("click", function (ev) {
    var b = ev.target.closest("button[data-agt],button[data-agt-ir],button[data-agt-janela]"); if (!b) return;
    if (b.dataset.agt === "doctor") { agAbaPaciente = false; if (modoPatient()) voltarDoctor(); renderConversas(); return; }
    if (b.dataset.agt === "patient") { agAbaPaciente = true; renderConversas(); return; }
    if (b.dataset.agtIr) { var slug = b.dataset.agtIr; agAbaPaciente = false; trocarPatient(slug, b.dataset.nome); fechar(); return; }
    if (b.dataset.agtJanela) { abrirJanelaPaciente(b.dataset.agtJanela, b.dataset.nome); fechar(); return; }
  });
  painelCorpo.addEventListener("input", function (ev) {
    if (ev.target && ev.target.id === "ag-busca") agDesenharPacientes();
  });

  /* Janela flutuante: um PatientAgent por vez, sem véu, arrastável no computador. */
  var flutua = $("flutua");
  function abrirJanelaPaciente(slug, nome) {
    if (modoPatient() && agenteAtivo.slug === slug) voltarDoctor(); /* já está na área principal: leva para a janela */
    $("flutua-titulo").textContent = "PatientAgent · " + (nome || slug);
    flutua.hidden = false;
    flutua.style.left = ""; flutua.style.top = ""; flutua.style.right = "";
    agCarregarModelos(function () { agPreencherModelos($("flutua-modelo")); });
    chatJanela.abrir(slug, nome);
  }
  function fecharJanelaPaciente() { chatJanela.fechar(); flutua.hidden = true; }
  $("flutua-fechar").addEventListener("click", fecharJanelaPaciente);
  $("flutua-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var t = $("flutua-texto");
    if (chatJanela.estado.ocupado) chatJanela.parar();
    else {
      var v = t.value;
      if (/^\/limpar\b/i.test(v.trim())) { t.value = ""; chatJanela.limpar(); }
      else { chatJanela.enviar(v); if (t.value === v) t.value = ""; }
    }
    $("flutua-enviar").innerHTML = chatJanela.estado.ocupado ? I.parar : I.enviar;
    $("flutua-enviar").disabled = !chatJanela.estado.ocupado && !$("flutua-texto").value.trim();
  });
  $("flutua-texto").addEventListener("input", function () { $("flutua-enviar").disabled = !chatJanela.estado.ocupado && !$("flutua-texto").value.trim(); });
  $("flutua-texto").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); $("flutua-form").requestSubmit(); }
  });
  $("flutua-anexar").addEventListener("click", function () { $("flutua-arquivo").click(); });
  $("flutua-arquivo").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) { bolhaAgenteJanela("O arquivo passa de 25 MB."); return; }
    chatJanela.anexoArquivo(f).then(function (j) { chatJanela.citar(j.caminho); }, function (e) { bolhaAgenteJanela("Não consegui enviar " + f.name + "."); });
  });
  function bolhaAgenteJanela(t) {
    var n = document.createElement("p"); n.className = "ag-nota"; n.textContent = t;
    $("flutua-log").appendChild(n); $("flutua-log").scrollTop = 1e9;
  }
  document.querySelectorAll("select[data-agente-modelo]").forEach(function (s) {
    s.addEventListener("change", function () { agModeloGuardado(s.value); });
  });

  /* Arraste da janela pelo topo (computador; no celular ela é folha de baixo). */
  (function () {
    var topo = $("flutua-topo"); if (!topo) return;
    var puxando = null;
    topo.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button, select, input, textarea, a")) return;
      var r = flutua.getBoundingClientRect();
      puxando = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
      flutua.style.right = "auto";
      topo.setPointerCapture(e.pointerId);
    });
    topo.addEventListener("pointermove", function (e) {
      if (!puxando) return;
      var x = Math.min(Math.max(0, e.clientX - puxando.x), window.innerWidth - puxando.w);
      var y = Math.min(Math.max(0, e.clientY - puxando.y), window.innerHeight - Math.min(puxando.h, 48));
      flutua.style.left = x + "px"; flutua.style.top = y + "px";
    });
    topo.addEventListener("pointerup", function () { puxando = null; });
    topo.addEventListener("pointercancel", function () { puxando = null; });
  })();

  /* Botões da barra do agente. */
  $("agente-voltar").addEventListener("click", function () { voltarDoctor(); if (painelAtual === "conversas") renderConversas(); });
  $("agente-limpar").addEventListener("click", function () { if (modoPatient()) chatPaciente.limpar(); });
  $("agente-janela").addEventListener("click", function () {
    if (!modoPatient()) return;
    var slug = agenteAtivo.slug, nome = agenteAtivo.nome;
    voltarDoctor();
    abrirJanelaPaciente(slug, nome);
  });
  $("flutua-limpar").addEventListener("click", function () { chatJanela.limpar(); });
  raizModeloBarra = $("agente-modelo");
  agMostrarBarra();
`;
