'use strict';

/**
 * Validação de preenchimento dos campos CNAB 240.
 * Funções puras: recebem um campo já posicionado (com value/type/label/from/to)
 * e devolvem uma lista de mensagens de erro. Não dependem do módulo "vscode".
 */

const DEFAULT_BLACKLIST = '<>{}[]|^~';
const DEFAULT_MAX_FUTURE_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

const CONTROL_RE = /[\u0000-\u001F\u007F]/;
const REPLACEMENT_CHAR = '\uFFFD';

// Campos de data (DDMMAAAA): rótulo tem "Data" ou "Dt." e o campo tem 8 posições.
const DATE_LABEL_RE = /(^|[\s/])data(?=[\s/]|$)|(^|\s)dt\.?\s/i;
// Datas de pagamento, agendamento, crédito ou débito.
const FUTURE_LABEL_RE = /\b(data|dt\.?)\b[\s\S]{0,40}\b(pagamento|agendamento|agendada?|agendado?|cr[eé]dito|d[eé]bito)\b/i;
// "Data Limite para Pagamento do Título" não é uma data de pagamento.
const LIMIT_LABEL_RE = /\blimite\b/i;

function normalizeOptions(options = {}) {
  const rawMax = options.maxFutureDays;
  const max = rawMax == null || rawMax === '' ? NaN : Number(rawMax);
  return {
    checkFieldTypes: options.checkFieldTypes !== false,
    checkBlacklist: options.checkBlacklist !== false,
    blacklist: options.blacklist == null ? DEFAULT_BLACKLIST : String(options.blacklist),
    checkDates: options.checkDates !== false,
    checkFutureDates: options.checkFutureDates !== false,
    maxFutureDays: Number.isFinite(max) ? max : DEFAULT_MAX_FUTURE_DAYS,
    now: options.now instanceof Date ? options.now : new Date(),
  };
}

function describeChar(ch) {
  const code = ch.charCodeAt(0);
  if (code < 0x20 || code === 0x7f) {
    return `caractere de controle 0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  if (ch === REPLACEMENT_CHAR) return 'caractere de substituição U+FFFD (possível erro de codificação)';
  return `"${ch}"`;
}

/** Converte DDMMAAAA em Date (meia-noite local). Devolve null se a data não existe. */
function parseDateDDMMAAAA(value) {
  const s = String(value == null ? '' : value);
  if (!/^\d{8}$/.test(s)) return null;
  const day = Number(s.slice(0, 2));
  const month = Number(s.slice(2, 4));
  const year = Number(s.slice(4, 8));
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

function isDateField(field) {
  if (!field) return false;
  if (!/^num/i.test(String(field.type || ''))) return false;
  const digits = field.to - field.from + 1;
  return digits === 8 && DATE_LABEL_RE.test(String(field.label || ''));
}

function isFuturePaymentDate(field) {
  const label = String((field && field.label) || '');
  return FUTURE_LABEL_RE.test(label) && !LIMIT_LABEL_RE.test(label);
}

function utcDay(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatDateBR(ddmmaaaa) {
  const s = String(ddmmaaaa);
  return `${s.slice(0, 2)}/${s.slice(2, 4)}/${s.slice(4, 8)}`;
}

/**
 * Valida um campo. Devolve uma lista de mensagens (vazia quando não há erro).
 * @param {object} field
 * @param {object} [options]
 */
function validateField(field, options) {
  const issues = [];
  if (!field || field.filler) return issues;

  const o = normalizeOptions(options);
  const value = String(field.value == null ? '' : field.value);
  const isNum = /^num/i.test(String(field.type || ''));
  let numericInvalid = false;

  // 1. Tipo de dado: campo numérico só aceita dígitos (espaços nas pontas são tolerados).
  const core = value.trim();
  if (o.checkFieldTypes && isNum && core !== '' && /\D/.test(core)) {
    const bad = [...new Set(core.replace(/\d/g, ''))].map((ch) => describeChar(ch));
    const list = bad.slice(0, 6).join(', ');
    issues.push(`Campo numérico com caracteres que não são dígitos: ${list}${bad.length > 6 ? ', …' : ''}.`);
    numericInvalid = true;
  }

  // 2. Lista negra de caracteres (campos alfanuméricos) e caracteres de controle.
  if (o.checkBlacklist && !numericInvalid) {
    const blacklist = new Set();
    for (const ch of String(o.blacklist)) {
      if (ch.trim() !== '') blacklist.add(ch);
    }
    const seen = new Set();
    const bad = [];
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      const blocked = CONTROL_RE.test(ch) || ch === REPLACEMENT_CHAR || blacklist.has(ch);
      if (!blocked) continue;
      const desc = describeChar(ch);
      if (seen.has(desc)) continue;
      seen.add(desc);
      bad.push(`${desc} (posição ${field.from + i})`);
      if (bad.length >= 6) break;
    }
    if (bad.length) issues.push(`Caracteres inválidos: ${bad.join(', ')}.`);
  }

  // 3. Datas (DDMMAAAA): validade e limite de dias no futuro.
  if (!numericInvalid && isDateField(field)) {
    const raw = value;
    if (raw.trim() !== '' && /^\d{8}$/.test(raw) && raw !== '00000000') {
      const date = parseDateDDMMAAAA(raw);
      if (!date) {
        if (o.checkDates) issues.push(`Data inválida: ${raw} (formato esperado DDMMAAAA).`);
      } else if (o.checkFutureDates && isFuturePaymentDate(field) && o.maxFutureDays >= 0) {
        const today = utcDay(o.now);
        const limit = today + o.maxFutureDays * DAY_MS;
        const target = utcDay(date);
        if (target > limit) {
          const days = Math.round((target - today) / DAY_MS);
          issues.push(
            `Data de pagamento/agendamento no futuro: ${formatDateBR(raw)} (${days} dias após hoje; limite configurado: ${o.maxFutureDays} dias).`
          );
        }
      }
    }
  }

  return issues;
}

module.exports = {
  validateField,
  parseDateDDMMAAAA,
  isDateField,
  isFuturePaymentDate,
  describeChar,
  DEFAULT_BLACKLIST,
  DEFAULT_MAX_FUTURE_DAYS,
};
