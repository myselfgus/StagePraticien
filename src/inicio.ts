/**
 * Tela de entrada da conversa: cartões curados ao longo do dia.
 *
 * GET /area/inicio junta o estado do dia — horários de hoje, briefing gravado (medico/briefings/AAAA-MM-DD.md),
 * transcrições do WTM de hoje, gravações paradas e conversas dos pacientes de hoje na página deles (dr-clientes) —
 * e monta os cartões candidatos, cada um curto (rótulo, título, uma linha, até dois botões).
 *
 * Curadoria: o DeepSeek V4.1 Flash (@cf/deepseek-ai/deepseek-v4.1-flash-1017, binding AI do Workers AI) decide tudo
 * da entrada numa chamada só — quais cartões aparecem (até 4, escolhidos pelo id), o título e o detalhe de cada um,
 * a importância, a cor, a frase de abertura e as sugestões. Os botões continuam definidos pelo código. A resposta
 * fica guardada no DoctorAgent (tabela curadoria_ds) pelo resumo da entrada (o horário entra arredondado em meia
 * hora). Se o modelo falhar, demorar mais de 15 s ou devolver JSON inválido, vale a ordem fixa com os textos e as
 * cores padrão. O próximo horário e o "Agora" são montados na página com a agenda dela (src/inicio-tela.ts).
 * Verde é a cor da página: nenhum cartão da entrada é verde.
 */

import { getAgentByName } from "agents";

import { horarios } from "./agenda";
import { rotulo } from "./pasta";

export interface TextoInicio {
  lead: string;
  sugestoes: string[];
}

export type Cor = "azul" | "violeta" | "ambar" | "rosa" | "ciano" | "laranja" | "vermelho" | "cinza";
export type TipoCartao = "briefing" | "dia" | "transcricoes" | "gravacao" | "conversa" | "erro";

export interface Acao {
  rotulo: string;
  /** mandar = envia o texto ao agente; escrever = põe o texto na caixa; paciente = abre o paciente; briefing = abre o arquivo; agenda = abre a aba Agenda. */
  acao: "mandar" | "escrever" | "paciente" | "briefing" | "agenda";
  valor?: string;
  nome?: string;
}

/** Candidato a cartão da entrada: o curador escolhe; os botões são do código. */
export interface Cartao {
  id: string;
  tipo: TipoCartao;
  rotulo: string;
  titulo: string;
  detalhe?: string;
  acoes: Acao[];
  /** Só no celular (no computador as colunas já mostram). */
  soCelular?: boolean;
  /** O que o cartão diz, em uma frase (para o estado do dia e para o curador). */
  pergunta: string;
}

/** Cartão da entrada já curado: texto, cor e importância do modelo; botões e rótulo do código. */
export interface CartaoInicio {
  id: string;
  tipo: TipoCartao;
  cor: Cor;
  rotulo: string;
  titulo: string;
  detalhe?: string;
  acoes: Acao[];
  soCelular?: boolean;
  importancia: number;
}

export interface Inicio {
  cartoes: CartaoInicio[];
  texto: TextoInicio | null;
  curadoria: "deepseek" | "ordem";
  em: string;
}

/** Quem cura: o DoctorAgent (com cache) chama o DeepSeek V4.1 Flash. */
export interface Curador {
  curarInicio(entrada: string): Promise<unknown | null>;
}

export const MAX_CARTOES = 4;
/** Ordem quando o modelo não responde. */
const ORDEM: TipoCartao[] = ["gravacao", "erro", "briefing", "conversa", "transcricoes", "dia"];
/** Cores dos cartões da entrada (verde é a cor da página: não está na lista). */
const CORES: Cor[] = ["azul", "violeta", "ambar", "rosa", "ciano", "laranja", "vermelho", "cinza"];
/** Cor padrão de cada tipo de cartão. */
const COR_PADRAO: Record<TipoCartao, Cor> = { briefing: "violeta", dia: "azul", transcricoes: "ciano", gravacao: "ambar", conversa: "rosa", erro: "vermelho" };
/** Limites dos textos que o curador escreve. */
const LIM_LEAD = 110;
const LIM_SUGESTAO = 60;
const LIM_TITULO = 40;
const LIM_DETALHE = 70;

