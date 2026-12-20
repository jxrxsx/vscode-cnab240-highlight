# CNAB 240 Highlight

Extensão do VS Code que realça visualmente cada campo de arquivos **CNAB 240**, respeitando as posições do layout. Cada campo aparece com uma cor pastel, do início ao fim da sua faixa de posições. Ao passar o mouse sobre o campo, a extensão mostra o nome, as posições, o tipo, o valor e o manual de origem.

Funciona com os layouts **FEBRABAN 240 (V11.0)** e **Sicredi Pagfor (banco 748)**.

## Recursos

- **Realce por posição**: se um campo ocupa as posições 30 a 40, as 11 posições recebem uma cor. Na posição 41 começa o próximo campo, com outra cor.
- **Cores pastel**: 12 tons claros que se alternam. A intensidade se adapta ao tema claro ou escuro. Campos `Filler` e `Reservado` ficam em cinza claro (configurável).
- **Estilo do realce**: preenchimento (padrão), contorno (só a borda colorida, o texto fica sem fundo colorido) ou os dois. Configure em `cnab240.style`.
- **Validação de preenchimento**: aponta erros óbvios e realça o campo em vermelho, com o motivo no hover e o ícone de erro na barra de status. Veja [Validação de preenchimento](#validação-de-preenchimento).
- **Hover com o nome do campo**: mostra nome, código, faixa de posições, quantidade de posições, tipo, valor (e o valor interpretado quando o campo tem casas decimais), layout, seção do manual e domínio/observação.
- **Autoreload**: ao editar o arquivo, o realce e o hover são recalculados automaticamente.
- **Barra de status**: ao clicar em uma posição, mostra o nome do campo e a faixa de posições sob o cursor (com ícone de erro quando o campo tem erro de preenchimento).
- **Detecção automática**: arquivos `.cnab`, `.cnab240`, `.rem`, `.ret` e `.240` são reconhecidos pela extensão. Arquivos `.txt` com linhas de 240 posições também são realçados (configurável).
- **Leve**: sem dependências de runtime, sem build. Só as linhas visíveis na tela são decoradas.

## Layouts suportados

### FEBRABAN 240 V11.0

Catálogo extraído do **Layout Padrão FEBRABAN 240 posições V11.0** (11/09/2026):

- Header e Trailer de Arquivo;
- Header e Trailer de Lote por serviço (Pagamentos, Cobrança, Boleto, Conciliação, Débitos, Custódia, Gestão de Caixa, Consignação, Compror, etc.);
- 52 chaves de segmento (A, B, C, D-01, D-02, E, F, G, H, I, I-11, J, J-52, K, L, M, N, O, P, Q, R, S, T, U, W, X-01 a X-11, Y-01 a Y-05, Y-50 a Y-56, Z, Saldo Inicial/Final), com variação por serviço quando o manual define mais de uma.

### Sicredi Pagfor (banco 748)

Posições extraídas da documentação pública *CNAB 240 - Pagfor Sicredi*:

- Header e Trailer de Arquivo;
- Header e Trailer de Lote;
- Segmento A (crédito em conta, OP, TED, PIX);
- Segmento B (padrão e PIX);
- Segmento J e J-52 (título de cobrança e PIX QR Code);
- Segmentos O, N e Z.

O J-52 escolhe o layout de **PIX QR Code** quando a linha tem URL/chave na faixa 132–210, ou quando o lote é de PIX QR Code (forma `47` ou serviço `03`). O Segmento B escolhe o layout **PIX** quando a forma de lançamento do lote é `45`.

Para o banco 748 com serviço `01` (Cobrança) e para os demais bancos, a extensão usa o catálogo FEBRABAN.

## Como usar

1. Instale a extensão (ou rode em modo de desenvolvimento, veja abaixo).
2. Abra um arquivo CNAB 240. Use os exemplos da pasta [`samples/`](samples/):
   - `samples/febraban-exemplo.txt` — remessa FEBRABAN de pagamentos;
   - `samples/sicredi-pagfor-exemplo.rem` — retorno Sicredi Pagfor com PIX.
3. Passe o mouse sobre qualquer campo para ver os detalhes.
4. Edite o arquivo: o realce é atualizado sozinho.

Para ativar ou desativar o realce, use o comando **CNAB 240: Ativar/Desativar realce** na paleta de comandos (`Ctrl+Shift+P`).

## Configurações

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| `cnab240.enabled` | `true` | Ativa o realce. |
| `cnab240.autoDetect` | `true` | Realça também `.txt` (ou texto puro) que pareça CNAB 240. |
| `cnab240.intensity` | `0.45` | Opacidade das cores pastel (0,05 a 0,95). |
| `cnab240.dimFillers` | `true` | Pinta `Filler`/`Reservado` em cinza claro. |
| `cnab240.style` | `fill` | Estilo do realce: `fill` (preenchimento), `outline` (contorno) ou `both` (os dois). |
| `cnab240.validation` | `true` | Liga a validação de preenchimento. Campo com erro fica vermelho. |
| `cnab240.checkFieldTypes` | `true` | Aponta campo numérico com caracteres que não são dígitos. |
| `cnab240.checkBlacklist` | `true` | Aponta caracteres da lista negra e caracteres de controle em campos alfanuméricos. |
| `cnab240.blacklist` | `<>{}[]\|^~` | Lista negra de caracteres proibidos em campos alfanuméricos (um caractere por vez). |
| `cnab240.checkDates` | `true` | Aponta data (DDMMAAAA) que não existe no calendário. |
| `cnab240.checkFutureDates` | `true` | Aponta data de pagamento ou agendamento acima do limite de dias no futuro. |
| `cnab240.maxFutureDays` | `365` | Dias no futuro permitidos para data de pagamento ou agendamento. `0` = só hoje. |

## Validação de preenchimento

Quando `cnab240.validation` está ligada, os campos com erro recebem fundo e borda vermelhos (em qualquer estilo de realce). O hover mostra o título **Erro de preenchimento** e a lista de motivos. A barra de status mostra o ícone de erro quando o cursor está no campo. Cada verificação tem a sua flag:

- **Tipo de dado** (`cnab240.checkFieldTypes`): campo `Num` só aceita dígitos. Espaços nas pontas são tolerados; letras e símbolos são apontados.
- **Lista negra** (`cnab240.checkBlacklist` e `cnab240.blacklist`): campo alfanumérico não aceita os caracteres da lista negra nem caracteres de controle (código abaixo de 0x20, 0x7F) ou o caractere U+FFFD (sinal de erro de codificação). A lista negra padrão é `<>{}[]|^~`. O erro mostra o caractere e a posição no arquivo.
- **Data inválida** (`cnab240.checkDates`): campo de data (`Data` ou `Dt.` no nome, 8 posições, tipo `Num`) com valor `DDMMAAAA` validado no calendário (ex.: `32012026`, `29022025`). `00000000` e campo em branco são aceitos.
- **Data muito no futuro** (`cnab240.checkFutureDates` e `cnab240.maxFutureDays`): data de pagamento, agendamento, crédito ou débito acima de hoje + `maxFutureDays` dias. O erro mostra a data, a quantidade de dias e o limite configurado. Datas de vencimento, geração, emissão e afins não entram nessa regra. Valores `00000000` e em branco são aceitos.

Campos `Filler`/`Reservado` não são validados.

## Desenvolvimento

```bash
# na raiz deste projeto
npm test
```

Testes unitários usam o runner nativo do Node (`node --test`) e cobrem a seleção de layout, as posições dos campos e a cobertura de 1 a 240.

Para testar no VS Code:

1. Abra esta pasta no VS Code.
2. Pressione `F5` (a configuração em `.vscode/launch.json` abre uma janela *Extension Development Host* já na pasta `samples`).
3. Abra `samples/sicredi-pagfor-exemplo.rem` ou `samples/febraban-exemplo.txt`.

## Empacotar e publicar (quando for publicar)

```bash
npx @vscode/vsce package          # gera cnab240-highlight-0.1.0.vsix
npx @vscode/vsce publish          # publica no VS Code Marketplace
```

Para publicar, o ID do publisher em `package.json` (`jxrxsx`) precisa existir no Marketplace e você precisa de um Personal Access Token da conta do Marketplace (Azure DevOps) com permissão de *Marketplace*. O fluxo de publicação será feito em uma etapa separada.

## Limitações

- Linhas com tamanho diferente de 240 posições não recebem o realce por campo; a linha inteira é marcada como fora do padrão e o hover explica o problema.
- Para o Sicredi, os layouts específicos implementados são os do Pagfor. Outros produtos Sicredi usam o layout FEBRABAN como aproximação.
- O catálogo FEBRABAN é o padrão do manual; layouts próprios de cada banco que fogem do padrão podem não bater campo a campo.
- A extensão não altera o encoding do arquivo; ela apenas posiciona e colore o texto exibido pelo VS Code.

## Licença

MIT — veja [LICENSE](LICENSE).
