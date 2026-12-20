import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  validateField,
  parseDateDDMMAAAA,
  isDateField,
  isFuturePaymentDate,
  DEFAULT_BLACKLIST,
} = require('../src/validate.js');

const NOW = new Date(2026, 11, 20); // 20/12/2026

function field(over) {
  return {
    from: 1,
    to: 3,
    type: 'Num',
    label: 'Campo',
    value: '123',
    filler: false,
    default: '',
    ...over,
  };
}

test('tipo: campo numérico com letra ou símbolo é apontado; espaços nas pontas são tolerados', () => {
  const bad = validateField(field({ from: 1, to: 3, value: '74X' }), { now: NOW });
  assert.equal(bad.length, 1);
  assert.match(bad[0], /não são dígitos/);
  assert.match(bad[0], /"X"/);

  const middle = validateField(field({ from: 1, to: 3, value: '1 3' }), { now: NOW });
  assert.equal(middle.length, 1);
  assert.match(middle[0], /não são dígitos/);

  assert.deepEqual(validateField(field({ from: 1, to: 5, value: '100  ' }), { now: NOW }), []);
  assert.deepEqual(validateField(field({ from: 1, to: 3, value: '   ' }), { now: NOW }), []);

  // Flag desligada: não aponta.
  assert.deepEqual(
    validateField(field({ from: 1, to: 3, value: '74X' }), { now: NOW, checkFieldTypes: false }),
    []
  );
});

test('lista negra: caracteres proibidos e de controle são apontados com a posição', () => {
  assert.equal(DEFAULT_BLACKLIST.includes('|'), true);
  assert.equal(DEFAULT_BLACKLIST.includes('#'), false);

  const pipe = validateField(field({ from: 44, to: 73, type: 'Alfa', label: 'Nome', value: 'JOAO|SILVA' }), { now: NOW });
  assert.equal(pipe.length, 1);
  assert.match(pipe[0], /Caracteres inválidos/);
  assert.match(pipe[0], /"\|" \(posição 48\)/);

  // Caractere fora da lista negra ("#") não é apontado por padrão.
  assert.deepEqual(
    validateField(field({ from: 44, to: 73, type: 'Alfa', label: 'Nome', value: 'JOAO#SILVA' }), { now: NOW }),
    []
  );

  const allowed = validateField(
    field({ from: 44, to: 73, type: 'Alfa', label: 'Nome', value: 'JOAO DA SILVA (FILHO) & CIA - LTDA.' }),
    { now: NOW }
  );
  assert.deepEqual(allowed, []);

  const ctrl = validateField(field({ from: 10, to: 20, type: 'Alfa', label: 'Texto', value: 'ABC\u0007DEF' }), { now: NOW });
  assert.equal(ctrl.length, 1);
  assert.match(ctrl[0], /controle 0x07/);
  assert.match(ctrl[0], /posição 13/);

  // Lista negra configurável: "*" só é apontado se estiver na lista.
  assert.deepEqual(
    validateField(field({ from: 1, to: 3, type: 'Alfa', label: 'Texto', value: 'A*B' }), { now: NOW }),
    []
  );
  const custom = validateField(field({ from: 1, to: 3, type: 'Alfa', label: 'Texto', value: 'A*B' }), {
    now: NOW,
    blacklist: '*?',
  });
  assert.equal(custom.length, 1);
  assert.match(custom[0], /"\*" \(posição 2\)/);

  // Flag desligada: não aponta.
  assert.deepEqual(
    validateField(field({ from: 44, to: 73, type: 'Alfa', label: 'Nome', value: 'JOAO|SILVA' }), {
      now: NOW,
      checkBlacklist: false,
    }),
    []
  );

  // Filler/Reservado não é validado.
  assert.deepEqual(
    validateField(field({ from: 1, to: 3, type: 'Alfa', label: 'Filler', value: '###', filler: true }), { now: NOW }),
    []
  );
});

