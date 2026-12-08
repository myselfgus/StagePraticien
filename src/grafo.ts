/**
 * Memória central do paciente: um grafo de conhecimento com tempo, num arquivo só.
 *
 *   wai-bucket  patients/{slug}/.agents/grafo.json   ← a fonte da verdade (legível, versionável, portátil)
 *   Vectorize   pacientes-grafo, namespace por paciente ← índice derivado, para achar por significado
 *
 * O arquivo guarda:
 *   - nos       entidades (pessoa, lugar, organização, evento, documento, tema, objetivo, atividade, item),
 *               cada uma com tipo (taxonomia), nome, descrição e outros nomes;
 *   - fatos     ligações entre nós, cada uma com a frase do fato, categoria (hierarquia), desde/até (quando valeu),
 *               registrado/encerrado (quando entrou e saiu do arquivo) e a fonte (de onde veio);
 *   - episodios o que alimentou o grafo (conversa, registro do médico, consulta, documento), com data e resumo.
 * Um fato que deixa de valer não é apagado: ganha `ate` e `encerrado`, e o fato novo aponta para ele em `substitui`.
 * Assim o arquivo evolui ao longo do tempo sem perder a história.
 *
 * Busca (consultar): significado (Vectorize, embeddings gemini-embedding-2 em 1536 dimensões) + palavras +
 * vizinhos no grafo (um passo) + o perfil (fatos atuais ligados ao próprio paciente).
 *
 * Este arquivo é igual no dr-clientes e no dr-doctor. Os dois gravam no mesmo grafo.json, com escrita condicional
 * (etag) para um não passar por cima do outro.
 */

export const VERSAO = 1;
export const RAIZ = "paciente";
export const DIMENSOES = 1536;

export const TIPOS_DE_NO = ["pessoa", "lugar", "organizacao", "evento", "documento", "tema", "objetivo", "atividade", "item"] as const;
export type TipoNo = (typeof TIPOS_DE_NO)[number];

/** Hierarquia das categorias de fato: grupo → categorias. */
export const CATEGORIAS = {
  pessoa: ["identidade", "relacoes", "moradia", "trabalho_estudo", "rotina", "interesses"],
  acompanhamento: ["saude", "objetivos", "combinados", "documentos"],
  consultorio: ["agenda", "pagamentos", "preferencias_de_atendimento"],
  outros: ["outros"],
} as const;
export type Categoria = (typeof CATEGORIAS)[keyof typeof CATEGORIAS][number];
const TODAS_CATEGORIAS = Object.values(CATEGORIAS).flat() as string[];

/** De onde veio a informação. A página do paciente só mostra o que tem origem "paciente". */
export type Origem = "paciente" | "medico" | "consulta" | "documento";

export interface No {
  id: string;
  tipo: TipoNo;
  nome: string;
  descricao: string;
  aliases: string[];
  criado: string;
  atualizado: string;
}

export interface Fato {
  id: string;
  de: string;
  rel: string;
  para: string | null;
  texto: string;
  categoria: Categoria;
  /** Quando o fato passou a valer / deixou de valer no mundo (AAAA-MM-DD, AAAA-MM ou AAAA), se dito. */
  desde: string | null;
  ate: string | null;
  /** Quando entrou e quando foi encerrado neste arquivo. */
  registrado: string;
  encerrado: string | null;
  motivo?: string;
  substitui?: string;
  fonte: { origem: Origem; ref: string; data: string };
}

export interface Episodio {
  id: string;
  data: string;
  origem: Origem;
  ref: string;
  resumo: string;
}

export interface Grafo {
  versao: number;
  paciente: string;
  atualizado: string;
  ontologia: { tiposDeNo: readonly string[]; categorias: typeof CATEGORIAS; raiz: string };
  nos: No[];
  fatos: Fato[];
  episodios: Episodio[];
}

export interface EpisodioNovo {
  origem: Origem;
  ref: string;
  data: string;
  texto: string;
}

/** O que o modelo devolve ao ler um episódio. */
export interface Operacoes {
  resumo?: string;
  nos?: { nome: string; tipo?: string; descricao?: string; aliases?: string[] }[];
  fatos?: { de: string; rel: string; para?: string | null; texto: string; categoria?: string; desde?: string | null; substitui?: string | null }[];
  encerrar?: { id: string; ate?: string | null; motivo?: string }[];
}

