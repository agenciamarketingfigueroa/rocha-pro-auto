# Scanner de peças — validação e limites

Relatório de 26/12/2026. O catálogo completo foi mantido na busca. A consulta visual continua exigindo conferência do código: os resultados abaixo **não aprovam o reconhecimento autônomo de peças na expedição**. Não houve sessão física com a Nathalia nem acesso a um iPhone real nesta execução.

## O que foi diagnosticado

- Havia esperas sem prazo final no carregamento do catálogo, abertura/reprodução da câmera, decodificação da foto e inicialização/inferência do modelo. Uma promessa que não terminasse também podia reter a fila de análises. A revisão de estabilidade limita essas etapas, descarta resultados antigos e mantém alternativas de captura e consulta. Isso corrige riscos observados no código; não identifica, sem logs do aparelho, qual deles ocorreu no Safari do usuário.
- O MobileNet genérico varia muito com o tamanho da peça no quadro, o fundo, a mão e o ângulo. As fotos do fornecedor não cobrem suficientemente o aspecto de peças na bancada. O teste reservado abaixo confirma essa limitação; aumentar a aceitação por similaridade produziria mais associações erradas.
- O código da peça não pode ser inferido de uma galeria compartilhada. As fotos azuis usadas nos kits 116 e 117 são idênticas, byte a byte, às dos kits 115, 554 e 555. As composições incluem `0912`, `0912A`, `PN11119` e `PN11118`, e o kit 115 não tem composição. As duas vistas azuis adicionadas como referências foram colocadas em quarentena, preservando arquivos e histórico. A conferência física ainda precisa estabelecer código, material e medidas; esses códigos permanecem separados.
- O clarão branco vinha da ordem de carregamento dos estilos. O tema crítico e a folha do scanner ficam no cabeçalho antes da primeira pintura. O teste de CSS atrasado valida o comportamento em telas de celular e computador.

## Cobertura do catálogo preparado

| Item | Quantidade |
| --- | ---: |
| Códigos pesquisáveis no catálogo combinado | 1.073 |
| Fichas de origem Borrachas Rocha | 754 |
| Kits preservados | 786 |
| Referências visuais ativas | 608 |
| Códigos com foto individual ativa | 606 |
| Códigos sem foto individual | 467 |
| Códigos presentes nas composições dos kits | 576 |
| Códigos das composições com foto individual | 199 |
| Códigos com alguma dimensão estruturada | 233 |
| Códigos sem dimensões estruturadas | 840 |
| Códigos sem material informado | 319 |
| Referências que usam apenas vetor neural | 24 |
| Referências com segunda representação do objeto | 590 |

Esses números descrevem o acervo disponível neste checkout e não a precisão de reconhecimento. Uma dimensão presente não significa ficha completa nem tolerância conhecida. A fila administrativa apresenta as lacunas para revisão humana; ela não completa dados por suposição. O cadastro persistido no Worker pode conter revisões posteriores à preparação local.

## Avaliação com fotografias reservadas

O avaliador percorre as **608 referências**, sem limitar o catálogo aos códigos de teste. O conjunto contém 14 fotografias originais distintas por SHA-256, nunca inscritas como referências: oito de peças com foto cadastrada (`1023` e `5021`), cinco de uma peça catalogada sem referência visual (`0840`) e uma de associação documental ambígua (bucha azul). Os rótulos vêm de fichas de kits; a Nathalia ainda precisa confirmar fisicamente a verdade de bancada. O SHA detecta arquivos iguais, mas não comprova independência entre tomadas quase idênticas.

| Positivos com referência visual | Consultas | Primeira correta | Correta entre três | Primeira incorreta | Sem correspondência |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fotografias inteiras, sem ajuste | 8 | 1 | 1 | 1 | 6 |
| As mesmas fotografias, com recorte manual do objeto | 8 | 2 | 2 | 2 | 4 |

