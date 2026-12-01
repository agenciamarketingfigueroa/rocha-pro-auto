# Central Pajero TR4 — 01/12/2026

## Endereços

- `/TR4/`: biblioteca, consulta guiada, kits, artigos, RochaPro e créditos ao TR4 Club.
- `/tr4-revisao/`: página anterior de kits e revisão, com conteúdo permanente e telefone comercial confirmado.
- `/tr4/`: alias em minúsculas da nova central `/TR4/`. `tr4-redirect.html` usa permalink do Jekyll, canonical, atualização imediata e preservação de query/hash pelo navegador. A versão sem barra `/tr4` recebe primeiro a barra final pelo servidor. A página de revisão fica em seu endereço próprio `/tr4-revisao/`. GitHub Pages não oferece configuração de HTTP 301 por rota; não se declara um 301 que o servidor não entrega.

A caixa `TR4` deve ser mantida no Git e nos links: o servidor de produção diferencia maiúsculas de minúsculas. Os assets anteriores acompanham `/tr4-revisao/assets/`; os geradores e links de artigos foram atualizados.

## Conteúdo e fontes

O acervo público foi obtido do Padlet [Pajero TR4 — Ajuda](https://padlet.com/offroadbrazil/pajero-tr4-ajuda-7oys875yt7yt1z1w), reunido por Kaleo Bortolin/offroadbrazil e a comunidade. O crédito de curadoria é do **TR4 Club**, com os links solicitados de Instagram, WhatsApp e fórum. A autoria dos documentos permanece com seus autores originais.

Dos 84 posts, 66 materiais técnicos foram selecionados: 48 PDFs, cinco imagens, dois documentos de referências de peças, dez vídeos e um site técnico. Contatos comerciais e parceiros ficaram fora da biblioteca, incluindo o concorrente indicado pelo usuário. Os 55 arquivos diretos responderam HTTP 200 em 01/12/2026. Vídeos e o site técnico mantêm os endereços indicados na coletânea.

Não há cópias dos manuais hospedadas no repositório. Cada cartão aponta ao arquivo original e ao post de origem como alternativa. As URLs públicas dos arquivos foram obtidas dos metadados e verificadas sem tokens temporários.

- `content/tr4-resources.json`: referências, títulos, formatos, seções e URLs.
- `content/tr4-library.mjs`: organização editorial, textos de seção, créditos e FAQ sobre a biblioteca.
- `content/tr4-support.json`: oito orientações documentais curtas, com fonte, edição, página impressa e página física do PDF.

## Consulta guiada

A busca funciona no navegador e não envia perguntas a um serviço externo. Não há IA generativa, API de diagnóstico nem promessa de responder qualquer dúvida. Ela localiza materiais por assunto e, quando existe correspondência de edição, apresenta uma orientação já revisada.

As oito orientações técnicas foram conferidas no **manual edição 2014.02**. Só são exibidas como orientação aplicável quando o ano informado é 2014. Para outros anos, a consulta indica os arquivos disponíveis e a necessidade de confirmar a aplicação. Um ano mencionado na pergunta que diverge do campo selecionado pede correção antes de mostrar a orientação.

Os anos dos demais PDFs são rótulos da coletânea. O PDF chamado 2002, por exemplo, tem metadados de criação de 2011; isso não confirma a edição. Nenhuma resposta técnica foi derivada desse arquivo. Para ampliar o suporte, ler a edição correspondente, registrar páginas e revisar os termos antes de incluí-la na lista de anos aplicáveis.

As fotografias, códigos e nomes dos 13 kits vêm exclusivamente do catálogo público. Cinco kits continuam identificados como sem fotografia. Preços, estoque, composição interna e equivalências não confirmadas ficam fora do portal. O WhatsApp comercial é `(31) 99198-3462`.

## SEO

O conteúdo principal e os links dos 66 materiais são HTML estático. Seções expansíveis funcionam sem JavaScript. Há uma H1, títulos próprios, descrição, URL canônica com caixa correta, Open Graph, Twitter Card, breadcrumbs, dados estruturados de coleção e listas, sitemap com ambas as URLs e ligações por home, modelos e artigos.

O texto distingue a consulta documental, a oferta de kits e a autoria do acervo. Não foram criados preços, ofertas, avaliações, autoria de manuais ou marcação de produto fictícios. A página de revisão mantém intenção comercial distinta do portal. O conteúdo sobre cada referência foi resumido editorialmente, sem reproduzir os manuais.

Referências de implementação: [conteúdo útil](https://developers.google.com/search/docs/fundamentals/creating-helpful-content), [redirecionamentos](https://developers.google.com/search/docs/crawling-indexing/301-redirects) e [regras de dados estruturados](https://developers.google.com/search/docs/appearance/structured-data/sd-policies). A implementação facilita rastreamento e interpretação; posição e indexação dependem do Google. Search Console não foi acessado.

## Gerar e verificar

```text
node scripts/build_tr4.mjs
node scripts/build_tr4_portal.mjs
node scripts/build_public_pages.mjs
node scripts/build_home.mjs
node scripts/test_tr4_portal.mjs
node scripts/test_tr4.mjs
node scripts/test_public_pages.mjs
node scripts/test_community_posts.mjs
python -m unittest discover -s scripts -p test_public_pages.py
```

Para testar a interface, servir a raiz em `http://127.0.0.1:4173` e executar `node scripts/test_tr4_portal_browser.cjs`. Usa Playwright e o Chrome local. `NODE_PATH` pode apontar aos módulos já instalados no runtime do Codex.

Verificados: 1440, 390 e 320 px; busca e filtros de 66 materiais; fontes e páginas das respostas; divergência de ano; ano sem manual; ausência de resultado; entradas escapadas; cotação, persistência e telefone; imagens; leitura sem JavaScript; 43 URLs no sitemap e âncoras locais. A prévia integrada estava indisponível; a inspeção visual foi feita nas capturas do Chrome local. Os relatórios e arquivos temporários de pesquisa ficam em `.tmp/tr4-research/`, excluídos do Git.
