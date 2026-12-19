'use strict';

/**
 * Layouts CNAB 240 do Sicredi (banco 748) - Pagamento a Fornecedor / PIX / Tributos.
 * Fonte: documentação pública "CNAB 240 - Pagfor Sicredi" (developers.sicredi.com.br).
 * Posições são 1-based e inclusivas, como no manual.
 */

function F(from, to, label, type = 'Alfa', extra = {}) {
  return {
    from,
    to,
    code: '',
    label,
    type,
    digits: to - from + 1,
    decimals: extra.decimals != null ? extra.decimals : null,
    default: extra.default || '',
    ref: extra.ref || '',
  };
}

function numbered(fields, prefix = '') {
  return fields.map((f, i) => ({ ...f, code: prefix + String(i + 1).padStart(2, '0') }));
}

/** Campos comuns aos registros de detalhe (1 a 14). */
function detailHead(segment, count = 14) {
  const base = [
    F(1, 3, 'Código do Banco', 'Num'),
    F(4, 7, 'Lote de Serviço', 'Num'),
    F(8, 8, 'Tipo de Registro', 'Num', { default: '3' }),
    F(9, 13, 'Número Sequencial do Registro no Lote', 'Num'),
    F(14, 14, 'Código Segmento do Registro Detalhe', 'Alfa', { default: segment }),
  ];
  return count > 5 ? base : base.slice(0, count);
}

const fileHeader = {
  title: 'Sicredi · Registro Header de Arquivo',
  fields: numbered([
    F(1, 3, 'Código do Banco', 'Num', { default: '748' }),
    F(4, 7, 'Lote de Serviço', 'Num', { default: '0000' }),
    F(8, 8, 'Tipo de Registro', 'Num', { default: '0' }),
    F(9, 17, 'Filler', 'Alfa'),
    F(18, 18, 'Tipo de Inscrição da Empresa', 'Num'),
    F(19, 32, 'Número de Inscrição da Empresa', 'Alfa'),
    F(33, 36, 'Código do Convênio no Banco', 'Alfa'),
    F(37, 52, 'Filler', 'Alfa'),
    F(53, 57, 'Agência Mantenedora da Conta', 'Num'),
    F(58, 58, 'Dígito Verificador da Agência', 'Alfa'),
    F(59, 70, 'Número da Conta Corrente', 'Num'),
    F(71, 71, 'Dígito Verificador da Conta', 'Alfa'),
    F(72, 72, 'Dígito Verificador da Agência / Conta', 'Alfa'),
    F(73, 102, 'Nome da Empresa', 'Alfa'),
    F(103, 132, 'Nome do Banco', 'Alfa'),
    F(133, 142, 'Filler', 'Alfa'),
    F(143, 143, 'Código Remessa / Retorno', 'Num', { default: '1 = Remessa / 2 = Retorno' }),
    F(144, 151, 'Data da Geração do Arquivo', 'Num', { default: 'DDMMAAAA' }),
    F(152, 157, 'Hora da Geração do Arquivo', 'Num', { default: 'HHMMSS' }),
    F(158, 163, 'Número Sequencial do Arquivo', 'Num'),
    F(164, 166, 'Número da Versão do Layout', 'Num'),
    F(167, 171, 'Densidade de Gravação do Arquivo', 'Num'),
    F(172, 191, 'Uso Reservado do Banco', 'Alfa'),
    F(192, 211, 'Uso Reservado da Empresa', 'Alfa'),
    F(212, 240, 'Filler', 'Alfa'),
  ]),
};

const fileTrailer = {
  title: 'Sicredi · Registro Trailer de Arquivo',
  fields: numbered([
    F(1, 3, 'Código do Banco', 'Num', { default: '748' }),
    F(4, 7, 'Lote de Serviço', 'Num', { default: '9999' }),
    F(8, 8, 'Tipo de Registro', 'Num', { default: '9' }),
    F(9, 17, 'Filler', 'Alfa'),
    F(18, 23, 'Quantidade de Lotes do Arquivo', 'Num'),
    F(24, 29, 'Quantidade de Registros do Arquivo', 'Num'),
    F(30, 35, 'Quantidade de Contas para Conciliação (Lotes)', 'Num'),
    F(36, 240, 'Filler', 'Alfa'),
  ]),
};

