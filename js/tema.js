/* Tema dos gráficos (Apache ECharts 6, em vendor/echarts) e regra única de cor do site.
 *
 *   vermelho = crítico · amarelo = atenção · verde = normal · azul = informativo (volume, sem juízo)
 *   (no tema claro, letras amarelas usam atencaoTexto / --amber-txt, mais escuro, para dar leitura)
 *   cinza    = sem informação / não se aplica
 *   #7C6CF0  = marca: logo, item ativo do menu e destaque do item selecionado num gráfico. Nunca indica status.
 *
 * As mesmas cores estão nas variáveis CSS do index.html (--crit, --amber, --teal, --blue, --brand);
 *
 * Uso:  const g = RP.grafico(elemento);  g.setOption({...});
 *       RP.cores().critico   → cor do tema ativo
 * O gráfico acompanha sozinho a troca claro/escuro e a mudança de tamanho.
 */
(function(raiz){
  const FONTE = "'Poppins',system-ui,sans-serif";
  const MARCA = '#7C6CF0';
  const PALETA = {
    escuro: {critico:'#FF6459', atencao:'#F5C02E', atencaoTexto:'#F5C02E', normal:'#3FC170', info:'#5B9DF5', neutro:'#8E9DB4',
             texto:'#F3F6FB', texto2:'#D9DFEC', fundo:'#1B2635', borda:'#2A3645'},
    claro:  {critico:'#C81E16', atencao:'#E0A100', atencaoTexto:'#946200', normal:'#1A7F45', info:'#2463C8', neutro:'#5F6B7B',
             texto:'#1B2430', texto2:'#3B4556', fundo:'#FFFFFF', borda:'#DCE2EA'},
  };

  const nf = (v, casas) => Number(v).toLocaleString('pt-BR', {minimumFractionDigits:casas || 0, maximumFractionDigits:casas == null ? 1 : casas});
  const numero = v => v == null || v === '-' || isNaN(v) ? '–' : nf(v);      // 1.234
  const pct = v => v == null || isNaN(v) ? '–' : nf(v, 1) + '%';             // 12,5%

  function tema(c){
    const eixo = {
      axisLine:{lineStyle:{color:c.borda}}, axisTick:{show:false},
      axisLabel:{color:c.neutro, fontFamily:FONTE, fontSize:12},
      splitLine:{lineStyle:{color:c.borda, type:'dashed'}}, splitArea:{show:false},
      nameTextStyle:{color:c.neutro, fontFamily:FONTE},
    };
    const valor = Object.assign({}, eixo, {axisLine:{show:false}, axisLabel:Object.assign({}, eixo.axisLabel, {formatter:numero})});
    const selecao = {itemStyle:{borderColor:MARCA, borderWidth:2}};
    return {
      // série sem cor definida é volume: azul. As demais seguem a regra de status.
      color:[c.info, c.critico, c.atencao, c.normal, c.neutro],
      backgroundColor:'transparent',
      textStyle:{fontFamily:FONTE, color:c.texto2},
      title:{textStyle:{color:c.texto, fontFamily:FONTE, fontWeight:600}, subtextStyle:{color:c.neutro, fontFamily:FONTE}},
      legend:{textStyle:{color:c.texto2, fontFamily:FONTE}, inactiveColor:c.borda, icon:'roundRect', itemWidth:12, itemHeight:8},
      tooltip:{backgroundColor:c.fundo, borderColor:c.borda, borderWidth:1, textStyle:{color:c.texto, fontFamily:FONTE, fontSize:13},
        valueFormatter:numero, axisPointer:{lineStyle:{color:MARCA}, crossStyle:{color:MARCA}, shadowStyle:{color:c.neutro, opacity:.12}}},
      categoryAxis:Object.assign({}, eixo, {splitLine:{show:false}}),
      valueAxis:valor, timeAxis:Object.assign({}, eixo, {splitLine:{show:false}}), logAxis:valor,
      visualMap:{textStyle:{color:c.neutro, fontFamily:FONTE}, inRange:{color:[c.fundo, c.info]}},
      bar:{itemStyle:{borderRadius:3}, barMaxWidth:34, select:selecao},
      line:{smooth:false, symbol:'circle', symbolSize:6, lineStyle:{width:2.5}, select:selecao},
      heatmap:{itemStyle:{borderColor:c.fundo, borderWidth:2}, select:selecao},
      scatter:{select:selecao},
    };
  }

  const ativo = () => document.documentElement.getAttribute('data-theme') === 'light' ? 'claro' : 'escuro';
  const RP = Object.assign(raiz.RP || {}, {MARCA, FONTE, PALETA, tema, numero, pct, ativo, cores:() => PALETA[ativo()]});

  if(raiz.echarts){
    raiz.echarts.registerTheme('demo-claro', tema(PALETA.claro));
    raiz.echarts.registerTheme('demo-escuro', tema(PALETA.escuro));
    const graficos = new Set(), avisar = [], AUTO = {width:'auto', height:'auto'};
    RP.aoTrocarTema = f => avisar.push(f);
    RP.grafico = function(el){
      // gráfico em seção escondida nasce com um tamanho provisório e se ajusta quando ela aparece
      const g = raiz.echarts.init(el, 'demo-' + ativo(), Object.assign({locale:'PT-br', devicePixelRatio:(raiz.devicePixelRatio || 1) * (document.body.classList.contains('tv') ? 2 : 1)},   // TV: a tela é ampliada, desenha mais nítido
         el.clientWidth && el.clientHeight ? null : {width:600, height:el.clientHeight || 240}));
      graficos.forEach(x => { if(!x.getDom().isConnected) x.dispose(); });
      graficos.add(g);
      const ro = 'ResizeObserver' in raiz ? new ResizeObserver(() => { if(!g.isDisposed() && el.clientWidth && el.clientHeight) g.resize(AUTO); }) : null;
      if(ro) ro.observe(el);
      const fim = g.dispose.bind(g);
      g.dispose = () => { graficos.delete(g); if(ro) ro.disconnect(); fim(); };
      return g;
    };
    raiz.addEventListener('resize', () => graficos.forEach(g => { const el = g.getDom(); if(el.clientWidth && el.clientHeight) g.resize(AUTO); }));
    new MutationObserver(() => { graficos.forEach(g => g.setTheme('demo-' + ativo())); avisar.forEach(f => f()); })
      .observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  }
  raiz.RP = RP;
})(typeof window === 'undefined' ? globalThis : window);