Os denominadores incluem as abstenções. Os recortes são comparações pareadas das mesmas oito fotografias e não oito novas tomadas. Nenhum desses resultados teve indicação de sugestão única firme; a interface ainda exige conferência. O recorte recuperou outra vista de `1023`, mas também produziu alternativas incorretas em outras peças. Ele melhora o enquadramento e **não resolve sozinho a precisão**. A segunda representação normalizada, usada conservadoramente apenas para reordenar candidatos já aceitos, não alterou esses acertos.

| Controle catalogado sem foto (`0840`) | Consultas | Rejeitadas | Alternativas de outros códigos |
| --- | ---: | ---: | ---: |
| Fotografias inteiras | 5 | 5 | 0 |
| As mesmas fotos, recortadas | 5 | 3 | 2 |

É um único código sem referência, não uma amostra representativa de peças desconhecidas. A bucha azul foi consultada, permaneceu sem correspondência e ficou fora dos denominadores de acerto, porque a associação documental é conflitante. Não há evidência suficiente para declarar o caso 116 resolvido.

O teste de exposição reduzida por software fica em grupo separado no JSON. Ele não comprova desempenho em iluminação física ruim. Medidas de diâmetros semelhantes são verificadas por testes de lógica e pelos dados do catálogo; ainda faltam fotografias independentes de peças medidas fisicamente para aferir essa diferenciação.

## Controles de rejeição em todo o índice

Cada uma das 608 referências foi usada em um controle diagnóstico, removendo antes da busca o próprio código, a família visual transitiva e os vetores byte a byte idênticos. Foram obtidas **81 rejeições, 427 respostas com alternativas e 100 sugestões únicas**. Todas as respostas positivas são indevidas nesse controle, pois o alvo foi retirado.

Essas consultas derivam das próprias referências e **não medem rejeição de objetos inéditos do mundo real**. Elas revelam, porém, que o modelo genérico encontra peças parecidas com facilidade e não sustenta confirmação automática. O teste de identidade, que consulta uma referência no próprio índice, também é apenas verificação de integridade e fica separado da avaliação reservada.

## Desempenho observado

A medição usa Chrome headless no Windows, WebGL e GPU NVIDIA RTX 2060. Ela não representa o Safari de um iPhone. O modelo foi carregado de arquivos locais para a memória; o tempo não inclui download pela rede do celular.

| Medição local | Resultado aproximado |
| --- | ---: |
| JSON privado do índice preparado | 1,51 MB |
| Vetores neurais decodificados, duas representações | 613.376 bytes |
| Software e pesos públicos do modelo | 4,83 MB |
| Inicialização local do modelo e runtime | 1 s |
| Busca no índice completo: mediana / p95 | 6,4 ms / 6,9 ms |
| Inferência por consulta: mediana / p95 | 24 ms / 36 ms |
| Primeira inferência, com compilação WebGL | 4,0 s |

As consultas de avaliação incluem até duas inferências sequenciais. Os tempos completos do script incluem decodificação, amostragem e transporte de pixels do Playwright; não devem ser apresentados como latência da interface de produção. Após aquecimento, 20 inferências adicionais mantiveram o mesmo número de tensores e bytes reportados pelo TensorFlow. Isso não comprova ausência de vazamentos no Safari nem mede toda a memória do navegador.

Não foi demonstrado gargalo na busca linear desses 608 vetores no computador. Por isso, não há justificativa medida para enviar fotos privadas a um serviço externo ou contratar uma busca paga. A inicialização e as características do aparelho precisam ser medidas no iPhone; o ganho mais necessário para reconhecimento é o acervo físico validado, combinado com características e medidas verificadas.

## Reprodução e evidências

Execute na raiz do repositório, com o modelo, as fotos privadas e os assets preparados:

```sh
node --test scripts/scanner_evaluation_core.test.mjs
node scripts/evaluate_scanner_full.mjs
```

