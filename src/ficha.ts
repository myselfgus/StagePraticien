/**
 * Ficha do paciente na coluna da página do médico (aba Ficha) e Novo contato (botão + no topo da coluna).
 *
 * A ficha é o cadastro do dr-clientes (o mesmo que o paciente preenche e a agenda usa):
 * nome, CPF, nascimento, sexo, e-mail, WhatsApp e endereço, mais a situação vinda da agenda (como chegou, horários,
 * pagamentos pendentes). Gravar aqui grava no dr-clientes; todo o resto lê de lá pelo mesmo slug.
 * CPF já gravado não muda por aqui (é ele que identifica o cadastro). Contato novo só com nome, e-mail e WhatsApp entra
 * como cadastro provisório, que se completa quando o CPF chegar (pela ficha do paciente ou por aqui).
 *
 * FICHA_SCRIPT roda dentro do script da página (app.ts), depois de MESA_SCRIPT (usa colRender, abrirPaciente…).
 */

export const FICHA_CSS = `
.ficha { display: grid; gap: 0.75rem; padding: 0.75rem 0.5rem 1rem; }
.ficha .campos { gap: 0.625rem; }
.ficha .campo input, .ficha .campo select { height: 2.375rem; font-size: 13.5px; }
.ficha .dois { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
.ficha .tres { display: grid; grid-template-columns: 1.3fr 0.9fr 0.7fr; gap: 0.5rem; }
.ficha .campo input[readonly] { background: var(--zinco-50); color: var(--muted-foreground); }
.ficha .sit { display: grid; gap: 0.25rem; padding: 0.75rem 0.875rem; border: 1px solid var(--zinco-200); border-radius: 0.875rem; background: #fff; }
.ficha .sit .linha { display: flex; justify-content: space-between; gap: 0.75rem; font: 400 12.5px/1.4 var(--font-body); }
.ficha .sit .linha span:first-child { color: var(--muted-foreground); }
.ficha .aviso { margin: 0; padding: 0.5rem 0.75rem; border-radius: 0.75rem; border: 1px solid var(--zinco-200); background: var(--zinco-50); font: 400 12.5px/1.45 var(--font-body); }
.ficha .aviso.erro { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
.ficha .aviso.ok { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
.ficha .pe-form { display: flex; justify-content: flex-end; gap: 0.5rem; }
.ficha h3 { margin: 0; font: 500 16px/1.3 "Mulish", ui-sans-serif, system-ui, sans-serif; }
.col-topo .acoes-col { display: inline-flex; gap: 0.125rem; }
`;

