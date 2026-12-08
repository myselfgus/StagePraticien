import { MAX_ENVIO, verificarEnvio } from "./envio";
import { WorkerEntrypoint } from "cloudflare:workers";
import { rotasAgenda } from "./agendarotas";
import { rotasAgente } from "./agenterotas";
import { getAgentByName } from "agents";

import { DoctorAgent, DOCTOR , type ConferenciaApotheca } from "./agent";
import { appPage } from "./app";
import { contexto, horarios, painel } from "./agenda";
import type { Horario } from "./agenda";
import { montarColuna } from "./coluna";
import { Pasta, rotulo } from "./pasta";
import { tipoDoArquivo } from "./arquivos";
import type { ArquivoEnviado, Mensagem } from "./conversa";
import { chaveLimpa } from "./util";
import { endereco, responder } from "./gemini";
import { settlerCss } from "./settler";
import { gsapJs } from "./movimento";
import { logadoUae, paginaUae, sessaoUae } from "./uae";
import { rotaAmbiance } from "./ambiancerotas";
import { arquivoPrevia } from "./previa";
import { ferramentas, listaDeFerramentas } from "./ferramentas";
import { montarInicio } from "./inicio";
import { MODELOS } from "./modelos";

/** dr-clientes (ClientesRPC): modelo da conversa da página do paciente. */
interface ClientesModeloRpc {
  modeloConversa(): Promise<{ atual: string; modelos: { id: string; nome: string; nota: string }[] }>;
  definirModeloConversa(id: string): Promise<{ atual: string }>;
}

export { DoctorAgent };

const doctor = (env: Env) => getAgentByName<Env, DoctorAgent>(env.DoctorAgent, DOCTOR);

const MAX_ARQUIVO = 25 * 1024 * 1024;

/** O que o agente desta página alcança (Configurações → Conexões). `ligacoes` = bindings do wrangler.jsonc. */
const CONEXOES: { nome: string; oQue: string; ligacoes: string[] }[] = [
  { nome: "dr-agenda", oQue: "Horários, pagamentos e salas", ligacoes: ["AGENDA", "AGENDA_DB"] },
  { nome: "dr-clientes", oQue: "Cadastro e página do paciente (ClienteAgent)", ligacoes: ["CLIENTES", "DB", "ClienteAgent"] },
  { nome: "dr-teleconsulta", oQue: "Salas de teleconsulta", ligacoes: ["TELE"] },
  { nome: "s-ambiance", oQue: "Ambiance: liberar e encerrar consulta pelo agente (A2A), gravações", ligacoes: ["AMBIANCE"] },
  { nome: "Apotheca", oQue: "Receitas, atestados, exames e laudos assinados (prescrever); numeração do SNCR", ligacoes: ["APOTHECA"] },
  { nome: "WRP", oQue: "Receitas já emitidas na Memed", ligacoes: ["WRP"] },
  { nome: "WTM", oQue: "Transcrições", ligacoes: ["WTM", "WTM_HTTP"] },
  { nome: "WSM", oQue: "Documentação da consulta", ligacoes: ["WSM"] },
  { nome: "WLS", oQue: "Painel ASL · VDLP · GEM e Leitura do caso", ligacoes: ["WLS"] },
  { nome: "WMM", oQue: "Imagem, fala, vídeo, documentos", ligacoes: ["WMM"] },
  { nome: "wsk", oQue: "PatientAgent de cada paciente", ligacoes: ["WSK", "PatientAgent"] },
  { nome: "LCC", oQue: "CID, medicamentos, posologia (ferramenta lcc)", ligacoes: ["LCC"] },
  { nome: "wai-bucket", oQue: "Pastas e arquivos", ligacoes: ["BUCKET"] },
  { nome: "Agent Memory", oQue: "Memória do agente e dos pacientes", ligacoes: ["MEMORY", "PATIENT_MEMORY"] },
  { nome: "Vectorize pacientes-grafo", oQue: "Memória central dos pacientes", ligacoes: ["GRAFO"] },
  { nome: "AI Search wsk", oQue: "Busca por significado no wai-bucket", ligacoes: ["DOCS"] },
  { nome: "Browser Rendering", oQue: "Páginas da internet e PDF", ligacoes: ["BROWSER"] },
  { nome: "Workers AI", oQue: "DeepSeek, GLM, Inkling", ligacoes: ["AI"] },
  { nome: "Vertex (Google Cloud)", oQue: "Gemini, Claude, Gemma", ligacoes: ["GEMINI_API_KEY", "GCP_SERVICE_ACCOUNT"] },
];

