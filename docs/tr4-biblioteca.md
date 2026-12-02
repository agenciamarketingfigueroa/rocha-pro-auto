# Central Pajero TR4 — 01/12/2026

## Endereços

- `/TR4/`: biblioteca, consulta guiada, kits, artigos, RochaPro e créditos ao TR4 Club.
- `/tr4-revisao/`: página anterior de kits e revisão, com conteúdo permanente e telefone comercial confirmado.
- `/tr4/`: alias em minúsculas da nova central `/TR4/`. `tr4-redirect.html` usa permalink do Jekyll, canonical, atualização imediata e preservação de query/hash pelo navegador. A versão sem barra `/tr4` recebe primeiro a barra final pelo servidor. A página de revisão fica em seu endereço próprio `/tr4-revisao/`. GitHub Pages não oferece configuração de HTTP 301 por rota; não se declara um 301 que o servidor não entrega.

A caixa `TR4` deve ser mantida no Git e nos links: o servidor de produção diferencia maiúsculas de minúsculas. Os assets anteriores acompanham `/tr4-revisao/assets/`; os geradores e links de artigos foram atualizados.

## Conteúdo e fontes

O acervo público foi obtido do Padlet [Pajero TR4 — Ajuda](https://padlet.com/offroadbrazil/pajero-tr4-ajuda-7oys875yt7yt1z1w), reunido por Kaleo Bortolin/offroadbrazil e a comunidade. O crédito de curadoria é do **TR4 Club**, com os links solicitados de Instagram, WhatsApp e fórum. A autoria dos documentos permanece com seus autores originais.

Dos 84 posts, 66 materiais técnicos foram selecionados: 48 PDFs, cinco imagens, dois documentos de referências de peças, dez vídeos e um site técnico. Contatos comerciais e parceiros ficaram fora da biblioteca, incluindo o concorrente indicado pelo usuário. Os 55 arquivos diretos responderam HTTP 200 em 01/12/2026. Vídeos e o site técnico mantêm os endereços indicados na coletânea.

As 66 referências da coletânea original continuam vinculadas aos arquivos e posts de origem, sem tokens temporários. O pacote de manuais técnicos fornecido à RochaPro em 01/12/2026 acrescenta 70 PDFs locais, em `assets/tr4-manuais/`. São 93 arquivos de origem, dos quais 23 são cópias idênticas entre as identificações de ano. A deduplicação usa SHA-256 e conserva os nomes e as identificações de todas as origens no manifesto.

A biblioteca agora tem **136 materiais**, sendo 118 PDFs. Os 70 PDFs locais somam **2.404 páginas**; **2.370 páginas com texto extraível** entram na busca. As demais folhas permanecem integralmente nos PDFs e podem ser consultadas ao abrir o documento.

- `content/tr4-resources.json`: referências, títulos, formatos, seções e URLs.
- `content/tr4-library.mjs`: organização editorial, textos de seção, créditos e FAQ sobre a biblioteca.
- `content/tr4-support.json`: oito orientações documentais curtas, com fonte, edição, página impressa e página física do PDF.
- `content/tr4-technical.json`: títulos, sistemas, identificações do acervo, contagens, nomes originais e SHA-256 dos PDFs locais.
- `content/tr4-technical-summary.json`: contagens da importação.
- `content/tr4-products.mjs`: seleção dos kits disponíveis nas páginas da TR4, com exclusão dos KIT10923 e KIT10463 conforme orientação comercial.
- `content/marketplace.mjs`: anúncios do Mercado Livre por código de kit, fornecidos pela RochaPro. Os botões aparecem na central `/TR4/` e em `/tr4-revisao/` somente para kits com link cadastrado. Para incluir os próximos anúncios, adicione o código e a URL e regenere ambas as páginas. O estilo amarelo com texto preto fica em `assets/mercado-livre.css`.
- `data/tr4-page-index.json`: texto por folha, documento, página física e numeração impressa quando identificada no cabeçalho/rodapé. Carregado apenas ao pesquisar.
- `scripts/import_tr4_manuals.py`: importação reproduzível com `pypdfium2`; preserva os bytes dos PDFs e rejeita nomes/formatos inesperados no pacote.

## Consulta guiada

A busca funciona no navegador e não envia perguntas a um serviço externo. Localiza materiais por título e procura o assunto no texto das páginas dos manuais técnicos. Os resultados mostram um trecho extraído, nome do PDF, identificação do acervo, página física e, quando encontrada no documento, página impressa. Os links usam `#page=N`; o navegador/visualizador de PDF é responsável por respeitar esse destino. As orientações resumidas continuam sendo as oito já revisadas.

Há filtros de seção, sistema e ano do acervo. Os anos 2003–2005, 2008–2009 e 2010 seguem os nomes do pacote; não foram tratados como homologação de aplicação. Um PDF idêntico encontrado em duas identificações aparece uma vez, com ambas. O capítulo de torque identificado como 2010 informa treinamento de março de 2004, e o arquivo elétrico identificado como 2008–2009 tem capa de 2007; essas diferenças aparecem nos cartões.

As oito orientações técnicas foram conferidas no **manual edição 2014.02**. Só são exibidas como orientação aplicável quando o ano informado é 2014. Para outros anos, a consulta indica os arquivos disponíveis e a necessidade de confirmar a aplicação. Um ano mencionado na pergunta que diverge do campo selecionado pede correção antes de mostrar a orientação.

Os anos dos demais PDFs são rótulos da coletânea. O PDF chamado 2002, por exemplo, tem metadados de criação de 2011; isso não confirma a edição. Nenhuma resposta técnica foi derivada desse arquivo. Para ampliar o suporte, ler a edição correspondente, registrar páginas e revisar os termos antes de incluí-la na lista de anos aplicáveis.

As fotografias, códigos e nomes dos 11 kits vêm exclusivamente do catálogo público. Três kits continuam identificados como sem fotografia. Preços, estoque, composição interna e equivalências não confirmadas ficam fora do portal. O WhatsApp comercial é `(31) 99198-3462`.

## SEO

O conteúdo principal e os links dos 136 materiais são HTML estático. Seções expansíveis funcionam sem JavaScript. Há uma H1, títulos próprios, descrição, URL canônica com caixa correta, Open Graph, Twitter Card, breadcrumbs, dados estruturados de coleção e listas, sitemap com ambas as URLs e ligações por home, modelos e artigos.

O texto distingue a consulta documental, a oferta de kits e a autoria do acervo. Não foram criados preços, ofertas, avaliações, autoria de manuais ou marcação de produto fictícios. A página de revisão mantém intenção comercial distinta do portal. O conteúdo sobre cada referência foi resumido editorialmente, sem reproduzir os manuais.

Referências de implementação: [conteúdo útil](https://developers.google.com/search/docs/fundamentals/creating-helpful-content), [redirecionamentos](https://developers.google.com/search/docs/crawling-indexing/301-redirects) e [regras de dados estruturados](https://developers.google.com/search/docs/appearance/structured-data/sd-policies). A implementação facilita rastreamento e interpretação; posição e indexação dependem do Google. Search Console não foi acessado.

## Gerar e verificar

### Apresentação no celular

Os ajustes de alinhamento da central estão limitados a `@media(max-width:760px)`, com base em `assets/tr4-portal.css` e acabamento compartilhado em `content/interface.mjs`. A hero usa título menor, textos centralizados e duas ações lado a lado, com fonte de 14 px. Os kits mantêm duas colunas inclusive em 320 px; as fotos ficam em áreas quadradas com `object-fit: contain`, espaçamento interno e contenção no box. O cabeçalho mantém logo à esquerda e botão de contato à direita; o menu horizontal e o caminho da página ficam ocultos apenas no mobile da TR4.

Após aprovação da TR4, o padrão mobile foi estendido às demais páginas e ferramentas internas. Os cantos de 12 px e o novo botão de contato também são usados no desktop; a centralização e a compactação da hero permanecem restritas ao mobile. A inclusão de novos anúncios é uma atualização de conteúdo independente do layout.

```text
python scripts/import_tr4_manuals.py "caminho/do/pacote.zip"
node scripts/build_tr4.mjs
node scripts/build_tr4_portal.mjs
node scripts/build_public_pages.mjs
node scripts/build_home.mjs
node scripts/test_tr4_portal.mjs
node scripts/test_tr4_manuals.mjs
node scripts/test_tr4.mjs
node scripts/test_public_pages.mjs
node scripts/test_community_posts.mjs
python -m unittest discover -s scripts -p test_public_pages.py
```

Para testar a interface, servir a raiz em `http://127.0.0.1:4173` e executar `node scripts/test_tr4_portal_browser.cjs`. Usa Playwright e o Chrome local. `NODE_PATH` pode apontar aos módulos já instalados no runtime do Codex.

Verificados: 1440, 390 e 320 px; busca e filtros de 136 materiais; integridade dos 70 PDFs; 2.370 registros de páginas; códigos de falha, pesquisa por componentes e distinção entre página física e impressa; filtros de sistema e identificação do ano; recuperação após falha no carregamento do índice; fontes e páginas das oito orientações; divergência de ano; ausência de resultado; entradas escapadas; cotação, persistência e telefone; imagens e leitura sem JavaScript. A inspeção visual foi feita nas capturas do Chrome local e em páginas renderizadas dos PDFs. Os relatórios e arquivos temporários ficam em `.tmp/tr4-research/` e `.tmp/tr4-technical/`, excluídos do Git.
