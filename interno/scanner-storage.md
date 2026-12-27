# Armazenamento fotográfico do scanner

Revisão de 26/12/2026. A arquitetura existente foi preservada: referências importadas em assets privados e novas fotos conferidas no mesmo Durable Object SQLite `ScannerReferences`. Não há imagens no Supabase nem serviço externo de fotos.

## Padrão e previsão para todo o catálogo

São quatro vistas por código: frontal, lateral, inclinada a 45° e detalhe do furo/interior/característica. Uma quinta foto de detalhe é opcional. Uma vista marcada como não aplicável exige justificativa; o progresso não inventa ângulos para fotos antigas. Fotos de detalhe continuam identificadas como detalhes no índice.

A compressão continua limitada a **100 KiB de JPEG por foto** e **800 px na maior dimensão**, removendo metadados EXIF. O cálculo conservador acrescenta 8 KiB por foto para vetores e metadados, 2 KiB por código e reserva de 20% para páginas/índices SQLite. A reserva é uma estimativa operacional, não uma medição nem previsão de fatura.

| Catálogo de 1.073 códigos | Quatro fotos | Cinco fotos |
| --- | ---: | ---: |
| Fotografias | 4.292 | 5.365 |
| JPEGs no limite, bytes | 439.500.800 | 549.376.000 |
| Vetores/metadados provisionados, bytes | 37.357.568 | 46.147.584 |
| Total com reserva de 20%, bytes | **572.230.042** | **714.628.301** |
| Total aproximado, GB decimais | 0,572 | 0,715 |

É o orçamento para novas fotos guiadas de todos os códigos, antes de descontar vistas não aplicáveis e sem supor que as fotos atuais cumpram esse padrão. Substituições removem a imagem anterior que deixou de ser referência ativa; fotos de consultas comuns não são armazenadas. Metadados de revisão, operação e estrutura SQLite podem fazer o uso real divergir da estimativa; o painel mostra a medição real.

## Uso observado e indicador

O preparo atual contém **608 JPEGs importadas**, totalizando **10.490.488 bytes**, mais **1.087.925 bytes** de metadados/vetores das referências. Esses números são dos assets privados locais preparados; não são uso do banco SQLite nem uso de toda a conta Cloudflare.

**Andamento do acervo → Armazenamento e previsão** lê o tamanho real do objeto por `storage.sql.databaseSize`, soma os blobs das imagens em páginas pequenas e informa o horário. A paginação evita carregar centenas de megabytes de fotos de uma vez na memória do Worker. O indicador avisa a partir de **80%**, com aviso reforçado a partir de **90%** do limite ou orçamento exibido. Não há porcentagem de espaço livre da conta inteira: outros objetos, projetos e limites diários não foram somados.

O ensaio de integração local usou SQLite real com três fotos sintéticas e mediu 57.344 bytes. Esse ensaio verifica a medição, não representa o consumo da produção. O uso de produção deve ser lido no painel autenticado após a publicação.

## Plano Cloudflare e limites

**O plano atual da conta permanece não confirmado.** A tentativa de consultar metadados da conta foi bloqueada pela permissão de rede e não foi concluída. Nenhuma configuração, assinatura ou cobrança foi alterada.

A documentação da Cloudflare informa 5 GB totais para SQLite no Workers Free e 10 GB por objeto no Paid; a seção de esgotamento também cita 1 GB por objeto no Free. Por prudência, sem plano confirmado o painel usa um **orçamento conservador de 1.000.000.000 bytes por objeto**, identificado claramente como orçamento, e não como cota verificada da conta. [Limites oficiais de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/).

A franquia e cobrança de armazenamento são separadas dos limites de linhas lidas/escritas e requisições. O painel não contrata recursos nem garante gratuidade. [Preços oficiais de SQLite em Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).

Depois de um operador confirmar o plano no painel Cloudflare, as variáveis opcionais `SCANNER_STORAGE_PLAN` (`free` ou `paid`) e `SCANNER_STORAGE_PLAN_VERIFIED_AT` podem registrar essa confirmação. Sem data válida, o plano continua desconhecido. `SCANNER_STORAGE_BUDGET_BYTES` permite um orçamento operacional explícito. Esta revisão não criou nem alterou essas variáveis.

## Verificação

`scanner-storage.test.mjs` verifica as duas projeções completas, limites de entrada, ausência de medição, plano não confirmado, alertas de 80/90%, progresso por ângulo/NA, invalidação de referências retiradas ou com escopo incorreto, filtros de kits zerados/baixos sem somar anúncios repetidos e separação entre quarentena, aparência compartilhada e assets privados. O ensaio de integração do Worker verifica a leitura SQLite real e a autorização administrativa.
