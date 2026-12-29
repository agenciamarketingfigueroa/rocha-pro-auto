# Prospecção de Clientes

A Central de ferramentas dá acesso ao CRM em `/prospeccao`. Kanban e lista compartilham os mesmos leads. A ficha reúne os dados da empresa, o responsável interno e o contato comercial da empresa, as interações, o motivo de perda e o próximo retorno. Os atalhos abrem os canais de contato para a equipe iniciar a conversa.

A agenda mostra compromissos do responsável que está conectado, agrupados em vencidos, hoje e próximos sete dias, no fuso `America/Sao_Paulo`. As datas da ficha usam esse fuso e o Supabase armazena os instantes com fuso. A taxa de conversão divide a quantidade de leads convertidos pelo total da base. O indicador de contatados inclui o histórico de contato, mesmo após a mudança de etapa. A exportação CSV usa os filtros e a ordenação em vigor.

## Publicação de 29/12/2026

A migração 013 foi aplicada no Supabase de produção e o Worker `e24a8194-7001-46e3-8a04-09d6840f15ed` recebeu 100% do tráfego. A comparação com a versão anterior confirmou os 21 bindings, as variáveis e a configuração dos assets. Em produção, foram conferidos o login, o bloqueio das rotas privadas, a consulta de kits, o controle de impressão, o pedido, as vendas, a expedição e a abertura do scanner.

A carga inseriu 132 empresas únicas, distribuídas em 47 P1, 41 P2 e 44 P3. A auditoria do Supabase confirmou 132 eventos de importação, RLS ativo e correspondência dos 13 campos com o CSV preparado. A segunda prévia encontrou 132 registros existentes e zero elegíveis para inclusão.

A primeira versão foi revertida após um erro na execução do JavaScript gerado pelo Wrangler. A versão ativa serve os módulos do CRM por rotas privadas do próprio Worker. O teste de navegador passou a carregar a página e os módulos a partir do pacote gerado pelo Wrangler. A versão de rollback registrada é `24655974-fe6e-4641-83c7-5f607ff99da0`.

## Acesso e persistência

O CRM usa o login individual por e-mail, a sessão durável e a capacidade de leitura existente do Worker. Pessoas com papéis `admin` e `staff` e autorização ativa podem ler e editar a base compartilhada. A importação exige também o papel `admin` no Worker e a autorização administrativa específica no Supabase.

A migração [013_prospecting.sql](supabase/migrations/013_prospecting.sql) cria tabelas privadas com RLS e uma RPC protegida. Cada lead recebe UUID permanente. As operações que alteram a ficha registram autor, horário e campos alterados na mesma transação. A versão da ficha evita que um aparelho substitua alterações salvas em outro. O navegador consulta a base ao abrir a ferramenta e oferece atualização sob demanda.

## Base inicial e reimportação