/** RPC (service binding): o dr-mcp ou outro worker lê as conversas da página do médico. */
export class DoctorRPC extends WorkerEntrypoint<Env> {
  /** Apotheca: o PrescriberAgent pede o ok do DoctorAgent antes de emitir. */
  async conferirPrescricao(c: ConferenciaApotheca) {
    return (await doctor(this.env)).conferirPrescricao(c);
  }

  async conversas() {
    return (await doctor(this.env)).conversas();
  }
  async conversa(limite?: number): Promise<(Mensagem & { conversa: string })[]> {
    return (await doctor(this.env)).conversa(limite);
  }

  /**
   * DoctorAlias: as ferramentas do DoctorAgent (src/ferramentas.ts) sem o Gemini, para o dr-mcp expor a outro modelo
   * (Claude). Mesmo código, mesmas ligações e as mesmas regras (nada é apagado de vez; o que sai vai para .trash/).
   */
  async ferramentas(): Promise<{ nome: string; descricao: string; parametros: Record<string, unknown> }[]> {
    return ferramentas(this.env).map(({ nome, descricao, parametros }) => ({ nome, descricao, parametros }));
  }

  /** Executa uma ferramenta do DoctorAgent pelo nome. Imagens geradas (gerar_imagem) voltam em `imagens`. */
  async ferramenta(nome: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const imagens: string[] = [];
    const f = ferramentas(this.env, { aoGerarImagem: (k) => void (imagens.includes(k) || imagens.push(k)) }).find((x) => x.nome === nome);
    if (!f) return { erro: `Ferramenta desconhecida: ${nome}` };
    const r = await f.executar(args && typeof args === "object" ? args : {});
    return imagens.length ? { ...r, imagens } : r;
  }

  /**
   * Guarda o briefing do dia (pasta "briefings", manhã) ou o encerramento do dia (pasta "encerramentos", noite) no
   * wai-bucket: medico/{pasta}/AAAA-MM-DD.md (o mesmo dia sobrescreve).
   */
  async guardarBriefing(dia: string, texto: string, assunto?: string, pasta: "briefings" | "encerramentos" = "briefings"): Promise<{ key: string; tamanho: number }> {
    if (pasta !== "briefings" && pasta !== "encerramentos") throw new Error("pasta deve ser briefings ou encerramentos");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error("dia deve ser AAAA-MM-DD");
    const corpo = String(texto ?? "");
    if (!corpo.trim()) throw new Error("texto vazio");
    const key = `medico/${pasta}/${dia}.md`;
    await this.env.BUCKET.put(key, corpo, {
      httpMetadata: { contentType: "text/markdown; charset=utf-8" },
      customMetadata: { origem: pasta === "briefings" ? "briefing-diario" : "encerramento-do-dia", assunto: String(assunto ?? "").slice(0, 200), gravadoEm: new Date().toISOString() },
    });
    return { key, tamanho: corpo.length };
  }
}

function redirect(to: string, cookie?: string): Response {
  const h = new Headers({ Location: to, "Cache-Control": "no-store" });
  if (cookie) h.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers: h });
}

/** Sessão aberta pelo UAE (conta Cloudflare). */
function logado(env: Env, request: Request): Promise<boolean> {
  return logadoUae(env, request);
}

function nomeSeguro(nome: string): string {
  const limpo = nome.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (limpo || "arquivo").slice(-120);
}

/** Arquivo da conversa → wai-bucket medico/uploads/AAAA-MM-DD/HHMMSS_nome. */
async function guardarArquivo(env: Env, f: File): Promise<ArquivoEnviado> {
  const tz = env.TIMEZONE || "America/Sao_Paulo";
  const agora = new Date();
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
  const hora = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
    .format(agora)
    .replace(/:/g, "");
  const key = `medico/uploads/${dia}/${hora}_${nomeSeguro(f.name)}`;
  const tipo = tipoDoArquivo(f.name, f.type);
  await env.BUCKET.put(key, f.stream(), {
    httpMetadata: { contentType: tipo },
    customMetadata: { origem: "pagina-do-medico", nomeOriginal: f.name.slice(0, 200), enviadoEm: agora.toISOString() },
  });
  return { key, nome: f.name.slice(0, 200), tipo, tamanho: f.size };
}

