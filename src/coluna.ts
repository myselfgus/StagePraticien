/**
 * Coluna do paciente na página do médico (computador): o que há na pasta patients/{slug}/ do wai-bucket, em três abas.
 *   Arquivos — por consulta: transcrição (uma por consulta), nota SOAP, atestado, encaminhamento, documentos da
 *              consulta e áudio; e, fora das consultas, a pasta arquivos/<tipo>/ (exames, atestados, recibos, outros e
 *              enviados = o que o paciente mandou) e, como legado, documentos/, uploads/, anexos/.
 *   Receitas — arquivos/receitas/ e <consulta>/wsm/receitas/.
 *   Recibos  — horários pagos da agenda (link do recibo quando o meio de pagamento devolve um).
 * Função pura sobre a lista do R2 e os horários (testada em test/coluna.test.ts).
 */
import type { Horario } from "./agenda";

export type TipoItem = "transcricao" | "nota" | "documento" | "audio" | "enviado" | "receita";

export interface ItemColuna {
  /** Chave completa no wai-bucket (abre em /area/arquivo?k=). */
  key: string;
  titulo: string;
  legenda: string;
  /** AAAA-MM-DD: dia da consulta, do documento ou do envio. */
  data: string;
  tipo: TipoItem;
  /** texto: abre na própria página; arquivo: abre em outra aba. */
  abre: "texto" | "arquivo";
}

export interface Recibo {
  data: string;
  titulo: string;
  valor: number;
  meio: string;
  link: string | null;
}

export interface Coluna {
  arquivos: ItemColuna[];
  receitas: ItemColuna[];
  recibos: Recibo[];
  /** Pastas de consulta (AAAA-MM-DD_n) na pasta do paciente. */
  consultas: number;
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})/;
const TEXTO = /\.(md|markdown|txt|json|csv)$/i;
const AUDIO = /\.(m4a|mp3|wav|webm|ogg|oga|opus|aac|flac)$/i;
const ORDEM: Record<TipoItem, number> = { transcricao: 0, nota: 1, documento: 2, receita: 2, audio: 3, enviado: 4 };

/** Rótulo de cada tipo da pasta arquivos/<tipo>/. */
const ROTULO_PASTA: Record<string, string> = { receitas: "receita", exames: "exame", atestados: "atestado", recibos: "recibo", outros: "documento" };

const NOTAS: Record<string, string> = {
  "wsm/nota-soap.md": "Nota SOAP",
  "wsm/atestado.md": "Atestado",
  "wsm/encaminhamento.md": "Encaminhamento",
  "wtm/documentos.md": "Documentos da consulta",
};

/** Nome de arquivo para mostrar: sem data no começo, sem extensão, com espaços e a primeira letra maiúscula. */
export function nomeLegivel(arquivo: string): string {
  const semExt = arquivo.replace(/\.[A-Za-z0-9]{1,6}$/, "");
  const semData = semExt.replace(/^\d{4}-\d{2}-\d{2}[-_ ]?/, "").replace(/^\d{6}_/, "");
  const t = (semData || semExt).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : arquivo;
}

function extensao(arquivo: string): string {
  const m = /\.([A-Za-z0-9]{1,6})$/.exec(arquivo);
  return m ? m[1]!.toUpperCase() : "";
}