export interface Mudancas {
  nos: No[];
  fatos: Fato[];
  encerrados: Fato[];
  episodio: Episodio | null;
}

interface Ambiente {
  BUCKET: R2Bucket;
  GRAFO?: VectorizeIndex;
}

/** Texto e vetores vêm de fora (Gemini), para este módulo servir aos dois workers e ser testável. */
export interface Motores {
  /** Devolve JSON (texto) para as instruções e o conteúdo dados. */
  extrair: (instrucoes: string, conteudo: string) => Promise<string>;
  /** Um vetor de DIMENSOES posições por texto. */
  embutir: (textos: string[], uso: "guardar" | "buscar") => Promise<number[][]>;
}

export const chaveDoGrafo = (slug: string) => `patients/${slug}/.agents/grafo.json`;

export function vazio(slug: string, agora = new Date().toISOString()): Grafo {
  return {
    versao: VERSAO,
    paciente: slug,
    atualizado: agora,
    ontologia: { tiposDeNo: TIPOS_DE_NO, categorias: CATEGORIAS, raiz: RAIZ },
    nos: [{ id: RAIZ, tipo: "pessoa", nome: "Paciente", descricao: "A própria pessoa a quem este arquivo pertence.", aliases: ["eu", "o paciente", "a paciente"], criado: agora, atualizado: agora }],
    fatos: [],
    episodios: [],
  };
}

