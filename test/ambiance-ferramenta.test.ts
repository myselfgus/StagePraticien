import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

import type { LinhaGravacao, SalaAberta } from "../src/ambiancerotas.ts";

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

const { ferramentas } = await import("../src/ferramentas.ts");

function ambienteFalso(opcoes: {
  semAmbiance?: boolean;
  cadastros?: Record<string, string | null>;
  salas?: SalaAberta[];
  gravacoes?: LinhaGravacao[];
  erro?: Error;
} = {}) {
  const chamadas = {
    salasAbertas: 0,
    abrirSala: [] as { userId: string }[],
    gravacoes: [] as { slug?: string; limite?: number }[],
    sql: [] as { query: string; args: unknown[] }[],
  };
  const cadastros = opcoes.cadastros ?? { "laura-mendes-cardoso": "u-laura", "sem-user": null };
  const env: Record<string, unknown> = {
    DB: {
      prepare(query: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async first<T>() {
                chamadas.sql.push({ query, args });
                const slug = String(args[0] ?? "");
                if (!Object.hasOwn(cadastros, slug)) return null as T;
                return { user_id: cadastros[slug] } as T;
              },
            };
          },
        };
      },
    },
  };
  if (!opcoes.semAmbiance) {
    env.AMBIANCE = {
      async medico() {
        return new Response("ok");
      },
      async salasAbertas(): Promise<SalaAberta[]> {
        chamadas.salasAbertas++;
        if (opcoes.erro) throw opcoes.erro;
        return opcoes.salas ?? [{ id: "c1", nome: "Laura Mendes Cardoso", desde: "2026-12-05T14:00:00Z", link: "/area/ambiance/consulta/c1" }];
      },
      async abrirSala(a: { userId: string }): Promise<{ consultaId: string; link: string }> {
        chamadas.abrirSala.push(a);
        if (opcoes.erro) throw opcoes.erro;
        return { consultaId: "c-nova", link: "/area/ambiance/consulta/c-nova" };
      },
      async gravacoes(a: { slug?: string; limite?: number }): Promise<LinhaGravacao[]> {
        chamadas.gravacoes.push(a);
        if (opcoes.erro) throw opcoes.erro;
        return (
          opcoes.gravacoes ?? [
            {
              slug: a.slug ?? "laura-mendes-cardoso",
              consulta: "2026-12-05",
              quando: "2026-12-05T14:50:00Z",
              estado: "pronta",
              temDocumentos: true,
              nome: "Laura Mendes Cardoso",
            },
          ]
        );
      },
    };
  }
  const lista = ferramentas(env as unknown as Env);
  const f = lista.find((x) => x.nome === "ambiance");
  assert.ok(f, "ferramenta ambiance registrada");
  return { f, lista, chamadas };
}

test("ferramenta ambiance fica logo depois de documentacao", () => {
  const { lista } = ambienteFalso();
  const idxDoc = lista.findIndex((x) => x.nome === "documentacao");
  const idxAmb = lista.findIndex((x) => x.nome === "ambiance");
  assert.ok(idxDoc >= 0);
  assert.equal(idxAmb, idxDoc + 1);
});

test("sem ligação AMBIANCE devolve erro", async () => {
  const { f } = ambienteFalso({ semAmbiance: true });
  const r = await f.executar({ acao: "salas_abertas" });
  assert.deepEqual(r, { erro: "Ligação AMBIANCE não configurada." });
});

test("salas_abertas devolve a lista de salas", async () => {
  const salas: SalaAberta[] = [
    { id: "c1", nome: "Laura Mendes Cardoso", desde: "2026-12-05T14:00:00Z", link: "/area/ambiance/consulta/c1" },
    { id: "c2", nome: "João Ávila", desde: "2026-12-05T14:30:00Z", link: "/area/ambiance/consulta/c2" },
  ];
  const { f, chamadas } = ambienteFalso({ salas });
  const r = await f.executar({ acao: "salas_abertas" });
  assert.equal(chamadas.salasAbertas, 1);
  assert.deepEqual(r, { salas });
});

test("abrir_sala com slug inválido ou ausente não consulta o D1 nem chama abrirSala", async () => {
  const { f, chamadas } = ambienteFalso();
  for (const slug of ["", "Laura Mendes", "../x", "-ruim"]) {
    const r = await f.executar({ acao: "abrir_sala", slug });
    assert.ok("erro" in r, `esperava erro para slug=${slug}`);
  }
  assert.equal(chamadas.sql.length, 0);
  assert.equal(chamadas.abrirSala.length, 0);
});

test("abrir_sala sem cadastro ou sem user_id devolve erro e não chama abrirSala", async () => {
  const { f, chamadas } = ambienteFalso();
  const r1 = await f.executar({ acao: "abrir_sala", slug: "nao-existe" });
  assert.deepEqual(r1, { erro: "Paciente sem cadastro com esse slug." });
  const r2 = await f.executar({ acao: "abrir_sala", slug: "sem-user" });
  assert.deepEqual(r2, { erro: "Paciente sem cadastro com esse slug." });
  assert.equal(chamadas.abrirSala.length, 0);
});

test("abrir_sala com slug cadastrado chama abrirSala com o userId do D1", async () => {
  const { f, chamadas } = ambienteFalso();
  const r = await f.executar({ acao: "abrir_sala", slug: "laura-mendes-cardoso" });
  assert.deepEqual(chamadas.abrirSala, [{ userId: "u-laura" }]);
  assert.deepEqual(r, {
    consultaId: "c-nova",
    link: "/area/ambiance/consulta/c-nova",
    aviso: "A sala fica aberta; o médico entra pelo link e o paciente entra pelo DR Clientes depois disso.",
  });
});

test("gravacoes repassa slug e limite (padrão 20, limitado entre 1 e 60) e valida slug opcional", async () => {
  const { f, chamadas } = ambienteFalso();
  const r1 = await f.executar({ acao: "gravacoes" });
  assert.ok(Array.isArray(r1.gravacoes));
  assert.deepEqual(chamadas.gravacoes[0], { limite: 20 });

  await f.executar({ acao: "gravacoes", slug: "laura-mendes-cardoso", limite: 5 });
  assert.deepEqual(chamadas.gravacoes[1], { slug: "laura-mendes-cardoso", limite: 5 });

  await f.executar({ acao: "gravacoes", limite: 500 });
  assert.deepEqual(chamadas.gravacoes[2], { limite: 60 });

  await f.executar({ acao: "gravacoes", limite: 0 });
  assert.deepEqual(chamadas.gravacoes[3], { limite: 1 });

  const ruim = await f.executar({ acao: "gravacoes", slug: "Slug Inválido" });
  assert.ok("erro" in ruim);
  assert.equal(chamadas.gravacoes.length, 4);
});

test("exceção no Ambiance vira falha padronizada", async () => {
  const { f } = ambienteFalso({ erro: new Error("indisponível") });
  const r = await f.executar({ acao: "salas_abertas" });
  assert.deepEqual(r, { erro: "Ambiance: indisponível" });
});
