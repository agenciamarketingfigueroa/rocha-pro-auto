# Informações para atualizar a base da Rocha Pro

O painel usa a planilha privada **Rocha Pro | Base privada de vendas**, aba **Pedidos**. A linha 5 hoje contém Data e hora, Pedido ML, SKU, Produto, Situação no ML, Qtd., Bruto, Tarifa ML, Frete, Após tarifas, Líquido ML e Conta no total?. Não alterar as colunas originais nem inserir dados reais no repositório. O importador atual ainda usa CSV canônico; a leitura direta/agendada do Google Sheets ainda não está implementada.

O adaptador local `interno/src/sheets-sales.mjs` prepara um lote a partir dos valores formatados B:N da aba Pedidos, com `ID estável da linha` na coluna N. Antes de usá-lo, o processo que lê a planilha deve verificar pelos metadados de célula que os IDs de pedido e linha são texto na origem: valores formatados, sozinhos, não comprovam isso. O adaptador valida os estados e a coluna de inclusão, valores, datas, identidades duplicadas e a aritmética; ele não busca a planilha e não faz carga. Novas situações são recusadas até revisão. `scripts/extract_sheet_xlsx.mjs` extrai somente as colunas necessárias de uma cópia XLSX privada, verifica cabeçalhos e recusa IDs numéricos e centavos inexatos. A extração não faz carga; manter os arquivos de entrada e saída fora do Git e reconciliar a origem antes de aplicar o lote.

Para o mapa, o suporte aceita opcionalmente a coluna O com cabeçalho exato **UF de destino** na linha 5 e sigla brasileira de duas letras em cada linha do pedido. A UF deve vir do destino confirmado no Mercado Livre; deixar vazia quando não estiver disponível. Repetir a mesma UF em todas as linhas do mesmo pedido. Não incluir nome do comprador, endereço ou CEP. Em 17/12/2026, o banco já tinha a migração `005_sales_destination_state.sql`; a carga com UFs foi concluída e o mapa foi verificado no painel real. Adicionar dados na planilha continua sem atualizar o painel automaticamente. Arquivos anteriores sem a coluna continuam válidos, e uma carga antiga sem essa coluna preserva UFs já registradas; uma coluna presente e vazia representa UF desconhecida.

## Vendas — uma linha por item identificável

| Informação | Regra |
| --- | --- |
| Data e hora da venda | Data original, no horário de Brasília. Alterações de status não mudam a data. |
| ID do pedido ML | Texto integral, sem notação científica, mantendo zeros e dígitos. Não converter para número. |
| ID estável da linha do pedido | Criar novo campo se a origem o fornecer. Deve identificar a mesma linha em toda atualização; posição da linha na planilha não serve. Se não existir, documentar e confirmar como distinguir itens repetidos; não inventar ID. |
| SKU e produto | Identidade exata do kit RochaPro e nome descritivo. |
| Quantidade | Unidades correspondentes à linha. |
| Situação | Estado atual de cada linha, distinguindo venda válida, pendente, cancelada e devolvida/estornada. Mapear textos originais para `paid`, `pending`, `cancelled`, `returned` e `refunded`. |
| Bruto | Valor total da linha, não preço unitário. |
| Tarifa ML e frete do vendedor | Valores totais efetivamente atribuídos à linha. Se forem informados apenas por pedido com vários itens, não repetir nem ratear por suposição. |
| Líquido após tarifas e frete | Bruto menos tarifa e frete da linha. Não chamar de lucro nem presumir que já está liberado. Os campos “Após tarifas” e “Líquido ML” precisam ter seus significados confirmados. |
| Conta no total? | Informar a regra de origem; status e inclusão precisam ser reconciliados. Não usar para incluir cancelamento/devolução nas vendas válidas. |
| Data/hora da extração | Registrar instante UTC do lote, não apenas da tentativa de importação; reenvios do mesmo lote usam a mesma data. |

Valores desconhecidos ficam vazios, não zero. Usar texto com duas casas decimais no CSV canônico, sem símbolo ou separador de milhar. Para vendas pagas ou pendentes, se os três componentes forem conhecidos, o importador calcula líquido ausente; se um componente for desconhecido não o presume zero. Preservar cancelamentos e devoluções atualizando a linha original. Para devoluções parciais, determinar como a origem discrimina cada parcela antes de importar; o modelo atual trata o estado integral da linha.

**Saldo após reembolso, confirmado pelo usuário em 17/12/2026:** em linhas `cancelled`, `returned` e `refunded`, preservar o bruto original e o saldo final efetivamente informado em `net`, que pode ser zero ou negativo. Não calcular esse saldo a partir do bruto original quando estiver ausente. Esses estados continuam fora dos indicadores e rankings de vendas válidas. A migração `006_sales_reversal_balance.sql`, aplicada e verificada no banco real, mantém a validação aritmética de vendas pagas e pendentes e permite o saldo observado dos estornos. O adaptador aceita líquido negativo escrito como `-R$ 0,01` ou `R$ -0,01`. Situações novas continuam bloqueadas até confirmação do pagamento; o pedido “Pronta para emitir NF-e da venda” foi deixado fora desta carga a pedido do usuário, para conferência na atualização seguinte.

## Estoque — captura completa por anúncio e variação