export function idDe(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function acharNo(g: Grafo, ref: string): No | undefined {
  const id = idDe(ref);
  if (!id) return undefined;
  if (["paciente", "eu", "o-paciente", "a-paciente"].includes(id)) return g.nos.find((n) => n.id === RAIZ);
  return g.nos.find((n) => n.id === id) ?? g.nos.find((n) => n.aliases.some((a) => idDe(a) === id));
}

/** Aplica ao grafo o que o modelo extraiu de um episódio. Não chama modelo nem rede. */
export function aplicar(g: Grafo, ep: EpisodioNovo, ops: Operacoes, agora = new Date().toISOString()): Mudancas {
  const mud: Mudancas = { nos: [], fatos: [], encerrados: [], episodio: null };
  const tocar = (n: No) => {
    if (!mud.nos.includes(n)) mud.nos.push(n);
  };
  const garantir = (nome: string, tipo?: string, descricao?: string, aliases?: string[]): No | undefined => {
    const limpo = (nome ?? "").trim().slice(0, 120);
    if (!limpo) return undefined;
    let n = acharNo(g, limpo);
    if (!n) {
      const id = idDe(limpo);
      if (!id) return undefined;
      n = { id, tipo: (TIPOS_DE_NO as readonly string[]).includes(tipo ?? "") ? (tipo as TipoNo) : "tema", nome: limpo, descricao: (descricao ?? "").trim().slice(0, 500), aliases: [], criado: agora, atualizado: agora };
      g.nos.push(n);
      tocar(n);
    } else if (descricao && descricao.trim() && descricao.trim() !== n.descricao && n.id !== RAIZ) {
      n.descricao = descricao.trim().slice(0, 500);
      n.atualizado = agora;
      tocar(n);
    }
    for (const a of aliases ?? []) {
      const al = a.trim().slice(0, 80);
      if (al && idDe(al) !== n.id && !n.aliases.some((x) => idDe(x) === idDe(al))) {
        n.aliases.push(al);
        n.atualizado = agora;
        tocar(n);
      }
    }
    return n;
  };

  for (const n of ops.nos ?? []) garantir(n.nome, n.tipo, n.descricao, n.aliases);

  const encerrar = (id: string, ate: string | null | undefined, motivo: string | undefined) => {
    const f = g.fatos.find((x) => x.id === id && !x.encerrado);
    if (!f) return;
    f.ate = (ate ?? "").trim() || ep.data.slice(0, 10);
    f.encerrado = agora;
    if (motivo) f.motivo = motivo.trim().slice(0, 200);
    mud.encerrados.push(f);
  };
  for (const e of ops.encerrar ?? []) encerrar(e.id, e.ate, e.motivo);

  let seq = g.fatos.reduce((m, f) => Math.max(m, Number(f.id.slice(1)) || 0), 0);
  for (const f of ops.fatos ?? []) {
    const texto = (f.texto ?? "").trim().slice(0, 600);
    if (!texto) continue;
    const de = garantir(f.de || RAIZ) ?? g.nos.find((n) => n.id === RAIZ)!;
    const para = f.para ? garantir(f.para) : undefined;
    // O mesmo fato, ainda valendo, não entra duas vezes.
    if (g.fatos.some((x) => !x.encerrado && idDe(x.texto) === idDe(texto))) continue;
    if (f.substitui) encerrar(f.substitui, f.desde ?? null, "substituído por informação mais nova");
    const novo: Fato = {
      id: `f${++seq}`,
      de: de.id,
      rel: idDe(f.rel || "relacionado-a").replace(/-/g, "_") || "relacionado_a",
      para: para?.id ?? null,
      texto,
      categoria: (TODAS_CATEGORIAS.includes(f.categoria ?? "") ? f.categoria : "outros") as Categoria,
      desde: (f.desde ?? "").toString().trim().slice(0, 10) || null,
      ate: null,
      registrado: agora,
      encerrado: null,
      ...(f.substitui && g.fatos.some((x) => x.id === f.substitui) ? { substitui: f.substitui } : {}),
      fonte: { origem: ep.origem, ref: ep.ref, data: ep.data },
    };
    g.fatos.push(novo);
    mud.fatos.push(novo);
  }

  if (mud.fatos.length || mud.encerrados.length || mud.nos.length) {
    const e: Episodio = { id: `e${g.episodios.length + 1}`, data: ep.data, origem: ep.origem, ref: ep.ref, resumo: (ops.resumo ?? "").trim().slice(0, 600) || ep.texto.slice(0, 200) };
    g.episodios.push(e);
    mud.episodio = e;
    g.atualizado = agora;
  }
  return mud;
}

export function instrucoesDeExtracao(): string {
  return [
    "Você mantém a memória central de uma pessoa atendida num consultório, guardada como grafo de conhecimento com tempo.",
    "Recebe o GRAFO ATUAL (nós e fatos que ainda valem) e um EPISÓDIO novo. Devolva só JSON, sem texto em volta, neste formato:",
    '{"resumo": "uma ou duas frases sobre o episódio", "nos": [{"nome": "", "tipo": "", "descricao": "", "aliases": []}], "fatos": [{"de": "", "rel": "", "para": null, "texto": "", "categoria": "", "desde": null, "substitui": null}], "encerrar": [{"id": "", "ate": null, "motivo": ""}]}',
    "",
    "REGRAS",
    "- Guarde só o que é duradouro e que ajuda em conversas futuras: quem a pessoa é, pessoas e lugares da vida dela, trabalho, rotina, objetivos, combinados, preferências, documentos enviados, o que mudou. Não guarde cumprimentos, perguntas de rotina nem dados que estão em outro sistema e mudam sozinhos (horários marcados, valores e situação de pagamento).",
    "- Só o que está escrito no episódio. Não deduza, não interprete, não complete. Se a origem do episódio é \"paciente\", guarde o que a própria pessoa disse ou enviou, não o que o atendimento respondeu.",
    `- "nos": entidades novas ou com descrição nova. "tipo" é um de: ${TIPOS_DE_NO.join(", ")}. Use o nome como a pessoa fala. Se a entidade já existe no grafo, use o mesmo nome (ou o id) e não repita.`,
    `- "fatos": "de" e "para" são nomes ou ids de nós ("paciente" é a própria pessoa; "para" pode ser null). "rel" é um verbo curto (mora_em, trabalha_em, irma_de, quer, combinou, enviou, prefere). "texto" é o fato numa frase completa, que se entende sozinha. "categoria" é uma de: ${TODAS_CATEGORIAS.join(", ")}. "desde" é a data em que passou a valer (AAAA-MM-DD, AAAA-MM ou AAAA), só se foi dita.`,
    "- Quando o episódio muda um fato que está no grafo (mudou de cidade, de emprego, de combinado), crie o fato novo com \"substitui\": id do fato antigo. Quando um fato só deixou de valer, ponha em \"encerrar\" com o id.",
    "- Não repita fato que já está no grafo. Se não há nada novo e duradouro, devolva as listas vazias.",
  ].join("\n");
}

function resumoDoGrafo(g: Grafo): string {
  const nos = g.nos.map((n) => `${n.id} | ${n.tipo} | ${n.nome}${n.aliases.length ? ` (${n.aliases.join(", ")})` : ""}`).join("\n");
  const fatos = g.fatos.filter((f) => !f.encerrado).map((f) => `${f.id}: ${f.texto}`).join("\n");
  return `NÓS\n${nos}\n\nFATOS QUE VALEM HOJE\n${fatos || "(nenhum)"}`;
}

export function lerJson(texto: string): Operacoes {
  const limpo = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = limpo.indexOf("{");
  const b = limpo.lastIndexOf("}");
  if (a < 0 || b <= a) return {};
  try {
    const j = JSON.parse(limpo.slice(a, b + 1)) as Operacoes;
    return typeof j === "object" && j ? j : {};
  } catch {
    return {};
  }
}

export async function ler(env: Ambiente, slug: string): Promise<{ grafo: Grafo; etag: string | null }> {
  const obj = await env.BUCKET.get(chaveDoGrafo(slug));
  if (!obj) return { grafo: vazio(slug), etag: null };
  try {
    const g = (await obj.json()) as Grafo;
    if (!Array.isArray(g.nos) || !Array.isArray(g.fatos)) throw new Error("formato");
    g.episodios ??= [];
    return { grafo: g, etag: obj.etag };
  } catch {
    return { grafo: vazio(slug), etag: obj.etag };
  }
}

async function gravar(env: Ambiente, slug: string, g: Grafo, etag: string | null): Promise<boolean> {
  const put = await env.BUCKET.put(chaveDoGrafo(slug), JSON.stringify(g, null, 2), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: { tipo: "grafo-de-memoria", versao: String(VERSAO), nos: String(g.nos.length), fatos: String(g.fatos.length) },
    onlyIf: etag ? { etagMatches: etag } : new Headers({ "If-None-Match": "*" }),
  });
  return put !== null;
}

