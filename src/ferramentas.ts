/**
 * Ferramentas do DoctorAgent (function calling do Gemini). Chave de tudo: o slug = nome da pasta patients/{slug}/
 * no wai-bucket, o mesmo nome do PatientAgent (wsk), do ClienteAgent (dr-clientes) e do perfil de memória em cada worker.
 *
 *   PatientAgent (wsk, Durable Object direto)  → pedir uma tarefa, resumo, memória, conferência da pasta
 *   ClienteAgent (dr-clientes, Durable Object)  → conversas do paciente na página dele, pendências; memória pelo ClientesRPC
 *   WTM (WtmRPC + rotas /api)                    → transcrições
 *   WSM (WsmRPC)                                  → documentação da consulta
 *   WLS (WlsRPC)                                  → painel ASL · VDLP · GEM e Leitura do caso
 *   WMM (WmmRPC)                                  → imagem, fala, vídeo, apresentação, diagrama, documento, tabela
 *   wai-bucket (R2)                               → listar e ler qualquer arquivo
 *   D1 dr-clientes / dr-agenda                    → cadastro, horários e pagamentos (só leitura)
 */

import { getAgentByName } from "agents";

import { embutir, responder, type Ferramenta } from "./gemini";
import { atualizar, consultar, emTexto, ler as lerGrafo, porCategoria, reindexar, chaveDoGrafo, type Motores, type Origem } from "./grafo";
import { horarios, type Horario } from "./agenda";
import { caber, chaveLimpa, lerMensagemUI, paraSlug, SLUG, type MensagemUI } from "./util";
import { cortar, MEMORY_FILE, nomeDocumento, Pasta, relativoSeguro } from "./pasta";
import { assinarEnvio, ehTipoArquivo, tipoPeloNome, TIPOS_ARQUIVO, VALIDADE_MS } from "./envio";
import { gerarPdf, lerPagina, urlLegivel } from "./web";
import { MODELOS, testarModelo } from "./modelos";
import { pedirAoAmbiance, type AmbianceAgenteRpc } from "./ambiance-a2a";
import type { AmbianceRpc } from "./ambiancerotas";

export { chaveLimpa };

