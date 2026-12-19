# Dashboard de Eventos — Central de Monitoramento (demonstração)

> **DEMONSTRAÇÃO — dados fictícios.** Esta é uma versão de portfólio de um sistema que desenvolvi para uma
> central de monitoramento 24h (CFTV, alarmes e análise de vídeo com IA). Todos os clientes, obras, unidades,
> endereços, coordenadas, contas, câmeras, ordens de serviço, temperaturas e números exibidos foram **inventados**.
> Nenhum dado real de clientes ou da empresa está neste repositório.

**🌐 Ver a demonstração online:** https://magnolima90.github.io/dashboard-eventos-demo/

![Captura de tela do painel](docs/screenshot.png)

## O que é

Um painel web estático usado pela equipe da central e pelos clientes para acompanhar, em um só lugar:

- o **mapa operacional** das unidades monitoradas (situação de cada obra e unidade, câmeras offline, link de internet, câmeras térmicas, O.S. abertas);
- os **indicadores de eventos** de CFTV/IA (últimas 24 h, 30 dias, mês a mês, dia × hora, tipos de evento, EPI, reconhecimento);
- uma **visão de parede** para a TV da central, com **modo TV** que alterna sozinho entre as telas;
- as **ordens de serviço** de manutenção técnica (abertas × fechadas, tempo de atendimento, pendências por idade);
- os **relatórios de monitoramento de obra** (semanais por obra e um **relatório diário com todas as obras**);
- um **portal do cliente**, em que cada cliente vê apenas as próprias obras.

Na versão original o site fica atrás de um login (com sessão por cliente) e os dados vêm de funções de servidor e de
rotinas de automação. Nesta demonstração tudo é estático: os dados ficam em arquivos JSON fictícios e o login foi
trocado por um botão **“Entrar como cliente demo”**. As datas dos dados fictícios são deslocadas ao abrir a página, para terminarem
no dia da visita: assim as telas de “hoje”, “24 horas” e a visão de parede funcionam em qualquer data.

## Funcionalidades

- **Filtro global**: período (hoje, 7 dias, 30 dias, tudo ou um mês) e obra numa barra fixa no topo, valendo para todas as seções, o mapa e a visão de parede; nenhum número é fixo, tudo é contado na base de eventos.
- **Visão de parede (NOC/TV)**: situação de cada obra (crítico, atenção, saudável) pelas mesmas regras do mapa e das O.S., mapa com as obras, fila de O.S. fora do SLA, últimos eventos e gráfico por hora; zoom do texto, tela cheia e relógio.
- **Modo TV** (`?visao=parede&tv=1`): sem menu, tema escuro, alterna a cada 30 s entre visão de parede, mapa e O.S., mostrando no rodapé até quando vão os dados de cada fonte.
- **Mapa operacional (Leaflet)**
  - um círculo por obra (cor = situação nas últimas 24 h, tamanho = eventos do período); ao clicar, o mapa aproxima e abre o resumo da obra (eventos, O.S. abertas e fora do SLA, câmeras online, O.S. mais antigas);
  - marcador próprio para as **câmeras térmicas**, com a temperatura atual e o gráfico de 24 h;
  - **link de internet** de cada unidade (roteador ou satélite) e situação “link offline”;
  - marcadores por categoria (base, estação, canteiro, outras instalações) com anel de situação: crítica, câmeras offline, O.S. aberta, normal ou sem informação;
  - agrupamento de marcadores (*clustering*) que herda a situação mais grave do grupo;
  - **mapa de calor** por unidades, ordens de serviço (com período de 7/15/30 dias ou personalizado), equipamentos com problema, temperatura atual das câmeras térmicas e alertas de temperatura;
  - camada de **municípios do IBGE** com contagem de unidades e filtro por clique;
  - filtros por cliente, região, município, situação e qualidade da coordenada, busca textual e KPIs clicáveis;
  - painel lateral com detalhe da unidade (câmeras online/offline, O.S., temperatura com gráfico de 24 h);
  - aba de **georreferenciamento** para corrigir posições (clique no mapa ou busca de endereço no Nominatim), salvas no navegador e exportáveis em CSV;
  - mapas base OpenStreetMap, escuro, satélite e relevo; modo tela cheia.
