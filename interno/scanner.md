# Scanner de peças e pedidos enviados

[Abra o scanner na Central](https://interno.rochaproauto.com.br/scanner-de-pecas). Ele usa a mesma sessão do restante da área interna. Equipe e administradores podem escanear peças soltas, consultar códigos e ver os kits relacionados. Os administradores também podem validar referências e registrar testes de bancada.

Atualizado no domínio interno em **26/12/2026**, versão **`4d3f62e9-9f1e-4c2d-97b7-e0de2a4ab25f`**, com `--keep-vars`: tema escuro antes da primeira pintura, quatro vistas locais adicionais e ordenação conservadora por objeto. Passaram 59 testes, os testes de navegador do fluxo, da integração local com o acervo real e do carregamento com CSS atrasado. Uma página já aberta precisa ser recarregada para mostrar a atualização. O reconhecimento de bucha na mão continua com limitação documentada abaixo.

A versão `01d9a6b5-36ef-427a-879f-1b577ce367a1` acrescentou captura manual e envio de foto visíveis, quadro inteiro preservado e automático sem correspondência pausando com a câmera aberta.

A primeira publicação do visual clean foi a versão `62831765-230b-4865-b588-3b410eb9862f`. O teste remoto sem sessão confirmou redirecionamento ao login e resposta 401 na API do catálogo; o acervo continua protegido.

## Na bancada

1. Toque em **Iniciar scanner** e permita o uso da câmera. Enquadre uma peça inteira sobre um fundo claro e uniforme. A câmera traseira é preferida no celular. A leitura é automática: após estabilidade e três sugestões consecutivas compatíveis, o scanner congela a vista e encerra a câmera.
2. Durante a câmera, **Capturar imagem** faz uma análise manual imediata, sem esperar a estabilidade do automático. A captura preserva o quadro inteiro em até 1.600 px, e pode ser recortada depois. **Enviar foto** fica visível desde a tela inicial, durante a câmera e nos resultados; aceita uma foto já feita pela câmera nativa do iPhone ou outro aparelho. A escolha usa a galeria normal, sem forçar uma nova captura. Ao abrir o seletor, a análise é pausada; cancelar permite continuar a leitura.
3. O resultado mostra o nome da peça e os kits cadastrados que a utilizam. Quando há alternativas, a tela diz **Possíveis peças**. Sem correspondência na foto, mostra **Não encontramos resultado.** O automático continua tentando outras vistas por até 15 segundos úteis; depois pausa e mantém a câmera aberta, com captura manual e envio de foto disponíveis. Isso não comprova que a peça não exista no catálogo.
4. Toque em **Ver detalhes** para abrir fotografia, código completo, ficha e composição dos kits. **Conferir leitura** oferece medidas e teste de bancada. A leitura visual é uma sugestão: confira a identificação física para separar variantes. Medidas nominais não recebem tolerâncias inventadas.
5. **Escanear outra peça** inicia a próxima leitura. **Mais opções** reúne consulta por código, recorte, acervo e validação administrativa. Dentro de **Opções da câmera**, é possível pausar ou retomar a análise. A câmera também encerra ao trocar de tela, ocultar a página ou ocorrer erro. Somente **Validar e salvar foto**, por um administrador, envia uma foto ao Worker; as consultas permanecem no aparelho.

## Trabalhar com a Nathalia

**Referências → Precisam de foto** mostra os códigos que aguardam a primeira imagem. Abra um código e selecione **Validar referências**, ou entre diretamente em **Validar base**. Confirme a peça por etiqueta, embalagem ou ficha técnica. Informe a origem e marque a conferência pessoal antes de salvar.

- Fotografe uma peça por vez. Cadastre vistas frontal, lateral e inclinada, variando a iluminação. Reserve outras tomadas para avaliação. A foto publicada no cadastro perde os metadados da câmera.
- Em **Ver fotos dos kits desta peça**, escolha uma foto e arraste para recortar o componente. A composição indica onde procurar. A validação da associação depende de evidência para aquele componente. Galerias compartilhadas entre diâmetros ou materiais diferentes exigem conferência física.
- Registre diâmetro interno, externo, altura ou comprimento, material e tolerâncias conforme a fonte conferida. Deixe em branco os valores ainda desconhecidos. **Salvar ficha conferida** atualiza a ficha técnica interna do scanner.
- Em **Corrigir associação**, informe o código correto para a foto ou retire a referência. Uma revisão concorrente exige recarregar a base antes de salvar. A próxima análise da equipe já consulta a base atualizada.
- Em **Teste de bancada com a Nath**, informe o código real depois da primeira análise. Também é possível registrar uma peça sem referência. **Baixar resultados (CSV)** exporta os códigos, as sugestões e o resultado da sessão. Baixe antes de fechar a página para manter a avaliação. Os testes e as confirmações operacionais nunca inscrevem automaticamente uma foto.

## Pedidos, kits e estoque

Em **Pedido de compra**, prepare as quantidades, confira a data e abra o WhatsApp do fornecedor. Ao retornar, use **Confirmar envio ao fornecedor**. O registro compartilhado guarda o pedido que abriu aquela conversa, mesmo que o rascunho tenha mudado. A data é a do pedido e o servidor guarda também a hora da confirmação. Esse fluxo usa o destinatário já configurado, Borrachas Rocha.

**Consultar histórico de envios** lista data e fornecedor. Toque em uma linha para abrir o detalhe com kits, componentes, quantidades, avulsos e ajustes. O envio ao grupo de compras é independente. Mensagens antigas do WhatsApp não são importadas. Além da confirmação humana, o sistema não dispõe de recibo do WhatsApp.

O scanner cruza o código confirmado com as linhas efetivas dos pedidos. Uma peça avulsa ou um rascunho legado sem origem identificada continua com a compra registrada. Um kit só recebe vínculo quando sua seleção tem composição e quantidades conciliáveis com o pedido. Estoque e pedidos entram após a confirmação da peça.

O saldo vem da captura usada pelo Painel da Expedição. Anúncios do mesmo SKU repetem o saldo. Divergências e ausências ficam a conferir. A ordenação começa pelos zerados, passa pelos kits com 1–4 unidades ou até sete dias de cobertura quando há giro, e depois mostra os demais com saldo conhecido. Os desconhecidos aparecem no fim. O horário segue Brasília. O aviso de desatualização aparece após 30 minutos, dois ciclos de sincronização de 15 minutos. Estoque físico depende de contagem própria.

A função de planejamento de montagem recebe contagens avulsas por código, unidade e fornecedor, pedidos de montagem e prioridades. Ela soma consumos repetidos e reserva de uma cópia do saldo na ordem fornecida. Composição incompleta ou contagem desconhecida produz pendência. A aplicação atual não grava reservas, baixas, saldos ou composição.

## Arquitetura e manutenção

O Worker lê as fichas da mesma consulta de expedição e usa os campos descritivos dos orçamentos privados. O vínculo inicial de foto exige composição inequívoca de uma só referência vendida em PC, ficha e imagem conferidas, recorte explícito e verificação do arquivo de origem. Linhas livres continuam identificadas para conferência. A aplicação veicular segue o texto cadastrado do kit.

O navegador calcula uma representação visual de 512 valores com MobileNet V1 0.50 e compara as referências por similaridade de cosseno, com uma contribuição de forma e tonalidade. A segmentação usa fundo adaptativo e transparência, preservando o PU vermelho. Referências com contorno incerto podem usar somente o vetor neural, sempre como possibilidade ambígua. Os limites de rejeição são heurísticos e não representam probabilidades. O ciclo sequencial evita inferências sobrepostas; repetir sugestões estabiliza a interface, sem aumentar artificialmente a certeza. O modelo e o TensorFlow.js são servidos pelo próprio domínio. O primeiro uso carrega aproximadamente 4,8 MB de software e pesos públicos. Quando o modelo não abre, a comparação por forma e cor fica disponível e novas tentativas respeitam um intervalo. Nenhuma consulta usa um serviço externo de inferência. [MobileNet do TensorFlow](https://github.com/tensorflow/tfjs-models/tree/master/mobilenet)

A vista original continua determinando quais códigos são aceitos. `scanner-object.mjs` prepara também um recorte quadrado do contorno, com margem de 1,3 e preenchimento neutro fora da imagem. Essa segunda representação apenas reordena códigos já aceitos, sem transformar uma rejeição em sugestão. Quando ela está disponível, uma indicação firme exige concordância das duas comparações. A fila executa até duas inferências em série, invalida consultas antigas e mantém o caminho original para referências administrativas legadas. Mãos e sombras conectadas à peça ainda podem impedir um contorno confiável; o recorte não é um detector treinado de peças.

O CSS do scanner fica no `head`, depois dos estilos comuns, com um tema crítico escuro. O navegador aguarda a folha de estilo antes de pintar o conteúdo. O teste de carregamento segura o CSS por 600 ms e verifica que a primeira pintura já é escura e diagramada.

Com a escala atual, o telefone percorre o índice em memória. O pgvector do Supabase poderia indexar buscas maiores. Nesta versão a busca no aparelho dispensa o envio até do vetor da foto consultada. Os dois Durable Objects SQLite do Worker guardam as validações administrativas e o histórico imutável de pedidos confirmados. O Supabase continua fornecendo autenticação, estoque e giro pelas capacidades existentes. [pgvector no Supabase](https://supabase.com/docs/guides/database/extensions/pgvector) · [Armazenamento dos Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/)

O acervo de origem está em `private/scanner-referencias.json`. Cada recorte contém kit de origem, código completo, arquivo, impressão SHA-256 e bordas normalizadas. As medidas incluem origem documental. As imagens de avaliação ficam identificadas separadamente em `private/scanner-avaliacao.json`. Preserve esses arquivos privados junto de `private/expedicao.html`, orçamentos e fotos. O cadastro cotidiano pela interface fica persistido no Worker e sobrepõe as associações de origem, inclusive as retiradas.

O acervo adicional autorizado da Borrachas Rocha é importado por `scripts/import_scanner_rocha.mjs`, a partir de `../Borrachas Rocha/catalog.js` e das pastas de fotos desse projeto. Um caminho de origem alternativo pode ser passado como primeiro argumento. O importador requer o modelo local, Node, Playwright e Chrome; `ROCHA_PLAYWRIGHT_PATH` e `ROCHA_CHROME_PATH` configuram as instalações. Ele não precisa de Python, não envia imagens e não altera o projeto de origem. Gera `private/scanner-rocha.json`, `private/scanner-rocha-fotos/` e `private/scanner-rocha-relatorio.json`. Fotos PU com tratamento generativo conhecido usam os JPGs originais preservados. Identidades de PU, zeros e sufixos são mantidos; não se criam composições de kits.

A importação de 26/12/2026 preparou **606 referências neurais** de **754 fichas**, sendo **582 com descritor de forma** e **24 somente neurais**. Há **148 fichas sem foto**, **126 fichas com medidas explicitamente estruturadas** e **13 famílias com aparência compartilhada documentada**. Dos **576 códigos de composição** presentes neste checkout, **199 têm foto nesse acervo**. O catálogo combinado contém 1.073 códigos e preserva os 786 kits. Esses números medem cobertura e integridade; não medem precisão com peças na bancada.

A revisão seguinte acrescentou quatro vistas locais conferidas, totalizando **610 referências**. O importador `import_scanner_reviewed_views.mjs` lê `private/scanner-reviewed-crops.json`, verifica composição, arquivo, SHA-256, recorte e exclusões, e grava `private/scanner-local-views.json` e `private/scanner-local-fotos/`. Fotos compartilhadas entre códigos continuam como família ambígua. Os dados e fotografias permanecem privados. Números de diâmetro escritos como `Externo ø` e `Interno ø` também são extraídos quando expressos inequivocamente em milímetros.

`prepare_scanner_objects.mjs` lê as JPEGs preparadas e gera a segunda representação localmente, preferindo WebGL e usando CPU como alternativa. O mapa `private/scanner-object-index.json` registra versão, amostragem e SHA-256 da JPEG; o cache da inferência usa os pixels normalizados. O preparo só reutiliza um vetor cuja imagem corresponde ao hash registrado. Neste acervo, 590 referências têm vetor normalizado e 20 usam a comparação original.

Uma avaliação pequena separou 28 consultas positivas e 16 controles com as famílias retiradas do índice. A ordenação conservadora passou de 16 para 18 primeiras sugestões corretas, preservando as nove rejeições positivas; nos controles, as sugestões incorretas passaram de três para duas. A normalização usada como comparador principal aumentou erros e foi descartada. Entre quatro tomadas reais reservadas, os dois exemplos de batente foram recuperados após incluir outras vistas; as duas tomadas de bucha na mão continuaram sem resultado. Isso documenta limitações e regressões, sem estabelecer uma taxa de acerto de bancada. Relatórios detalhados ficam em `private/scanner-diagnostics/`.

O preparo mantém correções, revisões e retiradas administrativas, utilizando vetores novos das seeds reindexadas. Uma seed que saiu do acervo não reaparece por uma revisão antiga. Fotografias administrativas individuais continuam persistidas no Worker. Medidas externas em milímetros não são estimadas pela câmera: isso exigiria escala e calibração próprias.

Para reproduzir no computador, use Node, Playwright e Chrome. Python com Pillow só é necessário para o manifesto histórico opcional; `ROCHA_PYTHON` pode apontar para esse executável. Execute na raiz do projeto.

```sh
node scripts/prepare_scanner_model.mjs
node scripts/import_scanner_rocha.mjs
# Opcional: requer o manifesto privado de recortes conferidos.
node scripts/import_scanner_reviewed_views.mjs
node scripts/prepare_interno.mjs
node scripts/prepare_scanner_objects.mjs
node --test interno/src/scanner*.test.mjs scripts/import_scanner_rocha.test.mjs scripts/import_scanner_reviewed_views.test.mjs scripts/prepare_scanner.test.mjs
node scripts/test_scanner_live_browser.mjs
node scripts/test_scanner_loading_browser.mjs
node scripts/preview_scanner.mjs
```

O primeiro comando baixa somente software e pesos públicos e verifica SHA-256. O importador prepara o acervo e o terceiro comando monta os assets privados. Recortes históricos de `scanner-referencias.json`, se presentes, ainda requerem Python com Pillow. `evaluate_scanner.mjs` avalia o piloto histórico e requer também o conjunto reservado de `scanner-avaliacao.json`; esses manifestos não estão neste checkout. A prévia local usa o catálogo do computador, senhas efêmeras, bancos locais e loopback. Use o domínio HTTPS da Central para a câmera do iPhone. [Câmera em contexto seguro](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

`test_scanner_live_browser.mjs` usa um servidor isolado e uma peça sintética para testar leitura automática, resultado básico, expansão dos detalhes, ausência de resultado, nova leitura, recorte, falha de upload, permissão recusada, encerramento da câmera e telas de 360/390 px. Os artefatos ficam em `.tmp/scanner-live-qa`. Esse teste valida comportamento, não precisão. `test_scanner_browser.mjs` permanece como teste histórico do piloto e depende de seus manifestos e do fluxo anterior.

Com `preview_scanner.mjs` aberto, execute `node scripts/test_scanner_catalog_browser.mjs` para conferir o Worker com o acervo real e o login efêmero local. Ele verifica privacidade, referências compartilhadas, fotografias neurais sem contorno, execução local do modelo, nomes, kits e detalhes expansíveis. As capturas ficam em `.tmp/scanner-catalog-qa`. O teste aceita apenas loopback e reutiliza uma fotografia cadastrada; por isso também não substitui a avaliação com tomadas novas de bancada.

## Histórico: validação do acervo inicial

A origem tem 786 fichas de kit e 586 códigos de peça pesquisáveis. A revisão visual admitiu 112 referências individuais de 64 códigos. Os outros 522 aparecem na busca por código e na fila para receber fotos. A avaliação reservou 62 tomadas distintas das imagens usadas no cadastro.

| Cenário | Primeira correta | Correta entre três | Primeira incorreta | Sem sugestão |
| --- | ---: | ---: | ---: | ---: |
| 62 fotos reservadas do acervo | 30 (48,4%) | 35 (56,5%) | 30 (48,4%) | 2 |
| Mesmas fotos com exposição reduzida por software | 29 (46,8%) | 34 (54,8%) | 31 (50,0%) | 2 |
| 11 fotos com todos os exemplos dos códigos correspondentes removidos do índice | — | — | 9 (81,8%) | 2 |

Os denominadores incluem as abstenções. Na primeira linha, 48 consultas mostraram a indicação de semelhança ambígua. As fotos reservadas são do acervo de catálogo. A precisão com peças soltas, luz da expedição e câmera física do iPhone será medida com os registros de bancada. O aviso e a conferência humana continuam necessários também na presença de uma única sugestão.
