'use strict';

const FEBRABAN = require('./febraban.json');
const SICREDI = require('./sicredi');

const LINE_LENGTH = 240;
const SICREDI_BANK = '748';
const RESERVED_LABEL = 'Reservado / sem definição no layout';
const RESERVED_TYPE = 'Alfa';

function makeField(from, to, label, type, extra = {}) {
  return {
    from,
    to,
    code: extra.code || '',
    label,
    type,
    digits: to - from + 1,
    decimals: extra.decimals != null ? extra.decimals : null,
    default: extra.default || '',
    ref: extra.ref || '',
  };
}

function fillerField(from, to) {
  return makeField(from, to, RESERVED_LABEL, RESERVED_TYPE);
}

const FILLER_RE = /^(filler|reservado\b|uso reservado\b|uso exclusivo\b|cnaB\b)/i;

function isFiller(field) {
  return FILLER_RE.test((field.label || '').trim()) || field.label === RESERVED_LABEL;
}

/**
 * Ordena, recorta e completa os campos para que cubram 1..240 sem sobreposição.
 */
function normalizeFields(fields, line) {
  const valid = (fields || [])
    .filter((f) => f && Number.isFinite(f.from) && Number.isFinite(f.to) && f.to >= f.from)
    .map((f) => ({
      ...f,
      from: Math.max(1, f.from),
      to: Math.min(LINE_LENGTH, f.to),
    }))
    .filter((f) => f.from <= f.to)
    .sort((a, b) => a.from - b.from || b.to - a.to);

  const out = [];
  let cursor = 1;
  for (const f of valid) {
    if (f.to < cursor) continue;
    const from = Math.max(f.from, cursor);
    if (from > f.to) continue;
    if (from > cursor) out.push(fillerField(cursor, from - 1));
    out.push({ ...f, from, to: f.to });
    cursor = f.to + 1;
    if (cursor > LINE_LENGTH) break;
  }
  if (cursor <= LINE_LENGTH) out.push(fillerField(cursor, LINE_LENGTH));

  return out.map((f) => ({
    ...f,
    value: line ? line.slice(f.from - 1, f.to) : '',
    filler: isFiller(f),
  }));
}

// ---------------------------------------------------------------------------
// FEBRABAN V11.0 (catálogo extraído do manual)
// ---------------------------------------------------------------------------

function febrabanSection(service) {
  return (FEBRABAN.serviceSection && FEBRABAN.serviceSection[service]) || null;
}

/** Chave do segmento FEBRABAN (mesma regra do leitor web). */
function febrabanSegmentKey(line) {
  const seg = line[13] || '';
  if (!seg) return '';
  const pick = (from, to) => line.slice(from - 1, to).trim();
  if (seg === 'X') return 'X-' + pick(16, 17);
  if (seg === 'Y') return 'Y-' + pick(18, 19);
  if (seg === 'J') return pick(18, 19) === '52' ? 'J-52' : 'J';
  if (seg === 'D') {
    const k = pick(16, 17);
    return k === '01' || k === '02' ? 'D-' + k : 'D';
  }
  if (seg === 'I') return pick(18, 19) === '11' ? 'I-11' : 'I';
  return seg;
}

function pickVariant(variants, section) {
  if (!variants || !variants.length) return null;
  return variants.find((v) => v.section === section) || variants[0];
}

function genericLayout(title) {
  return {
    title,
    section: null,
    sectionName: '',
    fields: [makeField(1, LINE_LENGTH, 'Registro sem layout no catálogo (conteúdo bruto)', 'Alfa')],
  };
}

