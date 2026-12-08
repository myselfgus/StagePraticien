import { Agent } from "agents";

import {
  apagarConversa,
  cortarDesde,
  criarConversa,
  prepararRefazer,
  existe,
  falaDa,
  guardarFala,
  temImagem,
  gravarAgente,
  gravarMedico,
  falhaDeLeitura,
  instrucoes,
  lerArquivo,
  listarConversas,
  memoria,
  mensagens,
  naoLidos,
  preparar,
  resumir,
  semResumo,
  todasAsMensagens,
  turnos,
  type ArquivoEnviado,
  type ConversaInfo,
  type Fonte,
  type Mensagem,
  type Sql,
} from "./conversa";
import { ferramentas } from "./ferramentas";
import { responder } from "./gemini";
import { curarComDeepSeek } from "./inicio";
import { MODELOS, modeloDe, responderCom } from "./modelos";
import { rastrearFerramentas, traceAgent, traceModel } from "./tracing";

/** Estado do DoctorAgent (vazio: a entrada agora é o UAE, com a conta Cloudflare). */
export type DoctorState = Record<string, unknown>;

export type { ArquivoEnviado, Mensagem } from "./conversa";

/** O que o PrescriberAgent do Apotheca manda para o ok antes de emitir. */
export interface ConferenciaApotheca {
  medico_id: string; chave: string; origem: string; pedido: string;
  paciente: { nome: string; slug: string | null };
  documentos: Array<{ tipo: string; itens: string[]; texto: string | null; exames: string[] | null }>;
}

/** Nome da única instância. */
export const DOCTOR = "dr-gustavo";

/**
 * DoctorAgent: o agente da página do médico (doctor.exemplo.com). Uma instância só.
 * Guarda as conversas, os arquivos enviados e a memória entre conversas; fala com o PatientAgent e o ClienteAgent
 * de cada paciente e com os workers WTM, WSM, WLS, WMM e o wai-bucket pelas ferramentas (src/ferramentas.ts).
 */
export class DoctorAgent extends Agent<Env, DoctorState> {
  initialState: DoctorState = {};

  private db(): Sql {
    const sql = this.sql.bind(this) as unknown as Sql;
    if (!this.preparado) {
      preparar(sql);
      this.preparado = true;
    }
    return sql;
  }
  private preparado = false;

  conversas(): ConversaInfo[] {
    return listarConversas(this.db());
  }

  mensagensDa(conversaId: string): Mensagem[] {
    return mensagens(this.db(), conversaId);
  }

  conversa(limite = 500): (Mensagem & { conversa: string })[] {
    return todasAsMensagens(this.db(), limite);
  }

  temImagem(key: string): boolean {
    return temImagem(this.db(), key);
  }

  private resumirPendentes(exceto: string | null): void {
    const sql = this.db();
    for (const c of semResumo(sql, exceto)) {
      this.ctx.waitUntil(resumir(sql, this.env, c).catch((e) => console.error("resumo_conversa", String(e))));
    }
  }

  /** Fala de uma resposta do agente pelo WMM (Gemini TTS). Gera uma vez e guarda a chave. */
  async falar(id: number): Promise<string | null> {
    const sql = this.db();
    const m = falaDa(sql, id);
    if (!m || !m.texto.trim()) return null;
    if (m.fala) return m.fala;
    const falado = await traceAgent("DoctorAgent", DOCTOR, null, "falar", () => responder(
      this.env,
      "Reescreva o texto abaixo para ser lido em voz alta, em português do Brasil, mantendo exatamente o mesmo conteúdo. " +
        "Sem marcação (asteriscos, listas, links, tabelas): itens viram frases; links viram o nome do site; datas e horários escritos como se fala. " +
        "Devolva só o texto.",
      [{ role: "user", parts: [{ text: m.texto.slice(0, 12_000) }] }],
      "low",
      true,
      this.env.RAPIDO_MODEL,
    ));
    const r = await (this.env.WMM as unknown as WmmRpc).generateSpeech({
      text: falado.slice(0, 12_000),
      title: `dr-doctor ${id}`,
      languageCode: "pt-BR",
      workspaceId: "dr-doctor",
      rewriteForSpeech: false,
    });
    const key = JSON.stringify(r).match(/wmm-media\/audios\/[A-Za-z0-9._-]+\.wav/)?.[0] ?? null;
    if (!key) throw new Error(`WMM sem áudio: ${JSON.stringify(r).slice(0, 300)}`);
    guardarFala(sql, id, key);
    return key;
  }

  /** Modelo da conversa escolhido na página (estado do DoctorAgent); sem escolha, CONVERSA_MODEL. */
  modeloAtual(): string {
    const m = (this.state as { modelo?: string }).modelo;
    return modeloDe(m || this.env.CONVERSA_MODEL).id;
  }