function diaLocal(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
function horaLocal(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
function prazo<T>(p: Promise<T>, ms: number, padrao: T): Promise<T> {
  return Promise.race([p.catch(() => padrao), new Promise<T>((r) => setTimeout(() => r(padrao), ms))]);
}
const primeiro = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

async function transcricoesDoDia(env: Env, hoje: string, tz: string): Promise<{ slug: string; status: string }[]> {
  const http = (env as unknown as { WTM_HTTP?: Fetcher }).WTM_HTTP;
  if (!http) return [];
  const res = await http.fetch("https://wtm.internal/api/transcriptions?limit=80");
  if (!res.ok) return [];
  const j = (await res.json()) as { transcriptions?: { patient_slug: string; status: string; created_at: string }[] };
  return (j.transcriptions ?? [])
    .filter((t) => {
      try {
        return diaLocal(/Z|[+-]\d\d:?\d\d$/.test(t.created_at) ? t.created_at : `${t.created_at.replace(" ", "T")}Z`, tz) === hoje;
      } catch {
        return false;
      }
    })
    .map((t) => ({ slug: t.patient_slug, status: t.status }));
}

async function extrasDoPaciente(env: Env, slug: string, hoje: string, tz: string): Promise<{ slug: string; pendencias: number; conversasHoje: number }> {
  const clientes = (env as unknown as { CLIENTES?: { pendencias(s: string): Promise<unknown[]> } }).CLIENTES;
  const [pendencias, conversasHoje] = await Promise.all([
    clientes ? clientes.pendencias(slug).then((p) => p.length).catch(() => 0) : Promise.resolve(0),
    getAgentByName(env.ClienteAgent as never, slug)
      .then((a) => (a as unknown as { conversas(): Promise<{ atualizada: string }[]> }).conversas())
      .then((cs) => cs.filter((c) => { try { return diaLocal(c.atualizada, tz) === hoje; } catch { return false; } }).length)
      .catch(() => 0),
  ]);
  return { slug, pendencias, conversasHoje };
}

export async function montarInicio(env: Env, curador: Curador): Promise<Inicio> {
  const tz = env.TIMEZONE || "America/Sao_Paulo";
  const agora = new Date();
  const hoje = diaLocal(agora.toISOString(), tz);
  const hs = await horarios(env);
  const doDia = hs.filter((h) => h.situacao !== "cancelada" && diaLocal(h.inicio, tz) === hoje);
  const slugs = [...new Set(doDia.map((h) => h.slug).filter((s): s is string => !!s))];
  const [briefing, txs, extras] = await Promise.all([
    prazo(
      env.BUCKET.head(`medico/briefings/${hoje}.md`).then((o) => (o ? { key: o.key, assunto: o.customMetadata?.assunto ?? "", gravadoEm: o.customMetadata?.gravadoEm || o.uploaded.toISOString() } : null)),
      3000,
      null,
    ),
    prazo(transcricoesDoDia(env, hoje, tz), 5000, [] as { slug: string; status: string }[]),
    prazo(Promise.all(slugs.map((s) => extrasDoPaciente(env, s, hoje, tz))), 6000, [] as { slug: string; pendencias: number; conversasHoje: number }[]),
  ]);
  const nomePorSlug = new Map(hs.filter((h) => h.slug).map((h) => [h.slug!, h.paciente]));
  const nomeDe = (slug: string) => nomePorSlug.get(slug) ?? rotulo(slug);
  const passou = (fim: string) => new Date(fim).getTime() < agora.getTime();
  const faltam = doDia.filter((h) => !passou(h.fim));
  const proximo = faltam[0] ?? null;

  // ---------- candidatos ----------
  const cartoes: Cartao[] = [];
  const PEDIDO_BRIEFING =
    "Monte o briefing de hoje: os horários do dia e, de cada paciente, o que há de novo (pasta, transcrições, memória central, conversas na página dele). Depois guarde com a ferramenta briefing.";
  cartoes.push(
    briefing
      ? {
          id: "briefing", tipo: "briefing", rotulo: "Briefing de hoje",
          titulo: briefing.assunto || "Briefing pronto", detalhe: `Gravado às ${horaLocal(briefing.gravadoEm, tz)}`,
          acoes: [{ rotulo: "Abrir", acao: "briefing", valor: briefing.key }, { rotulo: "Perguntar", acao: "escrever", valor: "Sobre o briefing de hoje: " }],
          pergunta: `O briefing de hoje já está pronto (${briefing.assunto || "sem assunto"}).`,
        }
      : {
          id: "briefing", tipo: "briefing", rotulo: "Briefing de hoje", titulo: "Ainda não feito",
          acoes: [{ rotulo: "Fazer o briefing", acao: "mandar", valor: PEDIDO_BRIEFING }],
          pergunta: "O briefing de hoje ainda não foi feito.",
        },
  );
  if (doDia.length) {
    const atendidos = doDia.length - faltam.length;
    cartoes.push({
      id: "dia", tipo: "dia", rotulo: "Hoje",
      titulo: `${doDia.length} ${doDia.length > 1 ? "pacientes" : "paciente"}`,
      detalhe: faltam.length ? `${atendidos} ${atendidos === 1 ? "atendido" : "atendidos"} · ${faltam.length === 1 ? "falta 1" : `faltam ${faltam.length}`}` : "Todos os horários já passaram",
      acoes: [{ rotulo: "Ver agenda", acao: "agenda" }],
      soCelular: true,
      pergunta: `Resumo da agenda de hoje: ${doDia.length} pacientes, ${faltam.length} ainda por atender.`,
    });
  }
  if (txs.length) {
    const prontas = txs.filter((t) => t.status === "completed").length;
    const erros = txs.filter((t) => t.status === "failed");
    const andamento = txs.length - prontas - erros.length;
    const partes = [prontas ? `${prontas} ${prontas > 1 ? "prontas" : "pronta"}` : "", andamento ? `${andamento} em andamento` : ""].filter(Boolean);
    if (partes.length)
      cartoes.push({
        id: "transcricoes", tipo: "transcricoes", rotulo: "Transcrições de hoje", titulo: partes.join(" · "),
        acoes: [{ rotulo: "Ver", acao: "mandar", valor: "Quais transcrições de hoje ficaram prontas e quais estão em andamento?" }],
        pergunta: `Transcrições de hoje: ${partes.join(", ")}.`,
      });
    for (const e of [...new Set(erros.map((t) => t.slug))]) {
      const n = nomeDe(e);
      cartoes.push({
        id: `erro-${e}`, tipo: "erro", rotulo: "Transcrição com erro", titulo: n,
        acoes: [{ rotulo: "Ver o erro", acao: "mandar", valor: `A transcrição de hoje de ${n} deu erro. O que aconteceu e o que dá para fazer?` }],
        pergunta: `A transcrição de hoje de ${n} deu erro.`,
      });
    }
  }
  for (const x of extras) {
    const n = nomeDe(x.slug);
    if (x.pendencias)
      cartoes.push({
        id: `gravacao-${x.slug}`, tipo: "gravacao", rotulo: "Gravação parada", titulo: n, detalhe: "Esperando a pasta certa",
        acoes: [{ rotulo: "Resolver", acao: "mandar", valor: `A gravação de ${n} está esperando pasta. Mostre a pendência e as pastas candidatas.` }],
        pergunta: `Há uma gravação de consulta de ${n} parada, esperando a pasta certa.`,
      });
    if (x.conversasHoje)
      cartoes.push({
        id: `conversa-${x.slug}`, tipo: "conversa", rotulo: "Página do paciente", titulo: n, detalhe: "Conversou na página dele hoje",
        acoes: [
          { rotulo: "Ver a conversa", acao: "mandar", valor: `O que ${n} conversou hoje na página dele?` },
          { rotulo: "Abrir", acao: "paciente", valor: x.slug, nome: n },
        ],
        pergunta: `${n} conversou hoje com o agente na página dele.`,
      });
  }

  // ---------- estado do dia e lista de candidatos (a entrada do curador) ----------
  const meiaHora = new Date(Math.floor(agora.getTime() / 1_800_000) * 1_800_000);
  const quando = `${new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(agora)}, ${horaLocal(meiaHora.toISOString(), tz)}`;
  const linhasAgenda = doDia.map((h) => `${horaLocal(h.inicio, tz)} ${h.paciente} (${h.tipo}, ${h.modalidade}${passou(h.fim) ? ", já passou" : ""})`);
  const estado = [
    `Agora: ${quando}.`,
    `Agenda de hoje: ${linhasAgenda.length ? linhasAgenda.join("; ") : "nenhum horário"}.`,
    proximo ? `Próximo: ${primeiro(proximo.paciente)} às ${horaLocal(proximo.inicio, tz)}.` : "Não há mais horários hoje.",
    `Briefing de hoje: ${briefing ? "feito" : "não feito"}.`,
    ...cartoes.filter((c) => c.id !== "briefing").map((c) => c.pergunta),
  ].join("\n");
  const candidatos = cartoes.map((c) => {
    const fatos = [...new Set([c.pergunta, c.titulo, c.detalhe ?? ""].filter(Boolean))].join(" ");
    const botoes = c.acoes.map((a) => a.rotulo).join(", ");
    return `- id "${c.id}" · tipo ${c.tipo} · rótulo "${c.rotulo}"\n  fatos: ${fatos}\n  botões: ${botoes}`;
  });
  const entrada = `${estado}\n\nCARTÕES CANDIDATOS (escolha pelo id; os botões são fixos, você não define botão):\n${candidatos.join("\n")}`;

  // ---------- curadoria: o DeepSeek decide tudo; sem resposta, a ordem fixa ----------
  const resposta = lerCuradoria(await prazo(curador.curarInicio(entrada), 15_000, null));
  let escolhidos: CartaoInicio[];
  let texto: TextoInicio | null;
  let curadoria: "deepseek" | "ordem";
  if (resposta) {
    curadoria = "deepseek";
    texto = { lead: resposta.lead, sugestoes: resposta.sugestoes };
    const porId = new Map(cartoes.map((c) => [c.id, c]));
    const validos: CartaoInicio[] = [];
    for (const m of resposta.cartoes) {
      const c = porId.get(m.id);
      if (!c || validos.some((v) => v.id === c.id)) continue;
      validos.push(cartaoFinal(c, m.cor ?? COR_PADRAO[c.tipo], m.importancia, m.titulo, m.detalhe));
    }
    escolhidos = validos.sort((a, b) => b.importancia - a.importancia).slice(0, MAX_CARTOES);
  } else {
    curadoria = "ordem";
    texto = null;
    escolhidos = [...cartoes]
      .sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo))
      .slice(0, MAX_CARTOES)
      .map((c, i) => cartaoFinal(c, COR_PADRAO[c.tipo], Math.max(1, MAX_CARTOES - i)));
  }
  return { cartoes: escolhidos, texto, curadoria, em: agora.toISOString() };
}

