# Auditoria de foco e fontes em dispositivos móveis

A correção é aplicada ao HTML inteiro da área interna, no Worker, por `mobile-input-styles.mjs`. A regra compartilhada fica depois dos estilos das páginas e alcança campos criados posteriormente por JavaScript. O viewport continua `width=device-width,initial-scale=1` e o zoom manual permanece disponível.

Publicada no domínio interno na versão Cloudflare `9801f6cb-1879-442c-881a-03e5a86e8b7c`, preservando as variáveis existentes. Uma leitura remota de `/login` confirmou o CSS global, a revisão `mobile-inputs-v1`, o viewport padrão e `Cache-Control: private, no-store`. Isso comprova a entrega da atualização, não o comportamento físico do teclado no iPhone.

## Causa encontrada

Os estilos não tinham a mesma cobertura. A regra antiga de 16 px dependia da classe `.internal-site` e de uma media query até 760 px. Os documentos modernos do scanner e dos painéis não tinham essa classe; vários campos herdavam uma tipografia menor. O cadastro tinha ainda uma exceção de 12 px com `!important`.

O teste de navegador mede cada campo duas vezes: com a folha global aplicada e com apenas `#mobile-inputs-style` desabilitado. Assim, a coluna anterior abaixo é uma medição computada do próprio documento, incluindo herança e regras responsivas.

| Interface / campos | Fonte anterior computada | Resultado mobile |
| --- | --- | --- |
| Scanner: código, busca, filtros de material e medidas, ficha técnica, bancada, acervo, cadastro e gestão | 14,08 px (`.88rem`) | Pelo menos 16 px |
| Cadastro: justificativa dinâmica de vista que não se aplica | 12 px (`.75rem!important`) | Pelo menos 16 px |
| Scanner: medida decisiva, correção da associação de foto e quantidades/contagem física da montagem | 14,08 px | Pelo menos 16 px |
| Expedição: pesquisa | 12 px no mobile; 13 px fora da regra mobile | Pelo menos 16 px |
| TV da Expedição: intervalo | 12 px | Pelo menos 16 px |
| TV de vendas: período / intervalo | 12,32 / 13 px | Pelo menos 16 px |
| TV de vendas: horário de despacho, somente leitura | 14 px; 12 px em certos layouts horizontais | Pelo menos 16 px; continua somente leitura |
| Vendas e estoque: busca, situação e mínimo | 16 px em telas estreitas; controles herdavam 14 px acima de 620 px | Pelo menos 16 px também em telas de toque horizontais |
| Consulta: código, tipo de busca e quantidade | 16 px | Mantido |
| Compras: código, modo, quantidade, data, candidatos dinâmicos e linhas do pedido | 16 px | Mantido |
| Custos: tipo, código e composição manual (`textarea`) | 16 px | Mantido |
| Login, pedido de recuperação, convite e nova senha | 16 px | Mantido |

Os placeholders do scanner tinham uma regra própria de `.78rem` (12,48 px). Eles passam a herdar o tamanho do campo no mobile, evitando mudança visual entre o exemplo e o texto digitado. Labels, botões, títulos, ícones e tabelas mantêm sua tipografia. Não foi encontrado CSS de terceiros nas interfaces internas auditadas.

Campos de arquivo, checkbox, radio, botões, range, color e campos ocultos não entram na regra de digitação. Selects, datas e números continuam com seus controles e teclados nativos. O formulário de importação única é desativado na configuração local; contém somente upload de arquivo, conferido no código, e sua resposta 404 de texto não recebe uma verificação de viewport de página HTML.

## Validação automatizada

Execute `node scripts/test_mobile_inputs_browser.mjs` após preparar os assets internos. O script usa o Playwright já disponível em `.tmp/sales-test-tools` e Chrome local; `ROCHA_CHROME_PATH` pode indicar outro executável.

O servidor de teste renderiza o Worker e os módulos originais. Autenticação, vendas, estoque e respostas do scanner são fixtures locais. Não há acesso a serviços de produção, nem gravação de pedidos, estoque, catálogo ou fotos. As imagens sintéticas exercitam os formulários; não são evidência de acurácia do reconhecimento.

A matriz inclui iPhone em 360, 390 e 430 px, toque em paisagem 844 × 390 px, Android em 412 px e desktop em 1440 px. A avaliação inclui campos visíveis e ocultos, detalhes expandidos, erro de login, senha divergente, quantidade inválida, candidatos e pedido de compra dinâmicos, diálogo de histórico, cadastro com justificativa por ângulo, administração, gestão, medida decisiva e montagem de kits. O teste confere também fonte dos placeholders, preservação do valor ao focar, ausência de overflow horizontal global e equivalência da tipografia desktop ao desligar a correção.

