/**
 * Fechar a sala de um horário que começou e não foi usado (a sala do paciente; a consulta abre no Ambiance).
 *
 * Um X no canto de onde a sala está "agora" (cartão Agora do lado direito e painéis Agenda/Ambiance no celular), só
 * quando o horário ainda tem a sala do paciente aberta; o primeiro toque pergunta "Fechar sala?", o segundo fecha.
 * Fechar grava no dr-agenda (room_closed_at): a página deixa de mostrar a sala como aberta, o horário fica
 * marcado "sala fechada" e o paciente não entra mais nela por este horário (dr-teleconsulta mostra "Sala fechada").
 * Reabrir desfaz. A sala fixa do paciente continua existindo para os próximos horários.
 *
 * SALA_SCRIPT roda dentro do script da página (app.ts), depois de MESA_SCRIPT (usa E, atualizarTele, mesaHoje, abrir…).
 */

export const SALA_CSS = `
.agora-wrap, .tele-agora, .cal.agora, .tele-sec { position: relative; }
.agora-wrap { display: grid; }
:root:root .fechar-sala { position: absolute; top: 0.625rem; right: 0.625rem; z-index: 2; display: inline-flex; align-items: center; justify-content: center; min-width: 1.75rem; height: 1.75rem; padding: 0 0.375rem; border: 0; border-radius: 999px; background: transparent; color: var(--zinco-400, #a1a1aa); font: 500 12px/1 var(--font-body); cursor: pointer; }
:root:root .fechar-sala svg { width: 0.875rem; height: 0.875rem; }
:root:root .fechar-sala:hover { background: var(--zinco-100, #f4f4f5); color: var(--foreground); }
:root:root .fechar-sala.perigo { padding: 0 0.625rem; background: #fef2f2; color: #b91c1c; }
.estado.fechada i { background: var(--zinco-400, #a1a1aa); }
`;

export const SALA_SCRIPT = String.raw`
  /* ── Fechar a sala sem uso ── */
  function botaoFecharSala(h, classe) {
    if (!h || h.salaFechada || !h.linkSala) return "";
    return '<button class="fechar-sala" type="button" data-fechar-sala="' + esc(h.id) + '" aria-label="Fechar a sala (não foi usada)" title="Fechar a sala">' + I.fechar + "</button>";
  }
  function recarregarSala() {
    return fetch("/area/dados", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return;
      E.horarios = j.horarios; E.painel = j.painel;
    }).catch(function () {});
  }
  function redesenharSala() {
    atualizarTele();
    if (typeof mesaHoje === "function") mesaHoje(true);
    if (painelAtual === "agenda" || painelAtual === "tele") abrir(painelAtual);
    if (!conversaId && $("boas-vindas")) mostrarConversa([]);
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-fechar-sala], [data-reabrir-sala]"); if (!b || b.disabled) return;
    ev.preventDefault(); ev.stopPropagation();
    var fechar = !!b.dataset.fecharSala, id = b.dataset.fecharSala || b.dataset.reabrirSala;
    if (fechar && !b.dataset.confirmar) {
      b.dataset.confirmar = "1"; b.textContent = "Fechar sala?"; b.classList.add("perigo");
      setTimeout(function () { if (b.isConnected && b.dataset.confirmar && !b.disabled) { delete b.dataset.confirmar; b.innerHTML = I.fechar; b.classList.remove("perigo"); } }, 5000);
      return;
    }
    b.disabled = true; b.textContent = fechar ? "…" : "Reabrindo…";
    fetch("/area/agenda/" + encodeURIComponent(id) + (fechar ? "/fecharsala" : "/reabrirsala"), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: "{}" })
      .then(function (r) {
        if (r.status === 401) { location.href = "/"; throw new Error(""); }
        return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.erro) throw new Error(j.erro || "Não consegui agora. Tente de novo."); return j; });
      })
      .then(function () {
        var h = E.horarios.filter(function (x) { return x.id === id; })[0];
        if (h) { h.salaFechada = fechar; if (fechar) h.linkSala = null; }
        redesenharSala();
        return recarregarSala().then(redesenharSala);
      })
      .catch(function (e) { b.disabled = false; delete b.dataset.confirmar; if (fechar) { b.classList.add("perigo"); b.textContent = "Não fechou"; b.title = (e && e.message) || ""; } else b.textContent = "Não reabriu"; });
  }, true);
`;