A aba **Prospecção** tinha 132 empresas na conferência de 28/12/2026, com 47 P1, 41 P2 e 44 P3. A cópia privada foi convertida para `private/prospeccao.csv`. A conferência verificou os 13 campos, incluindo 132 links de mapa, 35 links de fonte adicional e 21 links de rede social. Os rótulos das três prioridades correspondem aos códigos P1, P2 e P3. As 132 caixas de **Contatado** estavam desmarcadas. [Planilha de origem](https://docs.google.com/spreadsheets/d/1v40LLymp110CZApj5XSrv0Sq67vOSHE6BaxRtvJydnk/edit#gid=0)

Para preparar uma nova versão com os links das células, baixe uma cópia da planilha em Excel (`.xlsx`) pelo Google Sheets autenticado. Converta localmente com Python 3.10 ou superior. Use um caminho de saída novo em `private/`.

```sh
python3 scripts/export_prospecting_xlsx.py 'private/copia-prospeccao.xlsx' 'private/prospeccao-atualizada.csv'
```

No CRM, **Importar CSV** aceita arquivos UTF-8 com as 13 colunas da aba, separadas por vírgulas ou ponto e vírgula, até 500 KB e 1.000 registros. Use **Conferir arquivo** antes de **Confirmar importação**. Compare o total, as prioridades, os novos registros, os existentes e as duplicatas do arquivo. A primeira carga deve exibir 132 elegíveis em uma base vazia. O CSV e a cópia Excel contêm dados comerciais e ficam na pasta ignorada `private/`.

A importação insere somente empresas que ainda não existem. A identidade usa empresa e município normalizados e mantém os nomes anteriores de um lead como aliases. Caso um arquivo traga mais de uma linha para a mesma identidade, a primeira linha é a elegível. A segunda carga da mesma planilha resultou em 132 existentes e zero inserções no banco local em memória. Uma nota comercial registrada entre as cargas e seu histórico foram preservados.

## Implantação mediante aprovação

1. Confira a versão do Worker com `wrangler deployments list` e `wrangler versions view` para o serviço `rochapro-interno`. A versão observada nesta entrega foi `24655974-fe6e-4641-83c7-5f607ff99da0`, a 100%. O ambiente usa `AUTH_PROVIDER=supabase`, `AUTH_SESSION_STORE=durable`, `SALES_SOURCE=supabase`, `SCANNER_AI_ENABLED=true` e `SCANNER_AI_TERRA_ENABLED=false`. Registre todas as variáveis e os nomes e tipos dos bindings atuais, incluindo `PRIVATE_ASSETS`, os quatro Durable Objects, o limitador e os segredos de autenticação, vendas e scanner. Reconfira a versão imediatamente antes de publicar.
2. No Supabase já usado pela área interna, aplique a migração `013_prospecting.sql` após confirmar a função de autorização da migração `003_authenticated_snapshots.sql`. Verifique que os UUIDs com acesso ao CRM constam na autorização de leitura existente. Cadastre em `rocha_private.prospecting_importers` somente o UUID de cada administrador autorizado a importar. Compare o UUID à lista privada de papéis do Worker. Use o editor SQL administrativo e mantenha os UUIDs e segredos fora do Git.

   ```sql
   insert into rocha_private.prospecting_importers (user_id)
   values ('<UUID do administrador autorizado>'::uuid)
   on conflict do nothing;
   ```

3. Prepare uma versão somente de código a partir da configuração ativa. O build inclui a interface e a API do CRM no próprio Worker. Para a simulação local, `.tmp/prospecting-release/wrangler.json` manteve os bindings e as migrações de Durable Objects, apontou `main` a `../worker.mjs`, omitiu `vars` e `assets.directory`, declarou `PRIVATE_ASSETS` em `unsafe.bindings` com o tipo `assets` e usou `unsafe.metadata.keep_assets=true`. Execute `wrangler versions upload --dry-run --keep-vars --config .tmp/prospecting-release/wrangler.json`. A simulação de 28/12/2026 gerou o bundle sem enviá-lo. Antes de direcionar tráfego para a nova versão, confirme a correspondência dos bindings, das variáveis e dos segredos com a versão ativa. Preserve o pacote de assets remoto.
4. Confira o login e o bloqueio da API sem sessão. Abra a Prospecção como administrador, valide a prévia e importe o CSV privado. Reabra em duas sessões autorizadas e confira a ficha e o histórico após uma alteração. Confira a Central, uma consulta de kit, uma rota de pedidos ou expedição, vendas e scanner com as referências existentes.

## Testes e rollback

```sh
node --test interno/src/*.test.mjs interno/supabase/*.test.mjs
node scripts/test_prospecting_browser.mjs
PLAYWRIGHT_BROWSERS_PATH="$PWD/.tmp/scanner-browsers" node scripts/test_prospecting_browser.mjs --webkit
```

Passaram 246 testes de código e banco, além dos testes no Chrome e no WebKit sobre o pacote publicado, com perfis simulados de iPhone e iPad. As suítes cobrem autorização, sessão, validação de CSV, gravação e histórico em duas sessões duráveis, concorrência e importação idempotente. Os testes SQL usam o PGlite local em `.tmp/sales-test-tools`. O teste de interface usa Playwright e a prévia WebKit usa um certificado local gerado pelo OpenSSL para testar o cookie seguro. O teste do navegador gera um pacote por padrão e também aceita `ROCHA_BUNDLED_WORKER` com o caminho para o bundle que se deseja conferir.

Para reverter a interface ou a API, redirecione 100% do tráfego à versão do Worker registrada imediatamente antes da publicação e verifique o login e as ferramentas existentes. A versão anterior não tem rotas do CRM. Preserve as tabelas e o histórico para investigar e retomar a implantação. Se for necessário suspender a importação independentemente da versão, revogue a autorização do importador na tabela `rocha_private.prospecting_importers`.

## Arquivos

- `src/worker.mjs` e `src/internal-ui.mjs` integram a rota, a sessão e a navegação.
- `src/prospecting-page.mjs`, `src/prospecting-styles.mjs`, `src/prospecting-client.mjs` e `src/prospecting-view.mjs` implementam a interface e a exportação filtrada.
- `src/prospecting-api.mjs` e `src/prospecting-domain.mjs` validam as operações e a importação.
- `../scripts/build_scanner_worker.mjs` incorpora os módulos de navegador do CRM ao pacote do Worker.
- `supabase/migrations/013_prospecting.sql` cria as tabelas privadas, o histórico e a RPC.
- `src/prospecting-api.test.mjs`, `src/supabase-session.test.mjs`, `supabase/prospecting.test.mjs` e `../scripts/test_prospecting_browser.mjs` cobrem as rotas, o banco e a interface.
- `../scripts/export_prospecting_xlsx.py` prepara o CSV privado. `README.md` aponta para este guia.
