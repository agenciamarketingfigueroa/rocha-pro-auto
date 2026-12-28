# Scanner de peças · uso e manutenção

O cadastro fotográfico agora tem **quatro vistas orientadas e uma quinta opcional**, com progresso por ângulo. Veja o [guia de cadastro pelo celular](scanner-cadastro.md) e o [cálculo de armazenamento](scanner-storage.md).

[Abrir na Central RochaPro](https://interno.rochaproauto.com.br/scanner-de-pecas). A autenticação da área interna protege página, catálogo, vetores e fotografias. Revisão de 26/12/2026. O [relatório de validação](scanner-validation.md) registra causas, cobertura, desempenho e limitações reais.

Em 28/12/2026, a versão `09ec97d2-5b30-4746-a8be-d1bb63c7c60a` publicou a correção de classificação das vistas e a lista de fotos parecidas. As quatro fotos já cadastradas da 1023 passaram a participar da busca por peça inteira. Recarregue uma página já aberta para receber a revisão.

## Uso na expedição

1. Toque em **Tirar foto** para usar a câmera nativa, ou **Enviar foto** para abrir a galeria. **Usar câmera no navegador** oferece captura manual. A leitura automática é opcional e começa desligada.
2. Fotografe uma peça inteira, nítida, sobre fundo uniforme. Confira a prévia. Em **Recortar foto**, arraste de um canto ao outro para isolar a peça. O original permanece intacto. Toque em **Analisar foto**.
3. Compare fotos disponíveis, códigos completos, nomes e diferenças. Quando uma medida cadastrada separa as opções, a tela pede essa medida no paquímetro. Dados ausentes continuam pendentes. Não há porcentagem artificial nem medição em milímetros pela foto.
4. Confira a identificação física e toque em **Confirmar código … e ver kits**. Mesmo uma única sugestão visual precisa de conferência.
5. Veja kits associados, uso por kit, saldo anunciado e horário. Zerados e saldos baixos aparecem primeiro. Expanda a composição para ver todos os componentes e fotos disponíveis. **Peça confirmada** abre a ficha e **Gerar etiqueta** imprime o código exato para a caixa.
6. **Comparar outras possibilidades** retorna às opções. Se a análise da foto encontrar apenas semelhanças fracas, **Fotos parecidas para comparar** mostra as referências mais próximas. Confira a etiqueta e as medidas antes de confirmar. Você também pode recortar, tentar outra vista ou usar **Consultar todo o catálogo**, incluindo itens sem foto.

JPEG, PNG e WebP são aceitos. HEIC depende da abertura real pelo navegador: se falhar, salve em JPEG. Não há conversor externo. O limite é 28 MB, a prévia tem até 1.600 px e imagens acima de 100 megapixels são recusadas após ler as dimensões. A decodificação inicial ainda consome memória: esses limites não garantem suporte a qualquer foto no iPhone. [O WebKit documenta HEIC no Safari 17](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/), mas esta revisão não foi validada em um iPhone físico.

## Recuperar uma falha

Conexão, abertura da câmera, foto, modelo e inferência têm prazo. Sessão expirada, permissão recusada, formato incompatível ou demora terminam com orientação na tela. **Tentar carregar novamente** recupera o catálogo. Uma falha de saldo mantém a composição consultável, identificando o saldo como indisponível.

Nova captura invalida respostas antigas. Só uma tarefa neural pode executar por vez. Se a GPU anterior não encerrar, novas fotos não se acumulam na fila; aguarde ou recarregue a página. Câmera e trilhas encerram ao sair ou colocar a página em segundo plano. Uma falha do modelo pode permitir comparação limitada por forma e cor, com aviso explícito; isso não comprova identificação.

Se uma gravação administrativa falhar por conexão, recarregue a base e confira se foi salva antes de tentar novamente. O controle de revisão impede sobrescrever edições concorrentes silenciosamente.

## Acervo e pendências

Em **Mais opções → Acervo**, pesquise código, descrição, aplicação, código de fabricação ou característica. O filtro expandido aceita material e medidas conhecidas. Códigos preservam zeros, prefixos, sufixos e materiais. Aparência compartilhada não unifica cadastros.

**Sem foto**, **Medidas pendentes** e **Ficha pendente** organizam a conferência. Lacunas não são informações inventadas: alguns campos podem não se aplicar. **Incluir fichas com esses dados pendentes** mantém na busca itens cuja ficha ainda não permite conferir o filtro.

São 1.073 códigos, conservando os 786 registros de kits da origem, com 608 referências visuais ativas para 606 códigos. Dos 576 códigos identificáveis nas composições, 199 têm foto. Não existe limite de 20 peças: a paginação só limita miniaturas exibidas por vez. Composições sem associação segura continuam a conferir.

## Estoque e montagem

O saldo anunciado vem da captura já usada pela Expedição, com horário de Brasília e aviso após 30 minutos. Não é uma contagem física de avulsos. Anúncios do mesmo SKU não são somados; divergências e ausências ficam desconhecidas. A regra existente de saldo baixo considera 1–4 unidades, ou até sete dias de cobertura quando há giro disponível.

Em **Planejar montagem com contagem física**, informe os kits desejados e saldos conferidos nas unidades e fornecedores indicados. Branco significa desconhecido; zero significa contagem confirmada de zero. Marque a conferência e calcule. A simulação consome uma única cópia dos componentes na ordem exibida, sem contagem duplicada. Composição incompleta ou contagem ausente impede calcular o kit.

As contagens ficam somente no formulário. Editá-las invalida o resultado e exige nova conferência. Trocar de peça ou recarregar descarta a simulação. O scanner não grava estoque, reservas, pedidos, composição ou anúncios. O histórico de compras permanece consultável; os fluxos de pedidos existentes ficam nas páginas próprias.

## Cadastro com a Nathalia

1. Como administradora, abra **Mais opções → Validar base**. Escolha o código exato confirmado por etiqueta, embalagem, ficha ou conferência física.
2. Registre dados e medidas verificados, informe a origem, marque a conferência pessoal e salve a ficha. Não invente tolerâncias. O campo legado **Comprimento / altura** precisa ser interpretado junto da descrição técnica; não se deduz o eixo pela imagem.
3. Abra **Cadastrar peça** ou **Completar as quatro vistas desta peça**. Registre frontal, lateral, 45° e detalhe, com quinta foto opcional. Separe outras tomadas para avaliação. Só **Salvar ficha e fotos conferidas** publica as referências; sugestões nunca são salvas automaticamente.
4. Fotos de kits podem auxiliar o recorte, mas reutilização entre códigos ou fornecedores exige confirmação física. Uma foto neural válida pode ser cadastrada mesmo sem contorno confiável; continua uma possibilidade ambígua.
5. **Corrigir associação** permite trocar o código ou retirar a foto. Revisões persistem no cadastro interno sem alterar composições importadas; edições concorrentes exigem recarregar. Fotos enviadas ao cadastro são JPEGs pequenas, sem metadados da câmera. Originais locais permanecem preservados.

Dois recortes locais da bucha azul estão em quarentena. Os mesmos arquivos aparecem em KIT10116, KIT10117, KIT10115, KIT10554 e KIT10555, com códigos/fornecedores conflitantes ou composição ausente. Não se criou uma família entre esses códigos. A associação física é uma pendência específica para a Nathalia; originais e cadastros continuam intactos.

## Validação física pendente

Em **Conferir leitura → Registrar teste de bancada**, registre inclusive ausências de resultado. Informe código real (ou SEM-CADASTRO), existência de referência, responsável e condições: modelo do iPhone, iOS/Safari, luz, fundo, vista e medidas. Confirme que a peça foi verificada fisicamente e a tomada não faz parte das referências. Baixe o CSV antes de fechar a sessão.

Faltam um iPhone físico e a conferência da Nathalia para validar câmera nativa, galeria/HEIC, permissões, segundo plano, captura, recorte, sessão e kits/saldo no aparelho. Também faltam tomadas novas rotuladas de peças semelhantes, diâmetros diferentes e desconhecidas. Essa etapa não foi realizada neste computador. A aprovação do reconhecimento permanece pendente: os testes de fotos reservadas ainda são insuficientes para uso sem conferência humana. O relatório separa rigorosamente esses ensaios dos testes de interface.

## Arquitetura e reprodução

MobileNet V1 0.50 e TensorFlow.js ficam no próprio domínio. Fotos de consulta e vetores não saem do aparelho. Similaridade neural e geometria/tonalidade geram candidatos. Material e medidas são informações explícitas da equipe e da ficha. Na análise manual de peça inteira, uma lista de comparação pode aparecer quando a busca principal fica vazia e há referências próximas. A [documentação do TensorFlow.js](https://www.tensorflow.org/js/guide/platform_environment) orienta o descarte explícito de tensores.

A busca completa foi rápida no desktop medido, sem evidência de gargalo que justifique um servidor vetorial. A qualidade das referências e a diferença entre catálogo e bancada continuam limitando o reconhecimento. Não foram contratadas APIs nem enviados dados a terceiros. Supabase mantém integrações e dados existentes; não houve migração. Autenticação e validações administrativas no Worker foram preservadas. O CSS no `head` e o tema crítico evitam a primeira tela branca sem formatação.

Use Node, Playwright e Chrome locais; `private/` e `.tmp/` ficam fora do Git.

```sh
node scripts/prepare_scanner_model.mjs
node scripts/import_scanner_rocha.mjs
node scripts/import_scanner_reviewed_views.mjs
node scripts/prepare_interno.mjs
node scripts/prepare_scanner_objects.mjs
node --test interno/src/scanner*.test.mjs scripts/import_scanner*.test.mjs scripts/prepare_scanner.test.mjs scripts/scanner_evaluation_core.test.mjs
node scripts/test_scanner_live_browser.mjs
node scripts/test_scanner_loading_browser.mjs
node scripts/test_scanner_workbench_browser.mjs
node scripts/preview_scanner.mjs
# Com a prévia aberta:
node scripts/test_scanner_catalog_browser.mjs
node scripts/evaluate_scanner_full.mjs
```

O importador local verifica composição, recorte, SHA e reutilização da imagem em todos os kits. Conflitos vão para quarentena, preservando evidências privadas. Reindexar não ressuscita fotos retiradas. O índice normalizado exige versão, amostragem e SHA correspondentes. O avaliador percorre o acervo completo e impede tráfego externo; os artefatos ficam em `private/scanner-diagnostics/`. Referências cadastradas, transformações sintéticas, controles e fotos reservadas têm denominadores separados no relatório.
