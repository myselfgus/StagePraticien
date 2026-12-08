/**
 * Conversar com o PatientAgent de um paciente (worker wsk) pela página do médico: o pedido do navegador
 * em /area/agente/<slug> vai direto ao Durable Object dele, com o mesmo caminho que o wsk usa
 * (/agents/patient-agent/<slug>) — aqui e em ask.exemplo.dev é a mesma conversa. A barreira é a sessão
 * do médico (UAE), conferida no fluxo de /area antes de chegar aqui; aqui só se confere o slug e a pasta
 * patients/<slug>/ no wai-bucket. WebSocket (Upgrade) e HTTP passam do mesmo jeito.
 *
 * Também: os modelos do PatientAgent (WskRPC.models, para o seletor da página) e o anexo do aparelho —
 * o mesmo critério do wsk: áudio na pasta da consulta do dia, o resto em arquivos/<tipo>/ (gravado pelo PatientAgent), sem sobrescrever
 * (nome já usado ganha -2, -3…), devolvendo o caminho citável na mensagem.
 */

import { getAgentByName } from "agents";
import { Pasta } from "./pasta";
import { tipoDoArquivo } from "./arquivos";
import { responder } from "./gemini";
import { ehTipoArquivo, tipoPeloNome } from "./envio";

const AUDIO_EXT = /\.(m4a|mp3|wav|aac|ogg|opus|webm|flac|mp4|mov)$/i;

const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status, headers: { "Cache-Control": "no-store" } });

