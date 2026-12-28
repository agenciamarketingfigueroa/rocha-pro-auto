# Painel de vendas e estoque · Mercado Livre

Para a nova fonte da planilha privada, veja [Supabase privado](supabase.md). Essa opção reaproveita as telas e o Worker, com login individual e estoque/reposição ocultos. A documentação abaixo continua descrevendo a conexão Mercado Livre existente; não significa que ela já tenha sido autorizada ou substituída.

Decisões confirmadas em 02/12/2026: identidade RochaPro (vermelho #E10606, preto #080808, cinza #D9D9D9 e branco), índices positivos verdes e negativos vermelhos; estoque exclusivamente do Mercado Livre; somente kits e produtos da linha RochaPro, excluindo o legado de estética automotiva. A Central após o login reúne Painel de vendas, Consulta de kits e Pedido de compra.

## Estado desta entrega

A interface, os cálculos e o adaptador de leitura estão implementados. A conta vendedora ainda não foi autorizada. Sem credencial no servidor, o painel mostra Conexão pendente e valores indisponíveis, nunca vendas ou saldo iguais a zero por falta de dados. Ver demonstração é uma opção explícita e usa somente dados fictícios.

O adaptador consulta somente a API oficial. Nenhuma credencial é solicitada na interface. A conta é identificada por `/users/me`, precisa ser brasileira (`MLB`) e a propriedade dos pedidos e anúncios é conferida antes de publicar o resultado. Dados de compradores não são retornados. Nenhuma operação altera anúncio, estoque ou pedido.

O fluxo OAuth, o armazenamento persistente cifrado e a renovação automática estão implementados e foram testados com respostas simuladas e no runtime local da Cloudflare. **A conta real ainda não está autorizada:** o usuário informou não ter aplicação cadastrada. A criação e a autorização da aplicação dependem da conta no Mercado Livre. Nenhuma credencial fictícia deve ser cadastrada em produção.

## Como conectar a conta real

1. Acesse [Crie uma aplicação no Mercado Livre](https://developers.mercadolivre.com.br/crie-uma-aplicacao-no-mercado-livre). Solicite a liberação para criar a aplicação se o portal exigir. A documentação informa análise de até 10 dias.
2. Cadastre **RochaPro · Painel interno**, habilite PKCE (S256) e escolha acesso de leitura com renovação do acesso (`offline_access`). O retorno deve ser exatamente `https://interno.rochaproauto.com.br/mercado-livre/callback`.
3. Cadastre `MELI_CLIENT_ID` e `MELI_CLIENT_SECRET` nos segredos do Worker `rochapro-interno`, pelo painel da Cloudflare ou por `wrangler secret put NOME --config interno/wrangler.jsonc`, fornecendo o valor somente na entrada interativa. Não colocar o segredo em argumentos, arquivos publicados, Git, HTML, logs ou chat. As credenciais não são solicitadas no painel interno.
4. Entre como administrador em [Conexão Mercado Livre](https://interno.rochaproauto.com.br/mercado-livre), clique em **Conectar Mercado Livre** e faça login/consentimento no próprio Mercado Livre.
5. Após o retorno, valide o nome da conta, os vínculos com os produtos RochaPro, os totais e o saldo por anúncio/variação. Receita recebida continua indisponível até a conciliação financeira.

O Durable Object `MercadoLivreConnection` usa a migração SQLite `meli-connection-v1`. Os tokens são cifrados com AES-GCM, com chave derivada de `SESSION_SECRET`; a troca dessa chave exige reconectar a conta. O estado OAuth e o verificador PKCE são descartados após uso e expiram em dez minutos. O estado também precisa coincidir com um cookie HttpOnly/Secure/SameSite=Lax do navegador. A página intermediária no retorno retoma a sessão interna SameSite=Strict sem expor tokens.

Renovações são serializadas no servidor para não usar simultaneamente um refresh token rotativo. Um alarme persistente renova o acesso antes do vencimento mesmo com o painel fechado; falhas temporárias são tentadas novamente. Revogação pede nova autorização. O nome da conta e o estado de conexão podem ser mostrados, mas os tokens nunca são retornados ao navegador. O segredo legado `MELI_ACCESS_TOKEN` permanece como fallback de desenvolvimento, sem renovação própria.

## Modo TV

Abra [Modo TV](https://interno.rochaproauto.com.br/painel-vendas/tv) depois do login. A apresentação tem panorama, evolução diária, os doze produtos mais vendidos, todas as prioridades de reposição e situação do estoque. As listas ganham páginas adicionais para manter a leitura em telas menores. O intervalo padrão é de 20 segundos, ajustável para 10/20/30/60; é possível pausar, escolher uma tela ou usar as teclas esquerda/direita. A opção Tela cheia depende do suporte do navegador e de um clique do usuário.

Os dados são atualizados a cada minuto enquanto o painel estiver visível, independentemente da rotação. A interface informa conexão pendente, demonstração ou falha de atualização; uma falha conserva o último snapshot com o horário da consulta. A exibição usa o fuso de Brasília. A sessão interna mantém as oito horas já existentes; sessão expirada retorna ao login. O recorte RochaPro vale para todas as telas. Exemplos fictícios precisam ser ativados explicitamente e não são restaurados automaticamente ao recarregar.

## Recorte obrigatório da linha RochaPro

O filtro é aplicado no servidor, antes de enviar vendas ou estoque ao navegador. Ele vale para cards, gráficos, comparação, ranking, alertas e CSV. Não há opção para incluir toda a conta por engano.

Identidades aceitas: IDs dos anúncios já fornecidos em `content/marketplace.mjs`; SKU explícito KIT correspondente a um código do catálogo; marca exata RochaPro / Rocha Pro / RochaPro Auto Peças / Borrachas Rocha; ou título completo correspondente ao catálogo após normalização de acentos, espaços e pontuação. A palavra kit isolada, o nome do vendedor, um número sem prefixo KIT e correspondências parciais de título não confirmam o vínculo. Um item histórico também pode ser vinculado à identidade exata de anúncio/variação do estoque atual confirmado.

`scripts/build_sales_catalog.mjs` gera `interno/src/sales-catalog.mjs` a partir dos códigos e títulos públicos de `data/catalogo-publico.js`. Para a análise de frota, o índice inclui também as linhas de aplicação que identificam famílias adicionais no catálogo. O preparo da área interna regenera esse índice. Os sete vínculos de anúncios existentes também são reutilizados.

Produtos de outras linhas ou sem identificação confirmada ficam fora dos totais, com contagem de itens desconsiderados na tela. Na primeira autorização da conta, conferir esses vínculos para evitar deixar um produto legítimo de fora. Se houver dados na conta mas nenhum item identificável da linha, o painel solicita a conferência e não inventa um resultado igual a zero.

Em pedidos mistos, somente as linhas identificadas da RochaPro entram: bruto = soma de quantidade × preço unitário dessas linhas; unidades e ranking usam as mesmas linhas. O pedido é contado uma vez se contiver produto RochaPro; ticket usa apenas o valor RochaPro por pedido. O total completo do pedido não é atribuído à RochaPro e descontos globais não são rateados por suposição. Nenhum anúncio é apagado ou alterado no Mercado Livre.

## Indicadores

- Períodos: hoje, 7, 14 ou 30 dias, no fuso America/Sao_Paulo. A comparação usa a janela anterior de mesma duração. Hoje é um período em andamento comparado com o dia anterior completo, explicitado na tela; não representa comparação pelo mesmo horário.
- Vendas brutas: soma de quantidade × `unit_price` das linhas RochaPro dos pedidos BRL com status `paid`, por data de criação. Pedidos cancelados e não pagos não entram. É o bruto de produtos dos pedidos atualmente pagos; não é receita líquida, lucro ou um demonstrativo contábil de devoluções. Não atribuir o `total_amount` de pedidos mistos à linha RochaPro.
- Pedidos: quantidade de pedidos pagos com produto RochaPro, não quantidade de carrinhos/packs ou compradores. Unidades: soma das quantidades apenas dos produtos RochaPro desses pedidos. Ticket: bruto RochaPro por pedido pago com item da linha; sem pedidos, indisponível.
- Receita recebida: permanece indisponível até integrar e validar a conciliação financeira. Um pedido pago não comprova liberação do dinheiro. Taxas, frete, estornos, valores a liberar e disponibilidade efetiva devem ser conciliados com os recursos/relatórios financeiros autorizados da conta.
- Ranking: unidades vendidas por anúncio e variação. SKU igual não comprova estoque compartilhado; não somar saldos de anúncios diferentes com o mesmo SKU.
- Estoque: saldo atual autenticado da conta, inclusive anúncios pausados; anúncios encerrados e excluídos ficam fora da lista. Saldo ausente é indisponível, não zero. Não representa inventário físico de um ERP.
- Reposição: zerado quando o saldo é 0; baixo quando o saldo é até o mínimo escolhido (padrão 3) ou a cobertura é até 7 dias. Cobertura = saldo / média diária de unidades pagas nos últimos 30 dias. Sem giro, a cobertura não é calculada. São prioridades para revisão, sem compra automática ou promessa de previsão.
- O filtro de período altera as vendas e o ranking. O estoque continua sendo o saldo atual, com giro dos últimos 30 dias.

## Atualização e limites

O primeiro adaptador consulta 60 dias de pedidos (30 dias e a comparação), percorre todas as páginas e usa scan para os anúncios, seguido do endpoint atual `/items/bulk`. Uma página ou anúncio com falha invalida a atualização inteira; não exibir total parcial como completo. Há limites explícitos de 10 mil pedidos e de 100 páginas de anúncios por consulta. Volumes maiores exigem sincronização persistente em lotes.

Enquanto aberto e visível, o painel consulta a cada minuto. O Worker mantém um snapshot privado por até um minuto por instância e reutiliza consultas simultâneas. Não há atualização persistente com o painel fechado. O horário da consulta é exibido; diante de falha no navegador, o último snapshot visível é preservado com aviso. Sessão expirada volta ao login.

A evolução da sincronização de dados com o painel fechado deve incluir banco privado de snapshots, carga histórica em lotes, notificações de pedidos e estoque, processamento idempotente e conferência periódica. A renovação automática da autorização já está implementada; ela não substitui a sincronização persistente das vendas. A sincronização deve distinguir alterações de pedidos, cancelamentos e devoluções sem duplicar vendas. O histórico financeiro precisa de conciliação própria. Não marcar essas etapas como concluídas até validar a conta real.

## Referências oficiais verificadas

- [Autenticação e autorização](https://developers.mercadolivre.com.br/autenticacao-e-autorizacao).
- [Pedidos e vendas](https://developers.mercadolivre.com.br/pt_br/gerenciamento-de-vendas).
- [Busca de itens e migração para items/bulk](https://developers.mercadolivre.com.br/pt_br/escolha-tipo-de-servico/itens-e-buscas).
- [Notificações](https://developers.mercadolivre.com.br/produto-receba-notificacoes).
- [Relatório financeiro: campos, líquido e dinheiro liberado](https://www.mercadopago.com.br/developers/pt/docs/reports/account-money/report-fields).
- [MCP oficial do Mercado Livre](https://developers.mercadolivre.com.br/pt_br/produto-consulta-de-usuarios/server-mcp): as ferramentas documentadas consultam documentação; conectá-lo não libera automaticamente as vendas privadas da conta.
- [MCP no Codex, documentação oficial OpenAI](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).
