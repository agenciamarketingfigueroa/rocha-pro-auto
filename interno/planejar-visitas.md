# Planejar visitas

Na Prospecção, selecione **Planejar visitas**. Filtre por município, região da Grande BH, prioridade, etapa ou visitas pendentes e selecione até oito empresas por roteiro. A data, a saída, o tempo de atendimento, uma primeira parada obrigatória e as janelas dos clientes orientam a sequência. Compromissos de visita já registrados para a data do roteiro preenchem uma janela inicial ao selecionar o cliente. Use a sede configurada, um endereço manual ou sua localização, mediante permissão. É possível voltar à origem, terminar no último cliente ou informar outro endereço.

O planejador compara os tempos e as distâncias nas vias e respeita a disponibilidade registrada ao sugerir a melhor sequência dentro desse limite. Também é possível mudar a ordem manualmente, medir essa ordem ou salvar sem estimativas. As sugestões mostram clientes já georreferenciados a até 8 km em linha reta e, quando a distância está indisponível, opções na mesma cidade. Cada inclusão é confirmada pela equipe.

Uma rota salva é privada para o usuário que a criou e pode ser retomada em outro aparelho com a mesma conta. **Navegar no Waze** abre a navegação por coordenada verificada ou a busca do endereço. O link HTTPS abre o site quando o aplicativo está ausente. O Google Maps fica como alternativa. O CRM não recebe posição, trânsito, ETA ou chegada do Waze. [Deep links do Waze](https://developers.google.com/waze/deeplinks)

O resultado da visita move o roteiro para a próxima parada e grava um evento na ficha existente. O resultado **Contato realizado** atualiza o histórico comercial de contato. Resultados como cliente fechado, visita adiada e parada pulada ficam registrados como visitas. A rota mantém os resultados ao editar ou recalcular as próximas paradas. O identificador de cada resultado e a revisão do roteiro impedem registros duplicados e protegem contra edições concorrentes.

## Mapas, custos e privacidade

| Opção | Adequação à Rocha Pro |
| --- | --- |
| Geoapify Free | Geocodificação, matriz de deslocamento, rota e mapa no mesmo serviço. A franquia publicada é de 3.000 créditos/dia e até 5 requisições/s, com uso comercial e atribuição. Os resultados de geocodificação podem ser guardados de acordo com os termos. [Preços](https://www.geoapify.com/pricing/) · [Créditos por operação](https://www.geoapify.com/pricing-details/) · [Uso e armazenamento](https://www.geoapify.com/) |
| openrouteservice | Matriz, roteamento e geocodificação com limites por serviço. A matriz padrão suporta até 3.500 combinações por consulta e as direções até 50 pontos. O mapa de apresentação exige configuração separada. [Planos](https://openrouteservice.org/plans/) · [Limites da API](https://openrouteservice.org/restrictions/) |
| Nominatim público | Geocodificação de uso leve, até uma requisição por segundo. A política restringe cargas em lote e desaconselha enviar material confidencial. Exige motor de rotas e mapa separados. [Política do serviço público](https://operations.osmfoundation.org/policies/nominatim/) |
| Hospedagem própria | Mais controle de dados e cotas. Exige servidor, atualização da malha viária, geocodificação, mapas e monitoramento separados. [Instalação do motor OSRM](https://project-osrm.org/docs/v5.24.0/api/) |

O projeto **RochaPro Visitas** usa o **Geoapify Free** com 3.000 créditos por dia e mensalidade de US$ 0. Seis visitas com retorno à origem usam 49 créditos de matriz e sete de roteamento em um percurso local típico, além do mapa e de até seis endereços ainda sem coordenadas. A geocodificação dos 132 clientes, se todos precisassem de uma única consulta bem-sucedida, custaria cerca de 132 créditos distribuídos conforme o planejamento. A cota, o custo final do mapa e o número de tentativas dependem do uso efetivo.

Os 132 leads originais têm endereço preenchido na fonte, e os links de pesquisa do Google Maps não contêm pares de coordenadas explícitos. O sistema preserva esses links, aceita coordenadas explícitas de links confiáveis e geocodifica sob demanda os endereços selecionados. Uma posição de baixa confiança pede revisão. A localização confirmada guarda fonte, confiança e autor. Alterar o endereço invalida a posição anterior para cálculo. A matriz recebe coordenadas. O geocodificador recebe somente o endereço necessário. O mapa e as estimativas são calculados sob demanda, e o Supabase guarda a ordem, os horários, as localizações confirmadas e os registros da visita. A posição pessoal é solicitada por ação explícita e só é persistida ao salvar a rota.

## Ativação e rollback

1. Após aprovação da implantação, aplique a migração incremental [014_prospecting_visits.sql](supabase/migrations/014_prospecting_visits.sql) no mesmo projeto que contém a migração 013. As tabelas novas usam RLS e a capacidade existente para verificar a sessão. Nenhum lead precisa ser duplicado nem reimportado.
2. Crie uma chave do projeto no Geoapify Free, confirme os termos e a atribuição e instale o segredo `VISIT_GEOAPIFY_KEY` no Worker. Configure o endereço completo confirmado da sede em `VISIT_BASE_ADDRESS` ou o ponto verificado em `VISIT_BASE_COORDINATES` no formato `lat,lon`. Endereço manual, sequência manual e Waze continuam disponíveis quando o provedor está indisponível.
3. Publique somente o código do Worker com a mesma configuração e os assets ativos. Verifique o cálculo e o mapa de uma rota pequena em produção e a abertura do Waze em um iPhone e um Android físicos. A validação local usa navegadores emulados e um provedor simulado.
4. Para desfazer, retome a versão anterior do Worker e preserve as tabelas e o histórico de visitas. A chave pode ser revogada no provedor se a integração precisar ser suspensa.

## Validação local

O bundle do Wrangler passou no Chrome e no WebKit com perfis simulados de Android e iPhone. O roteiro de seis paradas teve retorno à origem, ordem editada, uma parada pulada, retomada em outra sessão e novo contato registrado. Os testes validaram o link HTTPS do Waze e seu caminho no navegador, além da negativa de localização. O teste de banco confirmou o isolamento dos roteiros e o histórico sem duplicatas. A integração usa respostas simuladas do provedor para testar baixa confiança e falhas sem inventar estimativas.

## Produção em 29/12/2026

A migração 014 foi aplicada no Supabase de produção. A verificação confirmou RLS nas três tabelas novas, acesso autenticado pelo RPC e preservação dos 132 leads e 132 eventos existentes. O Worker `ee289a4e-cf6f-4a0c-960f-052a9090b5bc` publica o planejador. A versão de rollback é `e24a8194-7001-46e3-8a04-09d6840f15ed`.

O Geoapify real aceitou a geocodificação de um endereço público e devolveu matriz, rota de 7,748 km e mapa para seis pontos públicos de teste com retorno à origem. A tela em produção carregou a base da Prospecção e permitiu selecionar seis clientes em um rascunho. O rascunho foi descartado. O Supabase confirmou zero roteiros gravados pelo teste. O deep link do Waze foi validado em navegador. A abertura no aplicativo físico depende de conferência em cada aparelho.

A origem inicial está em **Endereço manual** até a equipe confirmar o endereço ou as coordenadas da sede. A opção de localização atual está disponível mediante permissão do aparelho.
