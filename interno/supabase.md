# Fonte privada de vendas · preparação local

**Tipografia compacta da TV em 17/12/2026:** publicada a versão `e293d42e-4e86-4d65-9004-7184d3d98844` com fontes menores em títulos, indicadores e listas, conforme preferência do usuário por detalhes legíveis de perto. O ranking dos estados usa duas colunas e paginação independente dos produtos: até 27 UFs em uma lâmina em 1080p, ou até duas lâminas em 720p. Verificados ausência de cortes e todos os estados uma única vez no teste do bundle Wrangler; a lista real foi conferida em uma única lâmina no domínio interno. Configuração e segredos foram preservados com `--keep-vars`.

**Modo TV publicado em 17/12/2026:** versão `9a962b70-65ef-41a9-b212-a3b075963347`, com `--keep-vars`, preservando configuração e segredos. A rotação privada inclui mapa do Brasil, ranking paginado de todos os estados identificados e tela de anúncios. O mapa usa a mesma contagem de pedidos pagos do painel comum, exclui devoluções e informa destinos desconhecidos. A tela Anúncios permanece visível com valores indisponíveis enquanto não houver fonte validada de visitas, conversão e situação dos anúncios. A planilha atual não fornece esses seis indicadores e sua coleta/importação ainda precisa ser integrada; publicar a tela não cria métricas reais. Os testes de navegador passaram sobre o bundle Wrangler, em 1920×1080 e 1280×720, e o mapa com dados reais e a tela Anúncios foram conferidos no domínio interno autenticado.

**Carga e mapa verificados em 17/12/2026:** a atualização revisada da planilha foi importada pela rota administrativa existente e conferida no banco e no painel autenticado, inclusive mapa por UF em 7 e 30 dias. O banco já tinha a migração `005_sales_destination_state.sql`; a migração `006_sales_reversal_balance.sql` foi aplicada para preservar o bruto original e o saldo real pós-reembolso nos estados cancelado, devolvido e estornado, conforme significado confirmado pelo usuário. Esses estados continuam excluídos dos indicadores de vendas. A validação aritmética permanece para vendas pagas e pendentes. O pedido com situação nova, cujo pagamento não foi confirmado, ficou fora desta carga por orientação do usuário. A autorização do lote foi consumida; leitura anônima e importação direta por `authenticated` continuam negadas. O painel foi verificado com os novos destinos sem nova publicação do Worker. A atualização automática da planilha continua não implementada. Os registros abaixo também contêm etapas anteriores de implantação.

**Estado verificado em 17/12/2026:** o login individual já estava ativo no domínio interno, com `AUTH_PROVIDER=supabase`, `AUTH_SESSION_STORE=durable` e a API key cadastrada no Worker. No Supabase, o modelo de recuperação já usava `/recuperar-senha#token_hash={{ .TokenHash }}` e o SMTP personalizado estava ativado. Com autorização do usuário, o Site URL foi corrigido de `localhost` para a origem HTTPS da área interna e o retorno exato de recuperação foi incluído na lista permitida. A entrega de e-mail e a troca de senha de uma conta real não foram testadas nesta alteração. Os parágrafos seguintes registram as etapas anteriores de implantação.

Integração preparada no Worker existente. Após autorização do usuário, o projeto dedicado `rocha-pro-auto` foi criado no plano gratuito, região São Paulo, e a migração `001_private_sales.sql` foi aplicada pelo SQL Editor em 15/12/2026. As seis verificações de [verify_private_sales.sql](supabase/verify_private_sales.sql) retornaram `true`: tabelas com RLS, bloqueio de acesso direto, funções separadas por papel, execução pública bloqueada e nenhuma venda importada. Uma conta foi cadastrada no Auth; a autorização dos usuários e as credenciais de runtime do Worker ainda não foram configuradas. Não houve carga real, push ou publicação do Worker. O projeto DoSim foi preservado.