test('data: DDMMAAAA inválida é apontada; data válida ou em branco não', () => {
  assert.equal(parseDateDDMMAAAA('29022024') !== null, true);
  assert.equal(parseDateDDMMAAAA('29022025'), null);
  assert.equal(parseDateDDMMAAAA('32012026'), null);
  assert.equal(parseDateDDMMAAAA('00000000'), null);

  const dateField = field({ from: 94, to: 101, label: 'Data do Pagamento', value: '32012026' });
  const bad = validateField(dateField, { now: NOW });
  assert.equal(bad.length, 1);
  assert.match(bad[0], /Data inválida: 32012026/);

  assert.deepEqual(
    validateField(field({ from: 94, to: 101, label: 'Data de Vencimento', value: '29022024' }), { now: NOW }),
    []
  );
  assert.deepEqual(
    validateField(field({ from: 94, to: 101, label: 'Data do Pagamento', value: '00000000' }), { now: NOW }),
    []
  );
  assert.deepEqual(
    validateField(field({ from: 94, to: 101, label: 'Data do Pagamento', value: '        ' }), { now: NOW }),
    []
  );

  // Flag desligada: não aponta data inválida.
  assert.deepEqual(validateField(dateField, { now: NOW, checkDates: false }), []);
});

test('data: pagamento ou agendamento muito no futuro respeita maxFutureDays', () => {
  const pagamento = field({ from: 94, to: 101, label: 'Data do Pagamento', value: '05082027' }); // 228 dias

  const bad = validateField(pagamento, { now: NOW, maxFutureDays: 30 });
  assert.equal(bad.length, 1);
  assert.match(bad[0], /no futuro/);
  assert.match(bad[0], /228 dias/);
  assert.match(bad[0], /limite configurado: 30 dias/);

  assert.deepEqual(validateField(pagamento, { now: NOW, maxFutureDays: 400 }), []);
  assert.deepEqual(validateField(pagamento, { now: NOW, maxFutureDays: 228 }), []);

  // Limite 0: só hoje é aceito.
  const hoje = field({ from: 94, to: 101, label: 'Data do Pagamento', value: '20122026' });
  const amanha = field({ from: 94, to: 101, label: 'Data do Pagamento', value: '21122026' });
  assert.deepEqual(validateField(hoje, { now: NOW, maxFutureDays: 0 }), []);
  assert.equal(validateField(amanha, { now: NOW, maxFutureDays: 0 }).length, 1);

  // Data no passado não é erro de futuro.
  const passado = field({ from: 94, to: 101, label: 'Data do Pagamento', value: '01012026' });
  assert.deepEqual(validateField(passado, { now: NOW, maxFutureDays: 30 }), []);

  // Flag desligada: não aponta.
  assert.deepEqual(validateField(pagamento, { now: NOW, maxFutureDays: 30, checkFutureDates: false }), []);
});

test('data: só pagamento, agendamento, crédito e débito entram na regra de futuro', () => {
  const far = '05082029'; // ~3 anos

  assert.equal(isFuturePaymentDate({ label: 'Data Pagamento Data do Pagamento' }), true);
  assert.equal(isFuturePaymentDate({ label: 'Data Real do Pagamento (Retorno)' }), true);
  assert.equal(isFuturePaymentDate({ label: 'Data Prevista para Débito/Crédito' }), true);
  assert.equal(isFuturePaymentDate({ label: 'Data Limite para Pagamento do Título' }), false);
  assert.equal(isFuturePaymentDate({ label: 'Data de Vencimento' }), false);

  // Vencimento muito no futuro não é erro de futuro (só validade da data).
  assert.deepEqual(
    validateField(field({ from: 128, to: 135, label: 'Data de Vencimento', value: far }), { now: NOW, maxFutureDays: 365 }),
    []
  );
  // Agendamento muito no futuro é erro.
  const agend = validateField(field({ from: 94, to: 101, label: 'Data de Agendamento', value: far }), {
    now: NOW,
    maxFutureDays: 365,
  });
  assert.equal(agend.length, 1);
  assert.match(agend[0], /no futuro/);
});

test('isDateField reconhece campos de data de 8 posições e ignora o resto', () => {
  assert.equal(isDateField(field({ from: 94, to: 101, label: 'Data do Pagamento' })), true);
  assert.equal(isDateField(field({ from: 144, to: 151, label: 'Data da Geração do Arquivo' })), true);
  assert.equal(isDateField(field({ from: 44, to: 73, type: 'Alfa', label: 'Nome do Favorecido' })), false);
  assert.equal(isDateField(field({ from: 1, to: 3, label: 'Código do Banco' })), false);
  // 9 posições (ex.: emissão de nota fiscal): não é DDMMAAAA.
  assert.equal(isDateField(field({ from: 132, to: 140, label: 'Data Emissão da Nota Fiscal 2' })), false);
});
