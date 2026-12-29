# Área interna online

O login individual por e-mail e senha foi confirmado ativo no domínio interno em 17/12/2026. Veja o estado verificado e o fluxo **Não sei a senha** em [Supabase privado](supabase.md). O acesso por senhas compartilhadas descrito abaixo é o modo legado, disponível apenas quando o provedor Supabase não está ativado.

O formulário oferece **Mostrar senha / Ocultar senha** e **Manter conectado**, desmarcado por padrão. Sem marcar, o cookie dura a sessão do navegador e o acesso expira em até oito horas. Ao marcar, cookie e sessão no servidor duram até 30 dias neste dispositivo; a senha não é armazenada no navegador. A opção também funciona no login legado. Esta alteração ainda não foi publicada.

A área interna em https://interno.rochaproauto.com.br usa o Worker rochapro-interno. Após entrar, a raiz abre a Central de ferramentas. Composições e fotos são arquivos estáticos vinculados ao Worker. Todas as requisições passam pelo login no servidor, inclusive as fotos: assets.run_worker_first deve permanecer true. Não é necessário ativar R2.

Os papéis admin e staff podem consultar todas as fichas nesta versão. As senhas ficam nos segredos ADMIN_PASSWORD e STAFF_PASSWORD da Cloudflare. SESSION_SECRET é uma chave aleatória de pelo menos 32 caracteres. Nunca grave esses valores no HTML, no código ou no Git. As sessões duram até oito horas, ou até 30 dias com **Manter conectado**. A interface não exibe botão de saída. O login limita tentativas por IP a cinco por minuto.

O carrossel privado em `/painel-vendas/tv` inclui as lâminas **Potencial geral** e **Potencial detalhado** para consultar a frota por modelo, UF e município. Veja os [cálculos e a conferência com a Senatran](potencial-de-mercado.md).

## Preparar e publicar

Requer Node.js e Wrangler autenticado na conta Cloudflare do domínio. Execute na raiz:

1. Tenha private/expedicao.html e private/fotos/ neste computador. Gere-os com scripts/build_catalog.py e as planilhas originais quando for atualizar os dados.
2. Execute node scripts/prepare_interno.mjs. O comando usa o modelo atualizado e os dados já embutidos, copiando somente a consulta e fotos WebP para .tmp/interno-assets/. As planilhas não são necessárias para atualizar a interface.
3. Execute node --test interno/src/worker.test.mjs interno/src/purchase-core.test.mjs interno/src/purchase-ui.test.mjs interno/src/sales.test.mjs interno/src/sales-tv.test.mjs interno/src/meli-oauth.test.mjs.
4. Na primeira publicação, cadastre os três segredos no Worker pelo painel ou por wrangler secret bulk --config interno/wrangler.jsonc, fornecendo JSON por stdin. Não salve esse JSON em arquivos publicados.
5. Execute wrangler deploy --config interno/wrangler.jsonc. A configuração desativa workers.dev e URLs de prévia.
6. Confira que /, /consulta, /painel-vendas, /expedicao.html e /fotos/NOME.webp redirecionam para /login sem sessão e que as duas senhas permitem acessar a Central. /expedicao.html continua indisponível mesmo com sessão: a consulta é servida por /consulta. A API /api/vendas responde JSON com status 401 sem sessão.

As pastas private/ e .tmp/ são ignoradas pelo Git. Não as publique no GitHub Pages nem em hospedagem estática sem o Worker de autenticação. Para atualizar os kits ou fotos, prepare e publique uma nova versão.

O build do Wrangler gera o Worker com os módulos e estilos do scanner da mesma revisão. Para uma publicação somente de código, preserve o conjunto de assets ativo na Cloudflare. Um acervo local parcial pode omitir referências, fotos e dados usados pela Central.

## Logo e tela inicial do iPhone

O preparo copia as logos e ícones oficiais de assets/identidade-visual/01-marca para o pacote do Worker. Somente as rotas de marca explicitamente permitidas, /apple-touch-icon.png e /manifest.webmanifest ficam disponíveis antes do login. As fotos e composições continuam protegidas. As páginas de login e consulta incluem o ícone Apple de 180×180 e o manifesto com nome RochaPro e abertura independente do navegador. Não há cache offline dos dados internos.

## Ferramentas

Os estilos de `content/interface.mjs` são incorporados no HTML pelo Worker: cantos de 12 px no login, consulta e pedido, com campos e ações centralizados no celular. O modelo local carrega `assets/interface.css`; na versão autenticada essa referência é substituída pelo CSS inline, mantendo a política de conteúdo e a proteção dos arquivos.