- **Indicadores de eventos** (gráficos Apache ECharts): KPIs, eventos por obra, pontos de atenção automáticos, tendência das últimas 24 h e 30 dias, eventos por mês com comparativo, mapa de calor dia × hora, tipos de evento com filtro cruzado, EPI item a item, reconhecimento de pessoas e veículos e funil de status.
- **Ordens de serviço**: abertas, em atendimento e fora do SLA agora, fechadas no mês, tempo médio de atendimento, obras com mais O.S. abertas, O.S. por técnico, abertas × fechadas por dia e lista pesquisável com exportação em CSV. O portal do cliente usa uma versão mais simples, com motivos e pendências por idade.
- **Relatórios de obra** embutidos (rondas, matriz setor × dia, ocorrências registradas, detecções de IA) e **relatório diário consolidado** (resumo do dia de todas as obras + registros de cada uma; na versão original é um PDF gerado e publicado automaticamente todo dia).
- **Exportação**: relatório para impressão/PDF pelo navegador e planilha **.xlsx** por base (SheetJS); CSV de correções de coordenadas.
- Regra única de cor (vermelho = crítico, amarelo = atenção, verde = normal, azul = informativo), tema claro/escuro, filtros sincronizados com a URL, layout para celular e para telas largas e baixas, navegação por teclado e respeito a “movimento reduzido”.

## Tecnologias

- HTML, CSS e JavaScript puro (sem framework e sem etapa de build)
- [Apache ECharts](https://echarts.apache.org/) 6 para os gráficos (em `vendor/`), com tema próprio que acompanha o claro/escuro
- [Leaflet](https://leafletjs.com/) 1.9.4, Leaflet.markercluster 1.5.3 e Leaflet.heat 0.2.0 (em `vendor/`)
- [SheetJS](https://sheetjs.com/) para exportar planilhas (em `vendor/`)
- Malha municipal do **IBGE** (dado público) em `geo/municipios-ne.json`
- Mapas: OpenStreetMap, Esri World Imagery e OpenTopoMap
- Na versão original: funções *serverless* para autenticação e entrega dos dados por cliente, e scripts em Python para gerar os relatórios e consolidar as exportações

## Estrutura

```
index.html               painel principal (mapa, eventos, O.S., relatórios de obra)
cliente.html             portal do cliente (entrada simulada)
js/dados.js              base de eventos, filtro global e regras de situação (iguais em todas as telas)
js/graficos-eventos.js   gráficos de eventos (ECharts) · js/tema.js: tema e cores dos gráficos
js/modo-tv.js            modo TV · visao-parede.js/.css: visão de parede
mapa-operacional.js/.css mapa operacional
os-sync.js/.css          seção de ordens de serviço do painel
ordens-servico.js/.css   seção de ordens de serviço do portal do cliente
data/                    eventos, unidades, O.S., temperaturas e links de internet (fictícios)
obras/                   obras.js + relatórios de obra fictícios (imagens SVG ilustrativas)
assets/                  logo neutro, favicon e selo de demonstração
vendor/, geo/            bibliotecas de terceiros e malha do IBGE
```

Dados fictícios incluídos: 8 clientes, 27 unidades (com 2 sem coordenada para exercitar o fluxo de georreferenciamento),
cerca de 13 mil eventos em 12 meses, 152 ordens de serviço (19 abertas, 129 fechadas, 4 canceladas), 6 câmeras térmicas,
links de internet de 23 unidades (2 offline, 1 em atenção), 13 relatórios de obra semanais e 2 relatórios diários.

## Como executar localmente

Os dados são lidos com `fetch()`, então abra por um servidor local (abrindo o arquivo direto do disco o navegador bloqueia a leitura dos JSON):

```bash
# na pasta do projeto
py -m http.server 8080        # Windows
# ou: python3 -m http.server 8080
```

Depois acesse <http://localhost:8080/> (painel) e <http://localhost:8080/cliente.html> (portal do cliente).
É preciso internet apenas para as fontes e os blocos do mapa.

Para publicar, basta enviar a pasta para qualquer hospedagem estática (GitHub Pages, Vercel e similares) — não há back-end.

## Autor

Desenvolvido por **Magno Lima Moura** — [LinkedIn](https://www.linkedin.com/in/magno-lima-moura-2e072a1b8/) · [GitHub](https://github.com/Magnolima90)

## Licença

Todos os direitos reservados — repositório público apenas para portfólio e consulta. Veja [LICENSE](LICENSE).