function diaNoFuso(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function diaMes(data: string): string {
  const m = DIA.exec(data);
  return m ? `${m[3]}/${m[2]}` : data;
}

/** A transcrição de uma consulta: a do formato atual (wtm/transcricao.txt) e, sem ela, a melhor do formato antigo. */
function transcricaoDa(rels: string[]): string | null {
  if (rels.includes("wtm/transcricao.txt")) return "wtm/transcricao.txt";
  const normalizadas = rels.filter((r) => /^normalization-revisions\/[^/]+\/transcript\.txt$/.test(r)).sort();
  if (normalizadas.length) return normalizadas.at(-1)!;
  if (rels.includes("transcript.txt")) return "transcript.txt";
  if (rels.includes("transcript-gemini.txt")) return "transcript-gemini.txt";
  return rels.filter((r) => !r.includes("/") && /\.txt$/i.test(r)).sort()[0] ?? null;
}

export function montarColuna(slug: string, objetos: { key: string; uploaded?: string }[], hs: Horario[], tz: string): Coluna {
  const base = `patients/${slug}/`;
  const arquivos: ItemColuna[] = [];
  const receitas: ItemColuna[] = [];
  const porConsulta = new Map<string, string[]>();

  for (const o of objetos) {
    if (!o.key.startsWith(base)) continue;
    const rel = o.key.slice(base.length);
    const partes = rel.split("/");
    if (!rel || partes.some((p) => !p || p.startsWith("."))) continue;
    const nome = partes[partes.length - 1]!;
    const envio = o.uploaded ? diaNoFuso(o.uploaded, tz) : "";

    if (DIA.test(partes[0]!) && partes.length >= 2) {
      const lista = porConsulta.get(partes[0]!) ?? [];
      lista.push(partes.slice(1).join("/"));
      porConsulta.set(partes[0]!, lista);
      continue;
    }
    // Pasta arquivos/<tipo>/ (dono: PatientAgent). Receitas vão para a aba Receitas; enviados = o que o paciente mandou.
    if (partes[0] === "arquivos" && partes.length >= 3) {
      const tipoPasta = partes[1]!;
      const ext = extensao(nome);
      if (tipoPasta === "enviados") {
        arquivos.push({ key: o.key, titulo: nome.replace(/^\d{6}_/, ""), legenda: "enviado pelo paciente", data: envio, tipo: "enviado", abre: TEXTO.test(nome) ? "texto" : "arquivo" });
        continue;
      }
      const data = DIA.exec(nome) ? nome.slice(0, 10) : envio;
      const item: ItemColuna = { key: o.key, titulo: nomeLegivel(nome), legenda: [ROTULO_PASTA[tipoPasta] ?? "documento", ext].filter(Boolean).join(" · "), data, tipo: tipoPasta === "receitas" ? "receita" : "documento", abre: TEXTO.test(nome) ? "texto" : "arquivo" };
      (tipoPasta === "receitas" ? receitas : arquivos).push(item);
      continue;
    }
    if ((partes[0] === "documentos" || partes[0] === "documents") && partes.length >= 2) {
      const data = DIA.exec(nome) ? nome.slice(0, 10) : envio;
      const ext = extensao(nome);
      arquivos.push({ key: o.key, titulo: nomeLegivel(nome), legenda: ["documento", ext].filter(Boolean).join(" · "), data, tipo: "documento", abre: TEXTO.test(nome) ? "texto" : "arquivo" });
      continue;
    }
    if ((partes[0] === "uploads" || partes[0] === "anexos") && partes.length >= 2) {
      const mostrado = nome.replace(/^\d{6}_/, "");
      arquivos.push({ key: o.key, titulo: mostrado, legenda: "enviado pelo paciente", data: envio, tipo: "enviado", abre: TEXTO.test(nome) ? "texto" : "arquivo" });
    }
  }

  for (const [pasta, rels] of porConsulta) {
    const data = pasta.slice(0, 10);
    const chave = (rel: string) => `${base}${pasta}/${rel}`;
    const t = transcricaoDa(rels);
    if (t) arquivos.push({ key: chave(t), titulo: "Transcrição", legenda: `consulta de ${diaMes(data)}`, data, tipo: "transcricao", abre: "texto" });
    for (const [rel, titulo] of Object.entries(NOTAS)) {
      if (rels.includes(rel)) arquivos.push({ key: chave(rel), titulo, legenda: `consulta de ${diaMes(data)}`, data, tipo: "nota", abre: "texto" });
    }
    for (const rel of rels.filter((r) => !r.includes("/") && AUDIO.test(r)).sort()) {
      arquivos.push({ key: chave(rel), titulo: "Áudio da consulta", legenda: extensao(rel), data, tipo: "audio", abre: "arquivo" });
    }
    for (const rel of rels.filter((r) => r.startsWith("wsm/receitas/") && r.split("/").length === 3).sort()) {
      const nome = rel.split("/").pop()!;
      const legivel = nomeLegivel(nome);
      const ext = extensao(nome);
      receitas.push({
        key: chave(rel),
        titulo: /^receita\s*\d*$/i.test(legivel) || legivel === nome ? "Receita" : legivel,
        legenda: [`consulta de ${diaMes(data)}`, ext].filter(Boolean).join(" · "),
        data,
        tipo: "receita",
        abre: TEXTO.test(nome) ? "texto" : "arquivo",
      });
    }
  }

  const ordenar = (a: ItemColuna, b: ItemColuna) =>
    b.data.localeCompare(a.data) || ORDEM[a.tipo] - ORDEM[b.tipo] || a.titulo.localeCompare(b.titulo, "pt-BR") || a.key.localeCompare(b.key);

  const recibos: Recibo[] = hs
    .filter((h) => h.pagamento === "pago" && h.situacao !== "cancelada")
    .map((h) => {
      const data = diaNoFuso(h.inicio, tz);
      return { data, titulo: `Sessão de ${diaMes(data)}`, valor: h.valor, meio: h.meio, link: h.recibo };
    })
    .sort((a, b) => b.data.localeCompare(a.data));

  return { arquivos: arquivos.sort(ordenar), receitas: receitas.sort(ordenar), recibos, consultas: porConsulta.size };
}
