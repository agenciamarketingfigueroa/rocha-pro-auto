# Atualizar vendas e estoque

## Diagnóstico de 29/12/2026

A origem verificada é a planilha privada **Rocha Pro | Base privada de vendas**. O projeto **RochaPro · Importação do painel** tem um acionador de `importarPlanilha` a cada 15 minutos. A coleta que alimenta as abas é independente desse importador. A conferência não alterou nenhuma das rotinas, inclusive os horários 09h, 12h, 15h e 18h mencionados pela equipe. [Planilha privada](https://docs.google.com/spreadsheets/d/1R0gAYJZiEdTjOXJo05w8zpqCY7xZ4aomq8SE9nPnekI/edit) · [Projeto Apps Script](https://script.google.com/home/projects/1fxKmnioRzYLsrS_gtlTvYwyxD0iTM-GMI3cPL6syLqztId6PQXXVft96/edit)

| Etapa | Vendas | Estoque |
| --- | --- | --- |
| Planilha | 54 linhas únicas, última venda em 28/12 | 463 linhas, captura de 29/12 às 12h09 |
| Supabase | 53 linhas únicas, última venda em 27/12 às 22h21, carga em 28/12 às 11h31 | 463 linhas, captura de 29/12 às 12h09, carga às 12h17 |
| Worker e painel | Consulta às 12h19 de 29/12 com a captura de vendas de 28/12 às 11h31 | Painel exibiu a captura de 29/12 às 12h09 |

Horários de Brasília. A versão ativa durante o diagnóstico era `e24a8194-7001-46e3-8a04-09d6840f15ed`. A API mostrou a mesma captura de vendas que o Supabase. O Apps Script registrou `Pedidos — STATUS_REVIEW` nas execuções que falharam a partir das 09h16. A planilha tinha duas linhas com a situação exata **Etiqueta impressa** e inclusão **Sim**, combinação ausente do validador. O adaptador corrigido aceitou as 54 linhas reais com 54 identidades e preservou a classificação de cancelamento, devolução e reembolso.

## Fluxo ativo

No painel privado, um administrador com sessão durável pode clicar em **Atualizar** para chamar `/api/vendas/sincronizacao`. O Worker autentica a sessão e a origem da requisição. Um POST autenticado entre o Worker e o Apps Script leva a ação, um UUID, o instante e uma assinatura de uso restrito. A URL e o segredo ficam na configuração do Worker. O Apps Script valida a assinatura antes de ler a planilha e utiliza a conta técnica existente do Supabase.

O pedido manual utiliza as mesmas funções de leitura, validação e carga de Pedidos e Estoque. O acionador existente mantém também Despacho e Frota no fluxo agendado. A sincronização manual usa o mesmo bloqueio do script, um intervalo global de 60 segundos e comprovantes persistidos dos UUIDs recentes. Uma resposta perdida pode ser conferida pelo mesmo UUID. Os lotes ainda usam os IDs estáveis e os controles de reprodução existentes do Supabase.

A página bloqueia cliques repetidos, informa quando aguarda o importador e acompanha o estado por até dois minutos. Quando o Apps Script confirma as duas abas, o painel faz uma consulta sem cache e compara os horários das duas capturas. Só então substitui os dados exibidos. Período, busca e filtros ficam selecionados. Em falha, os últimos dados válidos permanecem visíveis. A consulta e a sincronização aparecem com horários separados. Abertura da página, atualização automática, usuários de leitura e TV continuam consultando sem disparar a importação manual.

## Ativação e rollback

1. Após aprovação, faça uma cópia privada do código e confirme acionadores, propriedades e manifesto do projeto ativo. Gere `.tmp/sheet-sync/Code.gs` com `node scripts/build_sheet_sync.mjs`. A atualização do código salvo passa a valer para o próximo acionador existente.
2. Configure um valor aleatório novo de 32 bytes em formato hexadecimal para `SALES_SYNC_SHARED_SECRET` nas propriedades privadas do Apps Script e nos segredos do Worker. Use o gerenciador de senhas ou o preenchimento privado dos painéis. A credencial técnica do Supabase permanece no Apps Script.
3. No projeto original, crie ou atualize a publicação versionada do app da Web, executada pela conta responsável pelo importador. A opção de acesso por servidor sem login do Google deve estar disponível para o Worker. A ação de importação exige a assinatura no corpo, e a publicação não oferece leitura por GET. Se o Google pedir consentimento dos escopos já existentes, conclua o consentimento no perfil proprietário. O Worker só segue o redirecionamento HTTPS do Content Service para `script.googleusercontent.com/macros/echo`, por GET e sem reenviar o corpo ou a assinatura. [Apps da Web](https://developers.google.com/apps-script/guides/web) · [Redirecionamento do Content Service](https://developers.google.com/apps-script/guides/content#redirects)
4. Cadastre a URL HTTPS versionada `/exec` como `SALES_SYNC_WEB_APP_URL`. Teste o clique autorizado e os horários retornados. A ativação não exige migração das tabelas de vendas e estoque. Preserve as variáveis, os bindings, os segredos e os assets da versão ativa na publicação do Worker.
5. Para reverter, retome a versão anterior do Worker e suspenda a publicação versionada do app da Web. Caso precise restaurar o código anterior no Apps Script, preserve a correção pontual de **Etiqueta impressa** para que o agendamento aceite a planilha atual. Preserve os dados já conciliados e as propriedades de reprodução do importador.

## Validação local

O teste no bundle do Worker partiu de uma planilha fictícia com uma venda e um saldo mais recentes que a base consultada pelo painel. Um clique levou o bruto de R$ 100,10 a R$ 150,10 e o saldo de 1 a 4. O painel manteve o período e os filtros. Uma falha posterior manteve os dados carregados, e o modo TV fez somente consultas. Os testes do Worker e do Apps Script exercitaram assinatura, sessão, autorização, repetição, agendamento concorrente, perda de resposta e falha parcial.

Passaram 258 testes automatizados de aplicação, banco e importadores. As regressões de navegador cobriram login, vendas, TV, expedição, frota e o cadastro do scanner com o acervo local completo de 1.073 códigos. Um teste legado do scanner ainda espera a palavra “galeria” na negativa de câmera. O texto que já existe na revisão de base oferece **Tirar foto / Enviar foto**. A simulação de publicação manteve `--keep-vars` e `keep_assets: true`, sem enviar uma versão à Cloudflare.

## Produção em 29/12/2026

O código corrigido foi salvo no projeto original do Apps Script e o endpoint assinado foi publicado. Uma consulta de estado com assinatura válida respondeu `unknown` para um UUID novo. Uma assinatura inválida foi rejeitada. A versão `ee289a4e-cf6f-4a0c-960f-052a9090b5bc` recebeu 100% do tráfego do Worker. A comparação das duas versões confirmou os 21 bindings anteriores, os assets e a configuração do runtime. A versão candidata acrescentou três segredos, incluindo o do provedor de visitas.

O importador agendado já havia conciliado a planilha quando o painel foi aberto para o teste, às 13h30. O primeiro clique confirmou a sincronização às 13h30min47s e a consulta às 13h30min48s. A repetição aguardou o intervalo mínimo antes de concluir às 13h31min53s. O painel preservou o período. O Supabase confirmou 54 linhas únicas de vendas e 463 linhas únicas de estoque. A captura das vendas às 13h16min54s no Supabase coincidiu com o horário de origem retornado por `/api/vendas`. Os horários de consulta e conclusão manual são registrados separadamente da captura da fonte.

A revisão após a publicação passou pelos 244 testes de `interno/src/*.test.mjs`, `scripts/test_sheet_sync.mjs` e `scripts/test_fleet_sync.mjs`. Os dois endpoints novos retornaram HTTP 401 com `Cache-Control: private, no-store` ao serem chamados sem sessão. O painel encaminhou a sessão ausente ao login.

A versão de rollback do Worker é `e24a8194-7001-46e3-8a04-09d6840f15ed`. O código anterior do Apps Script está em `.tmp/sales-visits-release/Code.gs.before-sales-sync.txt`, em arquivo local privado. A ativação do painel foi concluída no perfil proprietário.
