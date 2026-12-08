import { SETTLER_HTML_ATTRS, SETTLER_LINK, settlerScript } from "./settler";
import { MAPA } from "./settler-mapa";

/** Tokens e medidas do dr-page (app/globals.css), em CSS puro e fluido. */
const CSS = `
:root {
  --background: oklch(0.99 0 0);
  --foreground: oklch(0.15 0 0);
  --card: oklch(1 0 0);
  --muted-foreground: oklch(0.5 0 0);
  --border: oklch(0.88 0 0);
  --input: oklch(0.88 0 0);
  --ring: oklch(0.15 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --radius-md: 0.75rem;
  --radius-2xl: 1.5rem;
  --shadow-card: 0 1px 2px rgba(26, 26, 26, 0.04), 0 8px 24px rgba(26, 26, 26, 0.06);
  --font-display: "Lexend Marca", "Lexend", ui-sans-serif, system-ui, sans-serif;
  --font-serif: "Playfair Display", ui-serif, Georgia, serif;
  --font-emphasis: "Lato", ui-sans-serif, system-ui, sans-serif;
  --font-sans: "Nunito", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Roboto Mono", ui-monospace, monospace;
  --gutter: clamp(1rem, 4vw, 2rem);
}
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body {
  margin: 0;
  min-height: 100dvh;
  overflow-x: clip;
  background: var(--background);
  color: var(--foreground);
  font-family: var(--font-sans);
  font-weight: 300;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
a { color: inherit; }

/* Topbar do exemplo.com (components/header.tsx), sem laço e sem menu. */
.site-top {
  position: sticky; top: 0; z-index: 50;
  padding-top: env(safe-area-inset-top);
  background: oklch(0.99 0 0 / 0.8);
  -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
  border-bottom: 1px solid oklch(0.88 0 0 / 0.6);
}
.site-top-inner { width: 100%; margin-inline: auto; padding-inline: 1rem; height: 4rem; display: flex; align-items: center; }
.site-brand {
  min-width: 0;
  font-family: var(--font-display); font-weight: 200; letter-spacing: -0.065em;
  font-size: 18px; line-height: 1.1; white-space: nowrap;
  color: oklch(0.15 0 0); text-decoration: none;
}
.site-brand .marca-dr { font-weight: 150; color: #52525b; }
@media (min-width: 640px) { .site-top-inner { max-width: 640px; } }
@media (min-width: 768px) { .site-top-inner { max-width: 768px; } .site-brand { font-size: 20px; } }
@media (min-width: 1024px) { .site-top-inner { max-width: 1024px; padding-inline: 2rem; height: 5rem; } }
@media (min-width: 1280px) { .site-top-inner { max-width: 1280px; } }
@media (min-width: 1536px) { .site-top-inner { max-width: 1536px; } }


.wrap { width: 100%; max-width: 56rem; margin-inline: auto; padding: clamp(2.5rem, 7vw, 6rem) var(--gutter) clamp(3rem, 8vw, 6rem); }
.eyebrow {
  margin: 0 0 0.75rem;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--muted-foreground);
}
h1 {
  margin: 0 0 1rem;
  font-family: var(--font-serif);
  font-weight: 700;
  font-size: clamp(2.5rem, 1.6rem + 3.4vw, 3.6875rem);
  letter-spacing: -0.04em;
  line-height: 1.05;
  text-wrap: balance;
}

form { margin-top: clamp(2rem, 5vw, 3rem); display: grid; gap: clamp(1.25rem, 3vw, 1.5rem); }
fieldset {
  margin: 0;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-2xl);
  background: var(--card);
  box-shadow: var(--shadow-card);
  padding: clamp(1.25rem, 3.5vw, 2rem);
}
legend {
  float: left;
  width: 100%;
  margin: 0 0 1.25rem;
  padding: 0;
  font-family: var(--font-serif);
  font-size: clamp(1.125rem, 1rem + 0.6vw, 1.375rem);
  font-weight: 500;
}
legend + * { clear: both; }

/* Grade de 6 colunas fluidas; cada campo diz quantas ocupa no celular e no desktop. */
.grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 1rem; }
.field { grid-column: span var(--m, 6); min-width: 0; display: grid; gap: 0.5rem; }
@media (min-width: 640px) { .field { grid-column: span var(--d, 6); } }
label { font-family: var(--font-emphasis); font-size: 0.875rem; font-weight: 400; }
label .opt { color: var(--muted-foreground); }
input {
  width: 100%;
  min-width: 0;
  height: 2.75rem;
  padding: 0 0.875rem;
  border: 1px solid var(--input);
  border-radius: var(--radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 1rem;
  font-weight: 400;
  box-shadow: 0 1px 2px rgba(26, 26, 26, 0.04);
  transition: border-color 0.15s, box-shadow 0.15s;
}
input::placeholder { color: var(--muted-foreground); opacity: 0.7; }
input:focus-visible { outline: none; border-color: var(--ring); box-shadow: 0 0 0 3px oklch(0.15 0 0 / 0.15); }
input[aria-invalid="true"] { border-color: var(--destructive); }

.actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 1rem 1.5rem; }
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 3rem;
  padding: 0 1.75rem;
  border: 0;
  border-radius: 999px;
  background: var(--foreground);
  color: var(--background);
  font-family: var(--font-emphasis);
  font-size: 1rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: opacity 0.15s;
}
@media (max-width: 639px) { .actions .btn { width: 100%; } }
.btn-whatsapp { background: #25d366; color: #fff; }

.msg { margin: clamp(1.5rem, 4vw, 2rem) 0 0; padding: 0.875rem 1rem; border-radius: var(--radius-md); font-size: 0.9375rem; }
.msg.err { border: 1px solid oklch(0.577 0.245 27.325 / 0.35); background: oklch(0.577 0.245 27.325 / 0.06); color: oklch(0.45 0.2 27); }
.msg.ok { border: 1px solid #c6e6d4; background: #eef8f2; color: #1a5c3a; }

/* Listas e cartões. */
.header-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem 1rem; }
.link-sair { font-family: var(--font-emphasis); font-size: 0.875rem; color: var(--muted-foreground); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.stack { margin-top: clamp(2rem, 5vw, 3rem); display: grid; gap: clamp(1.25rem, 3vw, 1.5rem); }
.card { border-radius: var(--radius-xl); padding: clamp(1.25rem, 3.5vw, 2rem); min-width: 0; }
.card h2 { margin: 0 0 1rem; font: 500 var(--text-title)/1.2 var(--font-emphasis); }
.lista { list-style: none; margin: 0; padding: 0; }
.lista li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.25rem 1rem; align-items: center; padding: 0.875rem 0; border-top: 1px solid var(--border); }
.lista li:first-child { border-top: 0; padding-top: 0; }
.lista .t { font-family: var(--font-emphasis); font-weight: 400; }
.lista .s { grid-column: 1; font-size: 0.875rem; color: var(--muted-foreground); }
.lista .a { grid-column: 2; grid-row: 1 / span 2; display: flex; gap: 0.5rem; flex-wrap: wrap; justify-content: flex-end; }
.vazio { margin: 0; color: var(--muted-foreground); }
.tag { display: inline-flex; align-items: center; line-height: 1.4; min-height: 1.75rem; font-family: var(--font-mono); font-size: 0.6875rem; letter-spacing: 0.08em; text-transform: uppercase; padding: 0.125rem 0.5rem; border: 1px solid var(--border); border-radius: 999px; color: var(--muted-foreground); }
.tag.pendente { border-color: var(--foreground); color: var(--foreground); }
.btn-sm { min-height: 2.25rem; padding: 0 1rem; font-size: 0.875rem; }
.btn-ghost { background: transparent; color: var(--foreground); border: 1px solid var(--border); }
details.anteriores { margin-top: 1rem; }
details.anteriores summary { cursor: pointer; font-family: var(--font-emphasis); font-size: 0.875rem; color: var(--muted-foreground); margin-bottom: 0.75rem; }

.chat-log { display: grid; gap: 0.75rem; max-height: 28rem; overflow-y: auto; padding-right: 0.25rem; margin-bottom: 1rem; }
.bolha { max-width: 85%; padding: 0.75rem 1rem; border-radius: var(--radius-md); font-size: 0.9375rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.bolha.paciente { justify-self: end; }
.bolha.agente { justify-self: start; border: 1px solid var(--border); background: var(--background); }
.bolha .arq { display: block; font-family: var(--font-mono); font-size: 0.75rem; opacity: 0.75; margin-bottom: 0.25rem; }
.bolha.espera { color: var(--muted-foreground); }
.chat-form { display: grid; gap: 0.75rem; margin: 0; }
textarea { width: 100%; min-width: 0; min-height: 5.5rem; padding: 0.75rem 0.875rem; border: 1px solid var(--input); border-radius: var(--radius-md); background: transparent; color: inherit; font: inherit; font-size: 1rem; font-weight: 400; resize: vertical; box-shadow: 0 1px 2px rgba(26, 26, 26, 0.04); }
textarea:focus-visible { outline: none; border-color: var(--ring); box-shadow: 0 0 0 3px oklch(0.15 0 0 / 0.15); }
.chat-acoes { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; }
.anexo { font-family: var(--font-emphasis); font-size: 0.875rem; color: var(--muted-foreground); cursor: pointer; display: inline-flex; align-items: center; gap: 0.5rem; min-width: 0; }
.anexo input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.anexo span { text-decoration: underline; text-underline-offset: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 16rem; }
@media (max-width: 639px) {
  .chat-acoes .btn { width: 100%; }
  .bolha { max-width: 92%; }
  .lista li { grid-template-columns: minmax(0, 1fr); }
  .lista .a { grid-column: 1; grid-row: auto; justify-content: flex-start; align-items: center; margin-top: 0.5rem; }
}
`;

/** Tokens e base (cores, fontes, corpo) do design system, para a página do paciente (app.ts). */
export const TOKENS = CSS.slice(0, CSS.indexOf("/* Topbar"));


export function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function page(title: string, inner: string, script = ""): Response {
  const html = `<!DOCTYPE html>
<html lang="pt-BR" ${SETTLER_HTML_ATTRS}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="color-scheme" content="light" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${esc(title)} · Dr. Gustavo Mendes e Silva</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <style>${CSS}</style>
  ${SETTLER_LINK}
</head>
<body>
  ${settlerScript(MAPA)}
  <header class="site-top">
    <div class="site-top-inner">
      <a class="site-brand" href="https://exemplo.com"><span class="marca-dr">Dr.</span> Gustavo Mendes e Silva</a>
    </div>
  </header>
  <main class="wrap">
    ${inner}
  </main>
  ${script}
</body>
</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