export async function rotasAgente(env: Env, request: Request, url: URL): Promise<Response | null> {
  const { pathname } = url;
  if (!pathname.startsWith("/area/agente/")) return null;

  // Modelos do PatientAgent (a lista do wsk): para o seletor da conversa.
  if (pathname === "/area/agente/modelos" && request.method === "GET") {
    const w = env.WSK as unknown as { models(): Promise<{ key: string; label: string }[]> };
    try {
      return Response.json({ modelos: await w.models() }, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return erro("Não consegui ler os modelos agora.", 502);
    }
  }

  const m = /^\/area\/agente\/([A-Za-z0-9._-]{1,120})(\/.*)?$/.exec(pathname);
  if (!m) return erro("Paciente não encontrado.", 404);
  let slug: string;
  try {
    slug = decodeURIComponent(m[1]!);
  } catch {
    return erro("Paciente não encontrado.", 404);
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(slug) || slug.includes("..")) return erro("Paciente não encontrado.", 404);

  // Anexo do aparelho: o arquivo no corpo, o nome em ?nome=.
  if (m[2] === "/anexo" && request.method === "PUT") return anexo(env, request, url, slug);

  // Fala de um trecho da resposta (WMM): o áudio fica no wai-bucket, por trecho, para não gerar de novo.
  if (m[2] === "/falar" && request.method === "POST") return falarTrecho(env, request, slug);

  // O PatientAgent só existe para pasta de paciente.
  if (!(await new Pasta(env.BUCKET, slug).existe())) return erro(`Não há pasta patients/${slug}/.`, 404);

  // Repasse direto ao Durable Object, com o caminho que o wsk espera.
  const stub = await getAgentByName(env.PatientAgent as never, slug);
  const alvo = new URL(request.url);
  alvo.pathname = `/agents/patient-agent/${slug}${m[2] ?? ""}`;
  return stub.fetch(new Request(alvo, request));
}

/** Anexo do aparelho para a pasta do paciente: igual ao wsk (routes.ts do wsk). */
async function anexo(env: Env, request: Request, url: URL, slug: string): Promise<Response> {
  const pasta = new Pasta(env.BUCKET, slug);
  if (!(await pasta.existe())) return erro(`Não há pasta patients/${slug}/.`, 404);
  const nome = (url.searchParams.get("nome") ?? "").replace(/[\\/\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(-150).trim();
  if (!nome || nome.startsWith(".") || !/\.[A-Za-z0-9]{1,8}$/.test(nome)) return erro("Nome de arquivo inválido.", 400);
  const tamanho = Number(request.headers.get("content-length") ?? "");
  if (!request.body || !Number.isFinite(tamanho) || tamanho <= 0) return erro("Envie o arquivo no corpo, com content-length.", 411);
  if (tamanho > 500 * 1024 * 1024) return erro("Arquivo grande demais (limite de 500 MB).", 413);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: env.TIMEZONE || "America/Sao_Paulo" }).format(new Date());
  const audio = AUDIO_EXT.test(nome);
  if (!audio) {
    // Documento: arquivos/<tipo>/ pelo PatientAgent (wsk), tipo pelo nome (ou ?tipo=).
    const t = url.searchParams.get("tipo");
    const tipoPasta = ehTipoArquivo(t) ? t : tipoPeloNome(nome);
    const wsk = env.WSK as unknown as { guardarArquivo(p: { slug: string; tipo?: string; nome: string; conteudo: ArrayBuffer; contentType?: string; origem: string }): Promise<{ key: string; bytes: number }> };
    const g = await wsk.guardarArquivo({ slug, tipo: tipoPasta, nome: `${hoje}-${nome}`, conteudo: await request.arrayBuffer(), contentType: request.headers.get("content-type") || tipoDoArquivo(nome, "") || undefined, origem: "medico" });
    return Response.json({ caminho: g.key.slice(pasta.base.length), chave: g.key, bytes: g.bytes, audio: false }, { status: 201, headers: { "Cache-Control": "no-store" } });
  }
  const dir = `${await pasta.consultaDoDia(hoje)}/`;
  const ponto = nome.lastIndexOf(".");
  const tronco = audio ? nome.slice(0, ponto) : `${hoje}-${nome.slice(0, ponto)}`;
  const ext = nome.slice(ponto);
  // Escolhe um nome livre antes de gravar: o corpo é um stream e só pode ser lido uma vez.
  let rel: string | null = null;
  for (let n = 1; n <= 9 && !rel; n++) {
    const candidato = `${dir}${tronco}${n === 1 ? "" : `-${n}`}${ext}`;
    if (!(await env.BUCKET.head(pasta.base + candidato))) rel = candidato;
  }
  if (!rel) return erro("Já existem arquivos demais com esse nome.", 409);
  const tipo = request.headers.get("content-type") || tipoDoArquivo(nome, "") || "application/octet-stream";
  const corpo = typeof FixedLengthStream === "undefined" ? request.body : request.body.pipeThrough(new FixedLengthStream(tamanho));
  await env.BUCKET.put(pasta.base + rel, corpo, {
    httpMetadata: { contentType: tipo },
    customMetadata: { origem: "pagina-do-medico", nomeOriginal: nome.slice(0, 200), slug, enviadoEm: new Date().toISOString() },
  });
  return Response.json({ caminho: rel, chave: pasta.base + rel, bytes: tamanho, audio }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

/**
 * Ouvir uma resposta do PatientAgent: um trecho do texto no corpo, o áudio (WMM, Gemini TTS) no wai-bucket.
 * Cada trecho é gravado uma vez (medico/falas-paciente/<sha>.wav) — o mesmo trecho pedida de novo sai do cache.
 */
async function falarTrecho(env: Env, request: Request, slug: string): Promise<Response> {
  let texto = "";
  try {
    const j = (await request.json()) as { texto?: unknown };
    texto = String(j?.texto ?? "");
  } catch {
    texto = "";
  }
  texto = texto.trim().slice(0, 6_000);
  if (!texto) return erro("Informe o texto do trecho.", 400);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${slug}\u0000${texto}`))))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const chave = `medico/falas-paciente/${hash}.wav`;
  if (await env.BUCKET.head(chave)) return Response.json({ chave }, { headers: { "Cache-Control": "no-store" } });

  const falado = await responder(
    env,
    "Reescreva o texto abaixo para ser lido em voz alta, em português do Brasil, mantendo exatamente o mesmo conteúdo. " +
      "Sem marcação (asteriscos, listas, links, tabelas): itens viram frases; links viram o nome do site; datas e horários escritos como se fala. " +
      "Devolva só o texto.",
    [{ role: "user", parts: [{ text: texto }] }],
    "low",
    true,
    env.RAPIDO_MODEL,
  );
  const r = await (env.WMM as unknown as { generateSpeech(i: Record<string, unknown>): Promise<unknown> }).generateSpeech({
    text: falado.slice(0, 12_000),
    title: `paciente ${slug.slice(0, 60)} ${hash.slice(0, 10)}`,
    languageCode: "pt-BR",
    workspaceId: "dr-doctor",
    rewriteForSpeech: false,
  });
  const gerado = JSON.stringify(r).match(/wmm-media\/audios\/[A-Za-z0-9._-]+\.wav/)?.[0];
  if (!gerado) return erro("Não consegui gerar o áudio agora.", 502);
  const obj = await env.BUCKET.get(gerado);
  if (!obj) return erro("Não encontrei o áudio gerado.", 502);
  await env.BUCKET.put(chave, obj.body, { httpMetadata: { contentType: "audio/wav" } });
  return Response.json({ chave }, { headers: { "Cache-Control": "no-store" } });
}