O script usa Chrome e Playwright já instalados, processa tudo localmente, bloqueia HTTP externo e não grava cadastro, estoque, composição ou pedidos. `ROCHA_PLAYWRIGHT_PATH` e `ROCHA_CHROME_PATH` permitem indicar as instalações locais. As imagens originais permanecem intactas. O resultado detalhado fica em `private/scanner-diagnostics/full-catalog-validation.json`, com hash do índice, fotografias e recortes usados, códigos retornados, tempos e limitações. Esse arquivo e as fotos permanecem fora do Git.

Os testes de fluxo e integração do navegador verificam comportamento e autorização. Fotos já inscritas e imagens sintéticas usadas nesses testes não contam como prova de precisão. A execução de largura de 390 px também não equivale a um teste no Safari físico.

## Verificação funcional desta revisão

- **184 testes de código aprovados**, incluindo scanner, importação, planejamento, guardas de avaliação e as áreas existentes: autenticação, sessão, Supabase, expedição, estoque, compras, vendas e TV. Foi normalizada a leitura de quebras de linha no gerador de clientes para manter o mesmo resultado em Windows e evitar alterações indevidas no arquivo gerado.
- **Fluxo de câmera e análise no navegador aprovado:** câmera nativa/galeria, captura manual com quadro inteiro, prévia e recorte antes da análise, automático opcional, timeout do automático mantendo captura disponível, JPEG/PNG/WebP, JPEG de 24 MP reduzida, arquivo inválido/grande, cancelamento e retorno atrasado do seletor, resultado ausente e registro de bancada.
- **Falhas injetadas aprovadas:** conexão sem resposta, sessão expirada, JSON incompleto, permissão recusada ou nunca respondida, liberação tardia da câmera, GPU sem resposta, bloqueio de fila e descarte de respostas de fotos antigas. Esses são ensaios controlados, não logs de um Safari físico.
- **Consulta e planejamento aprovados:** uma medida documentada separa diâmetros, confirmação preserva código/sufixo, kits mostram uso e saldo, etiqueta usa o código confirmado e componentes compartilhados não são consumidos duas vezes. Editar contagens invalida a simulação e exige reconfirmação. Nenhuma requisição grava estoque ou fotos durante a consulta.
- **Worker local autenticado com acervo real aprovado:** 1.073 códigos, 608 referências, transporte dos 590 vetores normalizados, 24 JPEGs neurais sem contorno decodificadas, 28 referências de aparência compartilhada, inferência local, confirmação e consulta de composição/galeria/saldo indisponível. A sessão efêmera local não comprova a atualização do estoque de produção no Supabase.
- **Carregamento visual aprovado:** primeira pintura já escura e formatada com CSS atrasado por 600 ms, em 390 e 1.440 px. Fluxos também verificados sem overflow em 360/390 px.

As capturas de tela e artefatos funcionais ficam em `.tmp/scanner-live-qa/`, `.tmp/scanner-loading-qa/`, `.tmp/scanner-workbench-qa/` e `.tmp/scanner-catalog-qa/`. Os scripts correspondentes estão versionados; fotos privadas e credenciais efêmeras não foram incluídas no Git.

## O que falta para aprovação de bancada