Resultado em 26/12/2026: **276 estados, 2.442 observações de controles, nenhuma falha de fonte/viewport/overflow e nenhum erro JavaScript**. Cada um dos seis perfis passou por 46 estados. Todos os controles móveis observados ficaram com fonte computada de pelo menos 16 px; os controles de desktop mantiveram os mesmos tamanhos com a correção ligada e desligada. O fallback de cópia da consulta é provocado sem acesso ao clipboard real para inspecionar o `textarea` temporário enquanto ele ainda está no documento.

Os detalhes por campo e as capturas ficam em `.tmp/mobile-input-qa/computed-styles.json` e na mesma pasta. O script complementar `scripts/test_mobile_keyboard_geometry.mjs` verifica campos alcançáveis por rolagem e geometria do modal com viewport reduzido e safe areas.

Resultado final: **276 estados e 2.442 observações de campos em seis perfis**, sem falhas de fonte, overflow horizontal global ou erros JavaScript. O textarea temporário do fallback de cópia também ficou em 16 px nos cinco perfis de toque; no desktop, seus 13,3333 px originais foram preservados. A matriz não enviou escritas de negócio. Os testes de geometria passaram nos cinco cenários, incluindo viewport reduzido para 320 px, margens seguras simuladas e escala manual 1,5. Os testes gerais de código passaram **214/214**; login e Expedição também passaram seus testes de navegador existentes.

## Arquivos alterados e atualização

| Arquivo | Alteração |
| --- | --- |
| `interno/src/mobile-input-styles.mjs` | Regra global para controles editáveis e placeholders no mobile, versão `mobile-inputs-v1` e aplicação somente a HTML. |
| `interno/src/worker.mjs` | Inclui a regra em todos os renderizadores internos, inclusive autenticação, erros e páginas independentes. |
| `interno/src/scanner-registration.css` | Respeita as safe areas superiores/laterais do overlay de captura e mantém sua rolagem. |
| `interno/src/mobile-input-styles.test.mjs` | Seis testes de integração, segurança de respostas, viewport e preservação dos dados dos formulários. |
| `scripts/test_mobile_inputs_browser.mjs` | Auditoria dos estilos computados, estados dinâmicos e comparação com o baseline. |
| `scripts/test_mobile_keyboard_geometry.mjs` | Testes de foco, valores, rolagem, viewport reduzido e escala. |
| `interno/mobile-input-audit.md` | Causas, evidências, limitações e roteiro físico. |

Não há service worker nem cache de aplicação a versionar. O HTML já usa `private, no-store`; a regra global fica embutida nesse HTML e recebe o marcador de versão no documento e cabeçalho HTTP. Não foi alterada a identidade, o endereço inicial ou a instalação da PWA. O preparo desta publicação copiou somente o CSS do modal: os hashes do índice do scanner e dos assets de consulta, compras e custos permaneceram iguais, conforme `.tmp/mobile-input-qa/asset-integrity.json`. Nenhum dado de catálogo, estoque, pedido ou Supabase foi alterado.

O mecanismo do WebKit usa 16 como tamanho de referência no cálculo da escala do campo focado. Essa evidência do navegador sustenta a correção das fontes menores, mas não substitui a validação física. [Código oficial do WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L1711). A área visível pode mudar legitimamente com o teclado e o zoom; não foi adicionado código para bloquear esse comportamento. [Documentação WebKit sobre visualViewport](https://webkit.org/blog/9674/new-webkit-features-in-safari-13/).

**Limite do teste:** essas verificações usam emulação Chromium. Reduzir a viewport testa espaço disponível e rolagem; não reproduz a abertura do teclado, a decisão de zoom automático ou a renderização do Safari físico. Nenhum teste físico em iPhone foi executado nesta sessão.

## Conferência no iPhone real

1. Recarregue a área interna no Safari e depois abra novamente o atalho instalado da PWA. A resposta HTML usa `private, no-store`; não há service worker na aplicação. A versão da interface é identificada como `mobile-inputs-v1` no HTML e no cabeçalho `X-RochaPro-UI-Version`.
2. Partindo da escala padrão, toque e digite na busca do scanner, no cadastro de uma peça e no motivo de uma vista que não se aplica. Alterne entre texto e números. Confira que abrir e fechar o teclado não amplia a página e que o conteúdo digitado permanece.
3. Repita em consulta, candidatos/quantidades de compras, composição manual em custos, busca e mínimo do estoque, pesquisa da expedição, selects das duas TVs, login e recuperação de senha. Repita com mensagem de erro e com o aparelho na horizontal.
4. Com teclado aberto, role a tela e o modal do scanner para alcançar os controles; confira as margens junto ao recorte superior e à barra inferior. Feche o teclado pelo controle nativo.
5. Faça o gesto de pinça para ampliar e reduzir. Ele deve continuar funcionando. Se você já havia ampliado manualmente, volte à escala padrão antes de avaliar o zoom disparado pelo foco.

O aceite físico consiste em abrir o teclado sem alteração automática da escala. A confirmação desse comportamento no Safari/iPhone real permanece uma verificação manual necessária.