/** Cartão escolhido: tira a pergunta e põe cor e importância; o texto do modelo ou o padrão que já existia. */
function cartaoFinal(c: Cartao, cor: Cor, importancia: number, titulo?: string, detalhe?: string): CartaoInicio {
  const d = detalhe || c.detalhe;
  return {
    id: c.id,
    tipo: c.tipo,
    cor,
    rotulo: c.rotulo,
    titulo: titulo || c.titulo,
    ...(d ? { detalhe: d } : {}),
    acoes: c.acoes,
    ...(c.soCelular ? { soCelular: true } : {}),
    importancia,
  };
}

/** Resposta do curador, já validada: textos cortados nos limites, cartões pelo id, cor da lista (ou null = padrão do tipo). */
interface Curadoria {
  lead: string;
  sugestoes: string[];
  cartoes: { id: string; titulo: string; detalhe: string; cor: Cor | null; importancia: number }[];
}

/** Lê a resposta do curador (o JSON que o DeepSeek devolveu). null se não dá para usar. */
function lerCuradoria(r: unknown): Curadoria | null {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const j = r as { lead?: unknown; sugestoes?: unknown; cartoes?: unknown };
  const lead = String(j.lead ?? "").trim().slice(0, LIM_LEAD);
  const sugestoes = Array.isArray(j.sugestoes) ? j.sugestoes.map((s) => String(s).trim().slice(0, LIM_SUGESTAO)).filter(Boolean).slice(0, 3) : [];
  const cartoes: Curadoria["cartoes"] = [];
  if (Array.isArray(j.cartoes))
    for (const c of j.cartoes) {
      if (!c || typeof c !== "object" || Array.isArray(c)) continue;
      const o = c as Record<string, unknown>;
      const id = String(o.id ?? "").trim();
      if (!id || cartoes.some((x) => x.id === id)) continue;
      cartoes.push({
        id,
        titulo: String(o.titulo ?? "").trim().slice(0, LIM_TITULO),
        detalhe: String(o.detalhe ?? "").trim().slice(0, LIM_DETALHE),
        cor: CORES.includes(o.cor as Cor) ? (o.cor as Cor) : null,
        importancia: Math.min(5, Math.max(1, Math.round(Number(o.importancia)) || 1)),
      });
    }
  if (!lead && !sugestoes.length && !cartoes.length) return null;
  return { lead, sugestoes, cartoes };
}