Os cabeçalhos duplicados da aba Estoque foram corrigidos na atualização de 18/12/2026, e a captura das 00:15:28 (Brasília) foi importada e conferida no painel e na TV. As colunas B:G são SKU, ID do anúncio, ID da variação, Saldo disponível, Data e hora da consulta e Fonte. Preservar IDs como texto. Quando a origem colocar um identificador MLBU na coluna da variação, preservá-lo como `user_product_id` na exportação; `variation_id` continua nulo se a variação numérica não foi informada. MLBU identifica um User Product, não uma variação numérica; referência: [documentação do Mercado Livre](https://developers.mercadolivre.com.br/pt_br/planejamento-de-reposicao-para-fulfilment). A situação de publicação não foi informada nessa captura e foi mantida como `unknown`. Não presumir anúncio ativo apenas por ter saldo. Não somar saldos de anúncios do mesmo SKU.

Coletar **somente leitura** da conta vendedora no Mercado Livre. Uma linha por anúncio e variação identificados como RochaPro: `listing_id` (ex.: `MLB...`, texto), `variation_id` (texto ou `null`), `sku`, `product`, `quantity` (inteiro de kits disponíveis ou `null`), `status` (`active`, `paused`, `closed`, `unknown`) e `components`. Informar também `observed_at` UTC do instante da consulta completa. ID de variação também deve permanecer texto.

`components` é `null` se a composição for desconhecida; caso confirmada, é uma lista de `{code, name, quantity}` para cada peça e sua quantidade **necessária para montar um kit**. Isso não é saldo individual de peças. Usar `[]` somente se foi confirmado que não há componentes. A composição deve vir da fonte de composições já existente e ser ligada por identidade exata. Não inventar nome, quantidade ou código. A tela usa somente quantidade de kits do anúncio; não calcula estoque de componentes.

Exemplo local fictício: `node scripts/import_stock.mjs interno/supabase/fixtures/stock.synthetic.json --observed-at 2026-12-03T04:00:00Z`. Esse comando só valida, não faz conexão. Arquivos reais precisam ficar em `private/` ou fora do checkout.

O usuário confirmou em 18/12/2026 que anúncios MLB diferentes com o mesmo código KIT representam o mesmo kit físico e compartilham estoque. Continuar coletando uma linha por anúncio/variação; painel e TV agrupam por SKU exato normalizado, exibindo uma única vez o saldo comum, sem somar anúncios. Saldos conflitantes ou parcialmente desconhecidos ficam indisponíveis até conciliação. As vendas pagas são agregadas por KIT para o giro de 30 dias. Não inferir saldo de peças a partir da quantidade de kits.

Enviar a captura **completa** da lista, nunca parcial. Uma consulta incompleta invalida o lote e deve manter o último snapshot. Não incluir dados pessoais, dados de compradores, credenciais ou tokens no JSON. O arquivo [fictício](fixtures/stock.synthetic.json) ilustra o formato esperado: é um array, com `observed_at` fornecido separadamente na execução. Cada atualização substitui atomicamente o snapshot completo; repetição é idempotente e uma captura antiga é rejeitada.

## Indicadores dos anúncios — coleta ainda necessária

A TV já contém a tela **Anúncios**, mas os valores não vêm da aba Pedidos nem podem ser inferidos das vendas. Coletar somente o recorte confirmado dos anúncios RochaPro: visitas diárias, conversão diária, quantidade de anúncios ativos, inativos, com pendências e com recomendações de qualidade. Informar o dia das visitas/conversão, a definição exata da conversão, o instante UTC da coleta e a origem. Se a fonte não oferecer uma métrica no recorte RochaPro, mantê-la desconhecida; não usar o total da conta nem estimar valores. Essas métricas precisam de integração própria antes de aparecerem como números na TV. Não misturar visitas orgânicas com cliques ou conversões de publicidade paga.

## Prioridades e cores na TV

Por solicitação do usuário em 18/12/2026, mostrar apenas kits zerados e, quando campeões, kits com uma unidade. Campeões são os 12 kits mais vendidos em unidades pagas nos últimos 30 dias. Quantidade zero em vermelho, última unidade de campeão em amarelo; campeões para reposição recebem destaque e aparecem primeiro. Uma linha por KIT, fontes compactas e uma coluna; composições não integram esta lâmina. Manter a captura completa na origem: o filtro de exibição não reduz o lote coletado.

## Primeira atualização

1. Identificar apenas os kits RochaPro e verificar o mapeamento de vendas e estoque, sem transferir informações de comprador.
2. Primeiro executar o importador em modo de simulação, com arquivo privado fora do Git. Os scripts `scripts/import_sales.mjs` e `scripts/import_stock.mjs` usam dry-run por padrão.
3. Validar ID da linha, status, valor por item, descontos, devoluções parciais, duplicação de frete, data e SKU. Para estoque, confirmar que a coleta é completa e que os saldos são exatos.
4. O banco real ainda precisa receber a migração `002_stock_snapshot.sql` e as credenciais separadas de leitor e importador precisam ser configuradas com segurança. Não colocar credenciais em Git, logs, arquivos públicos, chat ou navegador; o escritor só pode executar as funções de importação.
5. Concluída a conciliação e configuradas as credenciais, o Dot poderá executar a primeira carga de teste com `--apply`, conforme solicitado pelo usuário; não usar segredos como argumentos. A publicação do painel continua pendente.

O acesso do Dot à planilha e à conta Mercado Livre não faz a sincronização acontecer automaticamente. A frequência e o serviço responsável precisam ser definidos e configurados separadamente. Não criar nem divulgar acesso administrativo amplo ao projeto Supabase para preencher estes dados.

## Períodos do painel e da TV

Desde 18/12/2026, Ontem seleciona o dia anterior fechado no fuso de Brasília, útil para consultar no dia seguinte a carga feita ao final do expediente. Desde o início inclui todo o histórico importado desde a primeira venda registrada; não representa uma data de abertura da operação confirmada externamente. Não remover vendas antigas da base para acompanhar o período da tela. O filtro não agenda nem atualiza a coleta do Dot. O estoque continua sendo o saldo da última captura, com giro e campeões de reposição nos últimos 30 dias, independente do período de vendas selecionado. O campeão do panorama acompanha o período selecionado.
