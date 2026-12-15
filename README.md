# Dashboard de Eventos — Central de Monitoramento (demonstração)

> **DEMONSTRAÇÃO — dados fictícios.** Esta é uma versão de portfólio de um sistema que desenvolvi para uma
> central de monitoramento 24h (CFTV, alarmes e análise de vídeo com IA). Todos os clientes, obras, unidades,
> endereços, coordenadas, contas, câmeras, ordens de serviço, temperaturas e números exibidos foram **inventados**.
> Nenhum dado real de clientes ou da empresa está neste repositório.

**🌐 Ver a demonstração online:** https://magnolima90.github.io/dashboard-eventos-demo/

![Captura de tela do painel](docs/screenshot.png)

## O que é

Um painel web estático usado pela equipe da central e pelos clientes para acompanhar, em um só lugar:

- o **mapa operacional** das unidades monitoradas (situação de cada unidade, câmeras offline, link de internet offline, O.S. abertas);
- os **indicadores de eventos** de CFTV/IA (volume por mês, dia e hora, tipos de evento, EPI, reconhecimento);
- as **ordens de serviço** de manutenção técnica (abertas × fechadas, tempo de atendimento, pendências por idade);
- os **relatórios de monitoramento de obra** (semanais por obra e um **relatório diário com todas as obras**);
- um **portal do cliente**, em que cada cliente vê apenas as próprias obras.

Na versão original o site fica atrás de um login (com sessão por cliente) e os dados vêm de funções de servidor e de
rotinas de automação. Nesta demonstração tudo é estático: os dados ficam em arquivos JSON fictícios e o login foi
trocado por um botão **“Entrar como cliente demo”**.

## Funcionalidades

- **Mapa operacional (Leaflet)**
  - marcadores por categoria (base, estação, canteiro, outras instalações) com anel de situação: crítica, link offline, câmeras offline, O.S. aberta, normal ou sem informação;
  - **status do link de internet** de cada unidade (roteador ou antena via satélite): offline há quanto tempo, em atenção ou online, com o detalhe de cada equipamento;
  - agrupamento de marcadores (*clustering*) que herda a situação mais grave do grupo;
  - **mapa de calor** por unidades, ordens de serviço (com período de 7/15/30 dias ou personalizado), equipamentos com problema, temperatura atual das câmeras térmicas e alertas de temperatura;
  - camada de **municípios do IBGE** com contagem de unidades e filtro por clique;
  - filtros por cliente, região, município, situação e qualidade da coordenada, busca textual e KPIs clicáveis;
  - painel lateral com detalhe da unidade (câmeras online/offline, O.S., temperatura com gráfico de 24 h);
  - aba de **georreferenciamento** para corrigir posições (clique no mapa ou busca de endereço no Nominatim), salvas no navegador e exportáveis em CSV;
  - mapas base OpenStreetMap, escuro, satélite e relevo; modo tela cheia.
- **Indicadores de eventos**: KPIs, pontos de atenção automáticos, eventos por mês com comparativo, mapa de calor dia × hora, tipos de evento com filtro cruzado, EPI, reconhecimento de pessoas e veículos e funil de status.
- **Ordens de serviço** (sincronização automática com o sistema de O.S. na versão original): filtros por obra, status, técnico e período; abertas, em andamento, fechadas no mês, tempo médio de atendimento e **O.S. vencidas** (agendamento já passou); gráficos por obra, por status e **por técnico** (com tempo médio); abertas × fechadas por dia; lista pesquisável com exportação CSV; contador de O.S. abertas no menu lateral.
- **Relatórios de obra** embutidos (rondas, matriz setor × dia, ocorrências registradas, detecções de IA) e **relatório diário consolidado** (resumo do dia de todas as obras + registros de cada uma; na versão original é um PDF gerado e publicado automaticamente todo dia).
- **Exportação**: relatório para impressão/PDF pelo navegador e planilha **.xlsx** por base (SheetJS); CSV de correções de coordenadas.
- Tema claro/escuro, filtros sincronizados com a URL, layout responsivo, navegação por teclado e respeito a “movimento reduzido”.

## Tecnologias

- HTML, CSS e JavaScript puro (sem framework e sem etapa de build)
- [Leaflet](https://leafletjs.com/) 1.9.4, Leaflet.markercluster 1.5.3 e Leaflet.heat 0.2.0 (em `vendor/`)
- [SheetJS](https://sheetjs.com/) para exportar planilhas (em `vendor/`)
- Malha municipal do **IBGE** (dado público) em `geo/municipios-ne.json`
- Mapas: OpenStreetMap, Esri World Imagery e OpenTopoMap
- Na versão original: funções *serverless* para autenticação e entrega dos dados por cliente, e scripts em Python para gerar os relatórios e consolidar as exportações

## Estrutura

```
index.html               painel principal (mapa, eventos, O.S., relatórios de obra)
cliente.html             portal do cliente (entrada simulada)
mapa-operacional.js/.css mapa operacional
os-sync.js/.css          seção de ordens de serviço (painel principal)
ordens-servico.js/.css   seção de O.S. do portal do cliente (e estilos base)
data/                    unidades.json, ordens_servico.json, os_sync.json, conectividade.json, temperaturas.json (fictícios)
obras/                   obras.js + relatórios de obra fictícios (imagens SVG ilustrativas)
assets/                  logo neutro, favicon e selo de demonstração
vendor/, geo/            bibliotecas de terceiros e malha do IBGE
```

Dados fictícios incluídos: 8 clientes, 27 unidades (com 2 sem coordenada para exercitar o fluxo de georreferenciamento),
152 ordens de serviço (19 abertas, 129 fechadas, 4 canceladas, de outubro a dezembro de 2026), 6 câmeras térmicas, links de internet de 23 unidades (2 offline, 1 em atenção), 13 relatórios de obra semanais e 2 relatórios diários. As datas das O.S., dos links e das temperaturas são deslocadas para o dia da visita.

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