// ---------- Vectorize ----------

/** Namespace do paciente no índice (até 64 bytes). */
export async function espaco(slug: string): Promise<string> {
  if (slug.length <= 64) return slug;
  return `${slug.slice(0, 51)}-${(await sha(slug)).slice(0, 12)}`;
}

async function sha(texto: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Id do vetor (até 64 bytes): estável por paciente + tipo + id no grafo. */
async function idVetor(slug: string, tipo: "no" | "fato" | "episodio", id: string): Promise<string> {
  return (await sha(`${slug}\n${tipo}\n${id}`)).slice(0, 40);
}

const textoDoNo = (n: No) => `${n.nome}${n.aliases.length ? ` (${n.aliases.join(", ")})` : ""} — ${n.tipo}. ${n.descricao}`.trim();

export async function indexar(env: Ambiente, m: Motores, slug: string, mud: Mudancas): Promise<number> {
  if (!env.GRAFO) return 0;
  const itens: { tipo: "no" | "fato" | "episodio"; id: string; texto: string }[] = [
    ...mud.nos.filter((n) => n.id !== RAIZ).map((n) => ({ tipo: "no" as const, id: n.id, texto: textoDoNo(n) })),
    ...mud.fatos.map((f) => ({ tipo: "fato" as const, id: f.id, texto: f.texto })),
    ...(mud.episodio ? [{ tipo: "episodio" as const, id: mud.episodio.id, texto: mud.episodio.resumo }] : []),
  ];
  if (!itens.length) return 0;
  const vetores = await m.embutir(itens.map((i) => i.texto), "guardar");
  const ns = await espaco(slug);
  const linhas = await Promise.all(
    itens.map(async (i, k) => ({ id: await idVetor(slug, i.tipo, i.id), namespace: ns, values: vetores[k]!, metadata: { tipo: i.tipo, ref: i.id } })),
  );
  for (let i = 0; i < linhas.length; i += 500) await env.GRAFO.upsert(linhas.slice(i, i + 500));
  return linhas.length;
}

/** Refaz o índice do paciente a partir do arquivo (o arquivo é a fonte; o índice é derivado). */
export async function reindexar(env: Ambiente, m: Motores, slug: string): Promise<number> {
  const { grafo } = await ler(env, slug);
  let total = 0;
  const fatos = grafo.fatos;
  for (let i = 0; i < Math.max(fatos.length, 1); i += 80) {
    total += await indexar(env, m, slug, { nos: i === 0 ? grafo.nos : [], fatos: fatos.slice(i, i + 80), encerrados: [], episodio: null });
  }
  for (const e of grafo.episodios) total += await indexar(env, m, slug, { nos: [], fatos: [], encerrados: [], episodio: e });
  return total;
}

// ---------- atualizar e consultar ----------

/** Lê um episódio, tira dele o que é duradouro e grava no grafo do paciente. */
export async function atualizar(env: Ambiente, m: Motores, slug: string, ep: EpisodioNovo): Promise<{ nos: number; fatos: number; encerrados: number; indexados: number }> {
  const texto = ep.texto.trim();
  if (!texto) return { nos: 0, fatos: 0, encerrados: 0, indexados: 0 };
  let { grafo, etag } = await ler(env, slug);
  const ops = lerJson(
    await m.extrair(instrucoesDeExtracao(), `${resumoDoGrafo(grafo)}\n\nEPISÓDIO (origem: ${ep.origem}; data: ${ep.data.slice(0, 10)})\n${texto.slice(0, 200_000)}`),
  );
  let mud = aplicar(grafo, ep, ops);
  if (!mud.episodio) return { nos: 0, fatos: 0, encerrados: 0, indexados: 0 };
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    if (await gravar(env, slug, grafo, etag)) {
      let indexados = 0;
      try {
        indexados = await indexar(env, m, slug, mud);
      } catch (e) {
        console.error("grafo_indexar", slug, String(e));
      }
      return { nos: mud.nos.length, fatos: mud.fatos.length, encerrados: mud.encerrados.length, indexados };
    }
    // Outro worker gravou no meio: relê e aplica as mesmas operações sobre a versão nova.
    ({ grafo, etag } = await ler(env, slug));
    mud = aplicar(grafo, ep, ops);
    if (!mud.episodio) return { nos: 0, fatos: 0, encerrados: 0, indexados: 0 };
  }
  throw new Error("grafo.json mudou durante a escrita; tente de novo.");
}

