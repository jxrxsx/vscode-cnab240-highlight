import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  analyzeDocument,
  detectFamily,
  isCnab240Text,
  fieldAt,
  normalizeFields,
  febrabanSegmentKey,
} = require('../src/layouts/index.js');

/** Monta uma linha de 240 posições com pedaços [posicao_inicial_1based, texto]. */
function line(parts) {
  const buf = Array(240).fill(' ');
  for (const [start, text] of parts) {
    String(text)
      .split('')
      .forEach((ch, i) => {
        const idx = start - 1 + i;
        if (idx >= 0 && idx < 240) buf[idx] = ch;
      });
  }
  return buf.join('');
}

function assertFullCoverage(record) {
  assert.ok(record.fields.length > 0, `linha ${record.lineNumber + 1} sem campos`);
  assert.equal(record.fields[0].from, 1, `linha ${record.lineNumber + 1} não começa em 1`);
  assert.equal(record.fields[record.fields.length - 1].to, 240, `linha ${record.lineNumber + 1} não termina em 240`);
  for (let i = 1; i < record.fields.length; i++) {
    assert.equal(
      record.fields[i].from,
      record.fields[i - 1].to + 1,
      `linha ${record.lineNumber + 1}: buraco ou sobreposição entre ${record.fields[i - 1].to} e ${record.fields[i].from}`
    );
  }
  for (const f of record.fields) {
    assert.ok(f.from >= 1 && f.to <= 240 && f.from <= f.to, `campo inválido ${f.from}-${f.to}`);
    assert.equal(f.value.length, f.to - f.from + 1);
  }
}

function findField(record, position) {
  return record.fields.find((f) => position >= f.from && position <= f.to);
}

// ---------------------------------------------------------------------------
// FEBRABAN
// ---------------------------------------------------------------------------

test('FEBRABAN: lê o arquivo de exemplo e cobre as 240 posições em todos os registros', () => {
  const text = readFileSync(new URL('../samples/febraban-exemplo.txt', import.meta.url), 'latin1');
  const model = analyzeDocument(text);

  assert.equal(model.family, 'febraban');
  assert.equal(model.records.length, 7);

  for (const rec of model.records) {
    assert.equal(rec.length, 240);
    assertFullCoverage(rec);
  }

  const segA = model.records[2];
  assert.equal(segA.segmentKey, 'A');
  const nome = findField(segA, 44);
  assert.equal(nome.from, 44);
  assert.equal(nome.to, 73);
  assert.match(nome.label, /Nome do Favorecido/i);
  assert.equal(nome.value.trim(), 'JOAO DA SILVA');

  // Posição 74 é o começo do próximo campo (número do documento).
  const doc = findField(segA, 74);
  assert.equal(doc.from, 74);
  assert.notEqual(doc.label, nome.label);

  // Campo pelo cursor (coluna 0-based).
  assert.equal(fieldAt(model, 2, 43).label, nome.label);
  // Coluna 73 (0-based) = posição 74 do arquivo.
  assert.equal(fieldAt(model, 2, 73).from, 74);
});

test('FEBRABAN: chave de segmento usa as posições do manual', () => {
  const segP = line([
    [1, '341'],
    [4, '0001'],
    [8, '3'],
    [9, '00001'],
    [14, 'P'],
  ]);
  assert.equal(febrabanSegmentKey(segP), 'P');

  const segJ52 = line([
    [1, '341'],
    [4, '0001'],
    [8, '3'],
    [9, '00001'],
    [14, 'J'],
    [18, '52'],
  ]);
  assert.equal(febrabanSegmentKey(segJ52), 'J-52');

  const segY04 = line([
    [1, '341'],
    [4, '0001'],
    [8, '3'],
    [9, '00001'],
    [14, 'Y'],
    [18, '04'],
  ]);
  assert.equal(febrabanSegmentKey(segY04), 'Y-04');
});

test('FEBRABAN: banco diferente de 748 usa o catálogo FEBRABAN', () => {
  const text =
    line([
      [1, '341'],
      [4, '0000'],
      [8, '0'],
    ]) + '\n';
  assert.equal(detectFamily(text), 'febraban');
  const model = analyzeDocument(text);
  assert.equal(model.family, 'febraban');
  assert.match(model.records[0].layoutTitle, /Header de Arquivo/i);
});

// ---------------------------------------------------------------------------
// Sicredi Pagfor
// ---------------------------------------------------------------------------

