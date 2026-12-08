/**
 * Troca de ícones: Nucleo UI (o que aparece primeiro) e Solar. Cada ícone de src/icones.ts traz os dois desenhos no mesmo
 * <svg>: <g class="ic-nu"> e <g class="ic-so">. Este CSS mostra um deles conforme <html data-icones="solar">. O botão de
 * engrenagem (.bt-icones) alterna e grava a escolha no cookie "icones" do domínio (exemplo.com), que vale para as
 * outras páginas do mesmo domínio.
 */
export const ICONES_TROCA_CSS = `html:not([data-icones="solar"]) .ic-so, html[data-icones="solar"] .ic-nu { display: none; }`;

/** No <head>, antes de pintar: aplica a escolha guardada. */
export const ICONES_TROCA_CABECA = `<script>try{if(/(?:^|;\\s*)icones=solar(?:;|$)/.test(document.cookie))document.documentElement.setAttribute("data-icones","solar")}catch(e){}</script>`;

/** Antes de </body>: o clique no botão de engrenagem alterna Nucleo UI ⇄ Solar e grava no cookie do domínio. */
export const ICONES_TROCA_JS = `<script>document.addEventListener("click",function(e){var b=e.target&&e.target.closest?e.target.closest(".bt-icones"):null;if(!b)return;e.preventDefault();var h=document.documentElement,s=h.getAttribute("data-icones")==="solar"?"nucleo":"solar";if(s==="solar")h.setAttribute("data-icones","solar");else h.removeAttribute("data-icones");var p=location.hostname.split("."),d=p.length>1?";domain=."+p.slice(-2).join("."):"";document.cookie="icones="+s+";path=/;max-age=31536000;samesite=lax"+d;});</script>`;

/** O botão (o ícone de engrenagem vem de quem chama). */
export function botaoIcones(icone: string, classe = "icone"): string {
  return `<button class="${classe} bt-icones" type="button" aria-label="Trocar os ícones (Nucleo UI ou Solar)" title="Trocar os ícones (Nucleo UI ou Solar)">${icone}</button>`;
}