const VAZIAS = new Set("a o as os um uma de da do das dos e em no na nos nas por para com que se eu me meu minha seu sua é foi ser ter tem tenho qual quais quando onde como sobre mais".split(" "));

function palavras(texto: string): string[] {
  return idDe(texto).split("-").filter((p) => p.length > 2 && !VAZIAS.has(p));
}

export interface Achado {
  fatos: Fato[];
  historico: Fato[];
  nos: No[];
  episodios: Episodio[];
  por: { significado: number; palavras: number; vizinhos: number };
}

/**
 * Busca no grafo do paciente: significado (Vectorize) + palavras + vizinhos (um passo) + perfil.
 * `origens` limita de onde vêm os fatos (a página do paciente usa ["paciente"]).
 */
export async function consultar(env: Ambiente, m: Motores, slug: string, pergunta: string, opcoes: { origens?: Origem[]; limite?: number } = {}): Promise<Achado> {
  const { grafo } = await ler(env, slug);
  const limite = opcoes.limite ?? 40;
  const vale = (f: Fato) => !opcoes.origens || opcoes.origens.includes(f.fonte.origem);
  const pontos = new Map<string, number>();
  const nosAchados = new Set<string>();
  const epsAchados = new Set<string>();
  const por = { significado: 0, palavras: 0, vizinhos: 0 };

  if (env.GRAFO && pergunta.trim() && grafo.fatos.length) {
    try {
      const [v] = await m.embutir([pergunta.slice(0, 4000)], "buscar");
      const r = await env.GRAFO.query(v!, { namespace: await espaco(slug), topK: 30, returnMetadata: "all" });
      for (const x of r.matches) {
        const tipo = String(x.metadata?.tipo ?? "");
        const ref = String(x.metadata?.ref ?? "");
        if (tipo === "fato") pontos.set(ref, Math.max(pontos.get(ref) ?? 0, x.score));
        else if (tipo === "no") nosAchados.add(ref);
        else if (tipo === "episodio") epsAchados.add(ref);
        por.significado++;
      }
    } catch (e) {
      console.error("grafo_consultar_vetor", slug, String(e));
    }
  }

  const ps = palavras(pergunta);
  if (ps.length) {
    for (const n of grafo.nos) {
      const alvo = idDe(`${n.nome} ${n.aliases.join(" ")}`);
      if (n.id !== RAIZ && ps.some((p) => alvo.includes(p))) nosAchados.add(n.id);
    }
    for (const f of grafo.fatos) {
      const alvo = idDe(f.texto);
      const n = ps.filter((p) => alvo.includes(p)).length;
      if (n) {
        pontos.set(f.id, Math.max(pontos.get(f.id) ?? 0, 0.5 + 0.1 * n));
        por.palavras++;
      }
    }
  }

  // Vizinhos: todo fato que toca um nó achado.
  for (const f of grafo.fatos) {
    if (!pontos.has(f.id) && (nosAchados.has(f.de) || (f.para && nosAchados.has(f.para)))) {
      pontos.set(f.id, 0.45);
      por.vizinhos++;
    }
  }
  // Perfil: fatos atuais sobre a própria pessoa entram sempre, com peso baixo.
  for (const f of grafo.fatos) if (!f.encerrado && f.de === RAIZ && !pontos.has(f.id)) pontos.set(f.id, 0.2);

  const ordenados = grafo.fatos.filter((f) => pontos.has(f.id) && vale(f)).sort((a, b) => pontos.get(b.id)! - pontos.get(a.id)!);
  const fatos = ordenados.filter((f) => !f.encerrado).slice(0, limite);
  const historico = ordenados.filter((f) => f.encerrado).slice(0, Math.ceil(limite / 3));
  const ids = new Set([...fatos, ...historico].flatMap((f) => [f.de, f.para ?? ""]));
  return {
    fatos,
    historico,
    nos: grafo.nos.filter((n) => n.id !== RAIZ && (ids.has(n.id) || nosAchados.has(n.id))).slice(0, 40),
    episodios: grafo.episodios.filter((e) => epsAchados.has(e.id) && (!opcoes.origens || opcoes.origens.includes(e.origem))).slice(-8),
    por,
  };
}