const sicrediHeaderArquivo = line([
  [1, '748'],
  [4, '0000'],
  [8, '0'],
  [18, '2'],
  [19, '07782975000168'],
  [33, '9NQ0'],
  [53, '00100'],
  [58, '7'],
  [59, '000000013100'],
  [71, '8'],
  [73, 'CONDOMINIO SICREDI'],
  [103, 'BANCO COOPERATIVO SICREDI S.A.'],
  [143, '2'],
  [144, '05092026'],
  [158, '000001'],
  [164, '089'],
  [167, '01600'],
]);

const sicrediHeaderLote = line([
  [1, '748'],
  [4, '0001'],
  [8, '1'],
  [9, 'C'],
  [10, '20'],
  [12, '45'],
  [14, '012'],
  [18, '2'],
  [19, '07782975000168'],
  [33, '9NQ0'],
  [53, '00100'],
  [58, '7'],
  [59, '000000013100'],
  [71, '8'],
  [73, 'CONDOMINIO SICREDI'],
  [103, 'FOLHA DE PAGAMENTO'],
  [143, 'RUA TESTE'],
  [173, '100'],
  [178, 'SALA 1'],
  [193, 'PORTO ALEGRE'],
  [213, '91010'],
  [218, '000'],
  [221, 'RS'],
]);

const sicrediSegA = line([
  [1, '748'],
  [4, '0001'],
  [8, '3'],
  [9, '00001'],
  [14, 'A'],
  [15, '0'],
  [16, '00'],
  [18, '009'],
  [21, '748'],
  [24, '00101'],
  [29, '0'],
  [30, '000000016978'],
  [42, '8'],
  [44, 'ALEXANDRE JOSE LEICHTWEIS'],
  [74, 'DOC-0001'],
  [94, '05082026'],
  [102, 'BRL'],
  [105, '000000000100000'],
  [120, '000000000150000'],
  [155, '05082026'],
  [163, '000000000150000'],
  [230, '0'],
]);

const sicrediSegBPix = line([
  [1, '748'],
  [4, '0001'],
  [8, '3'],
  [9, '00002'],
  [14, 'B'],
  [15, '01'],
  [18, '1'],
  [19, '12345678901'],
  [33, 'RUA TESTE'],
  [63, '100'],
  [83, 'CENTRO'],
  [98, 'PORTO ALEGRE'],
  [118, '91010000'],
  [126, 'RS'],
  [128, '05082026'],
  [136, '000000000150000'],
  [226, '0'],
]);

const sicrediTrailerLote = line([
  [1, '748'],
  [4, '0001'],
  [8, '5'],
  [18, '000004'],
  [24, '000000000000150000'],
  [42, '000000000000100000'],
]);

const sicrediTrailerArquivo = line([
  [1, '748'],
  [4, '9999'],
  [8, '9'],
  [18, '000001'],
  [24, '000006'],
]);

