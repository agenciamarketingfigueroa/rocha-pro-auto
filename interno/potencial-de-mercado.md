# Potencial de mercado no painel de vendas

No carrossel privado de `/painel-vendas/tv`, **Potencial geral** abre com todos os modelos monitorados. **Potencial detalhado** abre com Nissan Frontier e permite trocar de veículo na mesma lâmina. A interação com os filtros pausa a rotação. **Continuar** retoma o intervalo escolhido, preservando o recorte de cada lâmina durante a sessão da página.

## Origem e atualização

A planilha privada contém uma seleção agregada da frota registrada da Senatran/RENAVAM. A aba **Potencial detalhado** tem uma linha por competência, modelo, UF e nome de município. A aba **Potencial geral** fornece os controles estaduais e nacionais, a competência, a URL do recurso oficial e as observações da seleção. O modelo já vem agrupado. A edição de outubro de 2026 reúne 15 segmentos e não contém código IBGE, ano de fabricação, ano-modelo, geração ou variantes individuais do RENAVAM. Os rótulos e observações recebidos ficam disponíveis na edição original para auditoria.

O Apps Script valida o esquema, prepara os lotes e confere as duas abas antes de publicar a edição no Supabase. O Worker consulta a competência mais recente por uma RPC de leitura protegida. O navegador recebe os agregados do recorte, incluindo até 15 municípios. A URL privada da planilha e as linhas de origem ficam fora da resposta. Consulte o [esquema e as funções de importação](supabase/migrations/012_fleet.sql) e o [procedimento de atualização e retomada](apps-script/README.md#frota-da-senatranrenavam).

O mês no painel é o da frota. “Última importação” indica quando aquela edição reconciliada entrou no banco. A indicação de referência desatualizada aparece quando a competência antecede o mês anterior ao atual, no fuso de Brasília. Uma falha de consulta conserva a última leitura bem-sucedida do **mesmo recorte**, com aviso. O primeiro carregamento, a ausência de edição e um filtro sem observações têm estados próprios.

## Indicadores e denominadores

| Indicador | Cálculo |
| --- | --- |
| Frota registrada | Soma das quantidades municipais da edição selecionada. Os controles por UF alimentam os cards e o mapa depois de reconciliados com essas linhas. As colunas de rank, de frota nacional repetida e de vendas repetidas da planilha nunca entram na soma. |
| Cobertura | Número de UFs e de pares UF/município com quantidade positiva. A identidade usa o nome da origem, com normalização de caixa e espaços. Municípios homônimos em UFs diferentes são contados separadamente. |
| Mapa e rankings | Cada UF recebe a cor correspondente à sua quantidade em relação à maior UF do recorte. A participação de uma UF ou cidade é sua quantidade dividida pela frota total filtrada. O corte nos 10 estados e nas 15 cidades ocorre depois do cálculo do denominador. |
| Localização desconhecida | Registros “S/I” integram o total nacional e aparecem na cobertura informada no rodapé. Ficam fora dos locais identificados e da lista de cidades recomendadas. Por isso a soma do mapa mais a quantidade sem UF reconcilia com o card nacional. |
| Cidades para testar tráfego | Ordenação pela frota municipal ou por sua participação no total brasileiro do veículo selecionado. Para um só modelo a ordem coincide, pois o denominador é o mesmo. Com uma UF selecionada, a tabela também mostra a participação no recorte local. |

A frota mede o tamanho do parque **registrado** por família de veículo. Não mede circulação efetiva, compradores, conversão nem vendas futuras. A quantidade aparece uma vez por recorte, independentemente do número de kits relacionados.

## Catálogo, vendas e estoque

O ranking de modelos prioriza unidades válidas atribuídas ao modelo e usa frota como desempate. Usa todo o histórico carregado pelo painel privado. Soma a quantidade dos itens de pedidos pagos em BRL, considerando o SKU de kit e a identificação do veículo na linha vendida. O filtro de UF recorta vendas pelo destino conhecido. A tela sinaliza unidades sem destino quando a atribuição geográfica é parcial. Na ausência de uma captura válida, o indicador fica indisponível.

O catálogo fornece o código, o título e as referências a outras famílias na descrição de aplicação. O histórico pode acrescentar uma relação identificada em uma venda. A lista de kits mostra o total vendido do **SKU**, incluindo suas demais aplicações, e o saldo atual confirmado por kit. Anúncios do mesmo SKU com o mesmo saldo contam uma vez. Saldos conflitantes ou ausentes aparecem com um traço. O estoque nunca é distribuído por município ou modelo.

Uma linha compartilhada entre F100 e F1000, por exemplo, entra no histórico do kit e fica fora das vendas diretas de ambos os modelos. Uma descrição genérica de caminhão VW não atribui a venda à seleção de comerciais 8/9. O painel sinaliza as vendas sem atribuição e os segmentos da frota sem vínculo no catálogo. As gerações estão agrupadas na fonte. **Aplicação a confirmar** indica que versão, ano ou medida ainda precisam ser conferidos para o veículo específico.

## Validação e ativação

No teste local com a edição real de outubro de 2026, as 68.015 linhas municipais reconciliaram com 420 controles estaduais. A repetição da carga conservou a mesma edição. Os valores abaixo permitem conferir o painel após a ativação.

| Seleção | Brasil | Sem UF | Estado de São Paulo | Município de São Paulo |
| --- | ---: | ---: | ---: | ---: |
| Todos os 15 segmentos | 3.372.404 | 17.897 | 761.470 | 195.442 |
| Nissan Frontier | 193.473 | 205 | 35.098 | 7.051 |
| Mitsubishi Pajero TR4 | 95.640 | 61 | 33.106 | 12.511 |

Para ativar, aplique a migração 012 no projeto privado, atualize o Apps Script, execute `simularFrota` e `importarFrota` e publique o Worker pelo fluxo existente. O acionador de 15 minutos retoma a carga. `importarFrota` permite adiantar a primeira importação sem executar as rotinas de Pedidos, Estoque ou Despacho.

Para repetir a conferência em uma edição posterior, compare as somas das colunas de quantidade das duas abas por modelo e UF com a resposta de `rocha_fleet_snapshot`. A consulta abaixo produz o formato que o teste de navegador aceita em `ROCHA_FLEET_VIEWS`. Execute-a com acesso de leitura ao banco privado e conserve o JSON fora dos diretórios publicados.

```sql
select jsonb_agg(jsonb_build_object(
  'model', model, 'uf', uf, 'result', public.rocha_fleet_snapshot(model, uf)
)) from (values (null::text), ('Nissan Frontier'), ('Mitsubishi Pajero TR4')) m(model)
cross join (values (null::text), ('SP'), ('MG'), ('DF'), ('AC')) u(uf);
```

Na raiz do repositório, `node scripts/build_sales_clients.mjs` atualiza o cliente incorporado. A suíte usa as ferramentas de teste locais do projeto.

```sh
node --test interno/src/fleet*.test.mjs interno/supabase/fleet.test.mjs scripts/test_fleet_sync.mjs scripts/test_sheet_sync.mjs
node scripts/test_fleet_browser.mjs
node scripts/test_sales_worker_bundle.mjs
```