const lotHeader = {
  title: 'Sicredi · Registro Header de Lote (Pagfor)',
  fields: numbered([
    F(1, 3, 'Código do Banco', 'Num', { default: '748' }),
    F(4, 7, 'Lote de Serviço', 'Num'),
    F(8, 8, 'Tipo de Registro', 'Num', { default: '1' }),
    F(9, 9, 'Tipo da Operação', 'Alfa', { default: 'C' }),
    F(10, 11, 'Tipo de Serviço', 'Num', { default: '20 = Pagamento Fornecedor / 22 = Contas e Tributos / 03 = PIX QR Code' }),
    F(12, 13, 'Forma de Lançamento', 'Num', { default: '45 = PIX Transferência / 11 = Contas e Tributos com Código de Barras' }),
    F(14, 16, 'Número da Versão do Lote', 'Num'),
    F(17, 17, 'Filler', 'Alfa'),
    F(18, 18, 'Tipo de Inscrição da Empresa', 'Num'),
    F(19, 32, 'Número de Inscrição da Empresa', 'Alfa'),
    F(33, 36, 'Código do Convênio no Banco', 'Alfa'),
    F(37, 52, 'Filler', 'Alfa'),
    F(53, 57, 'Agência Mantenedora da Conta', 'Num'),
    F(58, 58, 'Dígito Verificador da Agência', 'Alfa'),
    F(59, 70, 'Número da Conta Corrente', 'Num'),
    F(71, 71, 'Dígito Verificador da Conta', 'Alfa'),
    F(72, 72, 'Dígito Verificador da Agência / Conta', 'Alfa'),
    F(73, 102, 'Nome da Empresa', 'Alfa'),
    F(103, 142, 'Informação 1 - Mensagem', 'Alfa'),
    F(143, 172, 'Endereço', 'Alfa'),
    F(173, 177, 'Número', 'Num'),
    F(178, 192, 'Complemento do Endereço', 'Alfa'),
    F(193, 212, 'Cidade', 'Alfa'),
    F(213, 217, 'CEP', 'Num'),
    F(218, 220, 'Complemento do CEP', 'Num'),
    F(221, 222, 'UF', 'Alfa'),
    F(223, 230, 'Filler', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

const lotTrailer = {
  title: 'Sicredi · Registro Trailer de Lote (Pagfor)',
  fields: numbered([
    F(1, 3, 'Código do Banco', 'Num', { default: '748' }),
    F(4, 7, 'Lote de Serviço', 'Num'),
    F(8, 8, 'Tipo de Registro', 'Num', { default: '5' }),
    F(9, 17, 'Filler', 'Alfa'),
    F(18, 23, 'Quantidade de Registros do Lote', 'Num'),
    F(24, 41, 'Somatória dos Valores', 'Num', { decimals: 2 }),
    F(42, 59, 'Somatória Quantidade Moeda', 'Num', { decimals: 5 }),
    F(60, 65, 'Número Aviso de Débito', 'Num'),
    F(66, 230, 'Filler', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

const segA = {
  title: 'Sicredi · Segmento A (Crédito em Conta, OP, TED, PIX)',
  fields: numbered([
    ...detailHead('A'),
    F(15, 15, 'Tipo de Movimento', 'Num', { default: '0 = Inclusão / 9 = Exclusão' }),
    F(16, 17, 'Código da Instrução para Movimento', 'Num', { default: '00 = Inclusão / 99 = Exclusão' }),
    F(18, 20, 'Código Câmara Compensação', 'Num', { default: '000 = Crédito em Conta / 018 = TED / 009 = PIX' }),
    F(21, 23, 'Banco Favorecido', 'Num'),
    F(24, 28, 'Agência Favorecido', 'Num'),
    F(29, 29, 'Dígito Verificador da Agência', 'Alfa'),
    F(30, 41, 'Conta Corrente do Favorecido', 'Num'),
    F(42, 42, 'Dígito Verificador da Conta Corrente', 'Alfa'),
    F(43, 43, 'Dígito Verificador da Agência / Conta', 'Alfa'),
    F(44, 73, 'Nome do Favorecido', 'Alfa'),
    F(74, 93, 'Número do Documento Cliente', 'Alfa'),
    F(94, 101, 'Data do Pagamento', 'Num', { default: 'DDMMAAAA' }),
    F(102, 104, 'Tipo da Moeda', 'Alfa', { default: 'BRL' }),
    F(105, 119, 'Quantidade de Moeda', 'Num', { decimals: 5 }),
    F(120, 134, 'Valor do Pagamento', 'Num', { decimals: 2 }),
    F(135, 154, 'Número do Documento Banco', 'Alfa'),
    F(155, 162, 'Data Real do Pagamento (Retorno)', 'Num', { default: 'DDMMAAAA' }),
    F(163, 177, 'Valor Real do Pagamento', 'Num', { decimals: 2 }),
    F(178, 217, 'Informação 2 - Mensagem', 'Alfa'),
    F(218, 219, 'Filler', 'Alfa'),
    F(220, 224, 'Finalidade de TED', 'Alfa'),
    F(225, 226, 'Código Finalidade Complementar', 'Alfa'),
    F(227, 229, 'Filler', 'Alfa'),
    F(230, 230, 'Emissão de Aviso ao Favorecido', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

const segB = {
  title: 'Sicredi · Segmento B (Crédito em Conta, OP, TED)',
  fields: numbered([
    ...detailHead('B'),
    F(15, 17, 'Filler', 'Alfa'),
    F(18, 18, 'Tipo de Inscrição do Favorecido', 'Num', { default: '1 = CPF / 2 = CNPJ' }),
    F(19, 32, 'CNPJ / CPF do Favorecido', 'Alfa'),
    F(33, 62, 'Logradouro do Favorecido', 'Alfa'),
    F(63, 67, 'Número do Local do Favorecido', 'Num'),
    F(68, 82, 'Complemento do Local do Favorecido', 'Alfa'),
    F(83, 97, 'Bairro do Favorecido', 'Alfa'),
    F(98, 117, 'Cidade do Favorecido', 'Alfa'),
    F(118, 125, 'CEP do Favorecido', 'Num'),
    F(126, 127, 'Estado do Favorecido', 'Alfa'),
    F(128, 135, 'Data de Vencimento', 'Num', { default: 'DDMMAAAA' }),
    F(136, 150, 'Valor do Documento', 'Num', { decimals: 2 }),
    F(151, 165, 'Valor do Abatimento', 'Num', { decimals: 2 }),
    F(166, 180, 'Valor do Desconto', 'Num', { decimals: 2 }),
    F(181, 195, 'Valor da Mora', 'Num', { decimals: 2 }),
    F(196, 210, 'Valor da Multa', 'Num', { decimals: 2 }),
    F(211, 225, 'Código / Documento do Favorecido', 'Num'),
    F(226, 226, 'Aviso ao Favorecido', 'Alfa'),
    F(227, 232, 'Uso Exclusivo para o SIAPE', 'Num'),
    F(233, 240, 'Emissão de Aviso ao Favorecido', 'Num'),
  ]),
};

const segBPix = {
  title: 'Sicredi · Segmento B - PIX',
  fields: numbered([
    ...detailHead('B'),
    F(15, 16, 'Tipo de Identificação de Chave PIX', 'Alfa'),
    F(17, 17, 'Filler', 'Alfa'),
    F(18, 18, 'Tipo de Inscrição do Favorecido', 'Num', { default: '0 = Não Informado / 1 = CPF / 2 = CNPJ' }),
    F(19, 32, 'CNPJ / CPF do Favorecido', 'Alfa'),
    F(33, 62, 'Informação 10', 'Alfa'),
    F(63, 127, 'Informação 11', 'Alfa'),
    F(128, 226, 'Chave PIX', 'Alfa'),
    F(227, 232, 'Uso Reservado do Banco', 'Alfa'),
    F(233, 240, 'Filler', 'Alfa'),
  ]),
};

const segJ = {
  title: 'Sicredi · Segmento J (Títulos de Cobrança / PIX QR Code)',
  fields: numbered([
    ...detailHead('J'),
    F(15, 15, 'Tipo de Movimento', 'Num', { default: '0 = Inclusão / 9 = Exclusão' }),
    F(16, 17, 'Código da Instrução para Movimento', 'Num', { default: '00 = Inclusão / 99 = Exclusão' }),
    F(18, 61, 'Código de Barras', 'Alfa'),
    F(62, 91, 'Nome do Beneficiário', 'Alfa'),
    F(92, 99, 'Data do Vencimento', 'Num', { default: 'DDMMAAAA' }),
    F(100, 114, 'Valor Nominal do Título', 'Num', { decimals: 2 }),
    F(115, 129, 'Valor Desconto + Abatimento', 'Num', { decimals: 2 }),
    F(130, 144, 'Valor Multa + Juros', 'Num', { decimals: 2 }),
    F(145, 152, 'Data do Pagamento', 'Num', { default: 'DDMMAAAA' }),
    F(153, 167, 'Valor do Pagamento', 'Num', { decimals: 2 }),
    F(168, 182, 'Quantidade de Moeda', 'Num', { decimals: 5 }),
    F(183, 202, 'Número do Documento Cliente', 'Alfa'),
    F(203, 222, 'Número do Documento Banco', 'Alfa'),
    F(223, 224, 'Código da Moeda', 'Num', { default: '09' }),
    F(225, 230, 'Filler', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

const segJ52 = {
  title: 'Sicredi · Segmento J-52 (Títulos de Cobrança)',
  fields: numbered([
    ...detailHead('J'),
    F(15, 15, 'Filler', 'Alfa'),
    F(16, 17, 'Código de Movimento Remessa', 'Num', { default: '00' }),
    F(18, 19, 'Identificação Registro', 'Num', { default: '52' }),
    F(20, 20, 'Pagador - Tipo de Inscrição', 'Num', { default: '1 = CPF / 2 = CNPJ' }),
    F(21, 35, 'Pagador - CPF / CNPJ', 'Alfa'),
    F(36, 75, 'Pagador - Nome', 'Alfa'),
    F(76, 76, 'Beneficiário - Tipo de Inscrição', 'Num', { default: '1 = CPF / 2 = CNPJ' }),
    F(77, 91, 'Beneficiário - CPF / CNPJ', 'Alfa'),
    F(92, 131, 'Beneficiário - Nome', 'Alfa'),
    F(132, 132, 'Sacador / Avalista - Tipo de Inscrição', 'Num'),
    F(133, 147, 'Sacador / Avalista - CPF / CNPJ', 'Alfa'),
    F(148, 187, 'Sacador / Avalista - Nome', 'Alfa'),
    F(188, 240, 'Filler', 'Alfa'),
  ]),
};

const segJ52Pix = {
  title: 'Sicredi · Segmento J-52 - PIX QR Code',
  fields: numbered([
    ...detailHead('J'),
    F(15, 15, 'Filler', 'Alfa'),
    F(16, 17, 'Código de Movimento Remessa', 'Num', { default: '00' }),
    F(18, 19, 'Identificação Registro', 'Num', { default: '52' }),
    F(20, 20, 'Devedor - Tipo de Inscrição', 'Num', { default: '1 = CPF / 2 = CNPJ' }),
    F(21, 35, 'Devedor - CPF / CNPJ do Pagador', 'Alfa'),
    F(36, 75, 'Devedor - Nome do Pagador', 'Alfa'),
    F(76, 76, 'Favorecido - Tipo de Inscrição', 'Num', { default: '1 = CPF / 2 = CNPJ' }),
    F(77, 91, 'Favorecido - CPF / CNPJ', 'Alfa'),
    F(92, 131, 'Favorecido - Nome do Favorecido', 'Alfa'),
    F(132, 210, 'URL / Chave de Endereçamento (QR Code)', 'Alfa'),
    F(211, 240, 'TXID', 'Alfa'),
  ]),
};

const segO = {
  title: 'Sicredi · Segmento O (Contas e Tributos com Código de Barras)',
  fields: numbered([
    ...detailHead('O'),
    F(15, 15, 'Tipo de Movimento', 'Num', { default: '0 = Inclusão / 9 = Exclusão' }),
    F(16, 17, 'Código da Instrução para Movimento', 'Num', { default: '00 = Inclusão / 99 = Exclusão' }),
    F(18, 61, 'Código de Barras', 'Alfa'),
    F(62, 91, 'Nome Concessionária / Órgão Público', 'Alfa'),
    F(92, 99, 'Data de Vencimento', 'Num', { default: 'DDMMAAAA' }),
    F(100, 107, 'Data do Pagamento', 'Num', { default: 'DDMMAAAA' }),
    F(108, 122, 'Valor Total do Pagamento', 'Num', { decimals: 2 }),
    F(123, 142, 'Número do Documento Cliente', 'Alfa'),
    F(143, 162, 'Número do Documento Banco', 'Alfa'),
    F(163, 230, 'Filler', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

const segN = {
  title: 'Sicredi · Segmento N (Tributos sem Código de Barras)',
  fields: numbered([
    ...detailHead('N'),
    F(15, 15, 'Tipo de Movimento', 'Num', { default: '0 = Inclusão / 9 = Exclusão' }),
    F(16, 17, 'Código da Instrução para Movimento', 'Num', { default: '00 = Inclusão / 99 = Exclusão' }),
    F(18, 37, 'Número do Documento Cliente', 'Alfa'),
    F(38, 57, 'Número do Documento Banco', 'Alfa'),
    F(58, 87, 'Nome do Contribuinte', 'Alfa'),
    F(88, 95, 'Data do Pagamento', 'Num', { default: 'DDMMAAAA' }),
    F(96, 110, 'Valor Total do Pagamento', 'Num', { decimals: 2 }),
    F(111, 230, 'Informações Complementares do Tributo', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

const segZ = {
  title: 'Sicredi · Segmento Z (Autenticação do Pagamento)',
  fields: numbered([
    ...detailHead('Z'),
    F(15, 78, 'Autenticação do Pagamento', 'Alfa'),
    F(79, 103, 'Protocolo do Pagamento', 'Alfa'),
    F(104, 230, 'Filler', 'Alfa'),
    F(231, 240, 'Ocorrências para o Retorno', 'Alfa'),
  ]),
};

module.exports = {
  name: 'Sicredi Pagfor',
  bank: '748',
  fileHeader,
  fileTrailer,
  lotHeader,
  lotTrailer,
  segments: {
    A: segA,
    B: segB,
    'B-PIX': segBPix,
    J: segJ,
    J52: segJ52,
    'J52-PIX': segJ52Pix,
    O: segO,
    N: segN,
    Z: segZ,
  },
};
