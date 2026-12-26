# Scanner de peças e pedidos enviados

[Abra o scanner na Central](https://interno.rochaproauto.com.br/scanner-de-pecas). Ele usa a mesma sessão do restante da área interna. Equipe e administradores podem escanear peças soltas, consultar códigos e ver os kits relacionados. Os administradores também podem validar referências e registrar testes de bancada.

## Na bancada

1. Em **Escanear peça**, permita o uso da câmera pelo site. No iPhone, o scanner pede preferência pela câmera traseira. No Mac, o navegador pode usar a câmera integrada. Centralize uma peça inteira em um fundo claro, fosco e uniforme. Toque em **Capturar foto**. **Enviar foto** aceita uma imagem da galeria ou do computador.
2. Compare as fotografias e o código completo. Use **Recortar foto** quando houver outros objetos no quadro. Abra o filtro de paquímetro para informar medidas em milímetros. O filtro usa o intervalo quando há tolerância documentada e o nominal exato quando só há nominal. Uma ficha sem aquela dimensão continua visível com uma pendência.
3. Confira o código físico ou a ficha antes de **Confirmar peça**. A consulta mostra as composições, as quantidades originais por unidade e as fotos disponíveis. Toque em outro código para percorrer os kits que o utilizam. O campo **Consultar por código** funciona também para peças sem foto, sem estoque publicado ou sem pedido associado.
4. Use **Escanear próxima peça** para descartar a foto e voltar à captura. A câmera encerra ao fotografar, trocar de tela ou deixar o site em segundo plano. As fotos de consulta ficam em memória. Somente a ação administrativa **Validar e salvar foto** envia uma imagem individual ao Worker.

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

O navegador calcula uma representação visual de 512 valores com MobileNet V1 0.50 e compara as referências por similaridade de cosseno, com uma contribuição de forma e tonalidade. O modelo e o TensorFlow.js são servidos pelo próprio domínio. O primeiro uso carrega aproximadamente 4,8 MB de software e pesos públicos, que o navegador pode reutilizar. A rota de imagem privada exige sessão e responde com `private, no-store`. Quando o modelo não abre, a interface informa o uso do comparador local de forma e cor. Nenhuma consulta usa um serviço externo de inferência. [MobileNet do TensorFlow](https://github.com/tensorflow/tfjs-models/tree/master/mobilenet)

Com a escala atual, o telefone percorre o índice em memória. O pgvector do Supabase poderia indexar buscas maiores. Nesta versão a busca no aparelho dispensa o envio até do vetor da foto consultada. Os dois Durable Objects SQLite do Worker guardam as validações administrativas e o histórico imutável de pedidos confirmados. O Supabase continua fornecendo autenticação, estoque e giro pelas capacidades existentes. [pgvector no Supabase](https://supabase.com/docs/guides/database/extensions/pgvector) · [Armazenamento dos Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/)

O acervo de origem está em `private/scanner-referencias.json`. Cada recorte contém kit de origem, código completo, arquivo, impressão SHA-256 e bordas normalizadas. As medidas incluem origem documental. As imagens de avaliação ficam identificadas separadamente em `private/scanner-avaliacao.json`. Preserve esses arquivos privados junto de `private/expedicao.html`, orçamentos e fotos. O cadastro cotidiano pela interface fica persistido no Worker e sobrepõe as associações de origem, inclusive as retiradas.

Para reproduzir no computador, use Node e Python com Pillow. `ROCHA_PYTHON` pode apontar para o executável local. Execute na raiz do projeto.

```sh
node scripts/prepare_scanner_model.mjs
node scripts/prepare_interno.mjs
node scripts/evaluate_scanner.mjs
node --test interno/src/scanner.test.mjs
node scripts/preview_scanner.mjs
```

O primeiro comando baixa somente o software e os pesos públicos e verifica os arquivos com SHA-256. O segundo prepara os arquivos privados. Sem o manifesto de origem, é possível começar validando fotos individuais pela interface. A prévia local usa o catálogo do computador, senhas efêmeras, bancos locais e o endereço de loopback. Use o domínio HTTPS da Central para a câmera do iPhone. [Câmera em contexto seguro](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

Para o teste de integração em navegador, use a prévia `node scripts/preview_scanner.mjs --qa` e, em outro terminal, `node scripts/test_scanner_browser.mjs`. O teste usa Playwright com Chromium e WebKit instalados localmente e um banco separado em `.tmp/scanner-test-preview`. Ele verifica a interface móvel, leitura e confirmação das referências, pedidos, recusa da câmera, descarte da captura e webcam simulada em janela de notebook. As capturas de tela e os dados de teste ficam em `.tmp/scanner-qa`.

## Validação do acervo inicial

A origem tem 786 fichas de kit e 586 códigos de peça pesquisáveis. A revisão visual admitiu 112 referências individuais de 64 códigos. Os outros 522 aparecem na busca por código e na fila para receber fotos. A avaliação reservou 62 tomadas distintas das imagens usadas no cadastro.

| Cenário | Primeira correta | Correta entre três | Primeira incorreta | Sem sugestão |
| --- | ---: | ---: | ---: | ---: |
| 62 fotos reservadas do acervo | 30 (48,4%) | 35 (56,5%) | 30 (48,4%) | 2 |
| Mesmas fotos com exposição reduzida por software | 29 (46,8%) | 34 (54,8%) | 31 (50,0%) | 2 |
| 11 fotos com todos os exemplos dos códigos correspondentes removidos do índice | — | — | 9 (81,8%) | 2 |

Os denominadores incluem as abstenções. Na primeira linha, 48 consultas mostraram a indicação de semelhança ambígua. As fotos reservadas são do acervo de catálogo. A precisão com peças soltas, luz da expedição e câmera física do iPhone será medida com os registros de bancada. O aviso e a conferência humana continuam necessários também na presença de uma única sugestão.