Uma alternativa à emissão manual de JWTs foi preparada localmente: `AUTH_SESSION_STORE=durable` mantém os tokens do usuário cifrados no servidor e renova a sessão; a RPC autenticada exige UUID autorizado e uma capacidade exclusiva do Worker. A migração `003_authenticated_snapshots.sql` e a ponte `one-time-sales-import.sql` foram aplicadas ao projeto dedicado. Após verificação das listas vazias e execução anônima negada, o usuário autorizou o cadastramento exclusivo da sua conta na lista de leitura; a lista de importação permanece vazia. No Worker existente foram cadastrados separadamente `SUPABASE_URL`, `SUPABASE_WORKER_KEY`, `SUPABASE_IMPORT_KEY` e `AUTH_USERS_JSON`, sem alterar os segredos anteriores. `SUPABASE_API_KEY` ainda falta; o modo novo ainda não foi publicado ou ativado. A migração opcional `004_authenticated_stock_snapshot.sql` depende da 002 e não foi aplicada. Nenhuma linha real foi importada.

O site público, a consulta, o pedido de compra e a conexão Mercado Livre não são substituídos. Sem as opções abaixo, a instalação atual segue no caminho legado. Para esta nova fonte, habilitar **as duas** opções `SALES_SOURCE=supabase` e `AUTH_PROVIDER=supabase` ao publicar.

## Recuperação pelo botão “Não sei a senha”

**Correção de runtime em 17/12/2026:** após uma solicitação real falhar, a reprodução com workerd identificou `redirect: 'error'` como incompatível com Cloudflare Workers. As chamadas de recuperação, login, verificação de token, troca de senha, RPC e renovação de sessão agora usam `redirect: 'manual'` e recusam respostas não bem-sucedidas, sem seguir redirecionamentos ou encaminhar credenciais a outro destino. Publicado na versão `a780b4d3-a6c6-43b7-a918-3418f67719f1`, preservando as variáveis e segredos. Uma nova solicitação autorizada ao e-mail do usuário retornou 303 após o Supabase aceitar o pedido; a chegada na caixa de entrada e a troca de senha ainda dependem da pessoa. Os 33 testes passaram, incluindo `interno/src/supabase-runtime.test.mjs`, que usa o Miniflare instalado junto ao Wrangler em `.tmp/cloudflare-tools` para exercitar as chamadas no runtime da Cloudflare com dados fictícios e redirecionamentos recusados. Falhas de recuperação registram apenas categorias fixas e status HTTP, sem e-mail, URL, corpo, tokens ou detalhes de exceções.

Publicado no Worker `rochapro-interno` em 17/12/2026, versão `5742a5e6-ef4e-4d14-b58b-4c9f87ef4474`, preservando as variáveis e segredos existentes com `--keep-vars`. Verificações HTTP e navegação no site confirmaram o botão e as duas páginas; consulta e fotos continuam redirecionando para login sem sessão, e a API continua respondendo 401. Os 32 testes locais do login, sessão e recuperação passaram. Nenhum e-mail real foi enviado nos testes e nenhuma senha foi alterada.

O login individual oferece **Não sei a senha**, que abre `/nao-sei-a-senha` sem exigir sessão. A pessoa informa seu e-mail; o Worker solicita o link ao Supabase Auth e mostra a mesma confirmação para contas existentes ou desconhecidas. O envio tem proteção de origem, limite de tentativas e nenhuma credencial do Supabase no navegador. Falhas de serviço e limites de envio mostram uma orientação para tentar novamente, sem repassar erros internos.

Em novas instalações, configurar **Authentication → Emails → Reset password** com [recovery-email.template.html](supabase/recovery-email.template.html), mantendo Site URL em `https://interno.rochaproauto.com.br` e permitindo o retorno exato `https://interno.rochaproauto.com.br/recuperar-senha` nas URLs de redirecionamento. O modelo usa `{{ .TokenHash }}` no fragmento, como o convite; não usar `{{ .ConfirmationURL }}`. No projeto atual, o modelo existente já é compatível e foi preservado; Site URL e retorno foram salvos e confirmados no painel. Validar a entrega pelo SMTP do projeto antes de afirmar que uma conta real recebeu o link.

