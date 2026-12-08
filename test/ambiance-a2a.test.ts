import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "agents" || specifier === "@cloudflare/puppeteer" || specifier.startsWith("cloudflare:")) {
      return { url: "data:text/javascript,export default {}; export const getAgentByName = async () => ({});", shortCircuit: true };
    }
    if (specifier.startsWith("./") && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes("/src/")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { lerTarefa, pedidoA2A, pedirAoAmbiance } = await import("../src/ambiance-a2a.ts");
const { ferramentas } = await import("../src/ferramentas.ts");

function tarefa(state: string, texto: string, dados: Record<string, unknown>) {
  return {
    jsonrpc: "2.0",
    id: "1",
    result: {
      kind: "task",
      id: "t-1",
      contextId: "c-1",
      status: { state, message: { kind: "message", role: "agent", parts: [{ kind: "text", text: texto }], messageId: "m" } },
      artifacts: [{ artifactId: "a", name: "resultado", parts: [{ kind: "data", data: dados }] }],
    },
  };
}

function ambianceFalso(opcoes: { a2a?: (req: Request) => Promise<Response> } = {}) {
  const chamadas = { a2a: [] as unknown[], liberar: [] as unknown[], encerrar: [] as unknown[] };
  const amb = {
    async a2a(req: Request) {
      const corpo = await req.clone().json();
      chamadas.a2a.push(corpo);
      if (opcoes.a2a) return opcoes.a2a(req);
      const data = corpo.params.message.parts[0].data;
      return Response.json(
        tarefa("completed", data.acao === "liberar" ? "Liberei a consulta de Maria." : "Encerrei a consulta de Maria.", {
          acao: data.acao,
          ok: true,
          consulta: { id: "cons-000001", pacienteNome: "Maria" },
        }),
      );
    },
    async liberarConsulta(a: unknown) {
      chamadas.liberar.push(a);
      return { ok: true, texto: "Liberei (RPC).", consulta: { id: "cons-000001", pacienteNome: "Maria" } };
    },
    async encerrarConsulta(a: unknown) {
      chamadas.encerrar.push(a);
      return { ok: true, texto: "Encerrei (RPC)." };
    },
  };
  return { amb, chamadas };
}

test("pedido A2A: JSON-RPC message/send com o comando numa parte data", async () => {
  const r = pedidoA2A({ acao: "liberar", pacienteId: "maria-souza" }, "x");
  assert.equal(r.url, "https://s-ambiance.internal/a2a");
  const j = await r.json();
  assert.equal(j.jsonrpc, "2.0");
  assert.equal(j.method, "message/send");
  assert.equal(j.params.message.role, "user");
  assert.deepEqual(j.params.message.parts, [{ kind: "data", data: { acao: "liberar", pacienteId: "maria-souza" } }]);
});

test("tarefa completed/failed e erro JSON-RPC", () => {
  const ok = lerTarefa(tarefa("completed", "Liberei.", { consulta: { id: "cons-000001", pacienteNome: "Maria" }, aviso: "x" }));
  assert.deepEqual(ok, { ok: true, texto: "Liberei.", aviso: "x", consultaId: "cons-000001", link: "/area/ambiance/consulta/cons-000001", paciente: "Maria" });
  assert.equal(lerTarefa(tarefa("failed", "A agenda não encerrou.", {})).ok, false);
  assert.deepEqual(lerTarefa({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Comando inválido" } }), { ok: false, texto: "Comando inválido" });
  assert.throws(() => lerTarefa({ ok: true }));
});

test("A2A primeiro; se o transporte falha, RPC", async () => {
  const { amb, chamadas } = ambianceFalso();
  const r = await pedirAoAmbiance(amb, { acao: "liberar", consultaId: "cons-000001" });
  assert.equal(r.via, "a2a");
  assert.equal(r.ok, true);
  assert.equal(chamadas.liberar.length, 0);

  const orig = console.error;
  console.error = () => {};
  try {
    const caiu = ambianceFalso({ a2a: async () => new Response("x", { status: 500 }) });
    const r2 = await pedirAoAmbiance(caiu.amb, { acao: "encerrar", consultaId: "cons-000001" });
    assert.equal(r2.via, "rpc");
    assert.equal(r2.texto, "Encerrei (RPC).");
    assert.deepEqual(caiu.chamadas.encerrar, [{ consultaId: "cons-000001" }]);
  } finally {
    console.error = orig;
  }
});

test("ferramentas liberar_consulta e encerrar_consulta do DoctorAgent", async () => {
  const { amb, chamadas } = ambianceFalso();
  const lista = ferramentas({ AMBIANCE: amb } as never);
  const liberar = lista.find((f: { nome: string }) => f.nome === "liberar_consulta")!;
  const encerrar = lista.find((f: { nome: string }) => f.nome === "encerrar_consulta")!;
  assert.ok(liberar && encerrar);
  assert.deepEqual(await liberar.executar({}), { erro: "Informe consultaId ou slug." });
  assert.deepEqual(await liberar.executar({ slug: "Maria Souza" }), { erro: "slug inválido." });
  const r = (await liberar.executar({ slug: "maria-souza" })) as { ok: boolean; link: string };
  assert.equal(r.ok, true);
  assert.equal(r.link, "/area/ambiance/consulta/cons-000001");
  assert.deepEqual((chamadas.a2a[0] as { params: { message: { parts: unknown[] } } }).params.message.parts, [{ kind: "data", data: { acao: "liberar", pacienteId: "maria-souza" } }]);
  assert.deepEqual(await encerrar.executar({}), { erro: "Informe consultaId." });
  const e = (await encerrar.executar({ consultaId: "cons-000001" })) as { ok: boolean; texto: string };
  assert.equal(e.texto, "Encerrei a consulta de Maria.");
});
