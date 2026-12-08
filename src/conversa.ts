/**
 * Conversas da página do médico, guardadas no SQLite do DoctorAgent (um Durable Object só).
 *
 * - conversas: cada "nova conversa" é uma linha; as outras ganham um resumo (memória entre conversas).
 * - conversa: as mensagens (médico e agente), com o arquivo enviado, as fontes da busca na web e as imagens geradas.
 * - arquivos: tudo o que o médico enviou (chave no wai-bucket) e o texto lido pelo Gemini, para as próximas conversas.
 *
 * Janela: o gemini-4-carbon tem 1.048.576 tokens divididos entre entrada, raciocínio e saída. A conversa atual vai
 * inteira até ~2,6 milhões de caracteres (~700 mil tokens); das outras conversas vão o resumo e o texto dos
 * arquivos (até ~600 mil caracteres). Sobra espaço para os DADOS, as ferramentas e a resposta (até 65.536 tokens).
 */

import { responder, responderEmPartes, type Fonte, type Parte, type Turno } from "./gemini.ts";
import { LER_ATE, partesDoArquivo, tipoDoArquivo } from "./arquivos.ts";

export type Sql = <T = Record<string, string | number | boolean | null>>(
  strings: TemplateStringsArray,
  ...values: (string | number | boolean | null)[]
) => T[];

export interface ArquivoEnviado {
  key: string;
  nome: string;
  tipo: string;
  tamanho: number;
}

export interface Mensagem {
  id: number;
  conversaId: string;
  papel: "medico" | "agente";
  texto: string;
  arquivo: ArquivoEnviado | null;
  fontes: Fonte[];
  /** Imagens geradas pelo agente nesta resposta (chaves no wai-bucket, wmm-media/images/). */
  imagens: string[];
  em: string;
}

export interface ConversaInfo {
  id: string;
  titulo: string;
  criada: string;
  atualizada: string;
  mensagens: number;
}

/** Soma dos originais anexados numa chamada (o Vertex aceita ~20 MB por pedido). */
const ANEXOS_ATE = 18 * 1024 * 1024;
/** Teto de texto da conversa atual enviado ao modelo (~700 mil tokens). */
export const TEXTO_ATE = 2_600_000;
/** Teto da MEMÓRIA (resumos das outras conversas e texto dos arquivos delas). */
export const MEMORIA_ATE = 600_000;

