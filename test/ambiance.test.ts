import assert from "node:assert/strict";
import { test } from "node:test";

import { AMBIANCE_ALLOW, cabecalhosDaResposta, rotaAmbiance } from "../src/ambiancerotas.ts";

type Chamada = { request: Request; email: string; base: string };

function ambiente() {
  const chamadas: Chamada[] = [];
  const env = {
    AMBIANCE: {
      async medico(request: Request, email: string, base: string): Promise<Response> {
        chamadas.push({ request, email, base });
        return new Response("<p>Ambiance</p>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY", "X-Teste": "1" } });
      },
    },
  } as unknown as Env;
  return { env, chamadas };
}

const comSessao = async () => ({ email: "medico@x" });
const semSessao = async () => null;
const O = "https://doctor.x";

test("sem sessão: 401 e nada vai ao Ambiance", async () => {
  const { env, chamadas } = ambiente();
  const req = new Request(O + "/area/ambiance");
  const r = await rotaAmbiance(req, env, new URL(req.url), semSessao);
  assert.equal(r?.status, 401);
  assert.equal(chamadas.length, 0);
});

test("POST com Origin de outro site: 403 e nada vai ao Ambiance", async () => {
  const { env, chamadas } = ambiente();
  const req = new Request(O + "/area/ambiance/api/consultas/abc/abrir", { method: "POST", headers: { Origin: "https://outro.x" }, body: "{}" });
  const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
  assert.equal(r?.status, 403);
  assert.equal(chamadas.length, 0);
});

test("POST do mesmo site passa ao Ambiance", async () => {
  const { env, chamadas } = ambiente();
  const req = new Request(O + "/area/ambiance/api/consultas/abc/abrir", { method: "POST", headers: { Origin: O }, body: "{}" });
  const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
  assert.equal(r?.status, 200);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0]!.request.method, "POST");
});

test("GET com sessão: repassa com o e-mail e a base /area/ambiance; X-Frame-Options vira SAMEORIGIN", async () => {
  const { env, chamadas } = ambiente();
  const req = new Request(O + "/area/ambiance/consulta/abc");
  const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
  assert.ok(r);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0]!.email, "medico@x");
  assert.equal(chamadas[0]!.base, "/area/ambiance");
  assert.equal(new URL(chamadas[0]!.request.url).pathname, "/area/ambiance/consulta/abc");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(r.headers.get("X-Teste"), "1");
  assert.equal(await r.text(), "<p>Ambiance</p>");
});

test("outros caminhos não são do Ambiance", async () => {
  const { env, chamadas } = ambiente();
  for (const p of ["/area/ambianceX", "/area/agenda", "/area"]) {
    const req = new Request(O + p);
    assert.equal(await rotaAmbiance(req, env, new URL(req.url), comSessao), null);
  }
  assert.equal(chamadas.length, 0);
});

test("POST de arquivo: o corpo segue em streaming (não é lido antes), com content-length, sem Cookie nem Authorization", async () => {
  const pedacos = [new Uint8Array(64 * 1024).fill(1), new Uint8Array(64 * 1024).fill(2), new Uint8Array(10).fill(3)];
  const total = pedacos.reduce((a, p) => a + p.length, 0);
  let lidos = 0;
  const corpo = new ReadableStream<Uint8Array>({
    pull(c) {
      const p = pedacos[lidos++];
      if (p) c.enqueue(p); else c.close();
    },
  });
  let lidosAntesDoAmbiance = -1, bytes = 0;
  const vistos: Record<string, string | null> = {};
  const env = {
    AMBIANCE: {
      async medico(request: Request): Promise<Response> {
        lidosAntesDoAmbiance = lidos;
        for (const h of ["content-length", "content-type", "cookie", "authorization", "origin"]) vistos[h] = request.headers.get(h);
        const leitor = request.body!.getReader();
        for (;;) { const { done, value } = await leitor.read(); if (done) break; bytes += value.length; }
        return Response.json({ jobId: "j1" }, { headers: { "Set-Cookie": "uae_medico=x; Path=/", "X-Frame-Options": "SAMEORIGIN" } });
      },
    },
  } as unknown as Env;
  const req = new Request(O + "/area/ambiance/api/consultas/abc/arquivo", {
    method: "POST",
    headers: { Origin: O, "Content-Type": "audio/mp4", "Content-Length": String(total), Cookie: "uae_medico=segredo; icones=solar", Authorization: "Bearer x" },
    body: corpo,
    duplex: "half",
  } as RequestInit);
  const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
  assert.equal(r?.status, 200);
  assert.ok(lidosAntesDoAmbiance <= 1, `no máximo o primeiro pedaço (do próprio stream) antes do Ambiance; foram ${lidosAntesDoAmbiance}`);
  assert.equal(bytes, total);
  assert.equal(vistos["content-length"], String(total));
  assert.equal(vistos["content-type"], "audio/mp4");
  assert.equal(vistos.cookie, null);
  assert.equal(vistos.authorization, null);
  assert.equal(vistos.origin, O);
  assert.equal(r!.headers.get("Set-Cookie"), null, "o Ambiance não grava cookie no endereço da página do médico");
});