test('Sicredi Pagfor: identifica banco 748, segmentos A/B PIX, trailer e cabeçalhos', () => {
  const text = [
    sicrediHeaderArquivo,
    sicrediHeaderLote,
    sicrediSegA,
    sicrediSegBPix,
    sicrediTrailerLote,
    sicrediTrailerArquivo,
  ].join('\r\n');

  assert.equal(detectFamily(text), 'sicredi');

  const model = analyzeDocument(text);
  assert.equal(model.family, 'sicredi');
  assert.equal(model.layoutName, 'Sicredi Pagfor');
  assert.equal(model.records.length, 6);
  for (const rec of model.records) assertFullCoverage(rec);

  // Header de arquivo
  assert.match(model.records[0].layoutTitle, /Sicredi.*Header de Arquivo/);
  assert.equal(findField(model.records[0], 73).label, 'Nome da Empresa');
  assert.equal(findField(model.records[0], 73).value.trim(), 'CONDOMINIO SICREDI');

  // Header de lote: serviço 20, forma 45, versão 012
  assert.match(model.records[1].layoutTitle, /Sicredi.*Header de Lote/);
  assert.equal(findField(model.records[1], 9).label, 'Tipo da Operação');
  assert.equal(findField(model.records[1], 10).label, 'Tipo de Serviço');
  assert.equal(findField(model.records[1], 12).label, 'Forma de Lançamento');
  assert.equal(findField(model.records[1], 14).label, 'Número da Versão do Lote');
  assert.equal(findField(model.records[1], 14).value, '012');

  // Segmento A
  const recA = model.records[2];
  assert.equal(recA.segmentKey, 'A');
  assert.match(recA.layoutTitle, /Sicredi.*Segmento A/);
  const bancoFav = findField(recA, 21);
  assert.equal(bancoFav.from, 21);
  assert.equal(bancoFav.to, 23);
  assert.equal(bancoFav.label, 'Banco Favorecido');
  assert.equal(bancoFav.value, '748');
  const nomeFav = findField(recA, 44);
  assert.equal(nomeFav.from, 44);
  assert.equal(nomeFav.to, 73);
  assert.equal(nomeFav.label, 'Nome do Favorecido');
  assert.equal(nomeFav.value.trim(), 'ALEXANDRE JOSE LEICHTWEIS');
  const proximo = findField(recA, 74);
  assert.equal(proximo.from, 74);
  assert.equal(proximo.label, 'Número do Documento Cliente');
  assert.equal(findField(recA, 18).from, 18);
  assert.equal(findField(recA, 18).to, 20);
  assert.equal(findField(recA, 18).label, 'Código Câmara Compensação');

  // Segmento B na forma 45 (PIX Transferência) usa o layout PIX
  const recB = model.records[3];
  assert.equal(recB.segmentKey, 'B');
  assert.match(recB.layoutTitle, /Segmento B - PIX/);
  const chave = findField(recB, 128);
  assert.equal(chave.from, 128);
  assert.equal(chave.to, 226);
  assert.equal(chave.label, 'Chave PIX');

  // Trailer de lote
  const recTL = model.records[4];
  assert.match(recTL.layoutTitle, /Sicredi.*Trailer de Lote/);
  const qtd = findField(recTL, 18);
  assert.equal(qtd.from, 18);
  assert.equal(qtd.to, 23);
  assert.equal(qtd.value, '000004');
  const soma = findField(recTL, 24);
  assert.equal(soma.from, 24);
  assert.equal(soma.to, 41);
  assert.equal(soma.value, '000000000000150000');
  assert.equal(soma.decimals, 2);

  // Trailer de arquivo
  const recTA = model.records[5];
  assert.match(recTA.layoutTitle, /Sicredi.*Trailer de Arquivo/);
  assert.equal(findField(recTA, 18).label, 'Quantidade de Lotes do Arquivo');
  assert.equal(findField(recTA, 18).value, '000001');
  assert.equal(findField(recTA, 24).value, '000006');
});

