/**
 * Movimento das páginas com GSAP 3.15.1 (pacote npm gsap, licença "Standard no charge" — https://gsap.com/standard-license).
 * src/gsap.min.txt é o dist/gsap.min.js do pacote, servido em /gsap.min.js. O script observa a página e anima, sem mudar
 * o que o script da página faz:
 * - painel (Agenda, Pagamentos, Conversas): entra e sai deslizando, com o véu acompanhando;
 * - troca de conteúdo do painel e do Seu caso: o conteúdo novo aparece em sequência, subindo de leve;
 * - mensagens novas e cartões da conversa nova: aparecem subindo de leve.
 * Quem pede menos movimento (prefers-reduced-motion) não vê animação: a página fica como sem o script.
 */
import GSAP from "./gsap.min.txt";

/** Versão do pacote gsap em src/gsap.min.txt. */
export const GSAP_V = "3.15.1";

export function gsapJs(): Response {
  return new Response(GSAP, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}

/** O painel deixa de usar a transição do CSS quando o GSAP está ativo (o GSAP move). */
export const MOVIMENTO_CSS = `
html.gsap .painel, html.gsap .veu { transition: none; }
`;

export const MOVIMENTO_SCRIPT = `<script src="/gsap.min.js?v=${GSAP_V}"></script>
<script>(function(){
if (!window.gsap || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
var g = window.gsap; document.documentElement.classList.add("gsap");
var largo = matchMedia("(min-width: 1024px)");
function painel(p, v){
  var aberto = p.classList.contains("aberto");
  var fora = largo.matches ? { xPercent: 100, yPercent: 0 } : { yPercent: 100, xPercent: 0 };
  g.killTweensOf([p, v]);
  if (aberto) {
    g.fromTo(p, fora, { xPercent: 0, yPercent: 0, duration: 0.55, ease: "power3.out" });
    if (v) g.fromTo(v, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power1.out" });
  } else {
    g.to(p, Object.assign({ duration: 0.25, ease: "power2.in" }, fora));
    if (v) g.to(v, { opacity: 0, duration: 0.25, ease: "power1.in" });
  }
}
function entrar(els, d){
  els = Array.prototype.filter.call(els, function (e) { return e.nodeType === 1 && !e.hidden; });
  if (!els.length) return;
  g.fromTo(els, { opacity: 0, y: d || 10 }, { opacity: 1, y: 0, duration: 0.45, ease: "power2.out", stagger: 0.04, clearProps: "opacity,transform" });
}
function iniciar(){
  var p = document.getElementById("painel"), v = document.getElementById("veu");
  if (p) new MutationObserver(function(){ painel(p, v); }).observe(p, { attributes: true, attributeFilter: ["class"] });
  ["painel-corpo", "caso-corpo"].forEach(function (id) {
    var c = document.getElementById(id); if (!c) return;
    new MutationObserver(function (ms) { var n = []; ms.forEach(function (m) { Array.prototype.push.apply(n, m.addedNodes); }); entrar(n, 12); }).observe(c, { childList: true });
  });
  var log = document.getElementById("log");
  if (log) new MutationObserver(function (ms) {
    ms.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) {
      if (n.nodeType !== 1) return;
      if (n.classList.contains("boas-vindas")) entrar(n.querySelectorAll("h1, .lead, .cartao, .sug"), 12); else entrar([n], 8);
    }); });
  }).observe(log, { childList: true });
  entrar(document.querySelectorAll(".boas-vindas h1, .boas-vindas .lead, .cartao, .sug"), 12);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();</script>`;
