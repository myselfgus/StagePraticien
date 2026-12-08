import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";

import { partesDoArquivo, textoDeEscritorio, tipoDoArquivo } from "../src/arquivos.ts";

const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

test("tipo pelo nome quando o navegador não informa", () => {
  assert.equal(tipoDoArquivo("exame.PDF", ""), "application/pdf");
  assert.equal(tipoDoArquivo("voz.webm", "audio/webm;codecs=opus"), "audio/webm");
  assert.equal(tipoDoArquivo("x.m4a", "audio/x-m4a"), "audio/m4a");
  assert.equal(tipoDoArquivo("planilha.xlsx", "application/octet-stream"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
});

test("Word, PowerPoint e Excel viram texto", () => {
  const docx = zipSync({ "word/document.xml": strToU8('<w:document><w:body><w:p><w:r><w:t>Pedido de exame</w:t></w:r></w:p><w:p><w:r><w:t>Hemograma &amp; TSH</w:t></w:r></w:p></w:body></w:document>') });
  assert.equal(textoDeEscritorio(docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "Pedido de exame\nHemograma & TSH");
  const pptx = zipSync({ "ppt/slides/slide2.xml": strToU8("<p:sld><a:p><a:t>Dois</a:t></a:p></p:sld>"), "ppt/slides/slide1.xml": strToU8("<p:sld><a:p><a:t>Um</a:t></a:p></p:sld>") });
  assert.equal(textoDeEscritorio(pptx, "application/vnd.openxmlformats-officedocument.presentationml.presentation"), "Slide 1\nUm\n\nSlide 2\nDois");
  const xlsx = zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Gastos" sheetId="1"/></sheets></workbook>'),
    "xl/sharedStrings.xml": strToU8("<sst><si><t>Item</t></si><si><t>Valor</t></si></sst>"),
    "xl/worksheets/sheet1.xml": strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Consulta</t></is></c><c r="B2"><v>350</v></c></row></sheetData></worksheet>'),
  });
  assert.equal(textoDeEscritorio(xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), "Planilha Gastos\nItem\tValor\nConsulta\t350");
});

test("partes: original para mídia, texto para CSV, nada para formato desconhecido", () => {
  const png = partesDoArquivo(new Uint8Array([1, 2, 3]), "a.png", "image/png", b64)!;
  assert.equal(png[0]!.inlineData!.mimeType, "image/png");
  const csv = partesDoArquivo(strToU8("a,b\n1,2"), "dados.csv", "", b64)!;
  assert.match(csv[0]!.text!, /a,b/);
  assert.equal(partesDoArquivo(new Uint8Array([0]), "app.exe", "application/x-msdownload", b64), null);
});