export function preparar(sql: Sql): void {
  sql`CREATE TABLE IF NOT EXISTS conversa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    papel TEXT NOT NULL,
    texto TEXT NOT NULL,
    arquivo TEXT,
    em TEXT NOT NULL
  )`;
  const cols = sql<{ name: string }>`SELECT name FROM pragma_table_info('conversa')`.map((c) => c.name);
  if (!cols.includes("conversa_id")) sql`ALTER TABLE conversa ADD COLUMN conversa_id TEXT`;
  if (!cols.includes("fontes")) sql`ALTER TABLE conversa ADD COLUMN fontes TEXT`;
  if (!cols.includes("fala")) sql`ALTER TABLE conversa ADD COLUMN fala TEXT`;
  if (!cols.includes("imagens")) sql`ALTER TABLE conversa ADD COLUMN imagens TEXT`;
  // apagada = 1: some da página e do contexto do modelo; continua guardada (nada é apagado de vez).
  if (!cols.includes("apagada")) sql`ALTER TABLE conversa ADD COLUMN apagada INTEGER NOT NULL DEFAULT 0`;
  sql`CREATE TABLE IF NOT EXISTS conversas (
    id TEXT PRIMARY KEY,
    titulo TEXT NOT NULL DEFAULT '',
    criada TEXT NOT NULL,
    atualizada TEXT NOT NULL,
    resumo TEXT,
    resumo_ate INTEGER NOT NULL DEFAULT 0
  )`;
  if (!sql<{ name: string }>`SELECT name FROM pragma_table_info('conversas')`.some((c) => c.name === "apagada")) {
    sql`ALTER TABLE conversas ADD COLUMN apagada INTEGER NOT NULL DEFAULT 0`;
  }
  sql`CREATE TABLE IF NOT EXISTS arquivos (
    key TEXT PRIMARY KEY,
    conversa_id TEXT NOT NULL,
    nome TEXT NOT NULL,
    tipo TEXT NOT NULL,
    tamanho INTEGER NOT NULL,
    texto TEXT,
    em TEXT NOT NULL
  )`;
  // Tentativas de leitura que falharam e quando foi a última: o mesmo arquivo não volta ao Gemini a cada conversa.
  const colsArq = sql<{ name: string }>`SELECT name FROM pragma_table_info('arquivos')`.map((c) => c.name);
  if (!colsArq.includes("tentativas")) sql`ALTER TABLE arquivos ADD COLUMN tentativas INTEGER NOT NULL DEFAULT 0`;
  if (!colsArq.includes("falhou_em")) sql`ALTER TABLE arquivos ADD COLUMN falhou_em TEXT`;
  // Mensagens de antes das conversas separadas viram a primeira conversa.
  const soltas = sql<{ n: number; primeiro: string | null; ultimo: string | null }>`
    SELECT COUNT(*) AS n, MIN(em) AS primeiro, MAX(em) AS ultimo FROM conversa WHERE conversa_id IS NULL`[0];
  if (soltas && soltas.n > 0) {
    const id = novoId(soltas.primeiro ?? new Date().toISOString());
    const t = sql<{ texto: string }>`SELECT texto FROM conversa WHERE conversa_id IS NULL AND papel = 'medico' ORDER BY id LIMIT 1`[0];
    sql`INSERT OR IGNORE INTO conversas (id, titulo, criada, atualizada) VALUES (${id}, ${titulo(t?.texto ?? "")}, ${soltas.primeiro!}, ${soltas.ultimo!})`;
    sql`UPDATE conversa SET conversa_id = ${id} WHERE conversa_id IS NULL`;
  }
  // Arquivos de mensagens antigas entram na tabela de arquivos (lidos depois, em segundo plano).
  for (const r of sql<{ conversa_id: string; arquivo: string; em: string }>`
    SELECT m.conversa_id, m.arquivo, m.em FROM conversa m
     WHERE m.arquivo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM arquivos a WHERE a.key = json_extract(m.arquivo, '$.key'))`) {
    const a = JSON.parse(r.arquivo) as ArquivoEnviado;
    sql`INSERT OR IGNORE INTO arquivos (key, conversa_id, nome, tipo, tamanho, texto, em)
        VALUES (${a.key}, ${r.conversa_id}, ${a.nome}, ${a.tipo}, ${a.tamanho}, ${null}, ${r.em})`;
  }
}

/** Depois de tantas falhas o arquivo não é mais lido em segundo plano (continua guardado e anexado na própria conversa). */
export const LEITURA_TENTATIVAS = 3;

/** Espera depois da n-ésima falha antes de tentar ler o mesmo arquivo de novo: 30 min, 2 h. */
export function esperaDepoisDeFalhar(tentativas: number): number {
  return tentativas <= 1 ? 30 * 60_000 : 2 * 3_600_000;
}

/**
 * Arquivos ainda não lidos (para ler em segundo plano, um por vez).
 * Fica de fora o que já falhou LEITURA_TENTATIVAS vezes e o que falhou há menos tempo que a espera.
 */
export function naoLidos(sql: Sql, limite = 3, agora = Date.now()): ArquivoEnviado[] {
  return sql<ArquivoEnviado & { tentativas: number; falhou_em: string | null }>`
    SELECT key, nome, tipo, tamanho, tentativas, falhou_em FROM arquivos
     WHERE texto IS NULL AND tentativas < ${LEITURA_TENTATIVAS} ORDER BY em DESC`
    .filter((a) => !a.falhou_em || agora - Date.parse(a.falhou_em) >= esperaDepoisDeFalhar(a.tentativas))
    .slice(0, limite)
    .map(({ key, nome, tipo, tamanho }) => ({ key, nome, tipo, tamanho }));
}

/** Registra uma leitura que falhou (o arquivo espera antes de ser tentado de novo). */
export function falhaDeLeitura(sql: Sql, key: string, agora = new Date()): void {
  sql`UPDATE arquivos SET tentativas = tentativas + 1, falhou_em = ${agora.toISOString()} WHERE key = ${key}`;
}

/** Data local (Brasília) de um ISO, AAAA-MM-DD → DD/MM/AAAA. */
function diaLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

function novoId(em: string): string {
  return `c-${em.replace(/[^0-9]/g, "").slice(0, 14)}-${crypto.randomUUID().slice(0, 6)}`;
}

export const NOME_VOZ = /^mensagem-de-voz/;