O link abre `/recuperar-senha`, onde a pessoa define e confirma uma senha com pelo menos 12 caracteres. Somente um token de recuperação válido e uma conta na lista autorizada permitem a alteração. Abrir o link não consome o token: a verificação ocorre ao enviar a nova senha. A página oferece **Solicitar novo link** para links inválidos, expirados ou já usados. Nenhuma sessão interna é criada automaticamente; após salvar, a pessoa volta ao login. Para testar localmente: `node --test interno/src/password-recovery.test.mjs interno/src/worker.test.mjs interno/src/supabase-session.test.mjs interno/src/supabase-sales.test.mjs`.

## Acesso e segredos

O navegador envia login e consultas apenas ao Worker da mesma origem. O Worker autentica e-mail/senha no Supabase Auth e aceita somente UUIDs previamente autorizados. Não há cadastro público. O fluxo de convite permite definir a primeira senha e o fluxo de recuperação acima permite substituí-la; o código de uso único passa pelo navegador, mas tokens de sessão Supabase nunca são enviados ao navegador. Mantêm-se a sessão HMAC de oito horas, cookie HttpOnly/Secure/SameSite=Strict, CSP `connect-src 'self'`, proteção de origem e limite de cinco tentativas por IP/minuto. Falhas de autenticação usam mensagem genérica.

Preparar contas individuais para **Felipe Figueroa**, **Nathalia Rocha** e **Rocha Pro**. Felipe foi cadastrado no Supabase; a confirmação do e-mail e o acesso ao painel ainda precisam ser verificados. Escolher quem terá papel `admin`; usar `staff` para quem apenas consulta. Nenhum e-mail ou senha real deve ser colocado neste repositório. Não atribuir papel usando nome, domínio de e-mail ou metadados editáveis pelo usuário.

### Convite para definir a primeira senha

O fluxo está preparado **localmente** e ainda não foi configurado no Supabase nem publicado. `/convite` só existe com `AUTH_PROVIDER=supabase`. O [modelo de convite](supabase/invite-email.template.html) usa `{{ .SiteURL }}` e `{{ .TokenHash }}`: configure Site URL com a origem HTTPS exata da área interna, sem barra final, e copie o modelo para Authentication → Emails → Invite user. Não usar o modelo padrão `ConfirmationURL` com este fluxo; ele pode colocar tokens de sessão no navegador. O hash fica no fragmento do link, removido do endereço pela página, e só é trocado no servidor após a pessoa preencher a senha. A página não confirma nada automaticamente, evitando consumo antecipado por verificadores de e-mail. Não adicionar analytics ou scripts de terceiros nessa página e desativar rastreamento de links no provedor de e-mail.

O Worker verifica a validade do convite, a confirmação do e-mail e o UUID em `AUTH_USERS_JSON` antes de alterar a senha pelo Supabase Auth. O hash é de uso único: após a verificação, uma falha na alteração da senha ou um UUID ausente da lista pode consumi-lo; nesse caso, gerar novo convite. A pessoa precisa aguardar a equipe configurar seu UUID na lista privada **antes de abrir e enviar o formulário**. Uma senha rejeitada pela política do Supabase também exige novo convite; alinhar essa política com o mínimo da página (12 caracteres). A página exige JavaScript e mantém o código apenas em memória; se for recarregada, é preciso abrir novamente o link original enquanto ainda válido.

