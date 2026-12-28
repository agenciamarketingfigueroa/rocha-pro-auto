# Scanner híbrido — entrega local, 28/12/2026

A integração está implementada e desativada por padrão. Não houve publicação,
instalação de chave, chamada real à OpenAI, alteração de cadastros de produção,
estoque, vendas, pedidos ou composições. A aprovação do reconhecimento permanece
pendente dos ensaios com fotos novas e códigos físicos conferidos.

## Arquitetura e fluxo

O scanner continua usando MobileNet, os descritores existentes, o catálogo único
e `ScannerReferences`, no Durable Object `catalogo`. A captura, as quatro vistas,
a quinta foto opcional, as permissões pessoais dos dois administradores e as
exigências de confirmação/responsável da equipe permanecem nos mesmos módulos.

1. A busca local aparece primeiro. Na análise de foto congelada, **Comparar foto
   com IA** envia somente a foto reduzida e descritores; câmera contínua não envia
   imagens automaticamente. Não se envia código verdadeiro da consulta.
2. O backend autenticado recupera candidatos dos vetores atuais, amplia o conjunto
   com vizinhos que ainda passam pelos limites de evidência visual e diversifica
   até cinco códigos. Inclui até seis referências individuais, eventualmente uma
   segunda vista real, e uma foto contextual de kit. Máximo: oito imagens contando
   a consulta, cada uma JPEG sem EXIF/comentários, até 800 px e 100 KiB; a interface
   prepara a consulta em 640 px. Não usa URL ou código candidato fornecido pelo cliente.
3. `POST /api/scanner/analisar` chama Responses com `store:false`, nenhuma
   ferramenta, `service_tier:default`, `reasoning.effort:none`, saída limitada a
   1.800 tokens e `text.format` com JSON Schema estrito. Códigos são validados
   novamente contra os candidatos recuperados e o catálogo real.
4. A tela mostra **Peças semelhantes**, motivos, divergências e confiança
   qualitativa. Não exibe probabilidade de identificação. Medidas de desempate
   são solicitadas em milímetros; nenhuma dimensão é estimada pela fotografia.
   **Confirmar código … e ver kits** continua sendo uma ação humana explícita.
5. Falta de evidência, chave, saldo, limite, erro, recusa e resposta incompleta
   mantêm o fluxo local. Há uma única tentativa por modelo, timeout de 18 s e
   bloqueio preventivo por cinco minutos após falha do provedor.

Luna é o primeiro modelo. Terra só é permitido quando a flag específica estiver
ativada, Luna devolver múltiplas opções sem confiança alta e existir reserva
financeira. Mesmo Terra precisa de conferência humana. Cache também é usado para
a segunda análise; falhas nunca são repetidas em loop.

## Modelos e orçamento

Documentação oficial consultada em 28/12/2026:

- [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna): imagem
  como entrada, Responses e preços Standard de US$0,10/US$0,50 por milhão de
  tokens de entrada/saída.
- [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra):
  imagem como entrada, Responses e US$1/US$5 por milhão de tokens.