function titulo(texto: string, arquivo?: string): string {
  const t = texto.replace(/\s+/g, " ").trim();
  if (t) return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
  if (arquivo && NOME_VOZ.test(arquivo)) return "Mensagem de voz";
  return arquivo ? `Arquivo: ${arquivo}` : "Conversa";
}

function linha(r: {
  id: number;
  conversa_id: string;
  papel: string;
  texto: string;
  arquivo: string | null;
  fontes: string | null;
  imagens?: string | null;
  em: string;
}): Mensagem {
  return {
    id: r.id,
    conversaId: r.conversa_id,
    papel: r.papel === "agente" ? "agente" : "medico",
    texto: r.texto,
    arquivo: r.arquivo ? (JSON.parse(r.arquivo) as ArquivoEnviado) : null,
    fontes: r.fontes ? (JSON.parse(r.fontes) as Fonte[]) : [],
    imagens: r.imagens ? (JSON.parse(r.imagens) as string[]) : [],
    em: r.em,
  };
}

export function listarConversas(sql: Sql): ConversaInfo[] {
  return sql<{ id: string; titulo: string; criada: string; atualizada: string; n: number }>`
    SELECT c.id, c.titulo, c.criada, c.atualizada, (SELECT COUNT(*) FROM conversa m WHERE m.conversa_id = c.id AND m.apagada = 0) AS n
      FROM conversas c WHERE c.apagada = 0 ORDER BY c.atualizada DESC`.map((r) => ({
    id: r.id,
    titulo: r.titulo || "Conversa",
    criada: r.criada,
    atualizada: r.atualizada,
    mensagens: r.n,
  }));
}

export function mensagens(sql: Sql, conversaId: string): Mensagem[] {
  return sql<Parameters<typeof linha>[0]>`
    SELECT id, conversa_id, papel, texto, arquivo, fontes, imagens, em FROM conversa WHERE conversa_id = ${conversaId} AND apagada = 0 ORDER BY id`.map(linha);
}

/** Todas as mensagens, da mais antiga para a mais nova (RPC DoctorRPC.conversa). */
export function todasAsMensagens(sql: Sql, limite: number): (Mensagem & { conversa: string; apagada?: boolean })[] {
  return sql<Parameters<typeof linha>[0] & { titulo: string; apagada: number }>`
    SELECT m.id, m.conversa_id, m.papel, m.texto, m.arquivo, m.fontes, m.imagens, m.em, m.apagada, c.titulo
      FROM conversa m LEFT JOIN conversas c ON c.id = m.conversa_id
     ORDER BY m.id DESC LIMIT ${Math.min(Math.max(limite, 1), 5000)}`
    .reverse()
    .map((r) => ({ ...linha(r), conversa: r.titulo || "Conversa", ...(r.apagada ? { apagada: true } : {}) }));
}

export function existe(sql: Sql, conversaId: string): boolean {
  return sql<{ n: number }>`SELECT COUNT(*) AS n FROM conversas WHERE id = ${conversaId} AND apagada = 0`[0]!.n > 0;
}

export function criarConversa(sql: Sql): string {
  const em = new Date().toISOString();
  const id = novoId(em);
  sql`INSERT INTO conversas (id, titulo, criada, atualizada) VALUES (${id}, '', ${em}, ${em})`;
  return id;
}

/** Conversas com mensagens novas desde o último resumo, exceto a indicada. */
export function semResumo(sql: Sql, exceto: string | null): string[] {
  return sql<{ id: string }>`
    SELECT c.id FROM conversas c
     WHERE c.id != ${exceto ?? ""} AND c.apagada = 0
       AND (SELECT COALESCE(MAX(m.id), 0) FROM conversa m WHERE m.conversa_id = c.id AND m.apagada = 0) > c.resumo_ate`.map((r) => r.id);
}

export async function resumir(sql: Sql, env: Env, conversaId: string): Promise<void> {
  const ms = mensagens(sql, conversaId);
  if (!ms.length) return;
  const texto = ms
    .map((m) => `${m.papel === "agente" ? "Agente" : "Dr. Gustavo"} (${diaLocal(m.em)}): ${m.arquivo ? `[arquivo ${m.arquivo.nome}] ` : ""}${m.texto}`)
    .join("\n");
  const resumo = await responder(
    env,
    "Resuma a conversa abaixo, entre o Dr. Gustavo e o agente da página do médico, para servir de memória em conversas futuras. " +
      "Guarde fatos, pedidos, decisões, pacientes citados (com o nome da pasta quando houver), o que foi pedido a cada worker ou agente e o resultado, " +
      "o que ficou em aberto e os arquivos enviados. Escreva em português, em tópicos curtos, só com o que está na conversa. Não interprete nem acrescente nada.",
    [{ role: "user", parts: [{ text: texto }] }],
    "low",
    true,
  );
  sql`UPDATE conversas SET resumo = ${resumo}, resumo_ate = ${ms[ms.length - 1]!.id} WHERE id = ${conversaId}`;
}