/** Chave de anexo que já está no wai-bucket (campo bucketKey): sem "..", sem barra inicial, até 600 caracteres. */
function chaveDeAnexo(k: string): string | null {
  const t = k.trim();
  return t && t.length <= 600 && !t.startsWith("/") && !t.includes("..") ? t : null;
}

/** O anexo que já está no wai-bucket vira o mesmo objeto que guardarArquivo devolve, sem copiar o arquivo. */
function anexoDoBucket(key: string, head: R2Object): ArquivoEnviado {
  const nome = (key.split("/").pop() ?? key).slice(0, 200);
  return { key, nome, tipo: tipoDoArquivo(nome, head.httpMetadata?.contentType ?? ""), tamanho: head.size };
}

async function mensagem(env: Env, request: Request): Promise<Response> {
  const fd = await request.formData();
  const texto = String(fd.get("texto") ?? "").slice(0, 20_000);
  const conversaId = String(fd.get("conversa") ?? "").slice(0, 80) || null;
  const editar = Number(fd.get("editar") ?? 0) || null;
  const refazer = fd.get("refazer") === "1";
  const f = fd.get("arquivo");
  const arquivoFile = f instanceof File && f.size > 0 ? f : null;
  // Anexo do wai-bucket (botão + → "Do wai-bucket"): só a chave; o agente lê o arquivo por ela.
  const bucketPedida = String(fd.get("bucketKey") ?? "").trim();
  const bucketKey = chaveDeAnexo(bucketPedida);
  if (bucketPedida && !bucketKey) return Response.json({ erro: "Arquivo inválido." }, { status: 400 });
  if (!texto.trim() && !arquivoFile && !bucketKey && !refazer && !editar) return Response.json({ erro: "Mensagem vazia." }, { status: 400 });
  if (arquivoFile && arquivoFile.size > MAX_ARQUIVO) return Response.json({ erro: "O arquivo passa de 25 MB." }, { status: 413 });
  let arquivo: ArquivoEnviado | null = null;
  if (arquivoFile) arquivo = await guardarArquivo(env, arquivoFile);
  else if (bucketKey) {
    const head = await env.BUCKET.head(bucketKey);
    if (!head) return Response.json({ erro: "Arquivo não encontrado no wai-bucket." }, { status: 404 });
    if (head.size > MAX_ARQUIVO) return Response.json({ erro: "O arquivo passa de 25 MB." }, { status: 413 });
    arquivo = anexoDoBucket(bucketKey, head);
  }
  const tz = env.TIMEZONE || "America/Sao_Paulo";
  let dados = contexto(await horarios(env), tz);
  // Paciente aberto na coluna da página (computador): perguntas sem nome são sobre essa pessoa.
  const paciente = slugValido(String(fd.get("paciente") ?? ""));
  if (paciente) {
    const nome = String(fd.get("pacienteNome") ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || rotulo(paciente);
    dados += `\n\nPACIENTE ABERTO NA COLUNA DA PÁGINA\n${nome} (pasta patients/${paciente}/). Pergunta sem nome de paciente é sobre essa pessoa.`;
  }
  // "/nome" no começo da mensagem: o Dr. Gustavo escolheu a ferramenta na lista.
  const pedida = /^\/([a-z_]+)\b/.exec(texto.trim())?.[1];
  if (pedida && listaDeFerramentas(env).some((f) => f.nome === pedida)) dados += `\n\nFERRAMENTA PEDIDA\nO Dr. Gustavo escolheu a ferramenta ${pedida} para esta mensagem: use-a.`;
  let stream: ReadableStream<Uint8Array>;
  try {
    stream = await (await doctor(env)).conversar({ conversaId, texto, arquivo, dados, editar, refazer });
  } catch (e) {
    return Response.json({ erro: e instanceof Error ? e.message : "Não consegui enviar." }, { status: 400 });
  }
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

/** Slug de pasta de paciente vindo da página (só letras, números, ponto, hífen e sublinhado). */
function slugValido(s: string): string | null {
  let t: string;
  try {
    t = decodeURIComponent(s);
  } catch {
    return null;
  }
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(t) && !t.includes("..") ? t : null;
}

function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("prazo")), ms))]);
}

