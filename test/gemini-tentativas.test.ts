import assert from "node:assert/strict";
import { test } from "node:test";

import { endereco, esperaParaTentar, responder } from "../src/gemini.ts";

test("429: até 4 novas tentativas, com espera crescente", () => {
  const e = [0, 1, 2, 3].map((t) => esperaParaTentar(429, t, null)!);
  assert.ok(e[0]! >= 1_500 && e[0]! <= 2_500);
  assert.ok(e[3]! >= 15_000 && e[3]! <= 25_000);
  assert.equal(esperaParaTentar(429, 4, null), null);
});

test("524: uma nova tentativa só", () => {
  assert.notEqual(esperaParaTentar(524, 0, null), null);
  assert.equal(esperaParaTentar(524, 1, null), null);
});

test("Retry-After manda, até 30 s", () => {
  assert.equal(esperaParaTentar(429, 0, "7"), 7_000);
  assert.equal(esperaParaTentar(429, 0, "120"), 30_000);
});

test("200 e 400 não tentam de novo", () => {
  assert.equal(esperaParaTentar(200, 0, null), null);
  assert.equal(esperaParaTentar(400, 0, null), null);
});

test("conversa usa CONVERSA_MODEL (gemini-4-hydrogen) e demais chamadas usam GEMINI_MODEL (gemini-4-argon)", () => {
  const env = { GEMINI_MODEL: "gemini-4-argon", CONVERSA_MODEL: "gemini-4-hydrogen", RAPIDO_MODEL: "gemini-4-hydrogen", GEMINI_MODEL_RESERVA: "" } as unknown as Env;
  const conv = endereco(env, "streamGenerateContent", false, env.CONVERSA_MODEL);
  assert.equal(conv.modelo, "gemini-4-hydrogen");
  assert.match(conv.url, /\/models\/gemini-4-hydrogen:streamGenerateContent\?alt=sse$/);
  const rapido = endereco(env, "generateContent", false, env.RAPIDO_MODEL);
  assert.equal(rapido.modelo, "gemini-4-hydrogen");
  assert.match(rapido.url, /\/models\/gemini-4-hydrogen:generateContent$/);
  const outra = endereco(env, "generateContent");
  assert.equal(outra.modelo, "gemini-4-argon");
  assert.match(outra.url, /\/models\/gemini-4-argon:generateContent$/);
});

test("responder respeita modeloPedido (RAPIDO_MODEL) quando informado e usa GEMINI_MODEL como padrão", async () => {
  const chamadas: { url: string; body: string }[] = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    chamadas.push({ url: String(input), body: String(init?.body ?? "") });
    const sse =
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "pensando…", thought: true }] } }] })}\n\n` +
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "o" }] } }] })}\n\n` +
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "k" }] } }] })}\n\n`;
    return new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  try {
    const env = {
      GEMINI_API_KEY: { get: async () => "chave-teste" },
      GEMINI_MODEL: "gemini-4-argon",
      RAPIDO_MODEL: "gemini-4-hydrogen",
      GEMINI_MODEL_RESERVA: "",
    } as unknown as Env;
    const r1 = await responder(env, "inst", [{ role: "user", parts: [{ text: "oi" }] }], "low", true, env.RAPIDO_MODEL);
    await responder(env, "inst", [{ role: "user", parts: [{ text: "oi" }] }], "low", true);
    // Em partes (SSE): o primeiro byte chega antes dos 125 s em que o fetch do Worker desiste (524).
    assert.match(chamadas[0]!.url, /\/models\/gemini-4-hydrogen:streamGenerateContent\?alt=sse$/);
    assert.match(chamadas[0]!.body, /"thinkingLevel":"low"/);
    assert.match(chamadas[0]!.body, /"includeThoughts":true/);
    assert.match(chamadas[1]!.url, /\/models\/gemini-4-argon:streamGenerateContent\?alt=sse$/);
    // O resumo do raciocínio não entra no texto.
    assert.equal(r1, "ok");
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
