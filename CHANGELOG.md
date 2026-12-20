# Changelog

## 0.2.0

- Estilo de realce configurável em `cnab240.style`: `fill` (preenchimento, padrão), `outline` (contorno, sem fundo colorido) ou `both` (os dois).
- Validação de preenchimento com realce vermelho, motivo no hover e ícone na barra de status:
  - campo numérico com caracteres que não são dígitos (`cnab240.checkFieldTypes`);
  - caracteres da lista negra e de controle em campos alfanuméricos (`cnab240.checkBlacklist`, `cnab240.blacklist`);
  - data inválida (`cnab240.checkDates`);
  - data de pagamento ou agendamento muito no futuro (`cnab240.checkFutureDates`, `cnab240.maxFutureDays`).
- Ligar/desligar: `cnab240.validation` e uma flag para cada verificação.

## 0.1.0

- Primeira versão.
- Realce por campo com cores pastel para CNAB 240 (FEBRABAN V11.0 e Sicredi Pagfor).
- Hover com nome, posições, tipo, valor, seção do manual e domínio do campo.
- Autoreload ao editar o arquivo.
- Barra de status com o campo sob o cursor.
- Comando para ativar/desativar o realce e configurações de intensidade, detecção automática e campos filler.
