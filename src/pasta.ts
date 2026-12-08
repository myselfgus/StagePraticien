/**
 * Pasta do paciente no wai-bucket (patients/{slug}/): o mesmo que o PatientAgent do wsk lê e escreve
 * (src/patient-files.ts e src/context.ts do wsk), feito aqui direto pelo DoctorAgent.
 */

export const PREFIXO = "patients/";
export const MEMORY_FILE = ".agents/MEMORY.md";
/** Seção do MEMORY.md em que o wsk (e agora o DoctorAgent) registra notas. */
export const SECAO = "## Registro do WSK";
export const MAX_LER = 150_000;

const TEXTO = /\.(md|txt|json)$/i;
const PULAR = /(^|\/)(status\.json|normalization-report\.json|transcript\.json|transcript-gemini\.json|\.keep)$/i;
const SESSAO = /^\d{4}-\d{2}-\d{2}/;

export function rotulo(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function dobrar(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function cortar(t: string, max = MAX_LER): string {
  return t.length <= max ? t : `${t.slice(0, max)}\n\n[… cortado em ${max} caracteres de ${t.length}]`;
}

/** Caminho relativo seguro (sem .., sem barra inicial, sem controle). */
export function relativoSeguro(rel: string): string | null {
  const c = String(rel ?? "").trim().replace(/^\/+/, "");
  if (!c || c.includes("\\") || /[\u0000-\u001f\u007f]/.test(c)) return null;
  return c.split("/").some((s) => !s || s === "." || s === "..") ? null : c;
}

/**
 * Arquivos de texto na ordem em que o wsk os usa: MEMORY.md e raiz, depois documentos e análises,
 * depois um transcript por sessão (revisão normalizada mais recente; senão transcript.txt; senão transcript-gemini.txt).
 */
export function chavesDeContexto(slug: string, keys: string[]): string[] {
  const base = `${PREFIXO}${slug}/`;
  const cabeca: string[] = [];
  const extras: string[] = [];
  const sessoes = new Map<string, { normalizadas: string[]; simples?: string; gemini?: string; outros: string[] }>();
  for (const key of keys) {
    if (!key.startsWith(base)) continue;
    const rel = key.slice(base.length);
    const partes = rel.split("/");
    if (partes[0] === ".agents") {
      if (rel === MEMORY_FILE) cabeca.push(rel);
      continue;
    }
    if (!TEXTO.test(rel) || PULAR.test(rel)) continue;
    if (partes.length === 1) {
      cabeca.push(rel);
      continue;
    }
    if (SESSAO.test(partes[0]!)) {
      const s = sessoes.get(partes[0]!) ?? { normalizadas: [], outros: [] };
      sessoes.set(partes[0]!, s);
      const nome = partes[partes.length - 1]!;
      if (partes[1] === "normalization-revisions" && nome === "transcript.txt") s.normalizadas.push(rel);
      else if (partes.length === 2 && nome === "transcript.txt") s.simples = rel;
      else if (partes.length === 2 && nome === "transcript-gemini.txt") s.gemini = rel;
      else if (partes.length === 2 && /\.(txt|md)$/i.test(nome)) s.outros.push(rel);
      continue;
    }
    extras.push(rel);
  }
  const transcripts = [...sessoes.keys()].sort().flatMap((d) => {
    const s = sessoes.get(d)!;
    const melhor = s.normalizadas.sort().at(-1) ?? s.simples ?? s.gemini;
    return melhor ? [melhor] : s.outros.sort();
  });
  return [...cabeca.sort(), ...extras.sort(), ...transcripts].map((r) => base + r);
}

/** Insere uma linha no fim da seção de registro (cria a seção se não existir), sem tocar no resto. */
export function acrescentarNaSecao(doc: string, linha: string, titulo: string): string {
  const base = doc.replace(/\s+$/, "");
  const at = base.indexOf(SECAO);
  if (at < 0) return `${base ? `${base}\n\n` : `# Memória — ${titulo}\n\n`}${SECAO}\n\n${linha}\n`;
  const prox = base.indexOf("\n## ", at + SECAO.length);
  if (prox < 0) return `${base}\n${linha}\n`;
  return `${base.slice(0, prox).replace(/\s+$/, "")}\n${linha}\n${base.slice(prox)}\n`;
}

/** Nome de arquivo de um documento escrito: AAAA-MM-DD-{nome}.{ext} (o PatientAgent põe em arquivos/<tipo>/ e acrescenta -2, -3… se repetir). */
export function nomeDocumento(nome: string, data: string, ext: string): string {
  const s = dobrar(nome).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "") || "documento";
  return `${data}-${s}.${ext}`;
}

export class Pasta {
  private readonly bucket: R2Bucket;
  readonly slug: string;

  constructor(bucket: R2Bucket, slug: string) {
    this.bucket = bucket;
    this.slug = slug;
  }

  get base(): string {
    return `${PREFIXO}${this.slug}/`;
  }

  async existe(): Promise<boolean> {
    return (await this.bucket.list({ prefix: this.base, limit: 1 })).objects.length > 0;
  }

  async chaves(): Promise<{ key: string; size: number; uploaded: string }[]> {
    const out: { key: string; size: number; uploaded: string }[] = [];
    let cursor: string | undefined;
    do {
      const p = await this.bucket.list({ prefix: this.base, cursor, limit: 1000 });
      out.push(...p.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() })));
      cursor = p.truncated ? p.cursor : undefined;
    } while (cursor);
    return out;
  }

  /** Sessões (pastas AAAA-MM-DD…) com o transcript escolhido e o que cada uma tem. */
  async sessoes(): Promise<{ sessao: string; transcript: string | null; arquivos: string[] }[]> {
    const ks = await this.chaves();
    const escolhidos = chavesDeContexto(this.slug, ks.map((k) => k.key));
    const porSessao = new Map<string, string[]>();
    for (const k of ks) {
      const rel = k.key.slice(this.base.length);
      const dir = rel.split("/")[0]!;
      if (SESSAO.test(dir) && rel.includes("/")) porSessao.set(dir, [...(porSessao.get(dir) ?? []), rel.slice(dir.length + 1)]);
    }
    return [...porSessao.keys()].sort().map((sessao) => {
      const t = escolhidos.find((k) => k.startsWith(`${this.base}${sessao}/`));
      return { sessao, transcript: t ? t.slice(this.base.length) : null, arquivos: porSessao.get(sessao)!.sort() };
    });
  }

  async ler(rel: string): Promise<string | null> {
    const r = relativoSeguro(rel);
    if (!r) return null;
    const o = await this.bucket.get(this.base + r);
    return o ? o.text() : null;
  }

  /** Busca sem acento e sem caixa no MEMORY.md, documentos e um transcript por sessão. */
  async buscar(termo: string, limite = 40): Promise<{ arquivo: string; trecho: string }[]> {
    const agulha = dobrar(termo.trim());
    if (!agulha) return [];
    const keys = chavesDeContexto(this.slug, (await this.chaves()).map((k) => k.key));
    const achados: { arquivo: string; trecho: string }[] = [];
    for (const key of keys) {
      const t = await (await this.bucket.get(key))?.text();
      if (!t) continue;
      const palheiro = dobrar(t);
      let de = 0;
      while (achados.length < limite) {
        const at = palheiro.indexOf(agulha, de);
        if (at < 0) break;
        achados.push({ arquivo: key.slice(this.base.length), trecho: t.slice(Math.max(0, at - 300), at + agulha.length + 300).replace(/\s+/g, " ") });
        de = at + agulha.length;
      }
      if (achados.length >= limite) break;
    }
    return achados;
  }

  async memoria(): Promise<string> {
    return (await (await this.bucket.get(this.base + MEMORY_FILE))?.text()) ?? "";
  }

  /** Nota datada no MEMORY.md (seção de registro), com escrita condicional. */
  async registrar(nota: string, data: string): Promise<void> {
    const key = this.base + MEMORY_FILE;
    const linha = `- ${data} — ${nota.replace(/\s+/g, " ").trim()} (página do médico)`;
    for (let i = 0; i < 3; i++) {
      const atual = await this.bucket.get(key);
      const doc = atual ? await atual.text() : "";
      const put = await this.bucket.put(key, acrescentarNaSecao(doc, linha, rotulo(this.slug)), {
        httpMetadata: { contentType: "text/markdown; charset=utf-8" },
        customMetadata: atual?.customMetadata,
        ...(atual ? { onlyIf: { etagMatches: atual.etag } } : {}),
      });
      if (put) return;
    }
    throw new Error("MEMORY.md mudou durante a escrita; tente de novo.");
  }

  /** Pasta da consulta de um dia: a que já existe com essa data (ex.: 2026-05-04_1), senão a própria data. */
  async consultaDoDia(data: string): Promise<string> {
    const p = await this.bucket.list({ prefix: `${this.base}${data}`, delimiter: "/", limit: 50 });
    return p.delimitedPrefixes.map((x) => x.slice(this.base.length).replace(/\/$/, "")).sort()[0] ?? data;
  }
}