1. **iPhone real:** registrar modelo e iOS; abrir pelo domínio HTTPS da Central; testar permissão concedida/negada, câmera nativa, galeria, cancelamento, recorte, JPEG/PNG/WebP, HEIC quando o aparelho conseguir decodificar, foto grande, retorno após bloquear o telefone, rede lenta/interrompida e sessão expirada. Conferir que toda tentativa termine ou permita repetir com mensagem clara. Medir primeiro uso e uso aquecido.
2. **Verdade física com a Nathalia:** selecionar peças avulsas representativas do acervo inteiro, incluindo pares visualmente semelhantes com diâmetros diferentes, materiais diferentes e itens sem referência. Anotar código exato, origem e medidas verificadas antes de consultar o scanner. Reservar novas tomadas, com diferentes fundos e luz, sem inscrevê-las durante o teste.
3. **Contagem de resultados:** registrar primeira sugestão, três primeiras, nenhuma correspondência, erro, tempo e código confirmado. Separar acerto exato de apenas família visual e rejeição correta de falso positivo. Apresentar os denominadores por condição; não misturar fotos repetidas, recortes e transformações sintéticas como novas observações.
4. **Kits e estoque reais:** confirmar uma peça autenticada, conferir todos os kits e quantidades da composição, horário do saldo e prioridade de zerados/baixo estoque. Testar indisponibilidade da fonte. Conferir planejamento com contagem física conhecida e componentes compartilhados, sem alterar saldos.

O catálogo não é reduzido ao lote de bancada. Fotografias novas só entram como referência após confirmação administrativa explícita; sugestão do scanner e resultado de avaliação não validam código automaticamente.
## Incidente 1023 · KIT10544

Na leitura autenticada da produção, o índice estava na versão 1, com 1.073 códigos e 612 referências. A ficha e a especificação de 1023 estavam na revisão 1. Os quatro JPEGs abriram nas URLs autenticadas e seus tamanhos e hashes coincidiram com o cadastro. A frontal, a lateral e a diagonal estavam como detalhe, com `wholePiece: false`, embedding RGB válido e sem descritor de forma ou embedding normalizado. A vista de furo estava justificada como não aplicável e a quinta imagem permanecia no detalhe adicional. A API já entregava os registros ao cliente com `vistas=1`. O filtro de escopo da busca inteira excluía as quatro imagens.

Em cópia local do índice, reclassificamos para o ensaio somente as três fotos em que a peça aparece inteira. Todas produziram descritor de forma e embedding RGB. O recorte automático produziu embedding normalizado para frontal e lateral. Em ensaio com uma foto salva retirada por vez, lateral e diagonal indicaram a outra como possibilidade da 1023. O ensaio equivalente com a frontal se absteve. O detalhe adicional permaneceu no índice de detalhes.

Três arquivos de fotos do KIT10544 distintos dos JPEGs de cadastro retornaram 1023 como primeira possibilidade no índice completo. As referências anteriores do acervo explicaram esses resultados. Ao retirá-las, as três consultas ficaram sem resultado com as fotos recém-reclassificadas, o que limita a conclusão sobre novos ângulos e fundos. O teste com a peça semelhante 1030 e com a 9017 sem referência se absteve. As fotos disponíveis têm associação documental com os kits. A prova de bancada com novas tomadas fisicamente conferidas e um iPhone real permanece pendente.

O cálculo compara a forma e o RGB originais com o embedding de enquadramento normalizado. Um código fora da lista RGB pode entrar como possibilidade somente se a mesma referência tiver forma próxima, embedding normalizado forte e RGB sem conflito forte. Esse caminho nunca produz sugestão firme. O diagnóstico técnico da consulta manual contém apenas contagens, escopo e estado da busca.

Na versão de produção `09ec97d2-5b30-4746-a8be-d1bb63c7c60a`, as quatro fotografias salvas de 1023 foram revistas visualmente e passaram a servir à busca por peça inteira. A quinta posição do formulário passou a aceitar uma vista completa. A operação corrigiu a classificação e as representações das fotos existentes. Com uma foto de consulta de KIT10544 diferente dos quatro JPEGs cadastrados, o scanner publicado mostrou 1023 como primeira possibilidade e exibiu o kit. No índice local, a retirada de cada foto cadastrada por vez recuperou 1023 em duas das quatro consultas.

Na análise manual, semelhanças fracas podem aparecer como **Fotos parecidas para comparar** quando a busca principal se abstém. No controle 9017, sem referência própria, a lista mostrou outros códigos com aviso de semelhança baixa. A confirmação física continua necessária.
