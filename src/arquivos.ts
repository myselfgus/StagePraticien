/**
 * Qualquer arquivo que o paciente envia vira algo que o Gemini lê:
 * - imagem, PDF, áudio, vídeo e texto puro vão como estão (inlineData);
 * - texto em outro formato (CSV, JSON, XML, HTML, Markdown, RTF…) vai como texto;
 * - Word, Excel, PowerPoint (OOXML) e OpenDocument têm o texto extraído aqui;
 * - o que não dá para ler (ex.: .doc antigo, executável) fica guardado e o modelo é avisado.
 */

import { unzipSync, strFromU8 } from "fflate";

import { TIPOS_LIDOS, type Parte } from "./gemini.ts";

const POR_EXTENSAO: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", heic: "image/heic", heif: "image/heif",
  pdf: "application/pdf", txt: "text/plain",
  mp3: "audio/mp3", m4a: "audio/m4a", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg",
  flac: "audio/flac", weba: "audio/webm", aiff: "audio/aiff", aif: "audio/aiff",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mpeg: "video/mpeg", mpg: "video/mpg",
  avi: "video/avi", wmv: "video/wmv", flv: "video/x-flv", "3gp": "video/3gpp",
  csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json", xml: "application/xml", html: "text/html", htm: "text/html",
  md: "text/markdown", rtf: "application/rtf", ics: "text/calendar", vcf: "text/vcard", log: "text/plain", yaml: "text/yaml", yml: "text/yaml",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};

/** Tipo do arquivo: o do navegador, sem parâmetros; se vier vazio ou genérico, pela extensão. */
export function tipoDoArquivo(nome: string, tipo: string): string {
  const t = (tipo || "").split(";")[0]!.trim().toLowerCase();
  const ext = nome.toLowerCase().split(".").pop() ?? "";
  if (!t || t === "application/octet-stream" || t === "binary/octet-stream") return POR_EXTENSAO[ext] ?? "application/octet-stream";
  // Variantes que o Vertex chama de outro nome.
  if (t === "audio/x-m4a") return "audio/m4a";
  if (t === "audio/mpeg3" || t === "audio/x-mp3") return "audio/mp3";
  if (t === "image/jpg") return "image/jpeg";
  return t;
}

const TEXTO = /^(text\/.+|application\/(json|xml|rtf|x-yaml|yaml|ld\+json|javascript|x-ndjson))$/;
const TEXTO_ATE = 400_000;

function xmlParaTexto(xml: string, quebra: RegExp): string {
  return xml
    .replace(quebra, "\n")
    .replace(/<w:tab\/>|<text:tab\/>/g, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function ordem(a: string, b: string): number {
  return Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0);
}

/** Texto de Word, Excel, PowerPoint e OpenDocument (são arquivos .zip com XML dentro). */
export function textoDeEscritorio(bytes: Uint8Array, tipo: string): string | null {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(bytes);
  } catch {
    return null;
  }
  const ler = (k: string) => (zip[k] ? strFromU8(zip[k]!) : "");
  if (tipo.includes("wordprocessingml")) {
    return xmlParaTexto(ler("word/document.xml"), /<\/w:p>|<w:br\/>/g);
  }
  if (tipo.includes("presentationml")) {
    const slides = Object.keys(zip).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort(ordem);
    return slides.map((k, i) => `Slide ${i + 1}\n${xmlParaTexto(ler(k), /<\/a:p>/g)}`).join("\n\n");
  }
  if (tipo.includes("spreadsheetml")) {
    const comuns = [...ler("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlParaTexto(m[1]!, /$^/g));
    const nomes = [...ler("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => m[1]!);
    const planilhas = Object.keys(zip).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort(ordem);
    return planilhas
      .map((k, i) => {
        const linhas = [...ler(k).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
          [...r[1]!.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
            .map((c) => {
              const attrs = c[1]!;
              const v = c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? c[2]?.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "";
              return / t="s"/.test(attrs) ? comuns[Number(v)] ?? "" : xmlParaTexto(v, /$^/g);
            })
            .join("\t"),
        );
        return `Planilha ${nomes[i] ?? i + 1}\n${linhas.join("\n")}`;
      })
      .join("\n\n");
  }
  if (tipo.includes("opendocument")) {
    return xmlParaTexto(ler("content.xml"), /<\/text:p>|<\/text:h>|<\/table:table-row>/g);
  }
  return null;
}

export const LER_ATE = 15 * 1024 * 1024;

/**
 * Partes do Gemini para um arquivo. `inline` = cabe mandar o original.
 * Devolve null quando o formato não é lido (o modelo só fica sabendo que o arquivo existe).
 */
export function partesDoArquivo(bytes: Uint8Array, nome: string, tipo: string, base64: (b: Uint8Array) => string): Parte[] | null {
  const t = tipoDoArquivo(nome, tipo);
  if (TIPOS_LIDOS.test(t)) {
    if (bytes.byteLength > LER_ATE) return null;
    return [{ inlineData: { mimeType: t, data: base64(bytes) } }];
  }
  if (TEXTO.test(t)) {
    const texto = new TextDecoder().decode(bytes);
    return [{ text: `Conteúdo de ${nome}:\n${texto.length > TEXTO_ATE ? `${texto.slice(0, TEXTO_ATE)}\n[… cortado]` : texto}` }];
  }
  if (/officedocument|opendocument/.test(t)) {
    const texto = textoDeEscritorio(bytes, t);
    if (texto === null) return null;
    return [{ text: `Conteúdo de ${nome}:\n${texto.length > TEXTO_ATE ? `${texto.slice(0, TEXTO_ATE)}\n[… cortado]` : texto || "(sem texto)"}` }];
  }
  return null;
}
