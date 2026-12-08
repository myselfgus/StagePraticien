/**
 * Browser Rendering (binding BROWSER): lê uma página pública em modo leitura e gera PDF de um documento em Markdown,
 * como o wsk faz (src/browser.ts do wsk). Fontes do site (Google Fonts); nenhuma outra requisição sai do PDF.
 */
import puppeteer, { type HTTPRequest } from "@cloudflare/puppeteer";

const TEMPO = 25_000;
const MAX_MD = 200_000;

function ipv4Privado(h: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** Só http(s) público: sem localhost, IP privado, IPv6 literal nem domínio interno. */
export function urlLegivel(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local") || h.startsWith("[") || ipv4Privado(h)) return null;
  return u;
}

const navegavel = (raw: string) => raw.startsWith("data:") || raw.startsWith("blob:") || urlLegivel(raw) !== null;

export async function lerPagina(env: Env, url: URL): Promise<{ titulo: string; texto: string; url: string }> {
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.setRequestInterception(true);
    page.on("request", (req: HTTPRequest) => {
      if (navegavel(req.url())) return void req.continue().catch(() => {});
      void req.abort("accessdenied").catch(() => {});
    });
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: TEMPO });
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 6000 }).catch(() => {});
    if (!urlLegivel(page.url())) throw new Error("A página redirecionou para um endereço recusado.");
    const r = (await page.evaluate("({ titulo: document.title || '', texto: document.body ? document.body.innerText : '' })")) as { titulo: string; texto: string };
    const texto = r.texto.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { titulo: r.titulo.trim() || url.hostname, texto: texto.slice(0, MAX_MD), url: page.url() };
  } finally {
    await browser.close();
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function inline(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
}

/** Markdown simples → HTML: títulos, parágrafos, listas, tabelas, citações, código, linha. */
export function markdownParaHtml(md: string): string {
  const linhas = md.replace(/\r/g, "").split("\n");
  let out = "";
  let par: string[] = [];
  let lista: "ul" | "ol" | null = null;
  let tab: string[][] | null = null;
  let codigo: string[] | null = null;
  const fechaPar = () => { if (par.length) { out += `<p>${par.map(inline).join("<br>")}</p>`; par = []; } };
  const fechaLista = () => { if (lista) { out += `</${lista}>`; lista = null; } };
  const fechaTab = () => {
    if (!tab) return;
    const [cab, ...corpo] = tab;
    const linhasCorpo = corpo.filter((r) => !/^:?-{2,}/.test(r[0] ?? ""));
    out += `<table><thead><tr>${cab!.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${linhasCorpo.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    tab = null;
  };
  for (const l of linhas) {
    if (codigo) {
      if (/^```/.test(l)) { out += `<pre><code>${esc(codigo.join("\n"))}</code></pre>`; codigo = null; } else codigo.push(l);
      continue;
    }
    if (/^```/.test(l)) { fechaPar(); fechaLista(); fechaTab(); codigo = []; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) { fechaPar(); fechaLista(); (tab ??= []).push(l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim())); continue; }
    fechaTab();
    let m: RegExpExecArray | null;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { fechaPar(); fechaLista(); const n = Math.min(m[1]!.length, 4); out += `<h${n}>${inline(m[2]!)}</h${n}>`; }
    else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { fechaPar(); fechaLista(); out += "<hr>"; }
    else if ((m = /^\s*>\s?(.*)$/.exec(l))) { fechaPar(); fechaLista(); out += `<blockquote>${inline(m[1]!)}</blockquote>`; }
    else if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) { fechaPar(); if (lista !== "ul") { fechaLista(); out += "<ul>"; lista = "ul"; } out += `<li>${inline(m[1]!)}</li>`; }
    else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { fechaPar(); if (lista !== "ol") { fechaLista(); out += "<ol>"; lista = "ol"; } out += `<li>${inline(m[1]!)}</li>`; }
    else if (!l.trim()) { fechaPar(); fechaLista(); }
    else { fechaLista(); par.push(l); }
  }
  if (codigo) out += `<pre><code>${esc(codigo.join("\n"))}</code></pre>`;
  fechaTab(); fechaPar(); fechaLista();
  return out;
}

const FONTES = "https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Lato:wght@400;700&family=Nunito:wght@300;400;600&family=Playfair+Display:wght@400;500;600&family=Roboto+Mono:wght@400&display=swap";

export function modeloPdf(html: string, titulo: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<link rel="stylesheet" href="${FONTES}">
<style>
@page { size: A4; margin: 22mm 20mm; }
body { margin: 0; font-family: "Nunito", system-ui, sans-serif; font-weight: 300; font-size: 11pt; line-height: 1.6; color: #1a1a1a; }
h1, h2, h3, h4 { font-family: "Playfair Display", Georgia, serif; font-weight: 500; line-height: 1.25; margin: 1.2em 0 0.4em; break-after: avoid; }
h1 { font-size: 22pt; margin-top: 0; } h2 { font-size: 15pt; } h3 { font-size: 12.5pt; }
p { margin: 0 0 0.7em; } strong { font-family: "Lato", sans-serif; font-weight: 700; }
code, pre { font-family: "Roboto Mono", monospace; font-size: 9.5pt; } pre { white-space: pre-wrap; padding: 8pt 10pt; border: 1px solid #ddd; border-radius: 6px; }
blockquote { margin: 0 0 0.7em; padding-left: 12pt; border-left: 2px solid #ddd; color: #666; }
table { border-collapse: collapse; width: 100%; margin: 0 0 0.9em; font-size: 10pt; } th, td { border-bottom: 1px solid #ddd; padding: 4pt 6pt 4pt 0; text-align: left; vertical-align: top; }
hr { border: 0; height: 1px; background: #ddd; margin: 1.2em 0; } ul, ol { padding-left: 1.4em; }
</style></head><body>${html}</body></html>`;
}

export async function gerarPdf(env: Env, markdown: string, titulo: string): Promise<ArrayBuffer> {
  const doc = modeloPdf(markdownParaHtml(markdown), titulo);
  const endereco = `https://doctor.exemplo.com/__pdf__/${crypto.randomUUID()}`;
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (req: HTTPRequest) => {
      const u = req.url();
      const r = u === endereco
        ? req.respond({ status: 200, contentType: "text/html; charset=utf-8", body: doc })
        : u.startsWith("https://fonts.googleapis.com/") || u.startsWith("https://fonts.gstatic.com/")
          ? req.continue()
          : req.abort("blockedbyclient");
      void Promise.resolve(r).catch(() => {});
    });
    await page.goto(endereco, { waitUntil: "networkidle0", timeout: TEMPO });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    return pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
  } finally {
    await browser.close();
  }
}