function febrabanLayoutFor({ line, tipo, service, section }) {
  if (tipo === '0') return { layout: FEBRABAN.fileHeader, section: null, sectionName: '' };
  if (tipo === '9') return { layout: FEBRABAN.fileTrailer, section: null, sectionName: '' };
  if (tipo === '1') {
    const layout = (section && FEBRABAN.lotHeader[section]) || FEBRABAN.lotHeaderDefault;
    return { layout: layout || genericLayout('Registro Header de Lote'), section };
  }
  if (tipo === '5') {
    const layout = (section && FEBRABAN.lotTrailer[section]) || FEBRABAN.lotTrailerDefault;
    return { layout: layout || genericLayout('Registro Trailer de Lote'), section };
  }
  if (tipo === '3') {
    const key = febrabanSegmentKey(line);
    const variant = pickVariant(FEBRABAN.segments[key], section);
    return {
      layout: variant || genericLayout('Segmento ' + (key || '?') + ' (sem layout no catálogo)'),
      section: variant ? variant.section : section,
      sectionName: variant ? variant.sectionName : '',
      segmentKey: key,
    };
  }
  if (tipo === '2') {
    const variant = pickVariant(FEBRABAN.segments['SALDO-INICIAL'], section);
    return { layout: variant || genericLayout('Registro Inicial do Lote'), section };
  }
  if (tipo === '4') {
    const variant = pickVariant(FEBRABAN.segments['SALDO-FINAL'], section);
    return { layout: variant || genericLayout('Registro Final do Lote'), section };
  }
  return { layout: genericLayout('Tipo de registro desconhecido (' + (tipo || '?') + ')'), section };
}

// ---------------------------------------------------------------------------
// Sicredi (banco 748) - Pagfor
// ---------------------------------------------------------------------------

function sliceNum(line, from, to) {
  return line.slice(from - 1, to).trim();
}

function sicrediLotInfo(line) {
  return {
    service: line.slice(9, 11),
    forma: line.slice(11, 13),
    version: line.slice(13, 16),
  };
}

/** A linha do J-52 tem texto de URL/chave na faixa 132-210? */
function looksLikePixQrUrl(line) {
  const key = line.slice(131, 210).trim();
  return key.length > 0 && /(https?:\/\/|\.cloud|\.com|\.gov|pix|qrcode|qr\/)/i.test(key);
}

function sicrediSegmentLayout(letter, line, lotInfo) {
  const seg = SICREDI.segments;
  if (letter === 'A') return seg.A;
  if (letter === 'B') return lotInfo && lotInfo.forma === '45' ? seg['B-PIX'] : seg.B;
  if (letter === 'J') {
    const isJ52 = line.slice(17, 19) === '52';
    if (!isJ52) return seg.J;
    const isPixQr =
      looksLikePixQrUrl(line) ||
      (lotInfo && (lotInfo.forma === '47' || lotInfo.service === '03'));
    return isPixQr ? seg['J52-PIX'] : seg.J52;
  }
  if (letter === 'O') return seg.O;
  if (letter === 'N') return seg.N;
  if (letter === 'Z') return seg.Z;
  return null;
}