- **Central de ferramentas**, na raiz / (também /central): seleção entre as ferramentas após o login. Todas têm navegação de volta à Central.
- **Prospecção**, em `/prospeccao`: CRM para acompanhar empresas, contatos e próximos retornos. [Uso, importação da base e implantação](prospeccao.md).
- **Planejar visitas**, em `/prospeccao/visitas`: sequência, navegação e histórico sobre os mesmos clientes. [Uso, custos e ativação](planejar-visitas.md).
- **Atualizar vendas e estoque**: [diagnóstico, sincronização manual e ativação](atualizar-vendas.md).
- **Painel da Expedição** em `/painel-expedicao`. O bloco **Pedir agora** conta os kits zerados. Eles abrem a lista e são seguidos pelos saldos em ordem crescente. A busca aceita o código completo ou parcial. Clique em uma faixa para filtrar ou em **Todos os kits** para voltar à lista completa. Saldos de 0 a 2 aparecem em vermelho, de 3 a 4 em amarelo e de 5 em diante em verde. Saldos ausentes ou divergentes aparecem ao fim da lista, com um traço cinza. O painel consulta, ao abrir, ao voltar à aba e a cada 15 minutos, a mesma captura da aba Estoque usada pelo painel de vendas. Em caso de falha, mantém a última captura e sinaliza seu horário.
- **Modo TV da Expedição** em `/painel-expedicao/tv`. A faixa dos zerados ocupa a largura da primeira lâmina e continua nas seguintes quando necessário. O restante da lista usa o espaço disponível em até três colunas. As lâminas avançam a cada 20 segundos, com opções de 10, 30 e 60 segundos, pausa e tela cheia. Durante a reprodução automática, uma captura com novos kits zerados traz a primeira lâmina de volta. Durante a pausa o estoque continua atualizando.
- **Painel de vendas**, em /painel-vendas: indicadores, comparação de períodos, gráfico diário, ranking por unidades, saldo por anúncio/variação, alertas e exportação do estoque filtrado. Veja [a conexão e os critérios](mercado-livre.md).
- **Modo TV**, em /painel-vendas/tv, acessível pelo botão do painel: apresentação escura na identidade RochaPro, com panorama, evolução, produtos, reposição e situação do estoque. Troca automática a cada 20 segundos, ajustável para 10/20/30/60; controles de pausa, avanço, retorno e tela cheia. Listas são divididas em mais telas conforme o tamanho do monitor. Intervalo, período e pausa são salvos neste navegador; a demonstração nunca é ativada automaticamente por uma preferência salva. Mantém o login atual de oito horas e a atualização dos dados a cada minuto enquanto visível.
- **Conexão Mercado Livre**, em /mercado-livre: mostra o estado da autorização. Somente administrador inicia a conexão, por POST da própria origem. O aplicativo ainda precisa ser criado e suas credenciais configuradas; a autorização ocorre no Mercado Livre, com retorno em /mercado-livre/callback. Tokens ficam cifrados no Durable Object SQLite `MELI_CONNECTION`, com renovação automática e alarmes persistentes. A criação real da aplicação e a autorização da conta não foram realizadas. Veja [o passo a passo](mercado-livre.md).
- **Scanner de peças**, em `/scanner-de-pecas`, com câmera, referências visuais, paquímetro, kits e pedidos confirmados. [Uso e manutenção do scanner](scanner.md).
- **Consulta**, em /consulta: ficha dos kits e busca das composições por fornecedor.
- **Pedido de compra**, em /pedido-de-compra: busca por kit ou código do fornecedor. Adicionar um kit multiplica as quantidades de suas peças e soma códigos repetidos, separando unidades PC, PAR e KIT. Cada linha pode ser editada ou excluída. Anotações ambíguas exigem preencher código, quantidade e unidade ou excluir a linha antes de adicionar.

O rascunho do pedido fica no navegador deste aparelho. Depois de enviar ao fornecedor pelo WhatsApp, a equipe pode confirmar o envio e gravar o pedido no histórico compartilhado. A lista abre o detalhe por data e fornecedor. O botão Fazer pedido pelo WhatsApp abre uma mensagem para Tigrinho, da Borrachas Rocha, no número +55 31 97160-6904. A mensagem contém saudação informal e apenas os códigos do fornecedor, quantidades e unidades; não inclui códigos ou nomes dos kits. O operador revisa e envia no WhatsApp. Nenhuma mensagem é enviada automaticamente e o rascunho não é apagado ao abrir o WhatsApp.