export const FICHA_SCRIPT = String.raw`
  /* ── Ficha e Novo contato (coluna) ── */
  var fichas = {}, novoContato = false;
  var ORIGENS = { medico: "Cadastrado pelo médico", "": "Ficha do paciente" };
  var LEADS = { new: "novo", contacted: "contatado", waiting_pay: "aguardando pagamento", converted: "marcou", lost: "não seguiu", done: "concluído" };
  function campoF(nome, rot, valor, tipo, extra) {
    return '<label class="campo"><span>' + rot + '</span><input name="' + nome + '" type="' + (tipo || "text") + '" value="' + esc(valor || "") + '"' + (extra || "") + " /></label>";
  }
  function formFicha(f, novo) {
    f = f || {};
    var cpf = f.cpf ? String(f.cpf).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : "";
    return '<form class="campos" data-ficha="' + (novo ? "novo" : esc(f.userId || "")) + '" autocomplete="off">' +
      campoF("nome", "Nome completo", f.nome, "text", " required") +
      '<div class="dois">' + campoF("cpf", "CPF", cpf, "text", f.cpf ? " readonly" : ' inputmode="numeric" placeholder="' + (novo ? "opcional" : "") + '"') + campoF("nascimento", "Nascimento", f.nascimento, "date") + "</div>" +
      '<div class="dois">' + campoF("whatsapp", "WhatsApp", telFicha(f.whatsapp), "tel") + '<label class="campo"><span>Sexo</span><select name="sexo">' +
        ["", "feminino", "masculino", "outro"].map(function (s) { return '<option value="' + s + '"' + ((f.sexo || "").toLowerCase() === s ? " selected" : "") + ">" + (s ? s.charAt(0).toUpperCase() + s.slice(1) : "—") + "</option>"; }).join("") + "</select></label></div>" +
      campoF("email", "E-mail", f.email, "email") +
      (novo ? "" : '<div class="dois">' + campoF("cep", "CEP", /^\d{8}$/.test(f.cep || "") ? f.cep.slice(0, 5) + "-" + f.cep.slice(5) : f.cep, "text", ' inputmode="numeric"') + campoF("uf", "UF", f.uf, "text", ' maxlength="2"') + "</div>" +
        campoF("logradouro", "Rua", f.logradouro) + '<div class="tres">' + campoF("numero", "Número", f.numero) + campoF("complemento", "Compl.", f.complemento) + campoF("bairro", "Bairro", f.bairro) + "</div>" +
        campoF("cidade", "Cidade", f.cidade)) +
      '<p class="aviso" data-ficha-aviso hidden></p><div class="pe-form">' + (novo ? '<button class="btn-sm claro" type="button" data-novo-cancelar="1">Cancelar</button>' : "") +
      '<button class="btn-sm" type="submit">' + (novo ? "Criar contato" : "Salvar ficha") + "</button></div></form>";
  }
  function telFicha(w) { var d = String(w || "").replace(/\D+/g, ""); if (d.length >= 12 && d.indexOf("55") === 0) d = d.slice(2); if (d.length === 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7); if (d.length === 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6); return String(w || ""); }
  function corpoFicha() {
    var p = pacienteAberto, d = p && fichas[p.slug];
    if (!d) { carregarFicha(p.slug); return '<p class="nota-vazia">Abrindo a ficha…</p>'; }
    if (d.erro) return '<p class="nota-vazia">Não consegui abrir a ficha agora.</p>';
    if (!d.ficha) return '<div class="ficha"><p class="nota-vazia" style="margin:0">Esta pasta não tem cadastro no dr-clientes. Um cadastro novo ganha pasta com o nome dele, então ele não é criado daqui para não separar os arquivos.</p></div>';
    var f = d.ficha, s = d.situacao, h = '<div class="ficha">';
    if (s) h += '<div class="sit"><div class="linha"><span>Como chegou</span><span>' + esc(s.veio || ORIGENS[f.origem] || f.origem || "—") + "</span></div>" +
      '<div class="linha"><span>Horários</span><span>' + (s.horarios || 0) + (s.primeiro ? " · desde " + esc(fmt(s.primeiro, { month: "short", year: "numeric" })) : "") + "</span></div>" +
      (s.lead ? '<div class="linha"><span>Situação</span><span>' + esc(LEADS[s.lead] || s.lead) + "</span></div>" : "") +
      (s.pendentes ? '<div class="linha"><span>A pagar</span><span class="estado sinal-am"><i></i>' + s.pendentes + (s.pendentes > 1 ? " horários" : " horário") + "</span></div>" : "") +
      '<div class="linha"><span>Ficha</span><span>' + (f.cpf ? "completa" : "provisória (sem CPF)") + "</span></div></div>";
    return h + formFicha(f, false) + "</div>";
  }
  function carregarFicha(slug, forcar) {
    if (!slug || (fichas[slug] && !forcar) || fichas["_" + slug]) return;
    fichas["_" + slug] = 1;
    fetch("/area/ficha/" + encodeURIComponent(slug), { headers: { Accept: "application/json" } })
      .then(function (r) { if (r.status === 401) { location.href = "/"; return null; } return r.ok ? r.json() : { erro: true }; })
      .then(function (j) { delete fichas["_" + slug]; if (!j) return; fichas[slug] = j; if (pacienteAberto && pacienteAberto.slug === slug && colAba === "ficha") colRender(); })
      .catch(function () { delete fichas["_" + slug]; fichas[slug] = { erro: true }; colRender(); });
  }
  function colNovo() {
    colCorpo.innerHTML = '<button class="voltar" type="button" data-novo-cancelar="1">' + I.voltar + '<span>Pacientes</span></button><div class="ficha"><h3>Novo contato</h3>' +
      '<p class="leg" style="margin:0">Com CPF, nascimento, e-mail e WhatsApp a ficha fica completa. Só com nome e contato, o cadastro fica provisório e se completa depois.</p>' +
      formFicha(novoNome ? { nome: novoNome } : {}, true) + "</div>";
    var n = colCorpo.querySelector('[name="nome"]'); if (n) n.focus();
  }
  var novoNome = "";
  function abrirNovoContato(nome) { novoContato = true; novoNome = nome || ""; if (busca) busca.value = ""; colNovo(); }
  function avisoFicha(form, t, tipo) { var a = form.querySelector("[data-ficha-aviso]"); if (a) { a.className = "aviso" + (tipo ? " " + tipo : ""); a.textContent = t; a.hidden = !t; } }

  if (coluna) {
    coluna.addEventListener("submit", function (ev) {
      var form = ev.target.closest("form[data-ficha]"); if (!form) return;
      ev.preventDefault();
      var dados = {}, btn = form.querySelector('[type="submit"]');
      Array.prototype.forEach.call(form.elements, function (el) { if (el.name && !el.readOnly) dados[el.name] = el.value.trim(); });
      if (form.dataset.ficha && form.dataset.ficha !== "novo") dados.userId = form.dataset.ficha;
      btn.disabled = true; avisoFicha(form, "Gravando…");
      fetch("/area/ficha", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(dados) })
        .then(function (r) { if (r.status === 401) { location.href = "/"; throw new Error("Entre de novo."); } return r.json().then(function (j) { if (!r.ok || j.erro) throw new Error(j.erro || "Não deu certo."); return j; }); })
        .then(function (j) {
          btn.disabled = false;
          pacientes = null; carregarPacientes();
          if (form.dataset.ficha === "novo") { novoContato = false; if (j.slug) { delete fichas[j.slug]; abrirPaciente(j.slug, j.nome); colAba = "ficha"; colRender(); } else colRender(); return; }
          var slug = pacienteAberto && pacienteAberto.slug;
          if (j.slug && slug && j.slug !== slug) { abrirPaciente(j.slug, j.nome); return; }
          if (slug) { delete fichas[slug]; carregarFicha(slug, true); }
          if (j.nome && pacienteAberto) { pacienteAberto.nome = j.nome; atualizarSobre(); }
          setTimeout(function () { var f2 = coluna.querySelector("form[data-ficha]"); if (f2) avisoFicha(f2, "Ficha gravada.", "ok"); }, 450);
        })
        .catch(function (e) { btn.disabled = false; avisoFicha(form, e.message, "erro"); });
    });
    coluna.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.id === "col-novo") { ev.stopPropagation(); abrirNovoContato(busca && busca.value.trim()); return; }
      if (b.dataset.novoCancelar) { ev.stopPropagation(); novoContato = false; colRender(); return; }
      if (b.dataset.novoBusca) { ev.stopPropagation(); abrirNovoContato(busca && busca.value.trim()); }
    }, true);
  }
`;