/** Para o banco 748, os serviços de pagamento usam o layout Sicredi Pagfor. */
function usesSicrediPagfor(tipo, service) {
  if (tipo === '0' || tipo === '9') return true;
  if (service === '01') return false; // Cobrança Sicredi: usa layout FEBRABAN
  return true;
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

function splitLines(text) {
  const lines = String(text == null ? '' : text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function detectFamily(text) {
  const lines = splitLines(text);
  for (const l of lines) {
    if (l.trim()) return l.slice(0, 3) === SICREDI_BANK ? 'sicredi' : 'febraban';
  }
  return 'febraban';
}

/** Heurística para decidir se um texto qualquer parece um CNAB 240. */
function isCnab240Text(text) {
  const lines = splitLines(text).filter((l) => l.trim()).slice(0, 8);
  return lines.some(
    (l) => l.length === LINE_LENGTH && /^\d{3}/.test(l) && '01359'.includes(l[7])
  );
}

/**
 * Analisa o texto inteiro e devolve os registros com os campos posicionados.
 * @param {string} text
 * @param {{ family?: 'febraban'|'sicredi' }} [options]
 */
function analyzeDocument(text, options = {}) {
  const lines = splitLines(text);
  const family = options.family || detectFamily(text);
  const records = [];

  let service = '';
  let section = null;
  let lotInfo = { service: '', forma: '', version: '' };
  let segmentKey = '';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const tipo = raw.length > 7 ? raw[7] : '';
    const lote = raw.slice(3, 7);
    const bank = raw.slice(0, 3);
    let layout = null;
    let layoutName = 'FEBRABAN V11.0';
    let sectionName = '';
    let layoutTitle = '';
    let issue = '';

    if (raw.length !== LINE_LENGTH) {
      const to = Math.max(1, Math.min(LINE_LENGTH, raw.length));
      layout = {
        title: 'Linha fora do padrão',
        section: null,
        sectionName: '',
        fields: [
          makeField(
            1,
            to,
            `Linha com ${raw.length} posições (o padrão CNAB 240 exige 240)`,
            'Alfa'
          ),
        ],
      };
      layoutTitle = layout.title;
      issue = `Linha com ${raw.length} posições (esperado 240).`;
    } else if (tipo === '1') {
      // Header de lote define o serviço e a forma de lançamento do lote.
      lotInfo = sicrediLotInfo(raw);
      service = lotInfo.service;
      section = febrabanSection(service);
      segmentKey = '';

      if (family === 'sicredi' && usesSicrediPagfor(tipo, service)) {
        layout = SICREDI.lotHeader;
        layoutName = SICREDI.name;
      } else {
        const res = febrabanLayoutFor({ line: raw, tipo, service, section });
        layout = res.layout;
        section = res.section;
      }
      layoutTitle = layout.title;
      sectionName = (section && FEBRABAN.sections && FEBRABAN.sections[section]) || '';
    } else if (tipo === '0' || tipo === '9') {
      if (family === 'sicredi') {
        layout = tipo === '0' ? SICREDI.fileHeader : SICREDI.fileTrailer;
        layoutName = SICREDI.name;
      } else {
        layout = tipo === '0' ? FEBRABAN.fileHeader : FEBRABAN.fileTrailer;
      }
      layoutTitle = layout.title;
    } else if (tipo === '3') {
      section = section || febrabanSection(service);
      const letter = raw[13] || '';

      if (family === 'sicredi' && bank === SICREDI_BANK && usesSicrediPagfor(tipo, service)) {
        const sc = sicrediSegmentLayout(letter, raw, lotInfo);
        if (sc) {
          layout = sc;
          layoutName = SICREDI.name;
          segmentKey = letter === 'J' && raw.slice(17, 19) === '52' ? 'J-52' : letter;
        }
      }
      if (!layout) {
        const res = febrabanLayoutFor({ line: raw, tipo, service, section });
        layout = res.layout;
        section = res.section;
        sectionName = res.sectionName || '';
        segmentKey = res.segmentKey || '';
      }
      layoutTitle = layout.title;
    } else if (tipo === '5') {
      if (family === 'sicredi' && usesSicrediPagfor(tipo, service)) {
        layout = SICREDI.lotTrailer;
        layoutName = SICREDI.name;
      } else {
        const res = febrabanLayoutFor({ line: raw, tipo, service, section });
        layout = res.layout;
      }
      layoutTitle = layout.title;
      sectionName = (section && FEBRABAN.sections && FEBRABAN.sections[section]) || '';
    } else {
      const res = febrabanLayoutFor({ line: raw, tipo, service, section });
      layout = res.layout;
      layoutTitle = layout.title;
      sectionName = res.sectionName || '';
    }

    if (!layout) layout = genericLayout('Registro sem layout');

    const fields =
      raw.length === LINE_LENGTH
        ? normalizeFields(layout.fields, raw)
        : normalizeFieldsForShortLine(layout.fields, raw);

    records.push({
      lineNumber: i,
      length: raw.length,
      banco: bank,
      lote,
      tipo,
      segmentKey: segmentKey || '',
      family,
      layoutName,
      layoutTitle,
      section: section || null,
      sectionName: sectionName || '',
      issue,
      fields,
    });
  }

  return {
    family,
    layoutName: family === 'sicredi' ? SICREDI.name : 'FEBRABAN V11.0',
    records,
  };
}

function normalizeFieldsForShortLine(fields, raw) {
  const out = normalizeFields(fields, raw);
  if (!out.length || raw.length === 0) return out;
  // Em linha curta, não faz sentido pintar posições que não existem.
  return out.filter((f) => f.from <= raw.length).map((f) => ({ ...f, to: Math.min(f.to, raw.length) }));
}

/** Campo sob uma posição (coluna 0-based) de uma linha. */
function fieldAt(model, lineNumber, column) {
  const rec = model && model.records && model.records[lineNumber];
  if (!rec) return null;
  for (const f of rec.fields) {
    if (column >= f.from - 1 && column <= f.to - 1) return f;
  }
  return null;
}

module.exports = {
  LINE_LENGTH,
  SICREDI_BANK,
  analyzeDocument,
  detectFamily,
  isCnab240Text,
  fieldAt,
  normalizeFields,
  isFiller,
  febrabanSegmentKey,
  sicrediSegmentLayout,
};