const falha = (onde: string, e: unknown) => ({ erro: `${onde}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 600) });

/** Id de horário da agenda (o mesmo formato que o Ambiance aceita). */
const ID_CONSULTA = /^[A-Za-z0-9_-]{6,80}$/;

function ligacao<T>(env: Env, nome: string): T | null {
  const b = (env as unknown as Record<string, unknown>)[nome];
  return b ? (b as T) : null;
}

async function pastaExiste(env: Env, slug: string): Promise<boolean> {
  const r = await env.BUCKET.list({ prefix: `patients/${slug}/`, limit: 1 });
  return r.objects.length > 0 || r.delimitedPrefixes.length > 0;
}

async function slugValido(env: Env, bruto: unknown): Promise<{ slug: string } | { erro: string }> {
  const slug = String(bruto ?? "").trim();
  if (!SLUG.test(slug)) return { erro: "Informe o slug do paciente (nome da pasta, ex.: laura-mendes-cardoso). Use a ferramenta pacientes para achar." };
  const [pasta, cad] = await Promise.all([
    pastaExiste(env, slug),
    env.DB.prepare("SELECT 1 AS x FROM clientes WHERE slug = ?").bind(slug).first(),
  ]);
  if (!pasta && !cad) return { erro: `Não há pasta nem cadastro com o nome ${slug}. Use a ferramenta pacientes para achar o nome certo.` };
  return { slug };
}

const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

// ---------- contratos dos outros workers (só os métodos usados, conferidos no código de cada um) ----------

interface WtmJob {
  id: string;
  patient_slug: string;
  consulta: string | null;
  audio_key: string;
  transcript_key: string | null;
  transcript?: string | null;
  transcript_chars: number | null;
  status: string;
  error: string | null;
  wsm_run_id?: string | null;
  created_at: string;
  completed_at: string | null;
}
interface WtmRpc {
  transcribe(audioKey: string, options?: { force?: boolean; wsm?: boolean }): Promise<{ created: boolean; job: WtmJob }>;
  get(jobId: string, withTranscript?: boolean): Promise<WtmJob | null>;
}
interface WsmRpc {
  start(input: { patientId: string; sourceKey: string; request?: string; force?: boolean }): Promise<unknown>;
  status(input: { patientId: string; runId: string }): Promise<unknown>;
  result(input: { patientId: string; runId: string }): Promise<unknown>;
  listRuns(input: { patientId: string }): Promise<unknown>;
  consult(input: { patientId: string; message: string; runId?: string }): Promise<unknown>;
}
interface WlsRegistro {
  id: string;
  status: string;
  criada_em: string;
  concluida_em: string | null;
  modelo: string;
  leitura: unknown;
  erro: string | null;
}
interface WlsRpc {
  listarConsultas(slug: string): Promise<unknown>;
  lerConsulta(slug: string, consulta: string): Promise<unknown>;
  painelPaciente(slug: string): Promise<unknown>;
  leitura(slug: string): Promise<{ atual: WlsRegistro | null; pronta: WlsRegistro | null }>;
  gerarLeitura(slug: string, forcar?: boolean): Promise<{ atual: WlsRegistro | null; pronta: WlsRegistro | null }>;
  linkPainel(slug: string, consulta?: string): Promise<string>;
  perguntar(slug: string, pergunta: string, quem?: string): Promise<{ resposta: string; fonte: string; analise: string; modelo: string }>;
  memoria(slug: string): Promise<unknown>;
  sincronizarMemoria(slug: string): Promise<unknown>;
}
interface ClienteAchado {
  userId: string | null;
  slug: string;
  nome: string;
  email: string;
  whatsapp: string;
  cpf: string;
  meetingId: string | null;
}
interface ClientesRpc {
  search(q: string): Promise<ClienteAchado[]>;
  recall(slug: string, query: string): Promise<string>;
  pendencias(slug: string): Promise<unknown[]>;
  upsert(input: Record<string, string>, userId?: string): Promise<{ ok: boolean; error?: string; userId?: string; slug?: string; [k: string]: unknown }>;
  provisorio(input: { nome: string; email: string; whatsapp?: string }): Promise<{ userId?: string; slug?: string; ok?: boolean; error?: string }>;
  /** Muda só os campos enviados, sem exigir CPF (o CPF, se vier, é validado e não pode ser de outro cadastro). */
  contato(userId: string, campos: Record<string, string>): Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;
}
const CAMPOS_CADASTRO = ["nome", "cpf", "email", "whatsapp", "nascimento", "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "sexo"] as const;
/** Apotheca: a chamada única que devolve a receita (ApothecaRpc). */
interface ApothecaRpc {
  prescrever(medico_id: string, e: { texto: string; chave?: string; paciente?: { slug?: string }; origem?: "doctor" }): Promise<unknown>;
}
/** Só o método do DoctorAgent que a ferramenta prescrever usa. */
interface DoctorAgentApotheca {
  registrarPedidoApotheca(chave: string, slug: string | null, pedido: string): Promise<void>;
}

/** WRP (Memed, RemoteID): WrpRPC. */
interface WrpRpc {
  estado(): Promise<unknown>;
  login(): Promise<unknown>;
  codigo(codigo: string): Promise<unknown>;
  ativarCertificado(token: string): Promise<unknown>;
  buscarPaciente(termo: string): Promise<unknown>;
  pacientePorSlug(slug: string): Promise<unknown>;
  preparar(slug: string, itens: { nome: string; posologia: string; quantidade: number; unidade?: string }[], opcoes?: { observacao?: string }): Promise<unknown>;
  emitir(slug: string, id: string): Promise<unknown>;
  receitas(slug: string): Promise<unknown>;
  receita(slug: string, id: string): Promise<unknown>;
  excluir(slug: string, id: string): Promise<unknown>;
  emitirDocumento(entrada: Record<string, unknown>): Promise<unknown>;
  documentoPdf(idMemed: string, cpf: string, dataDocumento?: string | null): Promise<unknown>;
}
/** Hoje no fuso da página (AAAA-MM-DD). */
function diaDeHoje(env: Env): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: env.TIMEZONE || "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
interface AgendaRpc {
  createAppointment(input: Record<string, unknown>): Promise<unknown>;
  updateAppointment(id: string, input: Record<string, unknown>): Promise<unknown>;
  checkout(id: string): Promise<unknown>;
  syncPayment(id: string, paymentId?: string): Promise<unknown>;
  unlock(id: string, reason?: string): Promise<unknown>;
  lock(id: string): Promise<unknown>;
  sendEmail(id: string, personEmail?: string): Promise<unknown>;
}
type Envelope = { verdict: string; [k: string]: unknown };
interface LccRpc {
  cidVerificar(code: string): Promise<Envelope>;
  cidBuscar(query: string, limit?: number): Promise<Envelope>;
  medicamentoVerificar(nome: string): Promise<Envelope>;
  principioAtivo(nome: string): Promise<Envelope>;
  posologiaGet(a: { principio: string; cid?: string; populacao?: string }): Promise<Envelope>;
  posologiaConferir(a: { principio: string; dose_mg_dia: number; cid?: string; populacao?: string }): Promise<Envelope>;
  interacoesGet(a: { principio: string; com?: string }): Promise<Envelope>;
  interacoesPares(principios: string[]): Promise<Envelope>;
  normasGet(a: { principio?: string; lista?: string; tipo_receita?: string }): Promise<Envelope>;
  normasProduto(nome: string): Promise<Envelope>;
  protocolosGet(a: { cid?: string; condicao?: string; principio?: string }): Promise<Envelope>;
  verificarDocumento(texto: string, patientId?: string): Promise<unknown>;
  perguntar(pergunta: string, patientId?: string, sessionId?: string): Promise<unknown>;
}

/**
 * Funções públicas (RPC) de cada worker que o DoctorAgent pode chamar pela ferramenta worker_rpc.
 * Conferidas no código publicado de cada um (13/11/2026). Só o que o worker faz; nada de código.
 */
export const RPC: Record<string, { binding: string; metodos: Record<string, string> }> = {
  wtm: { binding: "WTM", metodos: { transcribe: "(audioKey, {force?, wsm?})", get: "(jobId, comTexto?)", conferirAgenda: "(aplicar?)", siblings: "()" } },
  wsm: {
    binding: "WSM",
    metodos: { health: "()", start: "({patientId, sourceKey, request?, force?})", status: "({patientId, runId})", result: "({patientId, runId})", listRuns: "({patientId})", consult: "({patientId, message, runId?})" },
  },
  wls: {
    binding: "WLS",
    metodos: {
      listarPacientes: "()", listarConsultas: "(slug)", lerConsulta: "(slug, consulta)", painelPaciente: "(slug)", leitura: "(slug)", gerarLeitura: "(slug, forcar?)",
      progressoLeitura: "(slug, desdeTexto?, desdePensamento?)", historicoLeitura: "(slug)", linkPainel: "(slug, consulta?)", exportar: "(slug, abas[], consultas[], 'pdf'|'tex')", health: "()",
      perguntar: "(slug, pergunta, quem?)", memoria: "(slug)", sincronizarMemoria: "(slug)",
    },
  },
  wmm: {
    binding: "WMM",
    metodos: {
      health: "()", listTools: "()", callTool: "(nome, argumentos)", listVoicesAndModels: "()", rewriteForTts: "({text, languageCode?})", generateSpeech: "({text, title?, voiceName?, languageCode?, style?})",
      generateImage: "({prompt, title?, model?})", generateVideo: "({prompt, ...})", generatePresentation: "({...})", createMermaidDiagram: "({...})", createDocument: "({...})",
      createDataTable: "({...})", generateUiSurface: "({...})", workspaceState: "({workspaceId?})", memoryRemember: "({...})", memoryRecall: "({...})", listMediaAssets: "({...})",
    },
  },
  agenda: {
    binding: "AGENDA",
    metodos: {
      listAppointments: "({from?, to?})", getAppointment: "(id)", listLeads: "()", listClientes: "(busca?)", activeMeetings: "()", meetingAccess: "(meetingId)",
      updateAppointment: "(id, campos)", createAppointment: "(campos)", checkout: "(id)", syncPayment: "(id, paymentId?)", unlock: "(id, motivo?)", lock: "(id)",
      sendEmail: "(id, email?)", createMeeting: "(id)", health: "()", icsUrl: "()",
    },
  },
  teleconsulta: { binding: "TELE", metodos: { listSessions: "()", createMeeting: "(input)", startRecording: "(meetingId)", salaHost: "(slug)", createInternalMeeting: "(input?)" } },
  clientes: {
    binding: "CLIENTES",
    metodos: {
      search: "(busca)", get: "(userId)", porSlug: "(slug)", byMeeting: "(meetingId)", salaPorSlug: "(slug)", room: "(userId)", pendencias: "(slug)", recall: "(slug, pergunta)",
      conversa: "(slug, limite?)", upsert: "(cadastro, userId?)", provisorio: "({nome, email, whatsapp?})", contato: "(userId, campos)",
    },
  },
  wsk: { binding: "WSK", metodos: { listPatients: "()", lccStatus: "()" } },
  wrp: {
    binding: "WRP",
    metodos: {
      health: "()", estado: "()", login: "()", codigo: "(codigo)", ativarCertificado: "(token)",
      pacientesMemed: "()", buscarPaciente: "(termo)", pacientePorSlug: "(slug)",
      preparar: "(slug, [{nome, posologia, quantidade, unidade?}], {observacao?}?)", emitir: "(slug, id)", receitas: "(slug)", receita: "(slug, id)", excluir: "(slug, id)",
      emitirDocumento: "({cpf, tipo, texto, dias?, cid?, divulgarCid?, dataAtendimento?})", documentoPdf: "(idMemed, cpf, dataDocumento?)",
    },
  },
};

/** Resultado binário (PDF, imagem, arquivo) vira arquivo no wai-bucket (medico/exportados/) com link. */
async function guardarBinario(env: Env, nome: string, r: unknown): Promise<unknown> {
  const bytes = r instanceof ArrayBuffer ? new Uint8Array(r) : r instanceof Uint8Array ? r : null;
  if (!bytes) return r;
  const pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  const key = `medico/exportados/${new Date().toISOString().replace(/[:.]/g, "-")}-${nome.replace(/[^A-Za-z0-9_-]+/g, "-")}.${pdf ? "pdf" : "bin"}`;
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: pdf ? "application/pdf" : "application/octet-stream" } });
  return { arquivo: key, bytes: bytes.byteLength, link: `/area/arquivo?k=${encodeURIComponent(key)}` };
}

interface WskRpc {
  listPatients(): Promise<{ id: string; label: string }[]>;
  models(): Promise<{ key: string; label: string }[]>;
  // Pasta patients/<slug>/arquivos/<tipo>/: o PatientAgent é o dono da gravação (README do wsk).
  guardarArquivo(p: { slug: string; tipo?: string; nome: string; conteudo: ReadableStream | ArrayBuffer | string; contentType?: string; origem: string; bytes?: number }): Promise<{ key: string; tipo: string; nome: string; bytes: number; contentType: string }>;
  listarArquivos(slug: string, tipo?: string): Promise<{ key: string; tipo: string; nome: string; bytes: number; enviadoEm: string; origem: string | null; contentType: string | null }[]>;
}

/** PatientAgent (wsk): Think. Métodos públicos chamados pelo Durable Object. */
interface PatientAgentStub {
  runTurn(options: { input: string; mode?: "wait" }): Promise<{ status: string; error?: string; message?: MensagemUI }>;
  getMessages(): Promise<MensagemUI[]>;
  resumo(): Promise<unknown>;
  memoria(): Promise<string>;
  conferir(): Promise<unknown>;
}
/** ClienteAgent (dr-clientes). */
interface ClienteAgentStub {
  info(): Promise<{ userId: string; slug: string; nome: string }>;
  conversas(): Promise<{ id: string; titulo: string; criada: string; atualizada: string; mensagens: number }[]>;
  mensagensDa(conversaId: string): Promise<unknown[]>;
  pendencias(): Promise<Record<string, unknown>>;
}

interface MemoryNs {
  getProfile(id: string): Promise<{ recall(q: string, o?: { responseLength?: "short" | "medium" | "long" }): Promise<{ answer?: string }>; remember(i: { content: string; sessionId?: string }): Promise<unknown> }>;
}

const MEMORIAS: { binding: string; rotulo: string }[] = [
  { binding: "PATIENT_MEMORY", rotulo: "PatientAgent (WSK)" },
  { binding: "WTM_MEMORY", rotulo: "WTM — transcrições" },
  { binding: "WSM_MEMORY", rotulo: "WSM — documentação" },
  { binding: "WLS_MEMORY", rotulo: "WLS — ASL, VDLP, GEM e Leitura do caso" },
  { binding: "CLIENTES_MEMORY", rotulo: "dr-clientes — cadastro e teleconsultas" },
];

function horarioView(h: Horario) {
  return {
    id: h.id,
    inicio: h.inicio,
    fim: h.fim,
    paciente: h.paciente,
    pasta: h.slug,
    tipo: h.tipo,
    modalidade: h.modalidade,
    situacao: h.situacao,
    sessao: h.sessao,
    pagamento: h.pagamento,
    valorReais: h.valor / 100,
    meio: h.meio,
    pagoEm: h.pagoEm,
    recibo: h.recibo,
    linkPagamento: h.linkPagamento,
    naoRealizada: h.naoRealizada,
  };
}

function jobView(j: WtmJob) {
  return {
    jobId: j.id,
    pasta: j.patient_slug,
    consulta: j.consulta,
    status: j.status,
    erro: j.error,
    audio: j.audio_key,
    transcricao: j.transcript_key,
    caracteres: j.transcript_chars,
    wsmRunId: j.wsm_run_id ?? null,
    criadoEm: j.created_at,
    concluidoEm: j.completed_at,
  };
}

const TEXTO_EXT = /\.(md|txt|json|csv|tsv|html?|xml|ya?ml|log|ics|vcf|tex|srt|vtt)$/i;
const CONVERTE_EXT = /\.(pdf|docx|xlsx|xls|odt|ods|png|jpe?g|webp)$/i;
const AUDIO_EXT = /\.(m4a|mp3|wav|aac|ogg|opus|webm|flac|mp4|mov)$/i;
const TEXTO_ATE = 400_000;

/**
 * Resultado do WSM para leitura: o texto de cada documento e a situação. Manifests antigos ainda trazem
 * conferência de termos (LCC), grounding, terminologyVerification, usage, sourceETag e warnings — nada
 * disso passa: é estado de processamento, não conteúdo dos documentos.
 */
function resultadoEnxuto(r: unknown): unknown {
  if (!r || typeof r !== "object") return r;
  const { terminologyVerification, usage, sourceETag, warnings, documents, ...resto } = r as Record<string, unknown>;
  void terminologyVerification; void usage; void sourceETag; void warnings;
  const docs = Array.isArray(documents)
    ? documents.map((d) => {
        const x = (d ?? {}) as Record<string, any>;
        return {
          tipo: x.type ?? null,
          ordem: x.ordinal ?? null,
          key: x.key ?? null,
          texto: x.text ?? null,
        };
      })
    : documents;
  return { ...resto, documents: docs };
}

// ---------- ferramentas ----------

export interface Ganchos {
  /** Imagem gerada pelo WMM (chave wmm-media/images/…), para mostrar na conversa. */
  aoGerarImagem?: (key: string) => void;
}

export const MODELO_IMAGEM = "gemini-nano-banana-2.1";

/** Gemini 4 Argon para tirar os fatos do episódio; gemini-embedding-2 para os vetores. */
function motores(env: Env): Motores {
  return {
    extrair: (instrucoes, conteudo) => responder(env, instrucoes, [{ role: "user", parts: [{ text: conteudo }] }], "low", true),
    embutir: (textos, uso) => embutir(env, textos, uso),
  };
}

/** Uma linha por ferramenta, para a lista da barra "/" na página. */
const RESUMOS: Record<string, string> = {
  pacientes: "Buscar paciente por nome, CPF, e-mail ou WhatsApp",
  cadastro: "Ver, criar ou atualizar o cadastro do paciente",
  agenda: "Horários e pagamentos de qualquer período",
  agenda_alterar: "Marcar, remarcar, confirmar ou cancelar horário",
  pagamento: "Conferir pagamento, gerar link, liberar ou bloquear sala",
  prescrever: "Emitir receita, atestado, pedido de exame ou laudo (Apotheca)",
  receitas: "Receitas já emitidas na Memed",
  briefing: "Ler, listar ou guardar o briefing do dia",
  pasta_paciente: "Sessões, transcrições e arquivos da pasta do paciente",
  arquivos_paciente: "Trazer, mover ou salvar arquivo na pasta",
  patient_agent: "Pedir uma tarefa ao PatientAgent do paciente (WSK)",
  cliente_agent: "Conversas do paciente na página dele",
  transcricao: "Transcrições (WTM): listar, ler, transcrever",
  documentacao: "Documentação da consulta (WSM)",
  ambiance: "Ambiance: salas abertas, abrir sala do paciente e gravações",
  liberar_consulta: "Liberar a consulta: paciente entra e a gravação começa (Ambiance)",
  encerrar_consulta: "Encerrar a consulta: gravação vai para a transcrição (Ambiance)",
  painel_linguistico: "Painel ASL · VDLP · GEM e Leitura do caso (WLS)",
  memoria_central: "Arquivo central de fatos do paciente",
  memoria_paciente: "Memórias do paciente em todos os workers",
  minha_memoria: "Memória do próprio agente",
  bucket: "Listar e ler arquivos do wai-bucket",
  busca_bucket: "Buscar por significado em todo o wai-bucket",
  gerar_imagem: "Gerar uma imagem",
  wmm: "Fala, vídeo, apresentação, diagrama, documento (WMM)",
  lcc: "CID, medicamentos, posologia e interações (LCC)",
  pagina_web: "Abrir uma página da internet num navegador",
  modelos: "Listar e testar os modelos da conversa",
  worker_rpc: "Função pública de outro worker",
};

export function listaDeFerramentas(env: Env): { nome: string; resumo: string }[] {
  return ferramentas(env).map((f) => ({ nome: f.nome, resumo: RESUMOS[f.nome] ?? f.descricao.split(/(?<=\.)\s/)[0]!.slice(0, 90) }));
}

export function ferramentas(env: Env, g: Ganchos = {}): Ferramenta[] {
  const clientes = () => ligacao<ClientesRpc>(env, "CLIENTES");
  const patient = async (slug: string) => (await getAgentByName(env.PatientAgent as never, slug)) as unknown as PatientAgentStub;
  const cliente = async (slug: string) => (await getAgentByName(env.ClienteAgent as never, slug)) as unknown as ClienteAgentStub;

  return [
    {
      nome: "pacientes",
      descricao:
        "Procura pacientes por nome (inteiro ou parte), CPF, e-mail ou WhatsApp no cadastro (dr-clientes) e nas pastas patients/ do wai-bucket. Sem busca: lista todas as pastas de paciente. Devolve o slug (nome da pasta) usado nas outras ferramentas.",
      parametros: {
        type: "object",
        properties: { busca: { type: "string", description: "Nome, CPF, e-mail ou WhatsApp. Vazio = todas as pastas." } },
      },
      executar: async (a) => {
        const q = String(a.busca ?? "").trim();
        try {
          if (q.length < 2) {
            const wsk = ligacao<WskRpc>(env, "WSK");
            const pastas = wsk ? await wsk.listPatients() : [];
            return caber({ total: pastas.length, pastas: pastas.map((p) => ({ slug: p.id, nome: p.label })) });
          }
          const c = clientes();
          if (!c) return { erro: "Ligação com o dr-clientes não configurada." };
          const achados = await c.search(q);
          return caber({
            achados: achados.map((x) => ({
              slug: x.slug,
              nome: x.nome,
              cadastrado: !!x.userId,
              fichaPreenchida: !!x.cpf,
              email: x.email,
              whatsapp: x.whatsapp,
            })),
          });
        } catch (e) {
          return falha("pacientes", e);
        }
      },
    },

    {
      nome: "cadastro",
      descricao:
        "Cadastro do paciente no dr-clientes. ver (padrão): ficha completa (nome, CPF, nascimento, e-mail, WhatsApp, endereço, origem, sala de teleconsulta, datas). " +
        "Cadastro único: o CPF identifica e não muda depois de gravado; o e-mail é único entre cadastros e não pode ser apagado; depois vem o nome. " +
        "criar: exige nome e e-mail; o resto entra se houver (cpf, whatsapp, nascimento AAAA-MM-DD, cep, logradouro, numero, complemento, bairro, cidade, uf, sexo) — o CPF costuma vir depois, na primeira consulta; cria também a pasta e a sala. " +
        "atualizar: muda campos de um cadastro que já existe (slug + só os campos que mudam). provisorio: cadastro mínimo (nome e e-mail, WhatsApp se houver), para marcar horário. " +
        "Se o dr-clientes recusar (e-mail de outro cadastro, CPF já gravado diferente), mostre a recusa como veio e não tente contornar. " +
        "Criar, atualizar e provisório só quando o Dr. Gustavo pedir; depois diga exatamente o que ficou gravado.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["ver", "criar", "atualizar", "provisorio"] },
          slug: { type: "string", description: "Nome da pasta do paciente (ver e atualizar)." },
          campos: {
            type: "object",
            properties: {
              nome: { type: "string" },
              cpf: { type: "string" },
              email: { type: "string" },
              whatsapp: { type: "string" },
              nascimento: { type: "string" },
              cep: { type: "string" },
              logradouro: { type: "string" },
              numero: { type: "string" },
              complemento: { type: "string" },
              bairro: { type: "string" },
              cidade: { type: "string" },
              uf: { type: "string" },
              sexo: { type: "string" },
            },
          },
        },
      },
      executar: async (a) => {
        const acao = String(a.acao ?? "ver");
        const campos = (a.campos && typeof a.campos === "object" ? a.campos : {}) as Record<string, unknown>;
        const limpos: Record<string, string> = {};
        for (const k of CAMPOS_CADASTRO) if (campos[k] != null && String(campos[k]).trim()) limpos[k] = String(campos[k]).trim();
        const c = clientes();
        const semEmail = { gravado: false, erro: "Para cadastro novo, informe nome e e-mail." };
        if (acao === "provisorio") {
          if (!c) return { erro: "Ligação com o dr-clientes não configurada." };
          if (!limpos.nome || !limpos.email) return semEmail;
          try {
            const p = await c.provisorio({ nome: limpos.nome, email: limpos.email, ...(limpos.whatsapp ? { whatsapp: limpos.whatsapp } : {}) });
            return p.ok === false || !p.userId ? { gravado: false, erro: p.error || "O dr-clientes não criou o cadastro.", resultado: p } : { gravado: true, criado: true, ...p };
          } catch (e) {
            return { gravado: false, ...falha("dr-clientes", e) };
          }
        }
        if (acao === "criar") {
          if (!c) return { erro: "Ligação com o dr-clientes não configurada." };
          try {
            if (limpos.cpf) {
              const u = await c.upsert({ ...limpos, origem: "doctor" });
              return u.ok ? { gravado: true, resultado: u } : { gravado: false, erro: u.error || "O dr-clientes não gravou o cadastro.", resultado: u };
            }
            if (!limpos.nome || !limpos.email) return semEmail;
            const p = await c.provisorio({ nome: limpos.nome, email: limpos.email, ...(limpos.whatsapp ? { whatsapp: limpos.whatsapp } : {}) });
            if (p.ok === false || !p.userId) return { gravado: false, erro: p.error || "O dr-clientes não criou o cadastro.", resultado: p };
            const resto = { ...limpos };
            delete resto.nome; delete resto.email; delete resto.whatsapp;
            if (!Object.keys(resto).length) return { gravado: true, resultado: p };
            const k = await c.contato(p.userId, resto);
            return k.ok
              ? { gravado: true, resultado: { ...p, ...k } }
              : { gravado: false, criado: p, erro: `Cadastro criado (só nome e contato), mas o resto não foi gravado: ${k.error || "erro no dr-clientes"}`, naoGravou: Object.keys(resto) };
          } catch (e) {
            return { gravado: false, ...falha("dr-clientes", e) };
          }
        }
        const v = await slugValido(env, a.slug);
        if ("erro" in v) return v;
        const r = await env.DB.prepare("SELECT * FROM clientes WHERE slug = ?").bind(v.slug).first<Record<string, unknown>>();
        if (acao === "atualizar") {
          if (!c) return { erro: "Ligação com o dr-clientes não configurada." };
          if (!r) return { erro: "Não há cadastro com este nome no dr-clientes. Use criar." };
          if (!Object.keys(limpos).length) return { erro: "Informe em campos o que muda." };
          if (!r.user_id) return { erro: "O cadastro deste paciente não tem userId no dr-clientes." };
          try {
            const k = await c.contato(String(r.user_id), limpos);
            return k.ok
              ? { gravado: true, mudou: Object.keys(limpos), resultado: k }
              : { gravado: false, naoGravou: Object.keys(limpos), erro: k.error || "O dr-clientes não gravou a mudança.", resultado: k };
          } catch (e) {
            return { gravado: false, ...falha("dr-clientes", e) };
          }
        }
        if (!r) return { cadastrado: false, aviso: "Há pasta, mas não há cadastro com este nome no dr-clientes." };
        const tele = (env.TELE_PUBLIC_BASE || "https://tele.exemplo.com").replace(/\/$/, "");
        return {
          cadastrado: true,
          ...r,
          linkSalaPaciente: r.meeting_id ? `${tele}/sala/${v.slug}` : null,
          // O médico não entra mais pela sala do tele (/host): a consulta abre no Ambiance (botão Abrir consulta da agenda).
        };
      },
    },

    {
      nome: "agenda",
      descricao:
        "Horários e pagamentos (dr-agenda, só leitura) de qualquer período, de todos os pacientes ou de um só. Filtra por pagamento (pago, pendente, isento, estornado, sem cobrança) e situação (agendada, confirmada, realizada, cancelada).",
      parametros: {
        type: "object",
        properties: {
          desde: { type: "string", description: "Data inicial AAAA-MM-DD (padrão: 120 dias atrás)." },
          ate: { type: "string", description: "Data final AAAA-MM-DD, exclusiva." },
          slug: { type: "string", description: "Só um paciente (nome da pasta)." },
          pagamento: { type: "string", description: "pago, pendente, isento, estornado ou sem cobrança." },
          situacao: { type: "string", description: "agendada, confirmada, realizada ou cancelada." },
        },
      },
      executar: async (a) => {
        try {
          const data = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? `${v}T00:00:00-03:00` : undefined);
          let userId: string | undefined;
          if (a.slug) {
            const r = await env.DB.prepare("SELECT user_id FROM clientes WHERE slug = ?").bind(String(a.slug)).first<{ user_id: string }>();
            if (!r) return { erro: `Sem cadastro com o nome ${a.slug}; horários sem cadastro ligado só aparecem na busca geral.` };
            userId = r.user_id;
          }
          const desde = data(a.desde);
          const ate = data(a.ate);
          let hs = await horarios(env, { desde: desde ? new Date(desde).toISOString() : userId ? "0000" : undefined, ate: ate ? new Date(ate).toISOString() : undefined, userId });
          if (a.pagamento) hs = hs.filter((h) => h.pagamento === String(a.pagamento));
          if (a.situacao) hs = hs.filter((h) => h.situacao === String(a.situacao));
          const soma = (x: Horario[]) => x.reduce((s, h) => s + h.valor, 0) / 100;
          return caber({
            total: hs.length,
            pagosReais: soma(hs.filter((h) => h.pagamento === "pago")),
            pendentesReais: soma(hs.filter((h) => h.pagamento === "pendente" && h.situacao !== "cancelada")),
            horarios: hs.slice(-600).map(horarioView),
            ...(hs.length > 600 ? { aviso: `Mostrando os 600 mais recentes de ${hs.length}.` } : {}),
          });
        } catch (e) {
          return falha("agenda", e);
        }
      },
    },

    {
      nome: "patient_agent",
      descricao:
        "PatientAgent do paciente (worker wsk), direto. acao=pedir: manda um pedido e espera o PatientAgent executar com as ferramentas dele e responder; o pedido e a resposta ficam na conversa dele no wsk. Agenda e pagamento: use agenda_alterar e pagamento daqui (o PatientAgent pediria confirmação). acao=resumo: sessões e notas. acao=memoria: resumo da memória dele. acao=conferir: confere a pasta agora (envia ao WTM/WSM o que falta). A confirmação que ele pedir pode ser feita na própria página do médico (painel Conversas, aba Agentes) ou no wsk.",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string", description: "Nome da pasta do paciente." },
          acao: { type: "string", enum: ["pedir", "resumo", "memoria", "conferir"] },
          pedido: { type: "string", description: "Em acao=pedir: o que o PatientAgent deve fazer ou responder, completo." },
        },
        required: ["slug", "acao"],
      },
      executar: async (a) => {
        const slug = String(a.slug ?? "").trim();
        if (!SLUG.test(slug) || !(await pastaExiste(env, slug))) return { erro: `Não há pasta patients/${slug}/ no wai-bucket: o PatientAgent só existe para pasta de paciente.` };
        try {
          const ag = await patient(slug);
          if (a.acao === "resumo") return caber(await ag.resumo());
          if (a.acao === "memoria") return { memoria: await ag.memoria() };
          if (a.acao === "conferir") return caber(await ag.conferir());
          const pedido = String(a.pedido ?? "").trim().slice(0, 20_000);
          if (!pedido) return { erro: "Informe o pedido." };
          const texto = `[Pedido do Dr. Gustavo pela página do médico (DoctorAgent)]\n${pedido}`;
          let r: { status: string; error?: string; message?: MensagemUI };
          try {
            r = await ag.runTurn({ input: texto, mode: "wait" });
          } catch (e) {
            return falha("PatientAgent", e);
          }
          let m = r.message;
          if (!m || m.role !== "assistant") {
            const todas = await ag.getMessages();
            m = [...todas].reverse().find((x) => x.role === "assistant");
          }
          const lido = lerMensagemUI(m);
          return caber({
            status: r.status,
            ...(r.error ? { erro: r.error } : {}),
            resposta: lido.texto || "(o PatientAgent não escreveu texto)",
            ferramentasUsadas: lido.ferramentas,
            ...(lido.aguardandoConfirmacao.length
              ? {
                  aguardandoConfirmacao: lido.aguardandoConfirmacao,
                  aviso: `Isso espera a confirmação do Dr. Gustavo na conversa do PatientAgent: na aba Agentes da página do médico (a mesma conversa) ou em ${(env.WSK_PUBLIC_BASE || "https://ask.exemplo.dev").replace(/\/$/, "")} (paciente ${slug}).`,
                }
              : {}),
          });
        } catch (e) {
          return falha("PatientAgent", e);
        }
      },
    },

    {
      nome: "cliente_agent",
      descricao:
        "ClienteAgent do paciente (worker dr-clientes, o lado do paciente). acao=conversas: lista as conversas do paciente na página dele. acao=mensagens: mensagens de uma conversa (conversaId). acao=memoria: pergunta à memória do cadastro e das teleconsultas. acao=pendencias: gravações de teleconsulta paradas esperando a escolha da pasta.",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string" },
          acao: { type: "string", enum: ["conversas", "mensagens", "memoria", "pendencias"] },
          conversaId: { type: "string", description: "Em acao=mensagens." },
          pergunta: { type: "string", description: "Em acao=memoria." },
        },
        required: ["slug", "acao"],
      },
      executar: async (a) => {
        const v = await slugValido(env, a.slug);
        if ("erro" in v) return v;
        try {
          if (a.acao === "memoria") {
            const c = clientes();
            if (!c) return { erro: "Ligação com o dr-clientes não configurada." };
            return { memoria: await c.recall(v.slug, String(a.pergunta ?? "Resumo do que se sabe sobre esta pessoa").slice(0, 900)) };
          }
          const ag = await cliente(v.slug);
          if (a.acao === "conversas") return caber({ paciente: await ag.info(), conversas: await ag.conversas() });
          if (a.acao === "pendencias") return caber({ pendencias: await ag.pendencias() });
          const id = String(a.conversaId ?? "");
          if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return { erro: "Informe conversaId (use acao=conversas)." };
          return caber({ mensagens: await ag.mensagensDa(id) });
        } catch (e) {
          return falha("ClienteAgent", e);
        }
      },
    },

    {
      nome: "transcricao",
      descricao:
        "WTM: lista as transcrições de um paciente, vê o status de uma, lê o texto ou manda transcrever um áudio do wai-bucket (de qualquer pasta).",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["listar", "status", "texto", "transcrever"] },
          slug: { type: "string", description: "Em listar: nome da pasta do paciente." },
          jobId: { type: "string", description: "ID da transcrição (tx-...)." },
          audioKey: { type: "string", description: "Chave R2 do áudio para transcrever." },
          refazer: { type: "boolean", description: "Transcreve de novo mesmo se já houver." },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        try {
          if (a.acao === "listar") {
            const slug = String(a.slug ?? "");
            if (!SLUG.test(slug)) return { erro: "Informe slug." };
            const http = ligacao<Fetcher>(env, "WTM_HTTP");
            if (!http) return { erro: "Ligação WTM_HTTP não configurada." };
            const res = await http.fetch(`https://wtm.internal/api/transcriptions?patient=${encodeURIComponent(slug)}&limit=200`);
            const corpo = await res.text();
            if (!res.ok) return { erro: `wtm: ${res.status} ${corpo.slice(0, 200)}` };
            const j = JSON.parse(corpo) as { transcriptions?: WtmJob[] };
            const meu = paraSlug(slug);
            return caber({ transcricoes: (j.transcriptions ?? []).filter((t) => t.patient_slug === meu).map(jobView) });
          }
          const wtm = ligacao<WtmRpc>(env, "WTM");
          if (!wtm) return { erro: "Ligação WTM não configurada." };
          if (a.acao === "transcrever") {
            const key = chaveLimpa(String(a.audioKey ?? ""));
            if (!key) return { erro: "Informe audioKey." };
            const r = await wtm.transcribe(key, { force: a.refazer === true });
            return { novo: r.created, ...jobView(r.job) };
          }
          const id = String(a.jobId ?? "");
          if (!id) return { erro: "Informe jobId." };
          const job = await wtm.get(id, a.acao === "texto");
          if (!job) return { erro: "Transcrição não encontrada." };
          if (a.acao === "status") return jobView(job);
          if (!job.transcript) return { erro: `A transcrição ainda não está pronta (status: ${job.status}).` };
          return caber({ ...jobView(job), texto: job.transcript });
        } catch (e) {
          return falha("WTM", e);
        }
      },
    },

    {
      nome: "documentacao",
      descricao:
        "WSM (documentação de cada consulta do paciente): lista as execuções, inicia uma a partir da transcrição da consulta (patients/{slug}/{consulta}/wtm/transcricao.txt), vê status, lê o resultado ou faz uma pergunta ao ScribeAgent do paciente.",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string" },
          acao: { type: "string", enum: ["listar", "iniciar", "status", "resultado", "consultar"] },
          sourceKey: { type: "string", description: "Em iniciar: transcrição da consulta, patients/{slug}/{consulta}/wtm/transcricao.txt." },
          runId: { type: "string", description: "ID da execução (wsm_...)." },
          pergunta: { type: "string" },
          refazer: { type: "boolean" },
        },
        required: ["slug", "acao"],
      },
      executar: async (a) => {
        const wsm = ligacao<WsmRpc>(env, "WSM");
        if (!wsm) return { erro: "Ligação WSM não configurada." };
        const slug = String(a.slug ?? "");
        if (!SLUG.test(slug)) return { erro: "Informe slug." };
        try {
          if (a.acao === "listar") return caber(await wsm.listRuns({ patientId: slug }));
          if (a.acao === "iniciar") {
            let key = chaveLimpa(String(a.sourceKey ?? ""));
            if (!key) return { erro: "Informe sourceKey." };
            if (!key.startsWith(`patients/${slug}/`)) {
              return { erro: "O WSM grava o resultado ao lado da fonte, na pasta da consulta. Esta fonte está fora da pasta do paciente: peça ao PatientAgent (patient_agent, acao=pedir) para trazer o arquivo com trazer_arquivo e use a chave devolvida." };
            }
            // O WSM só trabalha com a transcrição da consulta: um áudio pedido vira a transcrição, se ela já existir.
            if (AUDIO_EXT.test(key)) {
              const consulta = key.slice(`patients/${slug}/`.length).split("/")[0] ?? "";
              const transcricao = consulta ? `patients/${slug}/${consulta}/wtm/transcricao.txt` : "";
              if (transcricao && (await env.BUCKET.head(transcricao))) key = transcricao;
              else {
                return { erro: `O WSM só trabalha com a transcrição da consulta${transcricao ? ` (${transcricao})` : ""}, e ela ainda não existe. Mande o áudio ao WTM (ferramenta transcricao, acao=transcreber) e inicie a documentação depois.` };
              }
            }
            return caber(await wsm.start({ patientId: slug, sourceKey: key, ...(a.refazer ? { force: true } : {}) }));
          }
          if (a.acao === "consultar") {
            if (!a.pergunta) return { erro: "Informe pergunta." };
            return caber(await wsm.consult({ patientId: slug, message: String(a.pergunta), ...(a.runId ? { runId: String(a.runId) } : {}) }));
          }
          if (!a.runId) return { erro: "Informe runId." };
          if (a.acao === "status") return caber(await wsm.status({ patientId: slug, runId: String(a.runId) }));
          return caber(resultadoEnxuto(await wsm.result({ patientId: slug, runId: String(a.runId) })) as Parameters<typeof caber>[0]);
        } catch (e) {
          return falha("WSM", e);
        }
      },
    },

    {
      nome: "ambiance",
      descricao:
        "Ambiance (salas de vídeo com gravação, transcrição no WTM e documentos no WSM): lista as salas abertas agora, abre a sala de um paciente (libera a consulta pelo agente do Ambiance e devolve o link para o médico entrar) e lista as gravações (de um paciente ou as mais recentes). Para liberar um horário específico ou encerrar, use liberar_consulta e encerrar_consulta. Para ler a transcrição use a ferramenta transcricao; para os documentos, documentacao.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["salas_abertas", "abrir_sala", "gravacoes"] },
          slug: { type: "string", description: "Nome da pasta do paciente (obrigatório em abrir_sala; opcional em gravacoes)." },
          limite: { type: "integer", description: "Em gravacoes: quantidade máxima (1 a 60, padrão 20)." },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        const amb = ligacao<AmbianceRpc>(env, "AMBIANCE");
        if (!amb) return { erro: "Ligação AMBIANCE não configurada." };
        try {
          if (a.acao === "salas_abertas") {
            return caber({ salas: await amb.salasAbertas() });
          }
          if (a.acao === "abrir_sala") {
            const slug = String(a.slug ?? "").trim();
            if (!SLUG.test(slug)) return { erro: "Informe slug." };
            const r = await env.DB.prepare("SELECT user_id FROM clientes WHERE slug = ?").bind(slug).first<{ user_id: string | null }>();
            const userId = r?.user_id ? String(r.user_id).trim() : "";
            if (!userId) return { erro: "Paciente sem cadastro com esse slug." };
            const aberta = await amb.abrirSala({ userId });
            return {
              consultaId: aberta.consultaId,
              link: aberta.link,
              aviso: "A sala fica aberta; o médico entra pelo link e o paciente entra pelo DR Clientes depois disso.",
            };
          }
          if (a.acao === "gravacoes") {
            let slug: string | undefined;
            if (a.slug != null && String(a.slug).trim() !== "") {
              slug = String(a.slug).trim();
              if (!SLUG.test(slug)) return { erro: "Informe slug." };
            }
            const n = Number(a.limite);
            const limite = Number.isFinite(n) && a.limite != null ? Math.min(Math.max(Math.trunc(n), 1), 60) : 20;
            return caber({ gravacoes: await amb.gravacoes({ ...(slug ? { slug } : {}), limite }) });
          }
          return { erro: "Ação desconhecida." };
        } catch (e) {
          return falha("Ambiance", e);
        }
      },
    },

    {
      nome: "liberar_consulta",
      descricao:
        "Pede ao agente do Ambiance (A2A) para liberar a consulta: o paciente já pode entrar na sala, e a gravação começa sozinha quando a primeira pessoa entra. Passe consultaId (id do horário, dos DADOS ou da ferramenta agenda) e/ou slug do paciente. Só slug: usa o horário de hoje dele que ainda não terminou, ou cria uma consulta sem horário. Horário sem paciente: com slug liga o horário a ele; sem slug, abre numa sala avulsa. Pode repetir sem problema. Diga o que o agente respondeu e o link para o médico entrar.",
      parametros: {
        type: "object",
        properties: {
          consultaId: { type: "string", description: "ID do horário na agenda." },
          slug: { type: "string", description: "Pasta do paciente." },
        },
      },
      executar: async (a) => {
        const amb = ligacao<AmbianceAgenteRpc>(env, "AMBIANCE");
        if (!amb) return { erro: "Ligação AMBIANCE não configurada." };
        const consultaId = a.consultaId == null ? "" : String(a.consultaId).trim();
        const slug = a.slug == null ? "" : String(a.slug).trim();
        if (consultaId && !ID_CONSULTA.test(consultaId)) return { erro: "consultaId inválido." };
        if (slug && !SLUG.test(slug)) return { erro: "slug inválido." };
        if (!consultaId && !slug) return { erro: "Informe consultaId ou slug." };
        try {
          const r = await pedirAoAmbiance(amb, { acao: "liberar", ...(consultaId ? { consultaId } : {}), ...(slug ? { pacienteId: slug } : {}) });
          return r.ok ? { ...r } : { erro: r.texto, via: r.via };
        } catch (e) {
          return falha("Ambiance", e);
        }
      },
    },

    {
      nome: "encerrar_consulta",
      descricao:
        "Pede ao agente do Ambiance (A2A) para encerrar a consulta: para a gravação, tira todos da sala, fecha na agenda e manda o áudio para a transcrição (WTM); os documentos vêm depois. Não se desfaz: só chame depois do sim do Dr. Gustavo para aquele paciente. Se der erro, a consulta continua aberta e gravando; pode pedir de novo. Recebe consultaId.",
      parametros: {
        type: "object",
        properties: { consultaId: { type: "string", description: "ID do horário na agenda." } },
        required: ["consultaId"],
      },
      executar: async (a) => {
        const amb = ligacao<AmbianceAgenteRpc>(env, "AMBIANCE");
        if (!amb) return { erro: "Ligação AMBIANCE não configurada." };
        const consultaId = String(a.consultaId ?? "").trim();
        if (!ID_CONSULTA.test(consultaId)) return { erro: "Informe consultaId." };
        try {
          const r = await pedirAoAmbiance(amb, { acao: "encerrar", consultaId });
          return r.ok ? { ...r } : { erro: r.texto, via: r.via };
        } catch (e) {
          return falha("Ambiance", e);
        }
      },
    },

    {
      nome: "painel_linguistico",
      descricao:
        "WLS (painel ASL · VDLP · GEM do paciente): perguntar ao agente de linguagem do paciente (acao perguntar, com pergunta: responde com a memória das análises e, quando preciso, com os arquivos e a Leitura do caso), consultas que têm os três arquivos, linhas do painel, os JSON de uma consulta, a Leitura do caso (ler ou gerar), o link do painel, e a memória do WLS (memoria: arquivos já gravados; atualizar_memoria: grava o que for novo).",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string" },
          acao: { type: "string", enum: ["perguntar", "consultas", "painel", "consulta", "leitura", "gerar_leitura", "link", "memoria", "atualizar_memoria"] },
          pergunta: { type: "string", description: "Em perguntar: a pergunta sobre as análises de linguagem do paciente" },
          consulta: { type: "string", description: "Pasta da consulta, ex.: 2026-05-04" },
          refazer: { type: "boolean" },
        },
        required: ["slug", "acao"],
      },
      executar: async (a) => {
        const wls = ligacao<WlsRpc>(env, "WLS");
        if (!wls) return { erro: "Ligação WLS não configurada." };
        const slug = String(a.slug ?? "");
        if (!SLUG.test(slug)) return { erro: "Informe slug." };
        try {
          if (a.acao === "perguntar") {
            const pergunta = String(a.pergunta ?? "").trim();
            if (!pergunta) return { erro: "Informe pergunta." };
            return caber(await wls.perguntar(slug, pergunta.slice(0, 4000), "DoctorAgent"));
          }
          if (a.acao === "memoria") return caber(await wls.memoria(slug));
          if (a.acao === "atualizar_memoria") return { memoria: await wls.sincronizarMemoria(slug) };
          if (a.acao === "consultas") return caber(await wls.listarConsultas(slug));
          if (a.acao === "painel") return caber(await wls.painelPaciente(slug));
          if (a.acao === "link") return { link: await wls.linkPainel(slug, a.consulta ? String(a.consulta) : undefined) };
          if (a.acao === "consulta") {
            if (!a.consulta) return { erro: "Informe consulta." };
            return caber(await wls.lerConsulta(slug, String(a.consulta)));
          }
          const e = a.acao === "gerar_leitura" ? await wls.gerarLeitura(slug, a.refazer === true) : await wls.leitura(slug);
          const r = (x: WlsRegistro | null) => (x ? { id: x.id, status: x.status, criada: x.criada_em, concluida: x.concluida_em, modelo: x.modelo, erro: x.erro } : null);
          return caber({ atual: r(e.atual), pronta: r(e.pronta), leitura: e.pronta?.leitura ?? null });
        } catch (e) {
          return falha("WLS", e);
        }
      },
    },

    {
      nome: "memoria_central",
      descricao:
        "Memória central do paciente: o arquivo patients/{slug}/.agents/grafo.json, um grafo de conhecimento com tempo (pessoas, lugares, temas; fatos com desde/até e de onde vieram). " +
        "acao=consultar busca por significado, palavras e vizinhos no grafo e devolve o que vale hoje e o que mudou. acao=ver mostra tudo o que vale hoje, por categoria. " +
        "acao=registrar lê um texto (ou um arquivo de texto da pasta do paciente, em `arquivo`) e guarda o que é duradouro, encerrando o que deixou de valer. " +
        "acao=reindexar refaz o índice de busca a partir do arquivo. Use consultar antes de responder sobre a história de um paciente e registrar depois de consulta, transcrição ou fato novo.",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string" },
          acao: { type: "string", enum: ["consultar", "ver", "registrar", "reindexar"] },
          pergunta: { type: "string", description: "Em consultar: o que quer saber." },
          texto: { type: "string", description: "Em registrar: o texto com os fatos (nota, resumo, trecho)." },
          arquivo: { type: "string", description: "Em registrar: caminho de um arquivo de texto na pasta do paciente (ex.: 2026-11-05/wtm/transcricao.txt)." },
          origem: { type: "string", enum: ["medico", "consulta", "documento"], description: "Em registrar: de onde vem (padrão: medico; transcrição = consulta)." },
          data: { type: "string", description: "Em registrar: data do que aconteceu (AAAA-MM-DD). Padrão: hoje." },
        },
        required: ["slug", "acao"],
      },
      executar: async (a) => {
        const slug = String(a.slug ?? "");
        if (!SLUG.test(slug)) return { erro: "slug inválido" };
        try {
          const acao = String(a.acao ?? "consultar");
          if (acao === "ver") {
            const { grafo } = await lerGrafo(env, slug);
            return { arquivo: chaveDoGrafo(slug), atualizado: grafo.atualizado, nos: grafo.nos.length, fatos: grafo.fatos.length, episodios: grafo.episodios.length, categorias: porCategoria(grafo) };
          }
          if (acao === "reindexar") return { vetores: await reindexar(env, motores(env), slug) };
          if (acao === "registrar") {
            let texto = String(a.texto ?? "");
            const arq = a.arquivo ? relativoSeguro(String(a.arquivo)) : null;
            if (a.arquivo && !arq) return { erro: "arquivo inválido: use o caminho relativo de um arquivo de texto da pasta do paciente" };
            if (arq) {
              const lido = await new Pasta(env.BUCKET, slug).ler(arq);
              if (lido === null) return { erro: `arquivo não encontrado: ${arq}` };
              texto = `${texto}\n\n${lido}`.trim();
            }
            if (!texto.trim()) return { erro: "Informe texto ou arquivo." };
            const origem = (["medico", "consulta", "documento"].includes(String(a.origem)) ? String(a.origem) : arq ? "consulta" : "medico") as Origem;
            const data = /^\d{4}-\d{2}-\d{2}/.test(String(a.data ?? "")) ? `${String(a.data).slice(0, 10)}T12:00:00.000Z` : new Date().toISOString();
            return { arquivo: chaveDoGrafo(slug), ...(await atualizar(env, motores(env), slug, { origem, ref: arq ?? "conversa com o DoctorAgent", data, texto })) };
          }
          const achado = await consultar(env, motores(env), slug, String(a.pergunta ?? ""));
          return { memoria_central: emTexto(achado), achados: achado.por };
        } catch (e) {
          return falha("memoria_central", e);
        }
      },
    },
    {
      nome: "memoria_paciente",
      descricao:
        "Memória do paciente. acao=consultar pergunta ao mesmo tempo à memória dele no PatientAgent (WSK), WTM, WSM, WLS e dr-clientes, e lê o MEMORY.md da pasta. acao=registrar grava uma nota durável (hipótese, medicação e dose, evento, plano, combinação) na memória do PatientAgent e no MEMORY.md, como o wsk faz. Registre só fato novo e relevante.",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string" },
          acao: { type: "string", enum: ["consultar", "registrar"] },
          pergunta: { type: "string", description: "Em consultar: tema ou pergunta curta." },
          nota: { type: "string", description: "Em registrar: nota curta e objetiva." },
          sessao: { type: "string", description: "Em registrar: consulta a que a nota se refere (opcional)." },
        },
        required: ["slug"],
      },
      executar: async (a) => {
        const slug = String(a.slug ?? "");
        if (!SLUG.test(slug)) return { erro: "Informe slug." };
        if (a.acao === "registrar") {
          const nota = String(a.nota ?? "").trim().slice(0, 1000);
          if (nota.length < 5) return { erro: "Informe a nota." };
          const p = new Pasta(env.BUCKET, slug);
          if (!(await p.existe())) return { erro: `Não há pasta patients/${slug}/.` };
          try {
            await p.registrar(nota, hojeSP());
            await (await (env.PATIENT_MEMORY as unknown as MemoryNs).getProfile(slug)).remember({ content: nota, ...(a.sessao ? { sessionId: String(a.sessao).slice(0, 64) } : {}) });
            return { registrado: true };
          } catch (e) {
            return falha("memória do paciente", e);
          }
        }
        const pergunta = String(a.pergunta ?? "").slice(0, 900) || "Resumo do que se sabe sobre esta pessoa";
        const respostas = await Promise.allSettled(
          MEMORIAS.map(async (m) => {
            const ns = ligacao<MemoryNs>(env, m.binding);
            if (!ns) return null;
            const { answer } = await (await ns.getProfile(slug)).recall(pergunta, { responseLength: "long" });
            return answer?.trim() ? { de: m.rotulo, memoria: answer.trim() } : null;
          }),
        );
        const registro = await env.BUCKET.get(`patients/${slug}/.agents/MEMORY.md`).then((o) => o?.text() ?? "").catch(() => "");
        return caber({
          memorias: respostas.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : [])),
          registroMEMORY: registro || "Sem registro.",
        });
      },
    },

    {
      nome: "bucket",
      descricao:
        "wai-bucket: acao=listar mostra arquivos e subpastas de um prefixo (ex.: patients/laura-mendes-cardoso/); acao=ler lê um arquivo (texto direto; PDF, Word, planilha e imagem convertidos para texto; áudio: use transcricao); acao=info mostra tamanho, tipo e data. Devolve também o link para abrir o arquivo nesta página.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["listar", "ler", "info"] },
          prefixo: { type: "string", description: "Em listar." },
          chave: { type: "string", description: "Em ler/info: chave do arquivo." },
          cursor: { type: "string", description: "Em listar: continuação." },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        try {
          if (a.acao === "listar") {
            const prefixo = String(a.prefixo ?? "").replace(/^\/+/, "");
            const r = await env.BUCKET.list({ prefix: prefixo, delimiter: "/", limit: 1000, ...(a.cursor ? { cursor: String(a.cursor) } : {}) });
            return caber({
              prefixo,
              subpastas: r.delimitedPrefixes,
              arquivos: r.objects.map((o) => ({ chave: o.key, bytes: o.size, enviadoEm: o.uploaded.toISOString() })),
              ...(r.truncated ? { cursor: r.cursor } : {}),
            });
          }
          const key = chaveLimpa(String(a.chave ?? ""));
          if (!key) return { erro: "Informe a chave do arquivo." };
          const link = `/area/arquivo?k=${encodeURIComponent(key)}`;
          if (a.acao === "info") {
            const h = await env.BUCKET.head(key);
            if (!h) return { erro: "Arquivo não encontrado." };
            return { chave: key, bytes: h.size, tipo: h.httpMetadata?.contentType ?? null, enviadoEm: h.uploaded.toISOString(), metadados: h.customMetadata ?? {}, link };
          }
          if (AUDIO_EXT.test(key)) return { erro: "Áudio não é lido aqui: use a ferramenta transcricao (listar ou transcrever).", chave: key, link };
          const obj = await env.BUCKET.get(key);
          if (!obj) return { erro: "Arquivo não encontrado." };
          const tipo = obj.httpMetadata?.contentType ?? "";
          if (TEXTO_EXT.test(key) || /^text\/|json|xml|yaml/.test(tipo)) {
            const t = await obj.text();
            return caber({ chave: key, link, texto: t.length > TEXTO_ATE ? `${t.slice(0, TEXTO_ATE)}\n[… cortado de ${t.length} caracteres]` : t });
          }
          if (CONVERTE_EXT.test(key) || /pdf|image\/|officedocument|opendocument|spreadsheet/.test(tipo)) {
            if (obj.size > 20 * 1024 * 1024) return { erro: "Arquivo grande demais para converter (limite de 20 MB).", link };
            const nome = key.split("/").pop() ?? "arquivo";
            const out = await env.AI.toMarkdown({ name: nome, blob: new Blob([await obj.arrayBuffer()], { type: tipo || "application/octet-stream" }) });
            if (out.format === "error") return { erro: `Não consegui converter: ${out.error}`.slice(0, 300), link };
            return caber({ chave: key, link, texto: out.data.length > TEXTO_ATE ? `${out.data.slice(0, TEXTO_ATE)}\n[… cortado]` : out.data, convertido: true });
          }
          return { erro: `Tipo que não leio aqui (${tipo || "desconhecido"}).`, chave: key, bytes: obj.size, link };
        } catch (e) {
          return falha("wai-bucket", e);
        }
      },
    },

    {
      nome: "gerar_imagem",
      descricao: "Gera uma imagem pelo WMM a partir de uma descrição e mostra aqui na conversa.",
      parametros: {
        type: "object",
        properties: { descricao: { type: "string" }, titulo: { type: "string" } },
        required: ["descricao"],
      },
      executar: async (a) => {
        const prompt = String(a.descricao ?? "").slice(0, 8000);
        if (!prompt.trim()) return { erro: "Descrição vazia." };
        const titulo = String(a.titulo ?? prompt).slice(0, 80);
        const wmm = env.WMM as unknown as WmmRpc;
        let r: unknown;
        try {
          r = await wmm.generateImage({ prompt, title: titulo, workspaceId: "dr-doctor", model: MODELO_IMAGEM });
        } catch (e) {
          console.error("gerar_imagem", MODELO_IMAGEM, String(e));
          r = await wmm.generateImage({ prompt, title: titulo, workspaceId: "dr-doctor" });
        }
        const key = JSON.stringify(r).match(/wmm-media\/images\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)/)?.[0];
        if (!key) return { erro: "A imagem não foi gerada.", detalhe: caber(r, 2000) };
        g.aoGerarImagem?.(key);
        return { gerada: true, chave: key, aviso: "A imagem já aparece na conversa, abaixo da resposta. Não repita o link." };
      },
    },

    {
      nome: "wmm",
      descricao:
        "WMM (mídia): acao=listar devolve as ferramentas do WMM com os argumentos de cada uma (fala, imagem, vídeo, apresentação, diagrama Mermaid, documento, tabela, interface, memória do WMM). acao=usar chama uma delas pelo nome, com os argumentos em JSON.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["listar", "usar"] },
          nome: { type: "string", description: "Nome da ferramenta do WMM (de acao=listar)." },
          argumentos_json: { type: "string", description: "Argumentos em JSON, ex.: {\"prompt\":\"...\"}." },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        const wmm = env.WMM as unknown as WmmRpc;
        try {
          if (a.acao === "listar") return caber(await wmm.listTools());
          const nome = String(a.nome ?? "").trim();
          if (!nome) return { erro: "Informe nome." };
          let args: Record<string, unknown> = {};
          if (a.argumentos_json) {
            try {
              args = JSON.parse(String(a.argumentos_json)) as Record<string, unknown>;
            } catch {
              return { erro: "argumentos_json não é JSON válido." };
            }
          }
          if (!("workspaceId" in args)) args.workspaceId = "dr-doctor";
          const r = await wmm.callTool(nome, args);
          const img = JSON.stringify(r).match(/wmm-media\/images\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)/)?.[0];
          if (img) g.aoGerarImagem?.(img);
          const arquivos = [...new Set(JSON.stringify(r).match(/wmm-media\/[A-Za-z0-9._/-]+\.[a-z0-9]{2,5}/g) ?? [])];
          return caber({ resultado: r, ...(arquivos.length ? { links: arquivos.map((k) => `/area/arquivo?k=${encodeURIComponent(k)}`) } : {}) });
        } catch (e) {
          return falha("WMM", e);
        }
      },
    },

    {
      nome: "minha_memoria",
      descricao:
        "Memória própria do DoctorAgent (Agent Memory dr-doctor). acao=lembrar guarda uma nota durável (decisão, preferência ou combinado do Dr. Gustavo). acao=consultar pergunta o que já foi guardado.",
      parametros: {
        type: "object",
        properties: { acao: { type: "string", enum: ["lembrar", "consultar"] }, texto: { type: "string" } },
        required: ["acao", "texto"],
      },
      executar: async (a) => {
        const texto = String(a.texto ?? "").trim().slice(0, 2000);
        if (!texto) return { erro: "Informe texto." };
        try {
          const p = await (env.MEMORY as unknown as MemoryNs).getProfile("dr-gustavo");
          if (a.acao === "lembrar") {
            await p.remember({ content: texto, sessionId: `doctor-${hojeSP()}` });
            return { guardado: true };
          }
          const r = await p.recall(texto, { responseLength: "medium" });
          return { memoria: r.answer?.trim() || "Nada encontrado." };
        } catch (e) {
          return falha("Agent Memory", e);
        }
      },
    },

    // ---------- o que o wsk faz, agora direto daqui ----------

    {
      nome: "agenda_alterar",
      descricao:
        "Altera a agenda (dr-agenda) na hora, sem pedir confirmação a ninguém: cria horário para um paciente, remarca, confirma, cancela ou marca como realizado. O id do horário vem dos DADOS ou da ferramenta agenda. Datas em horário de São Paulo, AAAA-MM-DDTHH:MM. Diga o que fez e mostre o resultado.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["criar", "remarcar", "confirmar", "cancelar", "realizada"] },
          id: { type: "string", description: "ID do horário (remarcar, confirmar, cancelar, realizada)." },
          slug: { type: "string", description: "Em criar: pasta do paciente (o cadastro dá nome e ligação)." },
          nome: { type: "string", description: "Em criar, para quem não tem cadastro: nome da pessoa." },
          inicio: { type: "string", description: "AAAA-MM-DDTHH:MM (criar, remarcar)." },
          duracaoMin: { type: "integer", description: "Duração em minutos (terapia: 50)." },
          tipo: { type: "string", enum: ["initial", "return", "therapy"], description: "initial = primeira consulta, return = retorno, therapy = terapia." },
          modalidade: { type: "string", enum: ["online", "presencial"] },
          cobrar: { type: "boolean", description: "Exigir pagamento antes da consulta." },
          enviarConvite: { type: "boolean", description: "Enviar e-mail de convite ao paciente (padrão: não)." },
          observacoes: { type: "string" },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        const ag = ligacao<AgendaRpc>(env, "AGENDA");
        if (!ag) return { erro: "Ligação com o dr-agenda não configurada." };
        try {
          if (a.acao === "criar") {
            if (!a.inicio) return { erro: "Informe o início." };
            let nome = String(a.nome ?? "").trim();
            let userId: string | null = null;
            if (a.slug) {
              const c = await env.DB.prepare("SELECT user_id, nome FROM clientes WHERE slug = ?").bind(String(a.slug)).first<{ user_id: string; nome: string }>();
              if (!c) return { erro: `Sem cadastro com o nome ${a.slug}. Informe nome para criar sem cadastro.` };
              nome = c.nome;
              userId = c.user_id;
            }
            if (!nome) return { erro: "Informe slug ou nome." };
            return caber({
              criado: await ag.createAppointment({
                title: nome,
                person_name: nome,
                ...(userId ? { user_id: userId } : {}),
                starts_at: String(a.inicio),
                ...(a.duracaoMin ? { duration_min: Number(a.duracaoMin) } : {}),
                ...(a.tipo ? { visit_kind: String(a.tipo) } : {}),
                ...(a.modalidade ? { modality: String(a.modalidade) } : {}),
                ...(a.modalidade !== "presencial" ? { create_meeting: true } : {}),
                ...(a.cobrar === undefined ? {} : { require_payment: a.cobrar === true }),
                send_email: a.enviarConvite === true,
                ...(a.observacoes ? { notes: String(a.observacoes) } : {}),
              }),
            });
          }
          const id = String(a.id ?? "").trim();
          if (!id) return { erro: "Informe o id do horário." };
          if (a.acao === "remarcar") {
            if (!a.inicio) return { erro: "Informe o novo início." };
            return caber({ atualizado: await ag.updateAppointment(id, { starts_at: String(a.inicio), ...(a.duracaoMin ? { duration_min: Number(a.duracaoMin) } : {}) }) });
          }
          const status = a.acao === "confirmar" ? "confirmed" : a.acao === "realizada" ? "done" : "cancelled";
          return caber({ atualizado: await ag.updateAppointment(id, { status, ...(a.observacoes ? { notes: String(a.observacoes) } : {}) }) });
        } catch (e) {
          return falha("Agenda", e);
        }
      },
    },

    {
      nome: "pagamento",
      descricao:
        "Pagamento e sala de um horário (dr-agenda), na hora: conferir no provedor se o pagamento entrou, gerar o link de pagamento, liberar a sala sem cobrança, bloquear a sala de novo ou enviar o convite por e-mail.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["conferir", "gerar_link", "liberar_sala", "bloquear_sala", "enviar_convite"] },
          id: { type: "string", description: "ID do horário." },
          motivo: { type: "string", description: "Em liberar_sala: motivo da liberação sem cobrança." },
          email: { type: "string", description: "Em enviar_convite: outro e-mail (opcional)." },
        },
        required: ["acao", "id"],
      },
      executar: async (a) => {
        const ag = ligacao<AgendaRpc>(env, "AGENDA");
        if (!ag) return { erro: "Ligação com o dr-agenda não configurada." };
        const id = String(a.id ?? "").trim();
        if (!id) return { erro: "Informe o id do horário." };
        try {
          if (a.acao === "conferir") return caber({ resultado: await ag.syncPayment(id) });
          if (a.acao === "gerar_link") return caber({ resultado: await ag.checkout(id) });
          if (a.acao === "liberar_sala") return caber({ resultado: await ag.unlock(id, a.motivo ? String(a.motivo) : undefined) });
          if (a.acao === "bloquear_sala") return caber({ resultado: await ag.lock(id) });
          return caber({ resultado: await ag.sendEmail(id, a.email ? String(a.email) : undefined) });
        } catch (e) {
          return falha("Pagamento", e);
        }
      },
    },

    {
      nome: "pasta_paciente",
      descricao:
        "Pasta do paciente no wai-bucket (patients/{slug}/), como o PatientAgent lê: acao=sessoes lista as consultas com o transcript escolhido e os arquivos de cada uma; acao=ler_sessao lê o transcript de uma consulta; acao=arquivos lista todos os arquivos; acao=ler lê um arquivo de texto pelo caminho relativo; acao=buscar procura um termo (sem acento e sem caixa) no MEMORY.md, documentos e transcripts; acao=registro lê o MEMORY.md.",
      parametros: {
        type: "object",
        properties: {
          slug: { type: "string" },
          acao: { type: "string", enum: ["sessoes", "ler_sessao", "arquivos", "ler", "buscar", "registro"] },
          sessao: { type: "string", description: "Em ler_sessao: pasta da consulta, ex.: 2026-05-04." },
          caminho: { type: "string", description: "Em ler: caminho relativo à pasta." },
          termo: { type: "string", description: "Em buscar." },
        },
        required: ["slug", "acao"],
      },
      executar: async (a) => {
        const slug = String(a.slug ?? "");
        if (!SLUG.test(slug)) return { erro: "Informe slug." };
        const p = new Pasta(env.BUCKET, slug);
        try {
          if (!(await p.existe())) return { erro: `Não há pasta patients/${slug}/.` };
          if (a.acao === "sessoes") return caber({ sessoes: await p.sessoes() });
          if (a.acao === "arquivos") return caber({ arquivos: (await p.chaves()).map((k) => ({ caminho: k.key.slice(p.base.length), bytes: k.size, enviadoEm: k.uploaded })) });
          if (a.acao === "registro") return { registro: (await p.memoria()) || "Sem MEMORY.md." };
          if (a.acao === "buscar") {
            const t = String(a.termo ?? "");
            if (t.trim().length < 2) return { erro: "Informe o termo." };
            return caber({ achados: await p.buscar(t) });
          }
          if (a.acao === "ler") {
            const t = await p.ler(String(a.caminho ?? ""));
            return t === null ? { erro: "Arquivo não encontrado (para PDF, Word, imagem use bucket acao=ler com a chave completa)." } : caber({ caminho: a.caminho, texto: cortar(t) });
          }
          const s = (await p.sessoes()).find((x) => x.sessao === String(a.sessao ?? ""));
          if (!s?.transcript) return { erro: `Consulta ${a.sessao} sem transcript.` };
          return caber({ arquivo: s.transcript, texto: cortar((await p.ler(s.transcript)) ?? "") });
        } catch (e) {
          return falha("pasta do paciente", e);
        }
      },
    },

    {
      nome: "arquivos_paciente",
      descricao:
        "Arquivos do paciente. Os documentos ficam em patients/{slug}/arquivos/<tipo>/ (tipo: receitas, exames, atestados — atestado, encaminhamento, laudo, relatório —, recibos, outros, enviados — o que o paciente manda), gravados pelo PatientAgent (wsk); as pastas de consulta (AAAA-MM-DD_n/) ficam como estão. acao=receber devolve um link de envio (PUT, 30 min) para mandar um arquivo de fora do bucket (PDF etc.) para arquivos/<tipo>/; acao=listar mostra arquivos/ (tipo opcional); acao=trazer copia um arquivo de outro lugar do bucket (áudio vai para a pasta da consulta do dia ou a indicada; o resto para arquivos/<tipo>/, tipo pelo nome se não vier); acao=mover move ou renomeia dentro da pasta do paciente; acao=lixeira manda para .trash/ (dá para recuperar; nada é apagado de vez); acao=salvar_documento grava um documento escrito em Markdown, em md ou pdf, em arquivos/<tipo>/ (padrão outros).",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["receber", "listar", "trazer", "mover", "lixeira", "salvar_documento"] },
          slug: { type: "string" },
          tipo: { type: "string", enum: ["receitas", "exames", "atestados", "recibos", "outros", "enviados"], description: "Pasta arquivos/<tipo>/ (receber, listar, trazer, salvar_documento)." },
          origem: { type: "string", description: "Em trazer: chave completa no bucket (ex.: medico/uploads/...)." },
          consulta: { type: "string", description: "Em trazer: pasta da consulta de destino (AAAA-MM-DD), só para arquivos da consulta." },
          nome: { type: "string", description: "Em receber e trazer: nome do arquivo no destino; em salvar_documento: nome do documento." },
          de: { type: "string", description: "Em mover/lixeira: caminho relativo à pasta do paciente." },
          para: { type: "string", description: "Em mover: novo caminho relativo." },
          conteudo_markdown: { type: "string", description: "Em salvar_documento." },
          formato: { type: "string", enum: ["md", "pdf"], description: "Em salvar_documento (padrão md)." },
        },
        required: ["acao", "slug"],
      },
      executar: async (a) => {
        const slug = String(a.slug ?? "");
        if (!SLUG.test(slug)) return { erro: "Informe slug." };
        const p = new Pasta(env.BUCKET, slug);
        const b = env.BUCKET;
        const wsk = ligacao<WskRpc>(env, "WSK");
        try {
          if (a.tipo !== undefined && a.tipo !== "" && !ehTipoArquivo(a.tipo)) return { erro: `Tipo inválido: use ${TIPOS_ARQUIVO.join(", ")}.` };
          if (a.acao === "receber") {
            const nome = String(a.nome ?? "").replace(/[\\/\u0000-\u001f\u007f]+/g, " ").trim().slice(-150);
            if (!nome || !/\.[A-Za-z0-9]{1,8}$/.test(nome)) return { erro: "Informe nome com extensão (ex.: Recibo-123.pdf)." };
            const tipo = ehTipoArquivo(a.tipo) ? a.tipo : tipoPeloNome(nome);
            if (!(await p.existe())) return { erro: "Pasta do paciente não encontrada.", slug };
            const exp = Date.now() + VALIDADE_MS;
            const token = await assinarEnvio(env.ENVIO_ARQUIVOS_KEY, { slug, tipo, nome, exp });
            return { url: `https://doctor.exemplo.com/envio/${token}`, metodo: "PUT", tipo, nome, validoAte: new Date(exp).toISOString(), destino: `patients/${slug}/arquivos/${tipo}/`, como: "PUT com o arquivo no corpo e Content-Type; um link por arquivo." };
          }
          if (a.acao === "listar") {
            if (!wsk) return { erro: "PatientAgent (WSK) indisponível." };
            const itens = await wsk.listarArquivos(slug, ehTipoArquivo(a.tipo) ? a.tipo : undefined);
            return caber({ total: itens.length, itens: itens.map((i) => ({ ...i, link: `/area/arquivo?k=${encodeURIComponent(i.key)}` })) });
          }
          if (a.acao === "trazer") {
            const de = chaveLimpa(String(a.origem ?? ""));
            if (!de) return { erro: "Informe a chave de origem." };
            const src = await b.get(de);
            if (!src) return { erro: "Arquivo de origem não encontrado.", origem: de };
            const arquivo = (String(a.nome ?? "").trim() || de.split("/").pop() || "arquivo").replace(/[\\/\u0000-\u001f\u007f]+/g, " ").trim().slice(-150);
            const audio = AUDIO_EXT.test(arquivo);
            if (!audio && !a.consulta) {
              // Documento: arquivos/<tipo>/, gravado pelo PatientAgent.
              if (!wsk) return { erro: "PatientAgent (WSK) indisponível." };
              const g = await wsk.guardarArquivo({
                slug,
                tipo: ehTipoArquivo(a.tipo) ? a.tipo : tipoPeloNome(arquivo),
                nome: arquivo,
                conteudo: await src.arrayBuffer(),
                contentType: src.httpMetadata?.contentType,
                origem: "doctoragent",
              });
              return { copiado: true, chave: g.key, tipo: g.tipo, bytes: g.bytes, origem: de, link: `/area/arquivo?k=${encodeURIComponent(g.key)}` };
            }
            const pasta = a.consulta ? String(a.consulta) : await p.consultaDoDia(hojeSP());
            if (!/^\d{4}-\d{2}-\d{2}(_\d{1,2})?$/.test(pasta)) return { erro: "Consulta inválida: use AAAA-MM-DD." };
            const para = `${p.base}${pasta}/${arquivo}`;
            if (await b.head(para)) return { erro: "Já existe um arquivo com esse nome no destino; informe outro nome.", chave: para };
            await b.put(para, src.body, { httpMetadata: src.httpMetadata, customMetadata: { ...(src.customMetadata ?? {}), origem: de.slice(0, 900), trazidoPor: "dr-doctor" } });
            return { copiado: true, chave: para, bytes: src.size, origem: de, link: `/area/arquivo?k=${encodeURIComponent(para)}` };
          }
          if (a.acao === "mover") {
            const de = relativoSeguro(String(a.de ?? ""));
            const para = relativoSeguro(String(a.para ?? ""));
            if (!de || !para || de === para) return { erro: "Informe de e para (caminhos relativos diferentes)." };
            if (de === MEMORY_FILE || para === MEMORY_FILE) return { erro: "O MEMORY.md não é movido por aqui." };
            if (await b.head(p.base + para)) return { erro: "Já existe um arquivo no destino.", destino: para };
            const src = await b.get(p.base + de);
            if (!src) return { erro: "Arquivo não encontrado.", origem: de };
            await b.put(p.base + para, src.body, { httpMetadata: src.httpMetadata, customMetadata: src.customMetadata });
            if (!(await b.head(p.base + para))) return { erro: "A cópia não foi confirmada; a origem ficou onde estava." };
            await b.delete(p.base + de);
            return { movido: true, de, para };
          }
          if (a.acao === "lixeira") {
            const rel = relativoSeguro(String(a.de ?? ""));
            if (!rel) return { erro: "Informe de (caminho relativo)." };
            if (rel === MEMORY_FILE) return { erro: "O MEMORY.md não vai para a lixeira por aqui." };
            const key = p.base + rel;
            const src = await b.get(key);
            if (!src) return { erro: "Arquivo não encontrado.", caminho: rel };
            const lixo = `.trash/${new Date().toISOString().replace(/[:.]/g, "-")}/${key}`;
            await b.put(lixo, src.body, { httpMetadata: src.httpMetadata, customMetadata: { ...(src.customMetadata ?? {}), origem: key.slice(0, 900), enviadoAoLixoPor: "dr-doctor" } });
            if (!(await b.head(lixo))) return { erro: "A cópia para a lixeira não foi confirmada; o arquivo ficou onde estava." };
            await b.delete(key);
            return { naLixeira: true, caminho: rel, lixeira: lixo };
          }
          const md = String(a.conteudo_markdown ?? "");
          if (!md.trim()) return { erro: "Informe conteudo_markdown." };
          const nome = String(a.nome ?? "documento");
          const formato = a.formato === "pdf" ? "pdf" : "md";
          const corpo: ArrayBuffer | string = formato === "pdf" ? await gerarPdf(env, md, nome) : md;
          if (!wsk) return { erro: "PatientAgent (WSK) indisponível." };
          const g = await wsk.guardarArquivo({
            slug,
            tipo: ehTipoArquivo(a.tipo) && a.tipo !== "enviados" ? a.tipo : "outros",
            nome: nomeDocumento(nome, hojeSP(), formato),
            conteudo: corpo,
            contentType: formato === "pdf" ? "application/pdf" : "text/markdown; charset=utf-8",
            origem: "doctoragent",
          });
          return { salvo: true, chave: g.key, tipo: g.tipo, link: `/area/arquivo?k=${encodeURIComponent(g.key)}` };
        } catch (e) {
          return falha("wai-bucket", e);
        }
      },
    },

    {
      nome: "lcc",
      descricao:
        "LCC (terminologia oficial): acao=cid confere código CID-10 ou busca pela descrição; medicamento (nome comercial ou princípio ativo, Anvisa/DCB); posologia (regimes do PCDT; com dose_mg_dia confere a faixa); interacoes (de um princípio, ou entre os pares de uma lista); normas (Portaria 344/RDC, tipo de receita) por princípio ou produto; protocolos (PCDT) por CID, condição ou princípio; verificar_texto (todas as menções de um texto); perguntar (pergunta livre). Use o veredito devolvido; não complete com conhecimento próprio.",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["cid", "medicamento", "posologia", "interacoes", "normas", "protocolos", "verificar_texto", "perguntar"] },
          codigo: { type: "string" },
          descricao: { type: "string" },
          nome: { type: "string" },
          principio: { type: "string" },
          principios: { type: "array", items: { type: "string" } },
          com: { type: "string" },
          dose_mg_dia: { type: "number" },
          cid: { type: "string" },
          populacao: { type: "string" },
          produto: { type: "string" },
          condicao: { type: "string" },
          texto: { type: "string" },
          slug: { type: "string", description: "Paciente a que o texto ou a pergunta se refere (opcional)." },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        const l = ligacao<LccRpc>(env, "LCC");
        if (!l) return { erro: "Ligação com o LCC não configurada." };
        const s = (k: string) => (a[k] === undefined || a[k] === null || a[k] === "" ? undefined : String(a[k]));
        try {
          switch (a.acao) {
            case "cid":
              if (s("codigo")) return caber(await l.cidVerificar(s("codigo")!));
              if (s("descricao")) return caber(await l.cidBuscar(s("descricao")!, 10));
              return { erro: "Informe codigo ou descricao." };
            case "medicamento": {
              const n = s("nome") ?? s("principio");
              if (!n) return { erro: "Informe nome." };
              const r = await l.medicamentoVerificar(n);
              return caber(r.verdict === "resolved" ? r : await l.principioAtivo(n));
            }
            case "posologia":
              if (!s("principio")) return { erro: "Informe principio." };
              return caber(a.dose_mg_dia ? await l.posologiaConferir({ principio: s("principio")!, dose_mg_dia: Number(a.dose_mg_dia), cid: s("cid"), populacao: s("populacao") }) : await l.posologiaGet({ principio: s("principio")!, cid: s("cid"), populacao: s("populacao") }));
            case "interacoes": {
              const lista = Array.isArray(a.principios) ? (a.principios as unknown[]).map(String) : [];
              if (lista.length > 1) return caber(await l.interacoesPares(lista));
              if (!s("principio")) return { erro: "Informe principio ou principios." };
              return caber(await l.interacoesGet({ principio: s("principio")!, com: s("com") }));
            }
            case "normas":
              return caber(s("produto") ? await l.normasProduto(s("produto")!) : await l.normasGet({ principio: s("principio") }));
            case "protocolos":
              return caber(await l.protocolosGet({ cid: s("cid"), condicao: s("condicao"), principio: s("principio") }));
            case "verificar_texto":
              if (!s("texto")) return { erro: "Informe texto." };
              return caber(await l.verificarDocumento(s("texto")!.slice(0, 60_000), s("slug")));
            default:
              if (!s("texto") && !s("descricao")) return { erro: "Informe texto com a pergunta." };
              return caber(await l.perguntar((s("texto") ?? s("descricao"))!, s("slug")));
          }
        } catch (e) {
          return falha("LCC", e);
        }
      },
    },

    {
      nome: "busca_bucket",
      descricao: "Busca por significado no conteúdo de texto do wai-bucket inteiro (AI Search, mesma instância do wsk). Devolve trechos com o arquivo de origem. Use para achar onde algo foi dito ou escrito quando não se sabe a pasta.",
      parametros: { type: "object", properties: { pergunta: { type: "string" }, quantos: { type: "integer", description: "Até 30 trechos (padrão 12)." } }, required: ["pergunta"] },
      executar: async (a) => {
        try {
          const r = await env.DOCS.search({
            messages: [{ role: "user", content: String(a.pergunta ?? "").slice(0, 2000) }],
            ai_search_options: { retrieval: { max_num_results: Math.min(Math.max(Number(a.quantos) || 12, 1), 30) } },
          } as never) as { chunks?: { text: string; item?: { key?: string } }[] };
          return caber({ trechos: (r.chunks ?? []).map((c) => ({ arquivo: c.item?.key ?? "?", texto: c.text, link: c.item?.key ? `/area/arquivo?k=${encodeURIComponent(c.item.key)}` : null })) });
        } catch (e) {
          return falha("AI Search", e);
        }
      },
    },

    {
      nome: "pagina_web",
      descricao: "Abre uma página pública num navegador de verdade (modo leitura) e devolve o título e o texto. Use quando a leitura simples de página não trouxer o conteúdo (página que monta o texto com JavaScript, por exemplo).",
      parametros: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
      executar: async (a) => {
        const u = urlLegivel(String(a.url ?? "").trim());
        if (!u) return { erro: "URL recusada (só http/https de endereço público)." };
        try {
          return caber(await lerPagina(env, u));
        } catch (e) {
          return falha("navegador", e);
        }
      },
    },

    {
      nome: "prescrever",
      descricao:
        "Apotheca: emite receitas (comuns e de controle especial, com numeração SNCR), atestados, declarações, pedidos de exame, encaminhamentos, relatórios e laudos, assinados com o certificado do Dr. Gustavo. " +
        "Mande o pedido como ele disse e o slug do paciente. O PrescriberAgent do Apotheca completa apresentação, posologia, quantidade e dados do cadastro, confere pelas regras e pede o seu ok antes de emitir; o documento vai por e-mail ao paciente e fica em arquivos/. " +
        "Devolve o estado, os documentos com link e código de acesso, ou exatamente o que falta. Use quando o Dr. Gustavo pedir nesta conversa.",
      parametros: {
        type: "object",
        properties: {
          pedido: { type: "string", description: "O pedido como o Dr. Gustavo disse (ex.: sertralina 50 mg, 1 cp de manhã, 60 dias)." },
          slug: { type: "string", description: "Nome da pasta do paciente. Use a ferramenta pacientes para achar." },
        },
        required: ["pedido", "slug"],
      },
      executar: async (a) => {
        const ap = ligacao<ApothecaRpc>(env, "APOTHECA");
        const medico = (env as unknown as { APOTHECA_MEDICO?: string }).APOTHECA_MEDICO;
        if (!ap || !medico) return { erro: "Ligação com o Apotheca não configurada." };
        const pedido = String(a.pedido ?? "").trim();
        if (!pedido) return { erro: "Informe o pedido." };
        const s = await slugValido(env, a.slug);
        if ("erro" in s) return s;
        const chave = `doctor-${crypto.randomUUID()}`;
        try {
          const eu = (await getAgentByName((env as unknown as { DoctorAgent: never }).DoctorAgent, "dr-gustavo")) as unknown as DoctorAgentApotheca;
          await eu.registrarPedidoApotheca(chave, s.slug, pedido);
          return caber(await ap.prescrever(medico, { texto: pedido, paciente: { slug: s.slug }, origem: "doctor", chave }));
        } catch (e) {
          return falha("Apotheca", e);
        }
      },
    },

    {
      nome: "receitas",
      descricao:
        "WRP: receitas e documentos na Memed (assinatura Certisign RemoteID). " +
        "estado: login da Memed, certificado de assinatura e navegador. paciente: dados que a Memed exige deste paciente e o que falta (slug). buscar: procura no cadastro (termo). " +
        "listar / ler: receitas já emitidas na Memed (slug; id). Receita ou documento novo: use a ferramenta prescrever (Apotheca). " +
        "excluir: exclui uma receita da Memed (slug, id). " +
        "pdf: baixa de novo o PDF de um documento já emitido (idMemed, cpf). certificado: ativa a sessão de 12 h do RemoteID com o token de 6 dígitos que o Dr. Gustavo informar. login / codigo: login na Memed e código de 6 dígitos quando ela pedir. " +
        "excluir só quando o Dr. Gustavo pedir nesta conversa.",
      parametros: {
        type: "object",
        properties: {
          acao: {
            type: "string",
            enum: ["estado", "paciente", "buscar", "listar", "ler", "excluir", "pdf", "certificado", "login", "codigo"],
          },
          slug: { type: "string", description: "Nome da pasta do paciente." },
          termo: { type: "string", description: "Em buscar: nome, CPF, e-mail ou WhatsApp." },
          id: { type: "string", description: "ID da receita no WRP." },
          itens: {
            type: "array",
            description: "Em preparar: os medicamentos.",
            items: {
              type: "object",
              properties: {
                nome: { type: "string", description: "Como o Dr. Gustavo escreveu, ex.: Sertralina 50 mg comprimido." },
                posologia: { type: "string" },
                quantidade: { type: "number", description: "0 = uso contínuo." },
                unidade: { type: "string", description: "caixa, frasco…" },
              },
              required: ["nome", "posologia", "quantidade"],
            },
          },
          observacao: { type: "string" },
          cpf: { type: "string" },
          tipo: { type: "string", enum: ["atestado", "encaminhamento", "laudo", "relatorio"] },
          texto: { type: "string", description: "Em documento: o corpo exatamente como vai ficar (parágrafos separados por linha em branco)." },
          dias: { type: "number" },
          cid: { type: "string" },
          divulgarCid: { type: "boolean" },
          dataAtendimento: { type: "string", description: "AAAA-MM-DD." },
          idMemed: { type: "string" },
          codigo: { type: "string", description: "Token ou código de 6 dígitos." },
          de: { type: "string", description: "AAAA-MM-DD." },
          ate: { type: "string", description: "AAAA-MM-DD." },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        if (["preparar", "emitir", "documento"].includes(String(a.acao))) return { erro: "Receitas e documentos novos agora saem pelo Apotheca: use a ferramenta prescrever." };
        const w = ligacao<WrpRpc>(env, "WRP");
        if (!w) return { erro: "Ligação com o WRP não configurada." };
        const s = String(a.slug ?? "");
        const precisaSlug = ["paciente", "listar", "ler", "preparar", "emitir", "excluir"].includes(String(a.acao));
        if (precisaSlug && !SLUG.test(s)) return { erro: "Informe slug (nome da pasta do paciente)." };
        try {
          switch (a.acao) {
            case "estado":
              return caber(await w.estado());
            case "paciente":
              return caber({ paciente: await w.pacientePorSlug(s) });
            case "buscar":
              return caber({ achados: await w.buscarPaciente(String(a.termo ?? "")) });
            case "listar":
              return caber({ receitas: await w.receitas(s) });
            case "ler":
              return caber({ receita: await w.receita(s, String(a.id ?? "")) });
            case "preparar": {
              const itens = Array.isArray(a.itens) ? (a.itens as Record<string, unknown>[]) : [];
              if (!itens.length) return { erro: "Informe itens." };
              const lista = itens.map((i) => ({
                nome: String(i.nome ?? ""),
                posologia: String(i.posologia ?? ""),
                quantidade: Number(i.quantidade ?? 0) || 0,
                ...(i.unidade ? { unidade: String(i.unidade) } : {}),
              }));
              return caber({ rascunho: await w.preparar(s, lista, a.observacao ? { observacao: String(a.observacao) } : undefined) });
            }
            case "emitir":
              return caber({ receita: await w.emitir(s, String(a.id ?? "")) });
            case "excluir":
              return caber({ receita: await w.excluir(s, String(a.id ?? "")) });
            case "documento":
              return caber(
                await w.emitirDocumento({
                  cpf: String(a.cpf ?? ""),
                  tipo: String(a.tipo ?? "atestado"),
                  texto: String(a.texto ?? ""),
                  dias: a.dias == null ? null : Number(a.dias),
                  cid: a.cid ? String(a.cid) : null,
                  divulgarCid: a.divulgarCid === true,
                  dataAtendimento: a.dataAtendimento ? String(a.dataAtendimento) : null,
                }),
              );
            case "pdf":
              return caber(await w.documentoPdf(String(a.idMemed ?? ""), String(a.cpf ?? "")));
            case "certificado":
              return caber(await w.ativarCertificado(String(a.codigo ?? "")));
            case "login":
              return caber(await w.login());
            case "codigo":
              return caber(await w.codigo(String(a.codigo ?? "")));
            default:
              return { erro: "acao desconhecida." };
          }
        } catch (e) {
          return falha("WRP", e);
        }
      },
    },

    {
      nome: "briefing",
      descricao:
        "Briefing do dia (wai-bucket medico/briefings/AAAA-MM-DD.md) e encerramento do dia (medico/encerramentos/). A tela de entrada da página mostra o briefing de hoje. " +
        "ler: texto de um dia (dia AAAA-MM-DD; padrão hoje). listar: os últimos dias que têm briefing ou encerramento. guardar: grava o texto (markdown) de um dia, com assunto de uma linha; se já existir, o anterior vai para .trash/. " +
        "Para montar o briefing: agenda do dia, e de cada paciente o que há de novo (pasta, transcrições, memória central, conversas na página dele, pagamentos).",
      parametros: {
        type: "object",
        properties: {
          acao: { type: "string", enum: ["ler", "listar", "guardar"] },
          tipo: { type: "string", enum: ["briefing", "encerramento"], description: "Padrão: briefing." },
          dia: { type: "string", description: "AAAA-MM-DD; padrão: hoje (São Paulo)." },
          texto: { type: "string" },
          assunto: { type: "string" },
        },
        required: ["acao"],
      },
      executar: async (a) => {
        const pasta = a.tipo === "encerramento" ? "encerramentos" : "briefings";
        const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(a.dia ?? "")) ? String(a.dia) : diaDeHoje(env);
        const key = `medico/${pasta}/${dia}.md`;
        try {
          if (a.acao === "listar") {
            const [b, e] = await Promise.all(["briefings", "encerramentos"].map((p) => env.BUCKET.list({ prefix: `medico/${p}/`, limit: 1000 })));
            const dias = (l: R2Objects) => l.objects.map((o) => o.key.slice(o.key.lastIndexOf("/") + 1, -3)).sort().reverse().slice(0, 30);
            return { briefings: dias(b!), encerramentos: dias(e!) };
          }
          if (a.acao === "ler") {
            const o = await env.BUCKET.get(key);
            if (!o) return { existe: false, dia, chave: key };
            return caber({ existe: true, dia, chave: key, assunto: o.customMetadata?.assunto ?? "", gravadoEm: o.customMetadata?.gravadoEm ?? o.uploaded.toISOString(), texto: await o.text() });
          }
          if (a.acao === "guardar") {
            const texto = String(a.texto ?? "");
            if (!texto.trim()) return { erro: "Informe texto." };
            const antigo = await env.BUCKET.get(key);
            if (antigo) await env.BUCKET.put(`.trash/${key.replace(/\.md$/, "")}-${Date.now()}.md`, await antigo.arrayBuffer(), { httpMetadata: antigo.httpMetadata, customMetadata: antigo.customMetadata });
            await env.BUCKET.put(key, texto, {
              httpMetadata: { contentType: "text/markdown; charset=utf-8" },
              customMetadata: { origem: pasta === "briefings" ? "briefing-diario" : "encerramento-do-dia", assunto: String(a.assunto ?? "").slice(0, 200), gravadoEm: new Date().toISOString() },
            });
            return { guardado: true, dia, chave: key, link: `/area/arquivo?k=${encodeURIComponent(key)}`, anteriorNaLixeira: !!antigo };
          }
          return { erro: "acao desconhecida." };
        } catch (e) {
          return falha("briefing", e);
        }
      },
    },

    {
      nome: "modelos",
      descricao:
        "Modelos de linguagem que a conversa desta página pode usar (o Dr. Gustavo escolhe no botão acima da caixa de texto): Gemini 4 (Vertex), Claude (API da Anthropic pelo AI Gateway) e modelos do Workers AI. " +
        "listar: lista os modelos. testar: manda um pedido curto a um modelo (id) ou a todos (sem id) e diz quais respondem e em quanto tempo.",
      parametros: {
        type: "object",
        properties: { acao: { type: "string", enum: ["listar", "testar"] }, id: { type: "string" } },
        required: ["acao"],
      },
      executar: async (a) => {
        if (a.acao === "listar") return { modelos: MODELOS.map(({ id, nome, grupo, nota }) => ({ id, nome, grupo, nota })) };
        const ids = a.id ? [String(a.id)] : MODELOS.map((m) => m.id);
        return { testes: await Promise.all(ids.map((id) => testarModelo(env, id))) };
      },
    },

    {
      nome: "worker_rpc",
      descricao:
        "Chama direto qualquer função pública (RPC) de um worker — o que o worker faz, nunca o código dele. Use quando nenhuma outra ferramenta cobre o que foi pedido. Funções por worker:\n" +
        Object.entries(RPC)
          .map(([w, d]) => `- ${w}: ${Object.entries(d.metodos).map(([m, sig]) => `${m}${sig}`).join("; ")}`)
          .join("\n") +
        "\nargumentos_json: lista JSON com os argumentos na ordem, ex.: [\"ana-souza\", \"2026-05-04\"] ou [{\"patientId\":\"ana-souza\"}].",
      parametros: {
        type: "object",
        properties: {
          worker: { type: "string", enum: Object.keys(RPC) },
          metodo: { type: "string" },
          argumentos_json: { type: "string", description: "Lista JSON com os argumentos, na ordem. Vazio = sem argumentos." },
        },
        required: ["worker", "metodo"],
      },
      executar: async (a) => {
        const w = RPC[String(a.worker) as keyof typeof RPC];
        if (!w) return { erro: "Worker desconhecido." };
        const metodo = String(a.metodo ?? "");
        if (!Object.hasOwn(w.metodos, metodo)) return { erro: `Função desconhecida em ${a.worker}. Disponíveis: ${Object.keys(w.metodos).join(", ")}.` };
        let args: unknown[] = [];
        if (a.argumentos_json) {
          try {
            const v = JSON.parse(String(a.argumentos_json)) as unknown;
            args = Array.isArray(v) ? v : [v];
          } catch {
            return { erro: "argumentos_json não é JSON válido." };
          }
        }
        const alvo = ligacao<Record<string, (...x: unknown[]) => Promise<unknown>>>(env, w.binding);
        if (!alvo) return { erro: `Ligação ${w.binding} não configurada.` };
        try {
          const r = await alvo[metodo]!(...args);
          return caber(await guardarBinario(env, `${a.worker}-${metodo}`, r));
        } catch (e) {
          return falha(`${a.worker}.${metodo}`, e);
        }
      },
    },
  ];
}