/** Instruções do curador: o modelo devolve, num JSON só, os cartões da entrada, a frase de abertura e as sugestões. */
const INSTRUCOES = [
  "Você cura a tela de entrada da página do médico Dr. Gustavo Mendes e Silva (psiquiatra). Recebe o estado do dia e os cartões candidatos.",
  'Devolva só um JSON, sem nada antes ou depois: {"lead": "...", "sugestoes": ["...", "...", "..."], "cartoes": [{"id": "...", "titulo": "...", "detalhe": "...", "cor": "...", "importancia": 1}]}',
  "lead: uma frase de até 110 caracteres sobre o que importa agora (o próximo horário, ou o que pede ação). Sem saudação, sem o nome dele.",
  "sugestoes: 3 perguntas que ele poderia fazer agora ao agente, cada uma de até 60 caracteres.",
  "cartoes: no máximo 4, escolhidos entre os candidatos pelo id; só os que pedem ação dele hoje ou ajudam no próximo atendimento.",
  "titulo: até 40 caracteres. detalhe: até 70 caracteres. Só com fatos que estão na entrada; não invente nome, número nem fato.",
  "importancia: número inteiro de 1 a 5; quanto mais pede ação dele hoje, maior.",
  "cor: uma de azul, violeta, ambar, rosa, ciano, laranja, vermelho, cinza — nunca verde (verde é a cor da página). Vermelho só para erro ou urgência. A mesma espécie de cartão tem a mesma cor.",
  "Não fale de pagamento. Português do Brasil, linguagem literal, sem metáforas, sem emoji.",
].join("\n");

/**
 * A chamada ao modelo: o DeepSeek V4.1 Flash (Workers AI, binding AI) lê o estado do dia e os candidatos e decide,
 * num JSON só, os cartões da entrada (id, título, detalhe, cor, importância), a frase de abertura e as sugestões.
 */
export async function curarComDeepSeek(env: Env, entrada: string): Promise<unknown> {
  const r = (await (env.AI as unknown as { run(m: string, b: unknown): Promise<unknown> }).run("@cf/deepseek-ai/deepseek-v4.1-flash-1017", {
    messages: [
      { role: "system", content: INSTRUCOES },
      { role: "user", content: entrada },
    ],
    response_format: { type: "json_object" },
    reasoning_effort: "low",
    max_tokens: 2000,
  })) as { choices?: { message?: { content?: unknown } }[] };
  const t = r?.choices?.[0]?.message?.content;
  const json = typeof t === "string" && t.trim() ? /\{[\s\S]*\}/.exec(t)?.[0] : null;
  if (!json) throw new Error("DeepSeek sem JSON");
  return JSON.parse(json) as unknown;
}