test("PUT da cópia: método, caminho e corpo seguem iguais", async () => {
  const { env, chamadas } = ambiente();
  const dados = new Uint8Array([1, 2, 3, 4, 5]);
  const req = new Request(O + "/area/ambiance/api/consultas/abc/copia/7", { method: "PUT", headers: { Origin: O, "Content-Type": "audio/webm", "Content-Length": "5" }, body: dados });
  const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
  assert.equal(r?.status, 200);
  const c = chamadas[0]!;
  assert.equal(c.request.method, "PUT");
  assert.equal(new URL(c.request.url).pathname, "/area/ambiance/api/consultas/abc/copia/7");
  assert.equal(c.request.headers.get("content-length"), "5");
  assert.deepEqual(new Uint8Array(await c.request.arrayBuffer()), dados);
});

test("cabeçalhos da resposta: DENY vira SAMEORIGIN, frame-ancestors 'none' vira 'self', o resto fica", () => {
  const h = cabecalhosDaResposta(new Headers({
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; script-src 'self'",
    "Set-Cookie": "a=b",
    "Cache-Control": "no-store",
  }));
  assert.equal(h.get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(h.get("Content-Security-Policy"), "default-src 'self'; frame-ancestors 'self'; script-src 'self'");
  assert.equal(h.get("Set-Cookie"), null);
  assert.equal(h.get("Cache-Control"), "no-store");
  // Valor que não é DENY nem 'none' não é mexido (não fica mais aberto do que veio).
  const h2 = cabecalhosDaResposta(new Headers({ "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'" }));
  assert.equal(h2.get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(h2.get("Content-Security-Policy"), "frame-ancestors 'self'");
});

test("permissões do iframe do Ambiance: câmera, microfone, tela, som, tela acesa e tela cheia", () => {
  const lista = AMBIANCE_ALLOW.split(";").map((s) => s.trim());
  for (const p of ["camera", "microphone", "display-capture", "autoplay", "screen-wake-lock", "fullscreen"]) assert.ok(lista.includes(p), p);
});

/**
 * Cópia da regra do dr-ambiance (src/rotas.ts origemPermitida, run run-000b220f, 05/12/2026): envio (não GET/HEAD) só com
 * Origin igual à origem do endereço pedido; sem Origin, só com Sec-Fetch-Site same-origin. Copiada porque o dr-ambiance
 * é outro projeto e não dá para importar daqui. Se a regra mudar lá, mudar aqui também.
 */
function origemPermitidaDoAmbiance(request: Request, url: URL): boolean {
  const origem = request.headers.get("Origin");
  if (origem) return origem === url.origin;
  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}

test("POST do iframe (mesmo site) passa na regra de Origin do dr-ambiance depois do repasse", async () => {
  const casos: { nome: string; headers: Record<string, string>; passa: boolean }[] = [
    { nome: "Origin do doctor", headers: { Origin: O, "Sec-Fetch-Site": "same-origin" }, passa: true },
    { nome: "sem Origin, Sec-Fetch-Site same-origin", headers: { "Sec-Fetch-Site": "same-origin" }, passa: true },
    { nome: "sem Origin, Sec-Fetch-Site cross-site", headers: { "Sec-Fetch-Site": "cross-site" }, passa: false },
    { nome: "sem Origin nem Sec-Fetch-Site", headers: {}, passa: false },
  ];
  for (const c of casos) {
    const { env, chamadas } = ambiente();
    const req = new Request(O + "/area/ambiance/api/consultas/abc/encerrar", {
      method: "POST",
      headers: { ...c.headers, Cookie: "uae_medico=segredo", "Content-Type": "application/json" },
      body: "{}",
    });
    const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
    assert.equal(r?.status, 200, c.nome);
    const repassado = chamadas[0]!.request;
    // O dr-ambiance vê o endereço do doctor e os mesmos Origin e Sec-Fetch-Site que o navegador mandou.
    assert.equal(new URL(repassado.url).origin, O, c.nome);
    assert.equal(repassado.headers.get("Origin"), req.headers.get("Origin"), c.nome);
    assert.equal(repassado.headers.get("Sec-Fetch-Site"), req.headers.get("Sec-Fetch-Site"), c.nome);
    assert.equal(repassado.headers.get("Cookie"), null, c.nome);
    assert.equal(origemPermitidaDoAmbiance(repassado, new URL(repassado.url)), c.passa, c.nome);
  }
});

test("POST com Origin de outro site não chega ao dr-ambiance (e lá também seria recusado)", async () => {
  const { env, chamadas } = ambiente();
  const req = new Request(O + "/area/ambiance/api/consultas/abc/encerrar", { method: "POST", headers: { Origin: "https://ambiance.exemplo.org", "Sec-Fetch-Site": "cross-site" }, body: "{}" });
  const r = await rotaAmbiance(req, env, new URL(req.url), comSessao);
  assert.equal(r?.status, 403);
  assert.equal(chamadas.length, 0);
  assert.equal(origemPermitidaDoAmbiance(req, new URL(req.url)), false);
});