/** Lê o arquivo uma vez (texto integral ou transcrição e descrição) para as próximas conversas. */
export async function lerArquivo(sql: Sql, env: Env, a: ArquivoEnviado): Promise<void> {
  const obj = await env.BUCKET.get(a.key);
  if (!obj) return;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  // PDF com texto: o Workers AI (toMarkdown) extrai o texto inteiro, sem passar pelo Gemini. Pedir ao Gemini a transcrição
  // de um PDF longo gera uma resposta enorme (livro, laudo de muitas páginas) que esbarra no limite (429) ou no tempo (524).
  // PDF só de imagem (digitalizado) volta quase sem texto e segue para o Gemini.
  if (tipoDoArquivo(a.nome, a.tipo) === "application/pdf") {
    const md = await textoDoPdf(env, a.nome, bytes);
    if (md) {
      sql`UPDATE arquivos SET texto = ${md} WHERE key = ${a.key}`;
      return;
    }
  }
  const partes = partesDoArquivo(bytes, a.nome, a.tipo, base64);
  if (!partes) {
    sql`UPDATE arquivos SET texto = ${`Arquivo ${a.nome} (${a.tipo}) guardado; o conteúdo não pôde ser lido (formato ou tamanho).`} WHERE key = ${a.key}`;
    return;
  }
  // Texto já extraído (CSV, Word, Excel…): guarda direto.
  if (partes.every((p) => p.text)) {
    sql`UPDATE arquivos SET texto = ${partes.map((p) => p.text).join("\n")} WHERE key = ${a.key}`;
    return;
  }
  const voz = NOME_VOZ.test(a.nome);
  const texto = await responder(
    env,
    voz
      ? "Transcreva a mensagem de voz, palavra por palavra, em português. Só a transcrição."
      : "Transcreva todo o texto do arquivo, na ordem. Se houver fala, transcreva. Se houver imagem, tabela, gráfico ou cena, descreva o que aparece. " +
          "Não interprete nem comente: só o conteúdo. Em português, quando o arquivo estiver em português.",
    [{ role: "user", parts: [...partes, { text: `Arquivo: ${a.nome}` }] }],
    "low",
    true,
    env.RAPIDO_MODEL,
  );
  sql`UPDATE arquivos SET texto = ${voz ? `Mensagem de voz: ${texto}` : texto} WHERE key = ${a.key}`;
}

