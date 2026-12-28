# Cadastro fotográfico na expedição

Revisão de 26/12/2026. O modo **Cadastrar peça** usa o catálogo e o Durable Object existentes, com o mesmo login da Central. Ele aparece somente para administradores. Nenhuma imagem vai para Supabase ou serviços externos.

Publicado no domínio interno na versão `a1016ad0-56d6-4f9b-a6b5-f2403d785851`, com as variáveis e dados existentes preservados. Uma página que já estava aberta precisa ser recarregada para exibir o novo modo.

## Fotografar e salvar

1. Na tela inicial do scanner, toque em **Cadastrar peça**. Digite o código completo e abra a ficha. Zeros, prefixos e sufixos são preservados. Confira nome, medidas, fotos existentes e kits; a galeria não comprova o código físico.
2. Complete as quatro posições: **frontal**, **lateral**, **inclinada a 45°** e **furo/interior/característica**. A quinta posição é um detalhe adicional opcional. As ilustrações e instruções aparecem em cada posição e durante a captura.
3. **Fotografar** abre a câmera do navegador. Capture, confira a prévia e recorte se necessário. **Galeria** é a alternativa. **Usar esta foto** só prepara o rascunho; não publica uma referência.
4. Nas três primeiras vistas, escolha **Peça inteira** ou **Só uma parte** acima da prévia. Nenhuma opção vem selecionada. Após um recorte, confira novamente. As posições de furo/interior e de detalhe adicional ficam sempre como detalhe. Fotos de detalhe não fornecem contorno de peça inteira nem escala em milímetros.
5. Repita ou remova fotos antes de salvar. Uma vista que realmente não se aplica pode ser marcada com justificativa. Fotos antigas sem ângulo continuam disponíveis e não completam posições por suposição.
6. Expanda **Material e medidas conferidas** quando precisar editar. Campos desconhecidos ficam vazios. A conta operacional preenche responsável, origem, conferente e as duas confirmações. Nas contas pessoais autorizadas, **Identificação e confirmações** fica recolhida e opcional. Toque em **Salvar ficha e fotos**. O servidor grava o usuário autenticado, a data e a revisão. A confirmação física fica registrada apenas quando foi marcada.
7. É permitido salvar progresso parcial: posições pendentes continuam identificadas. Ao concluir, use **Cadastrar próxima peça** dentro do mesmo fluxo. Responsável não substitui a confirmação física de cada código.

O progresso conta quatro posições com foto ou “não se aplica” justificado. Um cadastro sem nenhuma fotografia não é declarado completo. Completude fotográfica não comprova precisão do reconhecimento.

## Recuperar sem perder o trabalho

O rascunho permanece ao voltar ao scanner e reabrir o cadastro enquanto a página continua carregada. Para trocar de código com alterações pendentes, salve ou use o descarte explícito. Recarregar ou fechar a página perde o rascunho ainda não salvo; não há gravação de fotos em `localStorage`, galeria ou Drive.

Câmera recusada, desconectada ou demorada permite usar a galeria. A câmera é encerrada ao sair da tela. Preparação de imagem e modelo têm prazo e mensagens de erro; uma referência inválida não é salva silenciosamente. Se faltar memória, use uma imagem menor ou feche outras abas. Não foi demonstrado suporte a qualquer fotografia grande em um iPhone físico.

Após erro de conexão ao salvar, repita sem alterar os dados: a tentativa mantém seu identificador e o servidor devolve o mesmo resultado se a gravação já ocorreu. Ficha, posições, imagens, versão do índice e confirmação são gravadas em uma transação SQLite. A mesma JPEG não pode ocupar dois ângulos ou ser cadastrada novamente em outro código. Isso detecta bytes idênticos; a conferência humana ainda deve evitar tomadas repetidas ou associações erradas.

Se outra pessoa alterar a ficha, o servidor rejeita a revisão antiga. O rascunho fica disponível para comparar. **Descartar rascunho e reabrir a ficha atualizada** é uma ação explícita; o sistema não sobrescreve a outra edição automaticamente.

Para recuperar o reconhecimento da **1023**, abra o código e toque em **Corrigir classificação** na frontal, lateral e diagonal. Confira a foto salva em cada posição e selecione **Peça inteira** somente quando vir toda a peça. Toque em **Aplicar classificação** e salve a ficha. A operação recalcula a forma e os embeddings disponíveis no aparelho, conserva o mesmo JPEG, ID e hash e atualiza o índice ao concluir. A vista interna continua como **Não se aplica** quando justificada. A quinta imagem permanece no detalhe adicional.

Após a publicação, reabra o scanner pelo Safari e pelo atalho da Central no iPhone. Confira se as duas opções aparecem acima da prévia e se o botão de uso só é liberado depois da escolha. Consulte a 1023 com novas fotos tomadas de frente e a 45°, em fundos e luz diferentes. Use uma peça por foto. Confira se a lista inclui a 1023 e se a confirmação do código abre o KIT10544, a composição e o saldo. Repita com uma peça semelhante e uma sem referência; qualquer sugestão exige conferência. Se usar medidas, faça a foto sem o paquímetro e digite diâmetro interno, externo ou comprimento em milímetros.