const ORIGENS: Record<Origem, string> = { paciente: "dito pelo paciente na página dele", medico: "registrado pelo médico", consulta: "consulta", documento: "documento" };

/** Texto para o modelo ler. */
export function emTexto(a: Achado): string {
  const fato = (f: Fato) =>
    `- ${f.texto}${f.desde ? ` (desde ${f.desde})` : ""}${f.ate ? ` (até ${f.ate}${f.motivo ? `: ${f.motivo}` : ""})` : ""} [${f.categoria}; ${ORIGENS[f.fonte.origem]}, ${f.fonte.data.slice(0, 10)}]`;
  const partes = [
    a.fatos.length ? `O QUE VALE HOJE\n${a.fatos.map(fato).join("\n")}` : "",
    a.historico.length ? `O QUE JÁ FOI E MUDOU\n${a.historico.map(fato).join("\n")}` : "",
    a.nos.length ? `PESSOAS, LUGARES E TEMAS\n${a.nos.map((n) => `- ${n.nome} (${n.tipo})${n.descricao ? `: ${n.descricao}` : ""}`).join("\n")}` : "",
    a.episodios.length ? `DE ONDE VEIO\n${a.episodios.map((e) => `- ${e.data.slice(0, 10)} (${ORIGENS[e.origem]}): ${e.resumo}`).join("\n")}` : "",
  ].filter(Boolean);
  return partes.join("\n\n") || "Nada guardado na memória central sobre isto.";
}

/** Para a tela de Memória: fatos que valem hoje, por categoria. */
export function porCategoria(g: Grafo, origens?: Origem[]): { grupo: string; categoria: string; fatos: { id: string; texto: string; desde: string | null; registrado: string }[] }[] {
  const out: ReturnType<typeof porCategoria> = [];
  for (const [grupo, cats] of Object.entries(CATEGORIAS)) {
    for (const categoria of cats) {
      const fatos = g.fatos
        .filter((f) => !f.encerrado && f.categoria === categoria && (!origens || origens.includes(f.fonte.origem)))
        .map((f) => ({ id: f.id, texto: f.texto, desde: f.desde, registrado: f.registrado }));
      if (fatos.length) out.push({ grupo, categoria, fatos });
    }
  }
  return out;
}