interface WlsColuna {
  leitura(slug: string): Promise<{ pronta: { concluida_em: string | null; criada_em: string } | null }>;
  linkPainel(slug: string, consulta?: string): Promise<string>;
}
const wlsDe = (env: Env) => env.WLS as unknown as WlsColuna;

/** Leitura do caso pronta no WLS (só a data); null se não há ou se o WLS não respondeu em 4 s. */
async function leituraDe(env: Env, slug: string): Promise<{ atualizada: string | null } | null> {
  try {
    const e = await comPrazo(wlsDe(env).leitura(slug), 4000);
    return e.pronta ? { atualizada: e.pronta.concluida_em ?? e.pronta.criada_em ?? null } : null;
  } catch {
    return null;
  }
}

/** Tipo de um arquivo do wai-bucket para mostrar no navegador. */
function tipoParaMostrar(key: string, guardado?: string): string {
  return guardado || tipoDoArquivo(key.split("/").pop() ?? key, "") || "application/octet-stream";
}

interface WskArquivosRpc {
  guardarArquivo(p: { slug: string; tipo?: string; nome: string; conteudo: ReadableStream | ArrayBuffer | string; contentType?: string; origem: string; bytes?: number }): Promise<{ key: string; tipo: string; nome: string; bytes: number; contentType: string }>;
}

/** PUT /envio/<token>: um arquivo no corpo, com content-length; o PatientAgent (wsk) grava. */
async function receberEnvio(env: Env, request: Request, token: string): Promise<Response> {
  if (request.method !== "PUT") return Response.json({ erro: "Use PUT com o arquivo no corpo." }, { status: 405 });
  const p = await verificarEnvio(env.ENVIO_ARQUIVOS_KEY, token);
  if (!p) return Response.json({ erro: "Link de envio inválido ou vencido." }, { status: 403 });
  const tamanho = Number(request.headers.get("content-length") ?? "");
  if (!request.body || !Number.isFinite(tamanho) || tamanho <= 0) return Response.json({ erro: "Envie o arquivo no corpo, com content-length." }, { status: 411 });
  if (tamanho > MAX_ENVIO) return Response.json({ erro: "Arquivo grande demais." }, { status: 413 });
  try {
    const wsk = env.WSK as unknown as WskArquivosRpc;
    const g = await wsk.guardarArquivo({
      slug: p.slug,
      tipo: p.tipo,
      nome: p.nome,
      conteudo: await request.arrayBuffer(),
      contentType: request.headers.get("content-type") || undefined,
      origem: "doctoragent",
    });
    return Response.json({ salvo: true, chave: g.key, tipo: g.tipo, nome: g.nome, bytes: g.bytes }, { status: 201 });
  } catch (e) {
    console.error("envio", String(e));
    return Response.json({ erro: "Não consegui gravar o arquivo na pasta do paciente.", detalhe: String(e).slice(0, 300) }, { status: 502 });
  }
}