A seção **Resumo para o grupo de compras** gera uma segunda mensagem com data editável (inicialmente o dia de Brasília), quantidade e identificação dos kits, composição por kit, quantidades multiplicadas e resumo final por código e unidade. **Copiar resumo** permite colar o texto na conversa; **Compartilhar no grupo de compras** abre o WhatsApp para escolher o destinatário e revisar o envio. O formato da mensagem do Tigrinho permanece o mesmo.

O rascunho `rochapro-purchase-v2` guarda também a data e uma cópia das composições conferidas ao adicionar os kits, sem depender de futuras mudanças no catálogo. Adições de peças avulsas ficam identificadas. Alterações ou exclusões posteriores nas linhas aparecem como ajustes na mensagem e impedem que os kits de referência sejam apresentados como kits completos sem ressalva. Composições alteradas durante a seleção também são identificadas. Os totais finais acompanham o pedido efetivo, mantendo PC, PAR e KIT separados.

Rascunhos antigos (`rochapro-purchase-v1`) são preservados e migrados, com aviso de que os kits não foram registrados; não se tenta deduzi-los a partir dos códigos somados. A melhoria registra os kits a partir das novas adições e não recupera a origem dos pedidos antigos. Limpar o pedido reinicia peças, kits e data; abrir, copiar ou compartilhar mensagens não limpa o rascunho.

Publicado em 17/12/2026, versão `958e49f1-1cf1-4898-a74e-a7c1616dda17`, com as variáveis e segredos preservados. Os 32 testes de pedido, interface, autenticação e custos passaram. A geração validou os scripts incorporados no pedido e em custos, incluindo a remoção de imports com quebras de linha do Windows. A prévia com dados fictícios confirmou o texto e a cópia do resumo; a navegação autenticada confirmou a seção publicada. Nenhuma mensagem real foi enviada durante a validação.

## Prévia sem dados reais

Execute `node scripts/preview_interno.mjs` na raiz e abra http://127.0.0.1:4185. O servidor escuta apenas neste computador, usa credenciais sintéticas e carrega somente kits fictícios. O botão Ver demonstração do painel identifica explicitamente todos os valores como fictícios. A prévia não lê senhas, tokens ou composições reais.

Para validar a Expedição com dados fictícios, execute `node scripts/test_dispatch_browser.mjs` com Playwright e Chrome locais. A variável `ROCHA_CHROME_PATH` pode indicar o executável. As capturas ficam em `.tmp/dispatch-qa/`. O teste percorre todos os kits em cinco tamanhos de tela, verifica as cores, a paginação sem cortes, a tela cheia, a leitura a cada 15 minutos, a recuperação de falhas e a proteção de sessão. `scripts/test_sales_worker_bundle.mjs` executa a mesma validação sobre o bundle do Wrangler, junto ao painel de vendas.

### Custos de peças e kits

A rota interna `/custos` consulta o preço unitário mais recente por referência e unidade de venda da Borrachas Rocha. Para cada kit, usa a quantidade da ficha de expedição para calcular o subtotal de cada componente. Pendências de código, quantidade, fornecedor ou unidade deixam o total em aberto.

O preparo usa `private/orcamentos-borrachas-rocha.json` e a mesma base de kits da consulta. Para gerar a ferramenta local, execute `node scripts/prepare_custos.mjs` e abra `private/consulta-custos.html`. Sem a ficha completa, o gerador usa `private/composicoes-conferidas.json`. O HTML funciona offline e também permite carregar uma cópia de `expedicao.html` na aba ou colar a composição de um kit. Mantenha o HTML gerado e os dados de custo na pasta privada.

Novas listas de preço são acrescentadas como cotações datadas, preservando os registros anteriores e os sufixos dos códigos. Os PDFs originais e os relatórios de conferência ficam em `private/orcamentos/`, com cópia de segurança da base antes da importação. Cada linha registra o documento, a página do PDF, a quantidade cotada e o preço unitário; a conferência compara o valor da linha e os totais do documento em centavos. A consulta identifica a origem como página de PDF ou foto, conforme o registro. Esses documentos e relatórios não são incluídos nos assets publicados; apenas as cotações necessárias à consulta autenticada são incorporadas ao HTML interno.