### Ativar o formulário pessoal

No Worker, configure o segredo `SCANNER_OWNER_IDS` com um array JSON contendo apenas os dois UUIDs do Supabase Auth que correspondem às contas pessoais de Felipe e Nathalia. Esses UUIDs já devem estar autorizados como `admin` em `AUTH_USERS_JSON`. Confirme a atribuição usando o cadastro privado de usuários. A conta operacional conserva suas permissões e não entra no segredo. Sem essa configuração, todos os administradores usam o formulário obrigatório. A autorização de gravação é conferida no servidor.

## Acompanhar o catálogo

**Andamento do acervo** mostra todos os códigos, incluindo sem fotos, fotos incompletas, medidas pendentes e associações em conflito. A paginação só controla o desenho da lista; o catálogo não é reduzido a 20 peças. Os filtros de kits zerados e com saldo baixo usam a captura de estoque existente, sem somar anúncios repetidos do mesmo SKU. Saldo indisponível é informado, nunca convertido em zero.

A ficha e as novas referências ficam disponíveis no scanner após salvar, sem novo deploy. O catálogo é atualizado com `no-store` e versão monotônica do registro. Cada referência conserva ângulo e escopo. A busca normal usa vistas completas e referências antigas; a opção **Esta foto mostra só um detalhe…**, na revisão de uma consulta, compara apenas detalhes e mantém a resposta como possibilidade a conferir.

O cadastro não altera estoque, composição de kits, pedidos ou anúncios. Retirar ou reassociar uma foto invalida a posição antiga; novas publicações não ressuscitam fotos retiradas.

## Compressão, espaço e validação

As fotos continuam limitadas a JPEG sem EXIF, até 100 KiB e 800 px na maior dimensão. O preparo preserva o método atual: 600 px com qualidade 0,82; se exceder o limite, 400 px com qualidade 0,70. Os descritores são calculados da prévia ainda não comprimida. Entre capturas, o rascunho conserva somente até cinco JPEGs otimizadas e uma prévia ativa. Fotos de consultas comuns não são cadastradas automaticamente.

Para 1.073 códigos, quatro fotos representam 4.292 imagens e cinco representam 5.365. No tamanho máximo permitido, são respectivamente **439.500.800** e **549.376.000 bytes de JPEGs**. Incluindo margem de vetores/metadados e reserva de 20% para SQLite, a previsão conservadora fica em **572.230.042 bytes (545,7 MiB)** e **714.628.301 bytes (681,5 MiB)**. O uso efetivo depende do tamanho das fotos e das revisões. O [relatório de armazenamento](scanner-storage.md) separa esses valores dos assets importados e esclarece a situação do plano Cloudflare.

Os testes de código e navegador cobrem câmera, galeria, recorte, quatro ângulos, quinta opcional, NA, vistas parciais, JPEGs máximas, confirmação explícita, concorrência, falhas e atualização do índice. O teste `test_scanner_registration_worker.mjs` usa Worker e SQLite locais isolados, catálogo completo e MobileNet real: registra cinco imagens sintéticas no código 1023, reabre a ficha, retira duas imagens, repete uma resposta perdida sem duplicar, analisa uma imagem sintética diferente e consulta KIT10544. Não altera cadastro de produção nem constitui aprovação de reconhecimento físico.

O código 0912 e KIT10116 são consultados no teste, mas a confirmação física permanece desmarcada. As galerias compartilhadas não fornecem verdade para a bucha azul. A aprovação física da Nathalia e os ensaios no Safari de um iPhone real ainda faltam. A precisão visual histórica continua documentada em [scanner-validation.md](scanner-validation.md); o cadastro de novos ângulos não transforma testes sintéticos em prova de melhoria real.

```sh
node --test interno/src/scanner*.test.mjs scripts/import_scanner*.test.mjs scripts/prepare_scanner.test.mjs scripts/scanner_evaluation_core.test.mjs
node scripts/test_scanner_registration_browser.mjs
node scripts/test_scanner_registration_browser.mjs --webkit
node scripts/test_scanner_registration_worker.mjs
```

Os scripts do Worker usam apenas loopback, credenciais efêmeras e estado privado em `.tmp/`. Capturas de tela e dados de teste ficam fora do Git. Fotos reais novas e rotuladas pela Nathalia precisam ser reservadas para a validação de precisão, separadas das cadastradas.

Resultado desta revisão: **208 testes de código aprovados**, além dos fluxos de navegador de cadastro, scanner, consulta/planejamento, primeira pintura e integração com Worker/SQLite reais locais. O teste de integração também verifica cliques duplos durante a carga do cadastro, restauração de foto ao desmarcar NA e retirada imediata das imagens substituídas da galeria. Esses resultados comprovam comportamento de software; a precisão de bancada e a compatibilidade com Safari físico continuam pendentes.