- [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
  e [visão](https://developers.openai.com/api/docs/guides/images-vision).
- [Chaves e Service Accounts](https://developers.openai.com/api/docs/guides/api-keys).

Disponibilidade na documentação não comprova acesso da Service Account a cada
modelo. A primeira inferência autenticada ainda precisa confirmar esse acesso.

O teto preventivo é **US$4,50 por mês UTC**, com US$0,50 de folga para o limite
de US$5 do projeto. Todas as consultas e avaliações do Worker compartilham o
mesmo livro transacional no Durable Object existente. Antes da chamada, reserva
o custo conservador de toda a janela de 1.050.000 tokens, com tarifa de entrada
dobrada, saída com multiplicador 1,5 e margem adicional de 25%: aproximadamente
US$0,2642 para Luna ou US$2,6419 para Terra. É uma reserva temporária deliberadamente
alta, não o preço esperado por foto. Após `usage`, reconcilia com tokens reais,
sem presumir desconto de cache, mantendo a margem de 25%. Imagens fazem parte
dos tokens de entrada. Mudanças de tarifa exigem revisão antes de ativar.

Se não for possível determinar a cobrança (timeout, queda do Worker, ausência de
`usage`), a reserva inteira continua comprometida. Uma chamada atravessando a
virada do mês também mantém a reserva anterior por segurança. Há no máximo duas
chamadas simultâneas no projeto, uma por usuário, dez por hora e trinta por dia
UTC por usuário. Falhas contam. Cache: uma hora, oito respostas recentes, por
hash da consulta, identidade e referências/revisões. Não persiste a imagem da
consulta. Telemetria retém apenas modelo, tokens, estimativa, latência e estado;
IDs de usuários ficam em hash nas cotas. O ledger mensal permanece para auditoria.

`GET /api/scanner/ia-consumo`, somente administrador, retorna mês UTC, teto e
total comprometido conservador. Nenhuma recarga, cobrança extra ou alteração de
configuração financeira foi realizada. O controle só cobre chamadas por este
Worker; mantenha a chave dedicada e sem uso por outros aplicativos.

## Acervo e rastreabilidade

O PDF autorizado foi obtido pelo conector do Drive, sem alterar compartilhamento:
[Catálogo Borrachas Rocha 2021](https://drive.google.com/file/d/1adBntfJCm9HRXBBpZyDhOAc_kKElvNzg/view).
SHA-256: `9ee84887247926f5e69f936aed255bcbe6bee2761b4505201664bc884efe8066`.
São 68 páginas, 601 imagens extraídas, 532 referências documentais indexadas e
69 contextos de grupo fora do índice individual. A associação preserva PDF,
página, retângulo, etiqueta e hashes da imagem/pixels. Não equivale à confirmação
física. A página 3 e a imagem do BR-1023 foram conferidas visualmente; BR-1016
está associado documentalmente à página 2. Não foi simulada conferência física.

O importador aceita apenas códigos presentes no catálogo atual, verifica o hash
de cada derivada, desduplica código/imagem e sinaliza aparência compartilhada.
Layouts ou etiquetas ambíguos ficam para revisão. A heurística de objetos e a
associação espacial exigem amostragem humana antes de publicar todo o acervo;
não é um detector de peças treinado. Originais e referências já cadastradas não
são sobrescritos. Não foram criadas imagens artificiais.

O índice isolado em `.tmp/scanner-ai-assets` tem 1.140 referências e 725 códigos
com foto, contra 608 referências/606 códigos na base anterior. O catálogo total
continua com 1.073 códigos individuais. Os arquivos privados não são versionados.

Foram preparadas 945 fotografias reais únicas dos kits de 149 galerias. Todos os
ângulos disponíveis permanecem vinculados à origem e SHA. São apenas contexto;
não se tornam referência individual confirmada. Há 46 propostas de recorte
pendentes em `private/scanner-kit-contexts.json`; dez têm conflito explícito de
reutilização da imagem. A composição atual de **KIT10116 é 0912: 02 PC**, não
BR-1016. As fotos também aparecem associadas a outros códigos: a quarentena
anterior foi preservada. Revisão/cadastro continua pelo fluxo existente de fotos
dos kits, recorte manual e confirmação física. Kits mistos não ganham associação
automática entre objetos e códigos.

## Reprodução sem publicação

Os comandos abaixo pressupõem Node, Python com PyMuPDF e Chrome/Playwright locais.
PyMuPDF pode ser disponibilizado apenas em uma pasta temporária via `PYTHONPATH`.

```powershell
python scripts/extract_scanner_pdf.py private/scanner-catalogo-rocha.pdf
node scripts/import_scanner_pdf.mjs
node scripts/prepare_scanner_contexts.mjs
node --test interno/src/scanner*.test.mjs scripts/import_scanner*.test.mjs scripts/prepare_scanner.test.mjs scripts/scanner_evaluation_core.test.mjs
node scripts/test_scanner_ai_browser.mjs
node scripts/test_scanner_ai_browser.mjs --webkit
node scripts/test_scanner_registration_browser.mjs
node scripts/test_scanner_registration_browser.mjs --webkit
node scripts/test_scanner_loading_browser.mjs
$env:ROCHA_SCANNER_ASSETS='.tmp/scanner-ai-assets'
node scripts/test_scanner_registration_worker.mjs
node scripts/evaluate_scanner_ai.mjs
```

`prepareScanner`, exportado em `scripts/prepare_scanner.mjs`, reúne os manifestos
no destino de assets informado; o ensaio usou `.tmp/scanner-ai-assets`, mantendo
`.tmp/interno-assets` intacto. O build do Worker continua pelo script existente.

## Avaliação real pendente

Validação executada nesta entrega:

| Ensaio | Resultado observado |
| --- | --- |
| Suíte scanner/importadores/planejamento/revisões/segurança/IA | 112 testes passaram |
| Worker local com SQLite e catálogo expandido | Passou: cadastro atômico, cinco vistas, perda de resposta/repetição idempotente, reabertura, consulta e restrição da equipe |
| Cadastro no Chromium | Passou: captura sintética, recorte, galeria, quatro vistas + opcional e exigências da equipe |
| Cadastro no WebKit emulado como iPhone | Passou: galeria, classificação explícita, JPEG e auditoria pessoal; câmera física não testada |
| Consulta por IA simulada no Chromium e WebKit/iPhone | Passou: envio manual, JPEG sem metadados, texto seguro, confirmação humana, layout e falha de limite preservando resultado |
| Primeiro carregamento com CSS atrasado | Passou em 390 px e 1.440 px |
| Build do Worker via Wrangler `deploy --dry-run` | Passou; nenhum deploy executado |
| Inferência real Luna/Terra e iPhone físico | Não executados; pendentes |

A busca local também foi medida antes/depois em fotografias de kits existentes,
com rótulos documentais, não físicos. Em `kit544-04.webp`, o código 1023 apareceu
como candidato ambíguo em ambas as bases. Em `kit544-06.webp`, com duas peças na
foto inteira, ambas se abstiveram; o recorte manual recuperou 1023 como ambíguo.
A ampliação do catálogo **não demonstrou melhoria de reconhecimento nesse caso**.
Os resultados completos estão em `private/scanner-diagnostics/ai-baseline-local.json`
e `ai-expanded-local.json`. Os denominadores com referência mudam de 8 para 13
consultas ao ampliar a cobertura: não comparar essas taxas diretamente. Essas
fotos foram preparadas como contexto dos kits e não podem ser usadas no novo
ensaio de IA como tomadas inéditas. O resultado reforça a necessidade de separar
falha de recuperação, interpretação visual e fotografia de grupo.

O relatório `private/scanner-diagnostics/ai-validation.json` registra **zero
consultas reais à OpenAI, custo efetivo US$0 e zero casos físicos avaliados**.
Não existe estimativa medida de precisão, latência de IA ou custo por consulta.
Fotos repetidas de catálogo, transformações sintéticas e fotos de kits já usadas
como contexto não servem como novas tomadas de bancada.

Preparar `private/scanner-ai-cases.json`, uma lista com as quatro entradas abaixo,
substituindo caminhos e conferindo códigos com a peça física. `null` significa
peça desconhecida. Cada entrada precisa de `reviewer`, `physicalConfirmed:true`
e `newPhotoConfirmed:true` depois da conferência real; não marque antecipadamente.

```json
[
  {"id":"BR-1023","code":"1023","file":"private/bench/nova-1023.jpg","reviewer":"","physicalConfirmed":false,"newPhotoConfirmed":false},
  {"id":"BR-1016","code":"1016","file":"private/bench/nova-1016.jpg","reviewer":"","physicalConfirmed":false,"newPhotoConfirmed":false},
  {"id":"similar-confusable","code":null,"file":"private/bench/nova-semelhante.jpg","reviewer":"","physicalConfirmed":false,"newPhotoConfirmed":false},
  {"id":"unknown","code":null,"file":"private/bench/nova-desconhecida.jpg","reviewer":"","physicalConfirmed":false,"newPhotoConfirmed":false}
]
```

Na peça semelhante, preencher o código individual correto. O avaliador verifica
hashes contra referências, contextos e consultas repetidas. A verdade fica apenas
no avaliador, fora do prompt. `POST /api/scanner/avaliar`, exclusivo de admin,
com mesma origem e confirmações humanas, compara busca local, IA com recuperação
e IA com uma referência correta identificada entre as candidatas, sem informar
qual delas é a resposta. O endpoint operacional ignora IDs sugeridos pelo cliente.
A versão com referência conhecida é diagnóstico e nunca altera cadastros.

Para executar `--live`, fornecer ao avaliador somente a origem e uma sessão
administrativa de teste nas variáveis `SCANNER_EVALUATION_ORIGIN` e
`SCANNER_EVALUATION_COOKIE`, sem logs ou arquivos versionados. A chave continua
apenas no Worker. O comando por si só não cria uma sessão nem publica código.
O Worker de teste precisa ter este código e a IA habilitada; não testar o endpoint
novo na produção antiga. O relatório mede top-1/top-5, abstenções, respostas a
desconhecidas, tokens/custo por análise e tempo total; falhas são preservadas.

Faltam: chave/acesso efetivo aos modelos, ambiente de ensaio habilitado, fotos
novas BR-1023/BR-1016/semelhante/desconhecida com conferência física, revisão por
amostragem das importações e validação em iPhone físico (câmera, HEIC, retorno da
galeria, autenticação, equipe/admin e limites). Mocks e WebKit em desktop não
substituem o aparelho nem comprovam reconhecimento.

## Inserir a chave com segurança — ação manual pendente

Destino confirmado por `wrangler whoami`: conta
`agenciamarketingfigueroa@gmail.com`, ID `5b88069850032821b0f2270528b8d18a`.
O config agora fixa essa conta e o Worker **rochapro-interno**. Não foram lidos
nem modificados os outros segredos. `OPENAI_API_KEY` é opcional enquanto a IA
estiver desabilitada; não está em `secrets.required` para preservar a versão local.

No repositório `C:\Users\Felipe\Documents\GitHub\rocha-pro-auto`, execute:

```powershell
npx wrangler secret put OPENAI_API_KEY --config interno/wrangler.jsonc
```

Neste ambiente o Node empacotado não inclui `npx` no PATH. O equivalente, usando
as ferramentas locais já disponíveis, é:

```powershell
& 'C:\Users\Felipe\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' .tmp/cloudflare-tools/node_modules/wrangler/bin/wrangler.js secret put OPENAI_API_KEY --config interno/wrangler.jsonc
```

Digite/cole o valor **somente no campo interativo do Wrangler**, após conferir
conta e nome do Worker. Não inclua o valor no comando, chat, código ou logs.
Alternativa: Cloudflare → conta acima → Workers & Pages → rochapro-interno →
Settings → Variables and Secrets → Add → tipo **Secret**, nome `OPENAI_API_KEY`.
Gravar um segredo pode criar uma nova versão do Worker; este comando não foi
executado. A IA continuará desligada até ativar `SCANNER_AI_ENABLED` em uma etapa
de teste autorizada. `SCANNER_AI_TERRA_ENABLED` continua `false` por padrão.

No projeto OpenAI **Rocha Pro Scanner**, manter a Service Account dedicada e a
chave restrita à inferência em Responses, com os demais recursos sem permissão.
Essa configuração precisa ser conferida pelo proprietário na plataforma; não
foi afirmada como aplicada. Não habilitar uso administrativo, geração de imagens,
arquivos, busca, recarga automática ou ferramentas desnecessárias.

## Arquivos alterados

- `interno/src/scanner-ai.mjs`: recuperação, imagens, Responses, schema, validação e fallback.
- `interno/src/scanner-ai-budget.mjs`: reservas transacionais, orçamento, cotas, cache e telemetria.
- `interno/src/scanner-api.mjs`: endpoints autenticados de análise, avaliação e consumo.
- `interno/src/scanner-store.mjs`: ledger no Durable Object existente, sem migração.
- `interno/src/scanner-client.mjs` e `scanner-page.mjs`: botão opcional, sugestões e origem documental.
- `interno/src/scanner-vision.mjs`: conjunto ampliado para comparação, mantendo os limites de evidência existentes.
- `interno/wrangler.jsonc`: conta confirmada e flags desativadas.
- `scripts/extract_scanner_pdf.py` e `import_scanner_pdf.mjs`: extração rastreável e indexação documental.
- `scripts/prepare_scanner_contexts.mjs`: fotos contextuais e propostas de recorte com revisão obrigatória.
- `scripts/prepare_scanner.mjs`: integração dos manifestos no mesmo índice.
- `scripts/evaluate_scanner_ai.mjs`: ensaio cego dos três modos pelo backend autenticado.
- `scripts/evaluate_scanner_full.mjs`: seleção de índice/relatório por variável para comparar bases sem sobrescrever a anterior.
- `interno/src/scanner-ai.test.mjs` e `scripts/test_scanner_ai_browser.mjs`: testes de segurança, custos, fallback e interface.
- `scripts/scanner-registration-fixture.mjs`: superfície de câmera simulada para WebKit HTTP; apenas fixture, sem alterar a aplicação.
- `interno/scanner-ai.md`: este relatório e instruções de operação.
