import assert from "node:assert/strict";
import { test } from "node:test";

import { aplicar, emTexto, idDe, lerJson, porCategoria, vazio, type EpisodioNovo } from "../src/grafo.ts";

const ep = (data: string, origem: EpisodioNovo["origem"] = "paciente"): EpisodioNovo => ({ origem, ref: "c1#1", data, texto: "…" });

test("grafo: nós sem repetir, fato novo substitui o antigo e a história fica", () => {
  const g = vazio("laura-mendes", "2026-11-01T00:00:00Z");
  const m1 = aplicar(g, ep("2026-11-01T12:00:00Z"), {
    resumo: "Contou onde mora e com quem.",
    nos: [{ nome: "Jundiaí", tipo: "lugar" }, { nome: "Ana", tipo: "pessoa", descricao: "Irmã", aliases: ["Aninha"] }],
    fatos: [
      { de: "paciente", rel: "mora em", para: "Jundiaí", texto: "Mora em Jundiaí.", categoria: "moradia" },
      { de: "paciente", rel: "irmã de", para: "Aninha", texto: "Tem uma irmã chamada Ana.", categoria: "relacoes" },
    ],
  }, "2026-11-01T12:00:01Z");
  assert.equal(g.nos.length, 3);
  assert.deepEqual(m1.fatos.map((f) => [f.id, f.de, f.rel, f.para]), [["f1", "paciente", "mora_em", "jundiai"], ["f2", "paciente", "irma_de", "ana"]]);
  assert.equal(g.episodios.length, 1);

  // Mesmo fato de novo: não duplica. Episódio sem novidade: não entra.
  const m2 = aplicar(g, ep("2026-11-02T12:00:00Z"), { fatos: [{ de: "eu", rel: "mora_em", para: "Jundiaí", texto: "Mora em Jundiaí." }] });
  assert.equal(m2.fatos.length, 0);
  assert.equal(g.episodios.length, 1);

  const m3 = aplicar(g, ep("2026-12-10T12:00:00Z", "medico"), {
    nos: [{ nome: "Campinas", tipo: "lugar" }],
    fatos: [{ de: "paciente", rel: "mora_em", para: "Campinas", texto: "Mudou-se para Campinas.", categoria: "moradia", desde: "2026-12", substitui: "f1" }],
  }, "2026-12-10T12:00:01Z");
  const f1 = g.fatos.find((f) => f.id === "f1")!;
  assert.equal(f1.ate, "2026-12");
  assert.ok(f1.encerrado);
  assert.equal(m3.fatos[0]!.substitui, "f1");
  assert.equal(m3.encerrados.length, 1);

  // A página do paciente só vê o que ele mesmo disse.
  assert.deepEqual(porCategoria(g, ["paciente"]).map((c) => c.categoria), ["relacoes"]);
  assert.deepEqual(porCategoria(g).map((c) => c.categoria), ["relacoes", "moradia"]);
  const texto = emTexto({ fatos: g.fatos.filter((f) => !f.encerrado), historico: [f1], nos: [], episodios: [], por: { significado: 0, palavras: 0, vizinhos: 0 } });
  assert.match(texto, /O QUE VALE HOJE[\s\S]*Campinas[\s\S]*O QUE JÁ FOI E MUDOU[\s\S]*Jundiaí.*até 2026-12/);
});

test("grafo: JSON do modelo com cerca de código e lixo em volta", () => {
  assert.deepEqual(lerJson('```json\n{"fatos": []}\n```'), { fatos: [] });
  assert.deepEqual(lerJson("nada"), {});
  assert.equal(idDe("São João d'El-Rei"), "sao-joao-d-el-rei");
});