  escolherModelo(id: string): string {
    if (!MODELOS.some((m) => m.id === id)) throw new Error("modelo desconhecido");
    this.setState({ ...this.state, modelo: id });
    return id;
  }

  /**
   * Curadoria da tela de entrada: o DeepSeek V4.1 Flash (Workers AI, binding AI) decide, numa resposta só, os cartões
   * (quais aparecem, título, detalhe, cor, importância) e o texto (frase de abertura e sugestões) a partir do estado
   * do dia e dos candidatos (src/inicio.ts). Guardada pelo resumo (SHA-256) da entrada: a mesma entrada não chama o
   * modelo de novo.
   */
  async curarInicio(entrada: string): Promise<unknown | null> {
    const sql = this.db();
    sql`CREATE TABLE IF NOT EXISTS curadoria_ds (hash TEXT PRIMARY KEY, json TEXT NOT NULL, em TEXT NOT NULL)`;
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(entrada)));
    const hash = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    const guardado = sql<{ json: string }>`SELECT json FROM curadoria_ds WHERE hash = ${hash}`[0];
    if (guardado) return JSON.parse(guardado.json) as unknown;
    try {
      const r = await traceAgent("DoctorAgent", DOCTOR, null, "curarInicio", () => traceModel("@cf/deepseek-ai/deepseek-v4.1-flash-1017", () => curarComDeepSeek(this.env, entrada)));
      sql`INSERT OR REPLACE INTO curadoria_ds (hash, json, em) VALUES (${hash}, ${JSON.stringify(r)}, ${new Date().toISOString()})`;
      sql`DELETE FROM curadoria_ds WHERE em < ${new Date(Date.now() - 3 * 86_400_000).toISOString()}`;
      return r;
    } catch (e) {
      console.error("curadoria_inicio", String(e));
      return null;
    }
  }

  /** Perfil de memória do DoctorAgent (Agent Memory dr-doctor). */
  private perfil() {
    return this.env.MEMORY.getProfile(DOCTOR);
  }

  /** O que a memória de longo prazo lembra a propósito de um texto. */
  private async lembrar(texto: string): Promise<string> {
    if (!texto.trim()) return "";
    try {
      const r = await (await this.perfil()).recall(texto.slice(0, 1500), { responseLength: "medium" });
      const a = (r.answer ?? "").trim();
      return /^(no |nenhum|não há|i don)/i.test(a) ? "" : a;
    } catch (e) {
      console.error("memoria_recall", String(e));
      return "";
    }
  }

  /** Mensagem do médico e resposta entram na memória de longo prazo (uma sessão por conversa). */
  private async guardarNaMemoria(conversaId: string, pergunta: string, resposta: string): Promise<void> {
    const mensagens = [
      ...(pergunta.trim() ? [{ role: "user" as const, content: pergunta.slice(0, 30_000) }] : []),
      ...(resposta.trim() ? [{ role: "assistant" as const, content: resposta.slice(0, 30_000) }] : []),
    ];
    if (mensagens.length) await (await this.perfil()).ingest(mensagens, { sessionId: conversaId.slice(0, 64) });
  }

  // ---------- Apotheca: o ok do DoctorAgent antes de cada emissão ----------

  private tabelasApotheca(sql: Sql) {
    sql`CREATE TABLE IF NOT EXISTS apotheca_pedidos (chave TEXT PRIMARY KEY, slug TEXT, pedido TEXT, em TEXT NOT NULL)`;
    sql`CREATE TABLE IF NOT EXISTS apotheca_conferencias (id TEXT PRIMARY KEY, chave TEXT NOT NULL, origem TEXT, paciente TEXT, resumo TEXT NOT NULL, em TEXT NOT NULL)`;
  }

  /** O DoctorAgent registra o pedido que ele mesmo manda ao Apotheca (ferramenta prescrever). */
  async registrarPedidoApotheca(chave: string, slug: string | null, pedido: string): Promise<void> {
    const sql = this.db();
    this.tabelasApotheca(sql);
    sql`INSERT OR IGNORE INTO apotheca_pedidos (chave, slug, pedido, em) VALUES (${chave}, ${slug}, ${pedido.slice(0, 4000)}, ${new Date().toISOString()})`;
  }

  /**
   * O PrescriberAgent do Apotheca manda os documentos prontos antes de emitir. O DoctorAgent confere que o pedido é
   * do Dr. Gustavo (os que saíram daqui precisam estar registrados), guarda a conferência e a memória, e dá o ok.
   */
  async conferirPrescricao(c: ConferenciaApotheca): Promise<{ ok: boolean; motivo?: string; id?: string }> {
    const medico = (this.env as unknown as { APOTHECA_MEDICO?: string }).APOTHECA_MEDICO;
    if (!medico || c.medico_id !== medico) return { ok: false, motivo: "Pedido de outro médico." };
    const sql = this.db();
    this.tabelasApotheca(sql);
    if (c.origem === "doctor" && !sql`SELECT chave FROM apotheca_pedidos WHERE chave = ${c.chave}`.length)
      return { ok: false, motivo: "O DoctorAgent não fez este pedido." };
    if (!c.documentos?.length) return { ok: false, motivo: "Nenhum documento para conferir." };
    const linhas = c.documentos.map((d) => `- ${d.tipo}: ${[...(d.itens ?? []), ...(d.exames ?? []), d.texto ?? ""].filter(Boolean).join("; ").slice(0, 600)}`);
    const resumo = `Apotheca — documentos para ${c.paciente.nome}${c.paciente.slug ? ` (${c.paciente.slug})` : ""}, pedido por ${c.origem}: "${c.pedido.slice(0, 500)}"\n${linhas.join("\n")}`;
    const id = crypto.randomUUID();
    sql`INSERT INTO apotheca_conferencias (id, chave, origem, paciente, resumo, em) VALUES (${id}, ${c.chave}, ${c.origem}, ${c.paciente.slug ?? c.paciente.nome}, ${resumo}, ${new Date().toISOString()})`;
    this.ctx.waitUntil(
      (async () => (await this.perfil()).remember({ content: `Conferi e dei o ok para emissão no Apotheca. ${resumo}`.slice(0, 4000), sessionId: "apotheca" }))().catch((e) => console.error("memoria_apotheca", String(e))),
    );
    return { ok: true, id };
  }

  /** Conferências dadas ao Apotheca, da mais nova para a mais antiga. */
  async conferenciasApotheca(limite = 50): Promise<{ id: string; chave: string; origem: string; paciente: string; resumo: string; em: string }[]> {
    const sql = this.db();
    this.tabelasApotheca(sql);
    return sql<{ id: string; chave: string; origem: string; paciente: string; resumo: string; em: string }>`SELECT id, chave, origem, paciente, resumo, em FROM apotheca_conferencias ORDER BY em DESC LIMIT ${Math.min(Math.max(1, limite), 200)}`;
  }

  /** Resumo da memória de longo prazo (para a página). */
  async memoriaResumo(): Promise<string> {
    const p = await this.perfil();
    const { summary } = await p.getSummary();
    if (summary.trim() && !/^no memories/i.test(summary.trim())) return summary;
    const { memories } = await p.list({ limit: 50 });
    return memories.length ? memories.map((m) => `- ${m.summary}`).join("\n") : "A memória ainda está vazia.";
  }

  /** Memórias guardadas (Agent Memory dr-doctor), da mais nova para a mais antiga. */
  async memorias(): Promise<{ id: string; resumo: string; tipo: string; em: string }[]> {
    const p = await this.perfil();
    const out: { id: string; resumo: string; tipo: string; em: string }[] = [];
    let cursor: string | undefined;
    do {
      const r = await p.list({ limit: 200, ...(cursor ? { cursor } : {}) });
      for (const m of r.memories) out.push({ id: m.id, resumo: m.summary, tipo: String(m.type), em: new Date(m.createdAt).toISOString() });
      cursor = (r as { cursor?: string | null }).cursor ?? undefined;
    } while (cursor && out.length < 1000);
    return out.sort((a, b) => b.em.localeCompare(a.em));
  }

  /** Apaga uma memória guardada (pedido do Dr. Gustavo em Configurações). */
  async apagarMemoria(id: string): Promise<boolean> {
    await (await this.perfil()).delete(id);
    return true;
  }

  /** Respostas em andamento, por conversa (para o botão de parar). */
  private emCurso = new Map<string, AbortController>();

  /** Para a resposta em andamento desta conversa. O que já foi escrito fica guardado. */
  parar(conversaId: string): boolean {
    const c = this.emCurso.get(conversaId);
    if (!c) return false;
    c.abort();
    return true;
  }

  /** Apaga a conversa da página. Ela continua guardada, marcada como apagada (nada é apagado de vez). */
  apagarConversa(conversaId: string): boolean {
    this.parar(conversaId);
    return apagarConversa(this.db(), conversaId);
  }

  /**
   * Mensagem do médico. Stream SSE: {conversaId, eu}, {usando}, {t}, {imagem}, {fontes}, {fim}, {erro}.
   * `editar` = id de uma mensagem dele: ela e o que veio depois saem da conversa e entra o texto novo.
   * `refazer` = responde de novo à última mensagem dele.
   */
  conversar(input: {
    conversaId: string | null;
    texto: string;
    arquivo?: ArquivoEnviado | null;
    dados: string;
    editar?: number | null;
    refazer?: boolean;
  }): ReadableStream<Uint8Array> {
    const sql = this.db();
    let texto = input.texto.trim().slice(0, 20_000);
    let arquivo = input.arquivo ?? null;
    let conversaId: string;
    let idMedico: number;
    if (input.refazer) {
      if (!input.conversaId || !existe(sql, input.conversaId)) throw new Error("conversa não encontrada");
      const u = prepararRefazer(sql, input.conversaId);
      if (!u) throw new Error("não há mensagem para responder de novo");
      conversaId = input.conversaId;
      idMedico = u.id;
      texto = u.texto;
      arquivo = null;
    } else {
      if (input.editar && input.conversaId && existe(sql, input.conversaId)) {
        const corte = cortarDesde(sql, input.conversaId, input.editar);
        if (!corte) throw new Error("mensagem não encontrada");
        arquivo = arquivo ?? corte.arquivo;
      }
      if (!texto && !arquivo) throw new Error("mensagem vazia");
      conversaId = input.conversaId && existe(sql, input.conversaId) ? input.conversaId : criarConversa(sql);
      idMedico = gravarMedico(sql, conversaId, texto, arquivo);
    }
    const enc = new TextEncoder();
    const env = this.env;
    this.emCurso.get(conversaId)?.abort();
    const parada = new AbortController();
    this.emCurso.set(conversaId, parada);
    let aberto = true;

    return new ReadableStream<Uint8Array>({
      start: (ctrl) => traceAgent("DoctorAgent", DOCTOR, conversaId, input.refazer ? "refazer" : "conversar", async () => {
        const evento = (o: unknown) => {
          if (!aberto) return;
          try {
            ctrl.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
          } catch {
            aberto = false;
          }
        };
        let resposta = "";
        let fontes: Fonte[] = [];
        let modelo = "";
        let reserva = false;
        const imagens: string[] = [];
        try {
          evento({ conversaId, eu: idMedico });
          const modeloId = this.modeloAtual();
          const m = modeloDe(modeloId);
          const sistema = instrucoes(`${input.dados}\n\nMODELO DESTA RESPOSTA\n${m.nome} (${m.grupo}).`, memoria(sql, conversaId), await this.lembrar(texto));
          const tools = rastrearFerramentas(ferramentas(env, {
            aoGerarImagem: (key) => {
              if (imagens.includes(key)) return;
              imagens.push(key);
              evento({ imagem: key });
            },
          }));
          const conversaTurnos = await turnos(sql, env, conversaId);
          await traceModel(modeloId, async () => {
          for await (const p of responderCom(env, modeloId, sistema, conversaTurnos, tools, parada.signal)) {
            if (p.pensando && !resposta) evento({ usando: "pensando" });
            if (p.ferramenta) evento({ usando: p.ferramenta });
            if (p.texto) {
              resposta += p.texto;
              evento({ t: p.texto });
            }
            if (p.fontes) fontes = p.fontes;
            if (p.modelo) modelo = p.modelo;
            if (p.reserva) reserva = true;
          }
          });
        } catch (e) {
          if (!parada.signal.aborted) {
            console.error("conversa_gemini", String(e));
            if (!resposta) resposta = `Não consegui responder agora (${String(e).slice(0, 300)}).`;
            evento({ erro: resposta });
          }
        }
        if (this.emCurso.get(conversaId) === parada) this.emCurso.delete(conversaId);
        const parado = parada.signal.aborted;
        const m = resposta.trim() || imagens.length ? gravarAgente(sql, conversaId, resposta.trim(), fontes, imagens) : null;
        if (fontes.length) evento({ fontes });
        const info = listarConversas(sql).find((c) => c.id === conversaId);
        evento({ fim: { id: m?.id ?? null, conversaId, titulo: info?.titulo ?? "Conversa", modelo, reserva, parado } });
        if (aberto) {
          try {
            ctrl.close();
          } catch {
            /* já fechado */
          }
        }
        // Um arquivo por vez: três leituras grandes juntas, logo depois da resposta, disputavam a mesma cota do modelo.
        // A falha fica registrada e o arquivo espera antes de ser tentado de novo (não volta a cada conversa).
        const pendentes = naoLidos(sql);
        if (pendentes.length) {
          this.ctx.waitUntil((async () => {
            for (const a of pendentes) {
              try {
                await lerArquivo(sql, env, a);
              } catch (e) {
                falhaDeLeitura(sql, a.key);
                console.error("ler_arquivo", a.nome, String(e).slice(0, 500));
              }
            }
          })());
        }
        if (m && !input.refazer) {
          const pergunta = arquivo ? `${texto}${texto ? "\n" : ""}[arquivo enviado: ${arquivo.nome}, ${arquivo.key}]` : texto;
          this.ctx.waitUntil(this.guardarNaMemoria(conversaId, pergunta, resposta).catch((e) => console.error("memoria_ingest", String(e))));
        }
        this.resumirPendentes(conversaId);
      }),
      cancel: () => {
        aberto = false;
        parada.abort();
      },
    });
  }
}