Antes de convidar: configurar e validar SMTP transacional próprio. O [SMTP padrão do Supabase](https://supabase.com/docs/guides/auth/auth-smtp) entrega apenas para endereços da equipe da organização e é destinado a testes; não adicionar usuários à organização do Supabase apenas para contornar essa restrição, pois isso concede acesso administrativo ao projeto. O SMTP personalizado funciona no plano gratuito do Supabase, mas o provedor pode ter seus próprios custos e limites. Manter suas credenciais fora do Git, navegador do painel e logs. A tela Users → Add user → Send invitation envia diretamente um e-mail ao destinatário; não envia um link para copiar. Não enviar convite real sem instrução explícita.

Após a publicação autorizada e SMTP configurado, emitir convite ao endereço autorizado, obter seu UUID na lista Auth e acrescentá-lo ao segredo `AUTH_USERS_JSON` com papel aprovado, antes de informar que o convite está pronto para uso. Como o e-mail pode chegar antes da configuração do UUID, organizar a comunicação para evitar a abertura antecipada ou preparar procedimento administrativo de geração de link sem envio automático. Testar em homologação: sucesso, convite expirado e reutilizado, conta fora da lista, política de senha, entrega de e-mail e nenhuma credencial nos logs. Não permitir captura dos corpos HTTP de `/convite`, `/recuperar-senha`, `/nao-sei-a-senha` ou Auth, nem guardar o link em tickets, logs ou Git. O convite não cria sessão no painel: após definir a senha, a pessoa entra normalmente em `/login`.

Configuração privada no Worker, por entrada interativa `wrangler secret put NOME --config interno/wrangler.jsonc` ou painel da Cloudflare:

| Nome | Uso |
| --- | --- |
| `SESSION_SECRET` | Chave aleatória de pelo menos 32 caracteres para a sessão interna existente. |
| `SUPABASE_URL` | Origem HTTPS do projeto, sem caminhos, query ou credenciais. |
| `SUPABASE_API_KEY` | Chave **publishable** do gateway. Mesmo esta chave fica somente no servidor. |
| `SUPABASE_READER_TOKEN` | JWT de escopo `role=rocha_sales_reader`, com expiração, aceito pela Data API do projeto. |
| `AUTH_USERS_JSON` | Objeto privado `UUID: "staff"` ou `UUID: "admin"`, com os três UUIDs reais confirmados. |

As opções de ativação não são segredos. Defini-las explicitamente na configuração da publicação ou com `--var SALES_SOURCE:supabase --var AUTH_PROVIDER:supabase` no comando de publicação existente. O Worker verifica os segredos apropriados; não exige as senhas compartilhadas no modo Supabase. Uma opção de autenticação desconhecida falha fechada. As sessões legadas são recusadas no modo Supabase e vice-versa; a sessão fica vinculada à origem do projeto. As demais ferramentas continuam usando a mesma sessão da área interna.

Remover um UUID da lista corta o acesso na próxima requisição. Alterar seu papel tem efeito na próxima requisição. Rotacionar `SESSION_SECRET` invalida todas as sessões internas, mas exige reconectar o OAuth Mercado Livre existente, cuja cifra usa essa mesma chave. Bloquear/alterar senha apenas no Supabase **não invalida imediatamente** uma sessão interna já emitida: retirar também o UUID da lista; sem isso ela dura até oito horas. Não há refresh token Supabase armazenado no Worker.

O importador usa `SUPABASE_IMPORTER_TOKEN` com `role=rocha_sales_importer`, **somente na máquina de carga**, além de URL e API key. Nunca instalar este token no Worker. Não usar `service_role`, `sb_secret_...`, credencial `postgres` ou chave de assinatura JWT como credencial da aplicação. Emitir os dois JWTs por um processo administrativo seguro compatível com as chaves do projeto, fora do Git, com rotação antes de expirar; a chave de assinatura não vai para o Worker ou importador. Validar o mecanismo de JWT e a troca de papel na Data API do projeto antes da carga real. A migração não emite credenciais.

Não ativar captura de corpo de requisição/resposta nos logs de Auth, RPC, proxy ou Worker. O código não registra entradas, tokens, upstream errors ou linhas importadas. O CLI imprime somente contagens ou erro genérico. CSVs reais e configurações locais devem ficar em `private/` ou fora do checkout; as pastas ignoradas não são evidência de que um arquivo está seguro para publicação. Não colocá-los em assets. Nunca passar segredos como argumentos do shell ou comandos com valores literais no histórico.

## Banco e permissões

[001_private_sales.sql](supabase/migrations/001_private_sales.sql) já foi aplicada ao projeto dedicado autorizado. **Não reaplicá-la** nesse banco: é de aplicação única e transacional. Foi executada pelo SQL Editor, sem `supabase db push`; antes de adotar o CLI, alinhar o histórico/baseline de migrações para evitar nova execução. Não modifica tabelas existentes. Tabelas em `rocha_private`, fora dos schemas expostos, com RLS habilitado e sem políticas para `anon`/`authenticated`. Os dois papéis de aplicação não têm acesso direto às tabelas; apenas execução da sua RPC:

- `rocha_sales_reader`: `public.rocha_sales_snapshot(date,date)`, até 60 dias completos em um único snapshot, sem paginação parcial;
- `rocha_sales_importer`: `public.rocha_import_sales(jsonb)`, até 5.000 linhas por lote atômico. Sem leitura ou exclusão.

As funções têm `search_path` vazio, objetos qualificados e execução pública revogada, inclusive para `service_role`. São `security definer` sob o proprietário da migração: esse proprietário é uma credencial de administração, nunca de runtime. Verificar também grants herdados e exposição GraphQL na instância real. A migração não concede acesso a tabelas de outros sistemas. Não expor `rocha_private` na Data API. As duas funções ficam no schema de API `public` já exposto; confirmar essa configuração.

## Contrato da planilha

A fonte foi localizada pelo conector Google Drive em 15/12/2026: planilha nativa **Rocha Pro | Base privada de vendas**, na pasta **RochaPro**. A descoberta consultou somente metadados, sem baixar linhas, valores ou dados de compradores. IDs e URLs da fonte ficam na configuração local ignorada `private/sales-source.json`, fora do repositório público. A estrutura da planilha ainda precisa ser validada antes de importar.

Ainda falta mapear os cabeçalhos e significados da planilha privada. O importador aceita um **CSV UTF-8 canônico**, com vírgula ou ponto e vírgula como separador, campos entre aspas e BOM opcional. Ele não abre XLSX diretamente. Preparar uma exportação privada com somente estas colunas, sem comprador, telefone, endereço, CPF, e-mail ou observações. Colunas extras são recusadas. Incluir somente os kits RochaPro confirmados; o importador não adivinha marca a partir do título.

| Coluna | Regra |
| --- | --- |
| `sold_at_local` | Data/hora original da venda em Brasília, `AAAA-MM-DDTHH:mm:ss`; data sem hora vira meia-noite local. Nunca a data da devolução. Conversão no Postgres com `America/Sao_Paulo`. |
| `order_id` | Texto original, incluindo zeros iniciais e todos os dígitos. Nunca converter para número. |
| `line_id` | Identidade estável da linha **dentro do pedido**, independente da posição na planilha/lote. Não usar número da linha do CSV. |
| `sku`, `product` | SKU e produto confirmados da linha RochaPro. |
| `quantity` | Inteiro positivo de unidades da linha. |
| `status` | `paid`, `pending`, `cancelled`, `returned` ou `refunded`. Mapear situações da planilha explicitamente antes de importar. |
| `gross` | Bruto **total da linha**, sem frete. Não é preço unitário. |
| `fee` | Tarifa total atribuída à linha. |
| `seller_shipping` | Frete total do vendedor atribuído à linha. |
| `net` | Líquido da linha após tarifa e frete; não é lucro nem dinheiro liberado. |

Dinheiro: strings decimais com até duas casas, ponto ou vírgula decimal, **sem separadores de milhar ou R$**. Não há arredondamento de centavos. Vazio significa desconhecido (`null`), nunca zero. Zero deve ser informado explicitamente. Em vendas pagas ou pendentes, quando bruto, tarifa e frete são conhecidos, o líquido ausente pode ser calculado exatamente pela fórmula; um líquido informado que difira dela é recusado. Se algum componente for desconhecido, não estimar o líquido: ele permanece desconhecido salvo se tiver sido explicitamente informado pela fonte. Em linhas canceladas, devolvidas ou estornadas, o bruto continua sendo o original e `net` preserva o saldo final pós-reembolso confirmado na fonte; não derivar saldo ausente pela fórmula da venda original. Todos os campos permanecem armazenados; cancelamentos/devoluções ficam fora dos totais e rankings de vendas válidas. Um total com componente desconhecido é mostrado como indisponível, sem publicar uma soma parcial como completa.

Os valores são **por linha**, não por pedido. Se a planilha repetir o frete ou tarifa total do pedido em cada produto, não somar essas repetições. Validar a alocação com a fonte; não ratear por suposição. Devoluções parciais exigem definir unidades/valores e identidade estável da parte devolvida antes de mapear o status. Não marcar uma linha parcialmente devolvida como totalmente paga. O contrato atual representa o estado integral de cada linha; bloquear a carga real até resolver qualquer parcialidade. Pedidos mistos exigem extrair apenas as linhas RochaPro.

Não abrir/regravar IDs como número no Excel: uma exportação já arredondada não pode ser recuperada pelo importador. Notação científica, IDs numéricos em objetos JS, datas impossíveis, valores subcentavo, status não reconhecidos, colunas extras e identidades duplicadas no lote são recusados. Conferir amostras longas e com zeros iniciais contra a planilha original.

## Carga idempotente e conciliação

Chave: `(source, order_id, line_id)`. `source` deve ser fixo para esta planilha (padrão `spreadsheet`); trocar esse identificador criaria outra origem. O lote contém `observed_at`, a data UTC **da extração/snapshot de origem**, não a hora de cada tentativa de importação. Repetir com o mesmo CSV e essa mesma data não duplica. Não mudar a data só para forçar reimportação.

Um fingerprint SHA-256 é calculado no Postgres a partir do lote normalizado. Repetição integral é no-op. Linhas mais recentes atualizam as originais; cargas antigas não substituem devoluções recentes; conteúdo conflitante na mesma observação falha. O lote inteiro é validado na mesma transação e imports concorrentes são serializados. A ausência de uma linha num lote não cancela nem exclui vendas. Reexportar explicitamente os cancelamentos/devoluções, inclusive de pedidos antigos. A data original da venda permanece a referência dos filtros. Não excluir histórico pela janela de 60 dias: essa janela limita apenas a leitura do painel (30 dias mais comparação).

Exemplo **fictício**, apenas validação local:

```powershell
node scripts/import_sales.mjs interno/supabase/fixtures/sales.synthetic.csv --observed-at 2026-12-03T04:00:00Z
```

Por padrão é dry-run: nenhuma conexão e nenhuma escrita. `--apply` é a opção explícita de escrita, a usar futuramente com segredos já carregados no ambiente privado do processo. Não executá-la para dados reais nesta etapa. Limite de 5.000 linhas: preparar lotes com identidades disjuntas, mesmo instante de extração e manifestos privados; cada lote é atômico, **o conjunto de vários lotes não é**. Não publicar durante uma carga histórica incompleta. Importação incremental, exportação agendada e tratamento de remoções da planilha não foram automatizados.

O horário mostrado nas telas é o `observed_at` da última carga, convertido para Brasília; consultar o banco a cada minuto não altera a data da planilha. Uma falha conserva o último snapshot da tela com aviso. O snapshot não é persistido no navegador: ao recarregar sem fonte disponível, aparecem indisponíveis. O modo TV da fonte privada tem somente totais e rankings; não envia estoque nem calcula reposição. O painel mantém períodos hoje/7/14/30 dias, comparação de mesma duração, evolução e ranking por SKU. Ticket médio é a divisão do bruto por pedidos distintos, arredondada ao centavo somente para apresentação. Hoje compara com o dia anterior completo, não com o mesmo horário.

### Atualização da fonte: implementado e proposto

O que está implementado é o importador local de CSV, executado explicitamente, e a consulta do painel ao Worker a cada minuto enquanto visível. Não há sincronização agendada nem dependência do Dot/OpenAI para manter as vendas atualizadas. O acesso do conector Google Drive nesta conversa não fornece, por si só, credenciais Google ao Worker.

O estoque tem importador separado e snapshot atômico; o contrato de origem, as informações que o Dot deve preparar e os cuidados para a primeira carga estão em [orientações para o Dot](supabase/orientacoes-dot.md). A nova migração `002_stock_snapshot.sql` foi preparada e testada localmente, mas ainda **não aplicada** ao Supabase real. Até que exista uma captura confiável, a TV oculta as telas de estoque. A data de vendas e a data de estoque são independentes; falha na atualização preserva o último valor já carregado na TV e informa a falha.

No modo TV, as fotos são reaproveitadas do catálogo de kits já preparado para o Worker e servidas pela rota autenticada `/fotos/`. O vínculo usa somente o código exato do kit; SKU sem correspondência inequívoca ou com fotos em múltiplas pastas mostra marcador de foto indisponível. O catálogo inteiro e as composições da consulta não são enviados pela API de vendas: apenas os caminhos das fotos dos SKUs exibidos. Campeões têm foto maior; o estoque usa miniaturas pequenas e divide listas e composições longas em lâminas. A troca automática permanece configurável, sem exigir rolagem na TV. A foto é ilustrativa do kit, não indica estoque físico ou conferência de peças.

Para a fonte nativa Google Sheets encontrada, a proposta é um sincronizador em Google Apps Script com leitura da planilha específica e execução por gatilho de tempo. Esse processo seria separado do Worker de leitura e usaria somente a credencial de importação restrita, guardada na configuração privada do script, sem token no código da planilha, células ou navegador. Configuração e script acessíveis apenas a administradores autorizados. Não instalar gatilhos, conceder novas permissões Google, configurar segredos ou iniciar a carga real antes de validar o contrato dos dados. A frequência e os limites de execução serão definidos nessa etapa; nenhuma automação foi ativada nesta entrega. Referências: [gatilhos de tempo](https://developers.google.com/apps-script/guides/triggers/installable#time-driven_triggers) e [propriedades do script](https://developers.google.com/apps-script/guides/properties).

## Verificação local reproduzível

Requer Node 22 ou mais recente. Dependências adicionais ficam somente em `.tmp/` e não entram na aplicação:

```powershell
npm install --prefix .tmp/sales-test-tools --no-save @electric-sql/pglite@0.6.3 playwright
node --test interno/src/*.test.mjs interno/supabase/sales-db.test.mjs
npx --prefix .tmp/sales-test-tools playwright install chromium
node scripts/test_private_sales_browser.mjs
```

No Windows, também é possível apontar `ROCHA_CHROME_PATH` para o Chrome instalado. `ROCHA_PLAYWRIGHT_PATH` permite indicar outra instalação local de Playwright. Não há acesso ao Supabase nos testes. PostgreSQL em WASM (PGlite) executa a migração e as verificações de privilégios reais do SQL. O teste de navegador sobe uma prévia local isolada com Auth e vendas fictícios; screenshots ficam em `.tmp/sales-private-qa/`. Prévia manual: `node scripts/preview_sales_private.mjs`, porta 4186, usuário fictício `preview@example.test`, senha fictícia `preview-only`. Nenhuma variável de produção, catálogo privado ou arquivo `.env` é lido pela prévia.

## Antes de publicar

1. Projeto gratuito dedicado criado e confirmado saudável. Ainda revisar backup, recuperação e acesso administrativo.
2. Migração aplicada e privilégios auditados por SQL. Ainda verificar o schema exposto e repetir os testes de isolamento pela Data API real, depois de configurar os JWTs: anon, usuário comum, leitor e importador. Confirmar que nenhum papel acessa tabelas diretamente ou a função do outro papel.
3. Emitir/configurar as credenciais de escopo mínimo e a rotação/expiração fora do Git; criar/confirmar as três contas, definir papéis e preencher a lista por UUID. Desabilitar signup público. Validar login de cada conta e retirada de acesso.
4. Mapear cabeçalhos da planilha, origem fixa, IDs/linhas, Brasília, status, valores por linha e devoluções parciais. Fazer dry-run privado sem registrar conteúdos.
5. Conferir em carga de homologação os totais por dia e por SKU: pedidos distintos, unidades, bruto, tarifas, frete e líquido; comparar totais de controle com a planilha e documentar divergências/valores desconhecidos **fora do Git**. Repetir o lote, atualizar cancelamento/devolução e tentar lote antigo. Conferir todo o histórico de estados antes de liberar o painel.
6. Somente depois de autorização para publicar: preparar os assets pelo fluxo existente, habilitar as duas opções, fazer build/validação do Worker, publicar e testar HTTPS com as três contas, API sem login, TV, vencimento da sessão e falha de fonte. Conferir que `.dev.vars`, CSVs, tokens e logs privados ficaram fora dos assets e do diff. Este trabalho não fez push nem deploy.

Referências oficiais consultadas: [segurança da Data API](https://supabase.com/docs/guides/api/securing-your-api), [papéis Postgres](https://supabase.com/docs/guides/database/postgres/roles), [JWT](https://supabase.com/docs/guides/auth/jwts), [login com senha](https://supabase.com/docs/guides/auth/passwords). Os grants restritos deste projeto são intencionais; não copiar os grants amplos dos exemplos de schemas para `anon`/`authenticated`.