test('Sicredi Pagfor: segmento B fora do PIX usa o layout padrão', () => {
  const headerLoteTed = line([
    [1, '748'],
    [4, '0001'],
    [8, '1'],
    [9, 'C'],
    [10, '20'],
    [12, '41'],
    [14, '012'],
    [18, '2'],
    [19, '07782975000168'],
  ]);
  const segB = line([
    [1, '748'],
    [4, '0001'],
    [8, '3'],
    [9, '00002'],
    [14, 'B'],
    [18, '1'],
    [19, '12345678901'],
    [33, 'RUA TESTE'],
  ]);
  const model = analyzeDocument([sicrediHeaderArquivo, headerLoteTed, sicrediSegA, segB].join('\n'));
  const recB = model.records[3];
  assert.match(recB.layoutTitle, /Sicredi.*Segmento B \(/);
  assert.equal(findField(recB, 33).label, 'Logradouro do Favorecido');
  assert.equal(findField(recB, 33).from, 33);
  assert.equal(findField(recB, 33).to, 62);
});

test('Sicredi Pagfor: J-52 escolhe PIX QR Code quando há URL na faixa 132-210', () => {
  const headerLotePix = line([
    [1, '748'],
    [4, '0002'],
    [8, '1'],
    [9, 'C'],
    [10, '03'],
    [12, '47'],
    [14, '012'],
    [18, '2'],
    [19, '07782975000168'],
  ]);
  const segJ52Url = line([
    [1, '748'],
    [4, '0002'],
    [8, '3'],
    [9, '00002'],
    [14, 'J'],
    [16, '00'],
    [18, '52'],
    [36, 'CONDOMINIO SICREDI'],
    [92, 'DEJANIRA APARECIDA PADILHA'],
    [132, 'spiutils-simulador-location-externa.stress.sicredi.cloud/qr/venc'],
  ]);
  const segJ52Boleto = line([
    [1, '748'],
    [4, '0002'],
    [8, '3'],
    [9, '00004'],
    [14, 'J'],
    [16, '00'],
    [18, '52'],
    [36, 'PAGADOR TESTE'],
    [92, 'BENEFICIARIO TESTE'],
  ]);

  const model = analyzeDocument(
    [sicrediHeaderArquivo, headerLotePix, sicrediSegA, segJ52Url].join('\n')
  );

  const recUrl = model.records[3];
  assert.equal(recUrl.segmentKey, 'J-52');
  assert.match(recUrl.layoutTitle, /J-52 - PIX QR Code/);
  const url = findField(recUrl, 132);
  assert.equal(url.from, 132);
  assert.equal(url.to, 210);
  assert.equal(url.label, 'URL / Chave de Endereçamento (QR Code)');
  assert.match(url.value, /sicredi\.cloud/);

  // Em um lote sem PIX QR Code e sem URL, o J-52 usa o layout de boleto.
  const headerLoteBoleto = line([
    [1, '748'],
    [4, '0001'],
    [8, '1'],
    [9, 'C'],
    [10, '20'],
    [12, '01'],
    [14, '012'],
    [18, '2'],
    [19, '07782975000168'],
  ]);
  const modelBoleto = analyzeDocument(
    [sicrediHeaderArquivo, headerLoteBoleto, segJ52Boleto].join('\n')
  );
  const recBoleto = modelBoleto.records[2];
  assert.match(recBoleto.layoutTitle, /J-52 \(Títulos de Cobrança\)/);
  assert.equal(findField(recBoleto, 148).label, 'Sacador / Avalista - Nome');
  assert.equal(findField(recBoleto, 92).label, 'Beneficiário - Nome');
});

test('Sicredi Pagfor: serviço 01 (Cobrança) cai no catálogo FEBRABAN', () => {
  const headerLoteCobranca = line([
    [1, '748'],
    [4, '0001'],
    [8, '1'],
    [9, 'C'],
    [10, '01'],
    [12, '01'],
    [14, '040'],
    [18, '2'],
    [19, '07782975000168'],
  ]);
  const segP = line([
    [1, '748'],
    [4, '0001'],
    [8, '3'],
    [9, '00001'],
    [14, 'P'],
    [16, '01'],
  ]);
  const model = analyzeDocument([sicrediHeaderArquivo, headerLoteCobranca, segP].join('\n'));
  assert.equal(model.records[2].layoutName, 'FEBRABAN V11.0');
  assert.equal(model.records[2].section, '3.2.2');
  assert.equal(model.records[2].segmentKey, 'P');
});

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

test('normalizeFields preenche lacunas e resolve sobreposição', () => {
  const fields = normalizeFields(
    [
      { from: 5, to: 10, label: 'Primeiro', type: 'Alfa' },
      { from: 8, to: 12, label: 'Segundo', type: 'Alfa' },
    ],
    'x'.repeat(240)
  );
  assert.equal(fields[0].from, 1);
  assert.equal(fields[0].to, 4);
  assert.equal(fields[0].label, 'Reservado / sem definição no layout');
  assert.equal(fields[1].from, 5);
  assert.equal(fields[1].to, 10);
  assert.equal(fields[1].label, 'Primeiro');
  assert.equal(fields[2].from, 11);
  assert.equal(fields[2].to, 12);
  assert.equal(fields[2].label, 'Segundo');
  assert.equal(fields[3].from, 13);
  assert.equal(fields[3].to, 240);
  for (let i = 1; i < fields.length; i++) assert.equal(fields[i].from, fields[i - 1].to + 1);
});

test('Linha com tamanho diferente de 240 é sinalizada e não quebra a análise', () => {
  const model = analyzeDocument('74800000');
  assert.equal(model.records.length, 1);
  const rec = model.records[0];
  assert.match(rec.issue, /8 posições/);
  assert.equal(rec.fields.length, 1);
  assert.equal(rec.fields[0].from, 1);
  assert.equal(rec.fields[0].to, 8);
  assert.match(rec.fields[0].label, /240/);
});

test('isCnab240Text reconhece um CNAB 240 e rejeita texto comum', () => {
  assert.equal(isCnab240Text(sicrediHeaderArquivo + '\n' + sicrediHeaderLote), true);
  assert.equal(isCnab240Text('apenas um texto comum\nsem linhas de 240 posições'), false);
  assert.equal(isCnab240Text(''), false);
});
