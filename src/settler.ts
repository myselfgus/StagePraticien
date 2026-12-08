/**
 * Design system SettlerUI nas páginas: o CSS do SettlerUI (src/settlerui.css, cópia sem alteração do bundle.css do
 * artifact "SettlerUI", sha256 00533fae1673…) servido em /settlerui.css, e um mapa que põe as classes dos componentes
 * do SettlerUI (fg-btn, fg-input, fg-panel, fg-nav-item, fg-chip, fg-msg-*, fg-composer-box, fg-toggle-group…) nos
 * elementos que a página já tem, inclusive nos que o script da página cria depois.
 *
 * Ordem no <head>: estilo da página, depois o SettlerUI. Em conflito de mesma especificidade vale o SettlerUI
 * (cor, borda, sombra, raio, altura, fonte); o que a página define e o SettlerUI não define (layout) continua valendo.
 * Os tokens do SettlerUI (cores zinco, fontes DM Serif Display, Urbanist, Nunito Sans e Roboto Mono) substituem os
 * da página porque vêm depois.
 */
import CSS from "./settlerui.css";
import FONTES from "./fontes.css";
import TIPO from "./tipografia.css";
import SUPERFICIE from "./superficie.css";
import FILETE from "./filete.css";

/** Muda quando src/settlerui.css muda (8 primeiros caracteres do sha256 do arquivo). */
export const SETTLER_V = "00533fae";
/** Atributos de tema do SettlerUI no <html>: acrílico, contraste padrão, acento grafite. */
export const SETTLER_HTML_ATTRS = 'data-surface="acrylic" data-contrast="default" data-accent="graphite" data-theme="medico"';
/** Tipografia por função (src/tipografia.css, com as fontes de src/fontes.css) e superfície (src/superficie.css: cores,
 * sombras, botões) sobre os tokens do SettlerUI. */
export const SETTLER_LINK = `<link rel="stylesheet" href="/settlerui.css?v=${SETTLER_V}" />
<style>${FONTES}
${TIPO}
${SUPERFICIE}
${FILETE}</style>`;

export function settlerCss(): Response {
  return new Response(CSS, {
    headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}

/**
 * Seletor dos elementos da página → classes do SettlerUI. Componentes: Button (fg-btn + variante), IconButton
 * (fg-btn--icon), Input (fg-input, fg-field-label), Card (fg-panel), NavItem (fg-nav-item), SegmentedControl
 * (fg-toggle-group, segmento ativo is-on), Chip (fg-chip), Badge (fg-badge), ChatMessage (fg-msg-user,
 * fg-msg-assistant), Composer (fg-composer-box fg-liquid-glass), GlassBar (fg-glass-bar).
 */
export type MapaSettler = [string, string][];

/** Script que aplica o mapa e mantém o estado ativo (fg-nav-item--active, is-on) em dia com aria-*. */
export function settlerScript(mapa: MapaSettler): string {
  return `<script>(function(){
var M=${JSON.stringify(mapa).replace(/</g, "\\u003c")};
function ativo(e){var a=e.getAttribute("aria-expanded"),p=e.getAttribute("aria-pressed"),c=e.getAttribute("aria-current");return a==="true"||p==="true"||c==="true"||c==="page"||e.classList.contains("atual")||e.classList.contains("sel");}
function estado(e){if(e.classList.contains("fg-nav-item")){var on=ativo(e);if(e.classList.contains("fg-nav-item--active")!==on)e.classList.toggle("fg-nav-item--active",on);}
var g=e.parentElement;if(g&&g.classList.contains("fg-toggle-group")){var s=e.getAttribute("aria-current")==="true"||e.getAttribute("aria-pressed")==="true";if(e.classList.contains("is-on")!==s)e.classList.toggle("is-on",s);}}
function um(e){for(var i=0;i<M.length;i++)if(e.matches(M[i][0])){var c=M[i][1].split(" ");for(var n=0;n<c.length;n++)if(!e.classList.contains(c[n]))e.classList.add(c[n]);}estado(e);}
function por(r){um(r);var q=r.querySelectorAll("*");for(var i=0;i<q.length;i++)um(q[i]);}
new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==="childList"){for(var j=0;j<m.addedNodes.length;j++)if(m.addedNodes[j].nodeType===1)por(m.addedNodes[j]);}else if(m.target.nodeType===1)um(m.target);}})
.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-expanded","aria-pressed","aria-current","class"]});
por(document.documentElement);document.addEventListener("DOMContentLoaded",function(){por(document.documentElement);});
})();</script>`;
}