async function pagina(env: Env, request: Request, url: URL): Promise<Response | null> {
  const { pathname } = url;
  if (pathname === "/settlerui.css" && request.method === "GET") return settlerCss();
  if (pathname === "/gsap.min.js" && request.method === "GET") return gsapJs();
  // Imagem da prévia do link (WhatsApp etc.) e ícones da página: src/previa.ts.
  const previa = arquivoPrevia(pathname, request.method);
  if (previa) return previa;
  if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) return (await logado(env, request)) ? redirect("/area") : redirect("/entrar");
  // Entrada (conta Cloudflare) e saída: UAE.
  if (pathname === "/entrar" || pathname.startsWith("/entrar/") || (pathname === "/sair" && request.method === "POST")) {
    return paginaUae(env, request);
  }
  // Link de envio assinado (DoctorAgent arquivos_paciente acao=receber): grava na pasta arquivos/<tipo>/ do paciente pelo PatientAgent.
  const envio = /^\/envio\/([A-Za-z0-9_.-]{20,2000})$/.exec(pathname);
  if (envio) return receberEnvio(env, request, envio[1]!);
  if (pathname !== "/area" && !pathname.startsWith("/area/")) return null;
  // Ambiance (dr-ambiance, AmbianceRPC.medico) no mesmo endereço: aba Ambiance, janela flutuante e outra aba. Confere a sessão.
  const rotaAmb = await rotaAmbiance(request, env, url, sessaoUae);
  if (rotaAmb) return rotaAmb;

  if (!(await logado(env, request))) return pathname === "/area" ? redirect("/entrar") : Response.json({ erro: "Entre de novo." }, { status: 401 });
  const tz = env.TIMEZONE || "America/Sao_Paulo";
  const json = (o: unknown) => Response.json(o, { headers: { "Cache-Control": "no-store" } });
  // Janela Agenda (dr-agenda) e ficha do paciente (dr-clientes): src/agendarotas.ts
  const rotaAgenda = await rotasAgenda(env, request, url);
  if (rotaAgenda) return rotaAgenda;
  // Conversa com o PatientAgent de um paciente (wsk, Durable Object direto): src/agenterotas.ts
  const rotaAgente = await rotasAgente(env, request, url);
  if (rotaAgente) return rotaAgente;

  if (pathname === "/area/mensagem" && request.method === "POST") return mensagem(env, request);
  if (request.method === "POST") {
    const agente = await doctor(env);
    if (pathname === "/area/parar") {
      const id = String((await request.formData()).get("conversa") ?? "").slice(0, 80);
      return Response.json({ parado: id ? await agente.parar(id) : false });
    }
    if (pathname === "/area/modelos-clientes") {
      const id = String((await request.formData()).get("modelo") ?? "").slice(0, 120);
      try {
        return Response.json(await (env as unknown as { CLIENTES: ClientesModeloRpc }).CLIENTES.definirModeloConversa(id));
      } catch (e) {
        return Response.json({ erro: String(e instanceof Error ? e.message : e).slice(0, 200) }, { status: 400 });
      }
    }
    if (pathname === "/area/modelos") {
      const id = String((await request.formData()).get("modelo") ?? "").slice(0, 120);
      try {
        return Response.json({ atual: await agente.escolherModelo(id) });
      } catch {
        return Response.json({ erro: "Modelo desconhecido." }, { status: 400 });
      }
    }
    const apagarMem = /^\/area\/memorias\/([^/]{1,200})\/apagar$/.exec(pathname);
    if (apagarMem) {
      try {
        return Response.json({ apagada: await agente.apagarMemoria(decodeURIComponent(apagarMem[1]!)) });
      } catch (e) {
        return Response.json({ erro: String(e).slice(0, 300) }, { status: 400 });
      }
    }
    const apagar = /^\/area\/conversas\/([A-Za-z0-9_-]{1,80})\/apagar$/.exec(pathname);
    if (apagar) return Response.json({ apagada: await agente.apagarConversa(apagar[1]!) });
    return null;
  }
  if (request.method !== "GET") return null;
  const ag = await doctor(env);

  if (pathname === "/area/dados") {
    const hs = await horarios(env);
    return json({ horarios: hs, painel: painel(hs, tz) });
  }
  if (pathname === "/area/conversas") return json({ conversas: await ag.conversas() });
  // Tela de entrada: cartões e texto do dia (src/inicio.ts).
  if (pathname === "/area/inicio") return json(await montarInicio(env, { curarInicio: (e) => ag.curarInicio(e) }));
  // Lista de ferramentas do agente (barra "/" na caixa de texto).
  if (pathname === "/area/ferramentas") return json({ ferramentas: listaDeFerramentas(env) });
  if (pathname === "/area/conexoes") return json({ conexoes: CONEXOES.map((c) => ({ nome: c.nome, oQue: c.oQue, ligado: c.ligacoes.every((b) => !!(env as unknown as Record<string, unknown>)[b]) })) });
  if (pathname === "/area/memorias") {
    try {
      return json({ memorias: await ag.memorias() });
    } catch (e) {
      return json({ memorias: null, erro: String(e).slice(0, 300) });
    }
  }
  if (pathname === "/area/modelos") {
    // Modelo da conversa da página do paciente (dr-clientes), escolhido aqui também.
    let clientes: unknown = null;
    try {
      clientes = await (env as unknown as { CLIENTES: ClientesModeloRpc }).CLIENTES.modeloConversa();
    } catch (e) {
      console.error("modelo_clientes_ler", String(e));
    }
    return json({ atual: await ag.modeloAtual(), modelos: MODELOS.map(({ id, nome, grupo, nota }) => ({ id, nome, grupo, nota })), clientes });
  }

  // Janela Arquivos (computador): uma pasta do wai-bucket por vez, só leitura.
  if (pathname === "/area/bucket") {
    const prefixo = url.searchParams.get("prefix") ?? "";
    if (prefixo.length > 600 || prefixo.includes("..") || prefixo.startsWith("/")) return Response.json({ erro: "Pasta inválida." }, { status: 400 });
    const r = await env.BUCKET.list({ prefix: prefixo, delimiter: "/", limit: 1000, cursor: url.searchParams.get("cursor") || undefined });
    return json({
      prefixo,
      pastas: r.delimitedPrefixes,
      arquivos: r.objects.map((o) => ({ key: o.key, tamanho: o.size, data: o.uploaded.toISOString() })),
      cursor: r.truncated ? r.cursor : null,
    });
  }

  // Coluna do paciente (computador): lista de pacientes, pasta separada em arquivos, receitas e recibos, Leitura do caso.
  if (pathname === "/area/pacientes") {
    const { results } = await env.DB.prepare(
      "SELECT slug, nome FROM clientes WHERE slug IS NOT NULL AND slug <> '' ORDER BY nome COLLATE NOCASE",
    ).all<{ slug: string; nome: string | null }>();
    return json({ pacientes: results.map((r) => ({ slug: r.slug, nome: r.nome?.trim() || rotulo(r.slug) })) });
  }
  const pastaUrl = /^\/area\/pasta\/([^/]{1,200})$/.exec(pathname);
  if (pastaUrl) {
    const slug = slugValido(pastaUrl[1]!);
    if (!slug) return Response.json({ erro: "Paciente não encontrado." }, { status: 404 });
    const c = await env.DB.prepare("SELECT user_id, nome FROM clientes WHERE slug = ?").bind(slug).first<{ user_id: string; nome: string | null }>();
    const [objetos, hs, leitura] = await Promise.all([
      new Pasta(env.BUCKET, slug).chaves(),
      c ? horarios(env, { desde: "2000-01-01T00:00:00.000Z", userId: c.user_id }) : Promise.resolve([] as Horario[]),
      leituraDe(env, slug),
    ]);
    const agora = Date.now();
    const proxima = hs.find((h) => h.situacao !== "cancelada" && new Date(h.fim).getTime() >= agora) ?? null;
    return json({
      slug,
      nome: c?.nome?.trim() || rotulo(slug),
      proxima: proxima ? { inicio: proxima.inicio, tipo: proxima.tipo } : null,
      leitura,
      ...montarColuna(slug, objetos, hs, tz),
    });
  }
  const leituraUrl = /^\/area\/leitura\/([^/]{1,200})$/.exec(pathname);
  if (leituraUrl) {
    const slug = slugValido(leituraUrl[1]!);
    if (!slug) return Response.json({ erro: "Paciente não encontrado." }, { status: 404 });
    try {
      return json({ link: await comPrazo(wlsDe(env).linkPainel(slug), 6000) });
    } catch {
      return json({ link: null });
    }
  }
  // Numeração do SNCR (Apotheca): estoque e o botão de entrar com gov.br, em Configurações.
  if (pathname === "/area/sncr") {
    const ap = (env as unknown as { APOTHECA?: { sncr(medico: string): Promise<unknown> } }).APOTHECA;
    const medico = (env as unknown as { APOTHECA_MEDICO?: string }).APOTHECA_MEDICO;
    if (!ap || !medico) return json({ erro: "Apotheca não está ligado." });
    try {
      return json(await ap.sncr(medico));
    } catch (e) {
      return json({ erro: `Não consegui ler a numeração agora (${String(e).slice(0, 200)}).` });
    }
  }
  if (pathname === "/area/memoria") {
    try {
      return json({ memoria: await ag.memoriaResumo() });
    } catch (e) {
      return json({ memoria: `Não consegui ler a memória agora (${String(e).slice(0, 200)}).` });
    }
  }

  // Diagnóstico: qual modelo responde agora (Argon ou, se a Vertex recusar, a reserva).
  if (pathname === "/area/modelo") {
    const inicio = Date.now();
    try {
      const r = await responder(env, "Responda só com a palavra ok.", [{ role: "user", parts: [{ text: "ok?" }] }], "low");
      return json({ pedido: endereco(env, "generateContent").modelo, reserva: env.GEMINI_MODEL_RESERVA, resposta: r.slice(0, 50), ms: Date.now() - inicio });
    } catch (e) {
      return json({ pedido: endereco(env, "generateContent").modelo, erro: String(e).slice(0, 800) });
    }
  }

  const fala = /^\/area\/falar\/(\d{1,12})$/.exec(pathname);
  if (fala) {
    let key: string | null;
    try {
      key = await ag.falar(Number(fala[1]));
    } catch (e) {
      console.error("falar", String(e));
      return Response.json({ erro: "Não consegui gerar o áudio agora." }, { status: 502 });
    }
    const obj = key ? await env.BUCKET.get(key) : null;
    if (!obj) return Response.json({ erro: "Áudio não encontrado." }, { status: 404 });
    return new Response(obj.body, {
      headers: { "Content-Type": obj.httpMetadata?.contentType || "audio/wav", "Cache-Control": "private, max-age=86400", "Content-Length": String(obj.size) },
    });
  }

  if (pathname === "/area/imagem") {
    const k = url.searchParams.get("k") ?? "";
    if (!/^wmm-media\/images\/[A-Za-z0-9._-]+$/.test(k)) return new Response("Não encontrado", { status: 404 });
    const obj = await env.BUCKET.get(k);
    if (!obj) return new Response("Não encontrado", { status: 404 });
    return new Response(obj.body, {
      headers: { "Content-Type": obj.httpMetadata?.contentType || "image/png", "Cache-Control": "private, max-age=86400", "Content-Length": String(obj.size), "X-Content-Type-Options": "nosniff" },
    });
  }

  // Qualquer arquivo do wai-bucket (o médico enviou, o agente citou, pasta de paciente, mídia do WMM).
  if (pathname === "/area/arquivo") {
    const k = chaveLimpa(url.searchParams.get("k") ?? "");
    if (!k) return new Response("Não encontrado", { status: 404 });
    const obj = await env.BUCKET.get(k);
    if (!obj) return new Response("Não encontrado", { status: 404 });
    const nome = k.split("/").pop()!.replace(/^\d{6}_/, "");
    const tipo = tipoParaMostrar(k, obj.httpMetadata?.contentType);
    // HTML e SVG do bucket abrem como texto (não rodam nesta origem).
    const seguro = /html|svg|xml|javascript/.test(tipo) ? "text/plain; charset=utf-8" : tipo;
    return new Response(obj.body, {
      headers: {
        "Content-Type": seguro,
        "Content-Disposition": `inline; filename="${nome.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=3600",
        "Content-Length": String(obj.size),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  }

  const m = /^\/area\/conversas\/([A-Za-z0-9_-]{1,80})$/.exec(pathname);
  if (m) return json({ mensagens: await ag.mensagensDa(m[1]!) });

  if (pathname === "/area") {
    const [hs, conversas] = await Promise.all([horarios(env), ag.conversas()]);
    const pedida = url.searchParams.get("c");
    const conversaId = pedida && conversas.some((x) => x.id === pedida) ? pedida : null;
    return appPage({
      horarios: hs,
      painel: painel(hs, tz),
      conversas,
      conversaId,
      mensagens: conversaId ? await ag.mensagensDa(conversaId) : [],
      tz,
      agenda: (env.AGENDA_PUBLIC_BASE || "https://agenda.exemplo.com").replace(/\/$/, ""),
    });
  }
  return null;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true, service: "dr-doctor" });
    if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
    try {
      const r = await pagina(env, request, url);
      if (r) return r;
    } catch (e) {
      console.error("pedido_falhou", url.pathname, e instanceof Error ? e.stack || e.message : String(e));
      return Response.json({ erro: "Falha ao processar o pedido." }, { status: 502 });
    }
    return new Response("Não encontrado", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