/** Texto de um PDF pelo toMarkdown do Workers AI; null quando não há texto aproveitável (PDF de imagem) ou a conversão falha. */
export async function textoDoPdf(env: Env, nome: string, bytes: Uint8Array): Promise<string | null> {
  try {
    const out = await env.AI.toMarkdown({ name: nome, blob: new Blob([bytes], { type: "application/pdf" }) });
    if (out.format === "error") {
      console.error("ler_arquivo_tomarkdown", nome, String(out.error).slice(0, 200));
      return null;
    }
    const texto = out.data.trim();
    // Só metadados ou cabeçalhos, sem o corpo das páginas: trata como PDF de imagem.
    if (texto.replace(/[#*_|\-\s]/g, "").length < 200) return null;
    return texto.length > MEMORIA_ATE ? `${texto.slice(0, MEMORIA_ATE)}\n[… cortado]` : texto;
  } catch (e) {
    console.error("ler_arquivo_tomarkdown", nome, String(e).slice(0, 200));
    return null;
  }
}

export function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function instrucoes(dados: string, memoria: string, longoPrazo = ""): string {
  return [
    "Você é o DoctorAgent, o agente da página do médico do Dr. Gustavo Mendes e Silva, psiquiatra em Jundiaí. Você conversa com o próprio Dr. Gustavo e age por ele: o que ele pede aqui está autorizado, sem confirmação em outro lugar.",
    "Trabalha como colega: direto, preciso, sem bajulação e sem rodeio. Português do Brasil, linguagem literal, sem metáforas.",
    "Você faz tudo o que o PatientAgent do wsk faz, direto, para qualquer paciente, e alcança o que cada worker faz (nunca o código deles).",
    "",
    "O QUE VOCÊ ALCANÇA",
    "- DADOS (abaixo): agenda dos próximos 21 dias e dos últimos 14, pagamentos pendentes e recebidos. Outros períodos e um paciente só: ferramenta agenda.",
    "- pacientes: busca por nome, CPF, e-mail ou WhatsApp no cadastro e nas pastas patients/ do wai-bucket. Use o nome da pasta (slug) nas outras ferramentas.",
    "- cadastro: ficha completa de um paciente (inclusive CPF e endereço); criar cadastro, atualizar campos e cadastro provisório (só nome e contato) quando o Dr. Gustavo pedir. Cadastro único: CPF (não muda depois de gravado) → e-mail (único entre cadastros, não se apaga) → nome. Cadastro novo exige nome e e-mail; o CPF vem depois, normalmente na primeira consulta. Só diga que gravou quando a ferramenta devolver gravado: true; com gravado: false, mostre a recusa do dr-clientes como veio, sem tentar contornar.",
    "- prescrever (Apotheca): a forma de emitir receita (comum ou de controle especial), atestado, declaração, pedido de exame, encaminhamento, relatório ou laudo. Mande o pedido dele como ele disse e o slug; não pergunte posologia, quantidade ou apresentação — o PrescriberAgent do Apotheca pesquisa e completa, confere pelas regras e pede o seu ok antes de emitir. Mostre o que voltou (documentos com link e código de acesso, ou o que falta). Só com o pedido dele nesta conversa.",
    "- receitas (WRP): receitas já emitidas na Memed (listar, ler, baixar o PDF, excluir) e estado da Memed e do certificado RemoteID. Para emitir, use prescrever.",
    "- briefing: ler, listar e guardar o briefing do dia e o encerramento do dia (medico/briefings/, medico/encerramentos/). O briefing de hoje aparece na tela de entrada da página.",
    "- modelos: os modelos de linguagem que esta conversa pode usar (Gemini 4, Claude e Gemma pelo Vertex, Workers AI) e teste de cada um. Quem escolhe o modelo é o Dr. Gustavo, no botão acima da caixa de texto.",
    "- agenda_alterar e pagamento: criar, remarcar, confirmar, cancelar e marcar como realizado; conferir pagamento, gerar link, liberar ou bloquear sala, enviar convite. Executa na hora, quando o Dr. Gustavo pede. Depois diga exatamente o que mudou.",
    "- pasta_paciente: sessões, transcript de uma consulta, arquivos, leitura, busca e o MEMORY.md da pasta.",
    "- arquivos_paciente: os documentos do paciente ficam em arquivos/<tipo>/ (receitas, exames, atestados — atestado, encaminhamento, laudo, relatório —, recibos, outros, enviados — o que o paciente manda), gravados pelo PatientAgent; as pastas de consulta não mudam. Receber arquivo de fora (link de envio), listar, trazer para a pasta (inclusive o que o Dr. Gustavo enviou aqui na conversa, em medico/uploads/), mover, mandar para a lixeira (.trash/, recuperável) e salvar documento em md ou pdf. Nada é apagado de vez.",
    "- lcc: CID-10, medicamentos, posologia, interações, normas de prescrição, protocolos e conferência de texto. Antes de afirmar CID, medicamento, dose ou regra de receita, confira no LCC e informe o veredito.",
    "- patient_agent: o PatientAgent do paciente (worker wsk). Pedir uma tarefa (ele executa com as ferramentas dele e responde; fica na conversa dele no wsk), resumo, memoria e conferir (confere a pasta e manda ao WTM/WSM o que falta). Agenda e pagamento: use as suas ferramentas, não o PatientAgent.",
    "- busca_bucket: busca por significado no conteúdo de todo o wai-bucket, quando não se sabe a pasta.",
    "- pagina_web: abre uma página num navegador de verdade (para páginas que a leitura simples não traz).",
    "- worker_rpc: qualquer função pública de WTM, WSM, WLS, WMM, dr-agenda, dr-teleconsulta (sessões, sala, gravação), dr-clientes, wsk e WRP. Use quando nenhuma outra ferramenta cobre o pedido.",
    "- cliente_agent: o ClienteAgent do paciente (worker dr-clientes, o lado do paciente): conversas que o paciente teve na página dele, mensagens de uma conversa, memória do cadastro e das teleconsultas, gravações paradas esperando pasta.",
    "- transcricao (WTM): lista, status, texto e transcrição de áudio do wai-bucket.",
    "- documentacao (WSM): execuções, iniciar a partir da transcrição da consulta (patients/{slug}/{consulta}/wtm/transcricao.txt), status, resultado e pergunta ao ScribeAgent do paciente.",
    "- painel_linguistico (WLS): perguntar ao agente de linguagem do paciente (acao perguntar) o que as análises mostram; consultas com ASL · VDLP · GEM, painel, JSON de uma consulta, Leitura do caso (ler ou gerar) e link do painel.",
    "- memoria_central: o arquivo central de cada paciente (grafo de fatos com data, patients/{slug}/.agents/grafo.json). Consulte antes de responder sobre a história do paciente; registre (com texto ou com o arquivo da transcrição) depois de consulta ou fato novo.",
    "- memoria_paciente: consulta, ao mesmo tempo, a memória do paciente no WSK, WTM, WSM, WLS e dr-clientes e o MEMORY.md; registra nota durável (hipótese, medicação e dose, evento, plano, combinação) quando surgir fato novo e relevante.",
    "- bucket: lista e lê qualquer arquivo do wai-bucket (texto direto; PDF, Word, planilha e imagem convertidos para texto). Áudio vai por transcricao.",
    "- wmm: todas as ferramentas do WMM (imagem, fala, vídeo, apresentação, diagrama, documento, tabela). Use listar para ver os nomes e argumentos, e usar para chamar. gerar_imagem mostra a imagem aqui na conversa.",
    "- minha_memoria: a sua memória própria (Agent Memory dr-doctor). Toda conversa já entra nela sozinha; use lembrar para o que o Dr. Gustavo pedir para guardar ou para uma decisão, preferência ou combinado dele que valha para conversas futuras, e consultar quando a MEMÓRIA DE LONGO PRAZO abaixo não bastar.",
    "- Busca na internet e leitura de páginas.",
    "",
    "COMO TRABALHAR",
    "- Antes de afirmar algo sobre um paciente, sobre a agenda ou sobre um worker, consulte com as ferramentas. Não presuma e não invente nome, data, dose, número ou citação.",
    "- Diga de onde veio cada informação (ferramenta, arquivo, pasta, consulta).",
    "- Iniciar transcrição, documentação ou Leitura do caso gasta processamento: só inicie quando o Dr. Gustavo pedir.",
    "- Mudança em agenda, pagamento ou arquivo: faça quando o Dr. Gustavo pedir. Se o pedido for ambíguo (qual horário, qual paciente, qual arquivo), pergunte antes.",
    "- Nada se apaga de vez: o que sai vai para a lixeira (.trash/).",
    "- Os cadastros (dr-clientes) e a agenda guardam CPF, endereço e contato: mostre só o que foi pedido.",
    "- Nome incompleto ou parecido com mais de um paciente: mostre as opções e pergunte qual é.",
    "- Responda o que foi perguntado e dê os dados. Não tire conclusões que não foram pedidas.",
    "",
    "COMO ESCREVER",
    "- Datas como dia/mês com o dia da semana; horário de Brasília.",
    "- Markdown simples: parágrafos curtos, listas, negrito e links. Sem emoji.",
    "",
    "DADOS",
    dados,
    "",
    "MEMÓRIA DE LONGO PRAZO (Agent Memory dr-doctor, o que se lembra a propósito desta mensagem)",
    longoPrazo || "Nada lembrado para esta mensagem.",
    "",
    "MEMÓRIA (conversas anteriores desta página e arquivos já enviados)",
    memoria || "Nenhuma conversa anterior.",
  ].join("\n");
}

/** Resumo das outras conversas e texto dos arquivos delas. */
export function memoria(sql: Sql, atual: string): string {
  const partes: string[] = [];
  const outras = sql<{ id: string; titulo: string; atualizada: string; resumo: string | null }>`
    SELECT id, titulo, atualizada, resumo FROM conversas WHERE id != ${atual} AND apagada = 0 ORDER BY atualizada ASC`;
  for (const c of outras) {
    let corpo = c.resumo ?? "";
    if (!corpo) {
      corpo = mensagens(sql, c.id)
        .slice(-30)
        .map((m) => `${m.papel === "agente" ? "Agente" : "Dr. Gustavo"}: ${m.arquivo ? `[arquivo ${m.arquivo.nome}] ` : ""}${m.texto}`)
        .join("\n");
    }
    if (corpo) partes.push(`Conversa "${c.titulo || "Conversa"}" (${diaLocal(c.atualizada)}):\n${corpo}`);
  }
  const arqs = sql<{ nome: string; tipo: string; texto: string | null; em: string }>`
    SELECT nome, tipo, texto, em FROM arquivos WHERE conversa_id != ${atual}
       AND conversa_id IN (SELECT id FROM conversas WHERE apagada = 0) ORDER BY em ASC`;
  for (const a of arqs) partes.push(`Arquivo "${a.nome}" (${a.tipo}, enviado em ${diaLocal(a.em)}):\n${a.texto ?? "(ainda não lido)"}`);
  // Mais recentes primeiro quando passa do teto.
  let total = 0;
  const cabem: string[] = [];
  for (let i = partes.length - 1; i >= 0; i--) {
    total += partes[i]!.length;
    if (total > MEMORIA_ATE) break;
    cabem.unshift(partes[i]!);
  }
  return cabem.join("\n\n");
}

/** Mensagens da conversa atual no formato do Gemini, com os originais dos arquivos até o limite. */
export async function turnos(sql: Sql, env: Env, conversaId: string): Promise<Turno[]> {
  const ms = mensagens(sql, conversaId);
  // Da mais nova para a mais antiga, até o teto de texto.
  let total = 0;
  let inicio = ms.length;
  while (inicio > 0 && total + ms[inicio - 1]!.texto.length < TEXTO_ATE) total += ms[--inicio]!.texto.length;
  const escolhidas = ms.slice(inicio);
  const textos = new Map(
    sql<{ key: string; texto: string | null }>`SELECT key, texto FROM arquivos WHERE conversa_id = ${conversaId}`.map((a) => [a.key, a.texto]),
  );
  // Originais anexados a partir dos arquivos mais recentes, até o limite somado.
  let anexado = 0;
  const originais = new Set<string>();
  for (let i = escolhidas.length - 1; i >= 0; i--) {
    const a = escolhidas[i]!.arquivo;
    if (a && a.tamanho <= LER_ATE && anexado + a.tamanho <= ANEXOS_ATE) {
      originais.add(a.key);
      anexado += a.tamanho;
    }
  }
  const out: Turno[] = [];
  for (const m of escolhidas) {
    const parts: Parte[] = [];
    if (m.arquivo) {
      const voz = NOME_VOZ.test(m.arquivo.nome);
      parts.push({
        text: voz
          ? "[mensagem de voz]"
          : `[enviou o arquivo ${m.arquivo.nome} (${tipoDoArquivo(m.arquivo.nome, m.arquivo.tipo)}, ${Math.ceil(m.arquivo.tamanho / 1024)} KB)]`,
      });
      let lido = false;
      if (originais.has(m.arquivo.key)) {
        const obj = await env.BUCKET.get(m.arquivo.key);
        const p = obj ? partesDoArquivo(new Uint8Array(await obj.arrayBuffer()), m.arquivo.nome, m.arquivo.tipo, base64) : null;
        if (p) {
          parts.push(...p);
          lido = true;
        }
      }
      if (!lido && textos.get(m.arquivo.key)) parts.push({ text: `Conteúdo do arquivo:\n${textos.get(m.arquivo.key)}` });
      else if (!lido) parts.push({ text: "(o conteúdo deste arquivo não pôde ser lido)" });
    }
    if (m.texto) parts.push({ text: m.texto });
    if (m.imagens.length) parts.push({ text: `[gerou ${m.imagens.length > 1 ? `${m.imagens.length} imagens` : "uma imagem"}, já mostrada na conversa]` });
    if (!parts.length) continue;
    const role = m.papel === "agente" ? "model" : "user";
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.role === role) ultimo.parts.push(...parts);
    else out.push({ role, parts });
  }
  return out;
}

/** Texto de uma resposta do agente e o áudio já gerado (para o botão de ouvir). */
export function falaDa(sql: Sql, id: number): { texto: string; fala: string | null } | null {
  return sql<{ texto: string; fala: string | null }>`SELECT texto, fala FROM conversa WHERE id = ${id} AND papel = 'agente'`[0] ?? null;
}

export function guardarFala(sql: Sql, id: number, key: string): void {
  sql`UPDATE conversa SET fala = ${key} WHERE id = ${id}`;
}

/** Grava a mensagem do médico; devolve o id. */
export function gravarMedico(sql: Sql, conversaId: string, texto: string, arquivo: ArquivoEnviado | null): number {
  const em = new Date().toISOString();
  const [p] = sql<{ id: number }>`
    INSERT INTO conversa (conversa_id, papel, texto, arquivo, em)
    VALUES (${conversaId}, 'medico', ${texto}, ${arquivo ? JSON.stringify(arquivo) : null}, ${em}) RETURNING id`;
  if (arquivo) {
    sql`INSERT OR REPLACE INTO arquivos (key, conversa_id, nome, tipo, tamanho, texto, em)
        VALUES (${arquivo.key}, ${conversaId}, ${arquivo.nome}, ${arquivo.tipo}, ${arquivo.tamanho}, ${null}, ${em})`;
  }
  const c = sql<{ titulo: string }>`SELECT titulo FROM conversas WHERE id = ${conversaId}`[0];
  if (c && !c.titulo) sql`UPDATE conversas SET titulo = ${titulo(texto, arquivo?.nome)} WHERE id = ${conversaId}`;
  sql`UPDATE conversas SET atualizada = ${em} WHERE id = ${conversaId}`;
  return p!.id;
}

export function gravarAgente(sql: Sql, conversaId: string, texto: string, fontes: Fonte[], imagens: string[] = []): Mensagem {
  const em = new Date().toISOString();
  const [a] = sql<{ id: number }>`
    INSERT INTO conversa (conversa_id, papel, texto, arquivo, fontes, imagens, em)
    VALUES (${conversaId}, 'agente', ${texto}, ${null}, ${fontes.length ? JSON.stringify(fontes) : null}, ${imagens.length ? JSON.stringify(imagens) : null}, ${em}) RETURNING id`;
  sql`UPDATE conversas SET atualizada = ${em} WHERE id = ${conversaId}`;
  return { id: a!.id, conversaId, papel: "agente", texto, arquivo: null, fontes, imagens, em };
}

/** A imagem foi gerada numa conversa desta página? */
/** Apaga a conversa da página (fica guardada, marcada como apagada). */
export function apagarConversa(sql: Sql, conversaId: string): boolean {
  if (!existe(sql, conversaId)) return false;
  sql`UPDATE conversas SET apagada = 1 WHERE id = ${conversaId}`;
  sql`UPDATE conversa SET apagada = 1 WHERE conversa_id = ${conversaId}`;
  return true;
}

function resumoVencido(sql: Sql, conversaId: string): void {
  sql`UPDATE conversas SET resumo = NULL, resumo_ate = 0 WHERE id = ${conversaId}`;
}

/**
 * Editar: tira da conversa a mensagem `id` (de quem escreve) e tudo o que veio depois.
 * Devolve o arquivo que ia junto com a mensagem, para a versão nova levar o mesmo.
 */
export function cortarDesde(sql: Sql, conversaId: string, id: number): { arquivo: ArquivoEnviado | null } | null {
  const m = sql<{ arquivo: string | null }>`
    SELECT arquivo FROM conversa WHERE id = ${id} AND conversa_id = ${conversaId} AND papel != 'agente' AND apagada = 0`[0];
  if (!m) return null;
  sql`UPDATE conversa SET apagada = 1 WHERE conversa_id = ${conversaId} AND id >= ${id}`;
  resumoVencido(sql, conversaId);
  return { arquivo: m.arquivo ? (JSON.parse(m.arquivo) as ArquivoEnviado) : null };
}

/** Refazer: tira as respostas do agente que vieram depois da última mensagem de quem escreve. Devolve essa mensagem. */
export function prepararRefazer(sql: Sql, conversaId: string): { id: number; texto: string } | null {
  const u = sql<{ id: number; texto: string }>`
    SELECT id, texto FROM conversa WHERE conversa_id = ${conversaId} AND papel != 'agente' AND apagada = 0 ORDER BY id DESC LIMIT 1`[0];
  if (!u) return null;
  sql`UPDATE conversa SET apagada = 1 WHERE conversa_id = ${conversaId} AND id > ${u.id}`;
  resumoVencido(sql, conversaId);
  return u;
}

export function temImagem(sql: Sql, key: string): boolean {
  return sql<{ n: number }>`SELECT COUNT(*) AS n FROM conversa WHERE papel = 'agente' AND instr(imagens, ${`"${key}"`}) > 0`[0]!.n > 0;
}

export { responderEmPartes };
export type { Fonte };
