/* Gráficos das abas de eventos (Apache ECharts + js/tema.js). Só desenham: as contas vêm de js/dados.js.
 * RP.desenhar(id, opcoes, {clique, altura, resumo}) cria o gráfico na primeira vez e depois só atualiza.
 */
(function(){
  const RP = window.RP, E = RP.eventos, vivos = new Map();
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  RP.desenhar = function(id, opcoes, o = {}){
    const el = document.getElementById(id);
    if(!el || !window.echarts) return null;
    let v = vivos.get(id);
    if(v && v.el !== el){ v.g.dispose(); v = null; }         // a seção foi remontada
    if(o.altura) el.style.height = o.altura+'px';
    if(!v){ el.textContent = ''; v = {el, g:RP.grafico(el)}; vivos.set(id, v); }
    v.refazer = () => v.g.setOption(Object.assign({aria:{enabled:true}, animationDuration:500}, opcoes(RP.cores())), {notMerge:true});
    v.g.off('click'); if(o.clique) v.g.on('click', o.clique);
    if(o.resumo) el.setAttribute('aria-label', o.resumo);
    v.refazer();
    return v.g;
  };
  RP.aoTrocarTema(() => vivos.forEach(v => { if(v.el.isConnected) v.refazer(); }));
  RP.semDados = (id, texto) => { const v = vivos.get(id); if(v){ v.g.dispose(); vivos.delete(id); }
    const el = document.getElementById(id); if(el){ el.style.height = ''; el.innerHTML = '<div class="g-vazio">'+esc(texto)+'</div>'; } };

  const GRADE = {left:8, right:16, top:40, bottom:8, containLabel:true};
  const linhaTip = (cor, nome, valor) => '<div style="display:flex;gap:8px;align-items:center;"><span style="width:8px;height:8px;border-radius:50%;background:'+cor+'"></span>'+esc(nome)+'<b style="margin-left:auto;padding-left:16px;">'+valor+'</b></div>';
  RP.dica = (titulo, linhas) => '<div style="font-weight:600;margin-bottom:4px;">'+esc(titulo)+'</div>'+linhas.map(l => linhaTip(...l)).join('');

  // linha: eventos (azul, volume) e escalonados (vermelho, crítico)
  RP.graficoTendencia = (id, serie, porHora) => {
    const rot = s => porHora ? E.hm(s.t).slice(0,2)+'h' : E.dma(s.t).slice(0,5);
    const completo = s => porHora ? E.dma(s.t)+' · '+E.hm(s.t)+' às '+E.hm(s.t + 59*6e4) : RP.DIAS[(new Date(s.t).getUTCDay()+6)%7]+', '+E.dma(s.t);
    const nome = E.destaque ? E.destaque.nome : 'Escalonados';   // DSS: não tratados (atenção, amarelo); planilha: escalonados (crítico)
    RP.desenhar(id, c => ({
      color:[c.info, E.dss ? c.atencao : c.critico], grid:GRADE, legend:{top:0, left:0, data:['Eventos', nome]},
      tooltip:{trigger:'axis', formatter:p => { const s = serie[p[0].dataIndex]; return RP.dica(completo(s), [[c.info,'Eventos',RP.numero(s.total)],[E.dss ? c.atencao : c.critico, nome, RP.numero(s.esc)]]); }},
      xAxis:{type:'category', boundaryGap:false, data:serie.map(rot), axisLabel:{hideOverlap:true}},
      yAxis:{type:'value', minInterval:1},
      series:[
        {name:'Eventos', type:'line', data:serie.map(s => s.total), showSymbol:false, areaStyle:{color:c.info, opacity:.12}, lineStyle:{width:2}},
        {name:nome, type:'line', data:serie.map(s => s.esc), showSymbol:false, lineStyle:{width:2}},
      ]}), {altura:260});
  };

  // barras verticais por mês; clique escolhe o mês
  RP.graficoMeses = (id, dados, escolhido, clique) => RP.desenhar(id, c => ({
    grid:Object.assign({}, GRADE, {top:24}),
    tooltip:{trigger:'item', formatter:p => RP.dica(p.name, [[c.info,'Eventos',RP.numero(p.value)]])},
    xAxis:{type:'category', data:dados.map(d => d.mes), axisLabel:{interval:0, hideOverlap:true}}, yAxis:{type:'value', show:false},
    series:[{type:'bar', barMaxWidth:56, cursor:'pointer', data:dados.map(d => ({value:d.eventos, itemStyle:{color:c.info, opacity:!escolhido || d.mes === escolhido ? 1 : .35}})),
      label:{show:true, position:'top', color:c.texto2, fontFamily:RP.FONTE, formatter:p => RP.numero(p.value)}, labelLayout:{hideOverlap:true}}],
  }), {altura:230, clique:p => clique(p.name)});

  /* barras horizontais. itens: [{nome, valor, cor?}] · cor = chave da paleta (critico, atencao, normal, info, neutro) */
  RP.graficoBarras = (id, itens, o = {}) => RP.desenhar(id, c => {
    const l = itens.slice().reverse(), soma = o.total || itens.reduce((a,b) => a + b.valor, 0);
    return {
      grid:{left:8, right:56, top:4, bottom:4, containLabel:true},
      tooltip:{trigger:'item', formatter:p => RP.dica(p.name, [[c[l[p.dataIndex].cor || 'info'], o.medida || 'Eventos', RP.numero(p.value)+' ('+RP.pct(p.value / (soma || 1) * 100)+')']])},
      xAxis:{type:'value', show:false, max:v => v.max || 1},
      yAxis:{type:'category', data:l.map(x => x.nome), axisLine:{show:false}, axisLabel:{color:c.texto2, width:o.larguraNome || 170, overflow:'truncate'}},
      series:[{type:'bar', barMaxWidth:16, cursor:o.clique ? 'pointer' : 'default',
        data:l.map(x => ({value:x.valor, itemStyle:{color:c[x.cor || 'info'], opacity:!o.escolhido || o.escolhido === x.nome ? 1 : .3}})),
        label:{show:true, position:'right', color:c.texto2, fontFamily:RP.FONTE, formatter:p => RP.numero(p.value)}}],
    };
  }, {altura:itens.length * 30 + 12, clique:o.clique && (p => o.clique(p.name))});

  // mapa de calor hora × dia da semana (uma cor só, do claro ao escuro)
  RP.graficoCalor = (id, linhas) => {
    const n = RP.DIAS.map(() => Array(24).fill(0)); linhas.forEach(e => n[e.semana][e.hora]++);
    const todos = n.flat(), min = Math.min(...todos), max = Math.max(...todos);
    RP.desenhar(id, c => ({
      grid:{left:8, right:8, top:4, bottom:44, containLabel:true},
      tooltip:{trigger:'item', formatter:p => RP.dica(RP.DIAS[p.value[1]]+' · '+String(p.value[0]).padStart(2,'0')+'h às '+String(p.value[0]).padStart(2,'0')+'h59', [[c.info,'Eventos no período',RP.numero(p.value[2])]])},
      xAxis:{type:'category', data:Array.from({length:24}, (_, h) => String(h).padStart(2,'0')+'h'), axisLine:{show:false}, axisLabel:{hideOverlap:true}},
      yAxis:{type:'category', data:RP.DIAS, inverse:true, axisLine:{show:false}},
      visualMap:{min, max:max > min ? max : min + 1, orient:'horizontal', left:'center', bottom:0, itemWidth:12, itemHeight:140, calculable:false,
        text:['mais: '+RP.numero(max), 'menos: '+RP.numero(min)], inRange:{color:RP.ativo() === 'claro' ? ['#E6EEFA','#8FB2E8',c.info] : ['#1D2B40','#345F9C','#8DBBFA']}},
      series:[{type:'heatmap', data:n.flatMap((v, d) => v.map((q, h) => [h, d, q])), itemStyle:{borderRadius:2}}],
    }), {altura:300});
  };

  /* O.S. abertas por obra: fora do SLA em vermelho, no prazo em amarelo. itens: [{nome, fora, prazo}] */
  RP.graficoObrasOS = (id, itens, o = {}) => RP.desenhar(id, c => {
    const l = itens.slice().reverse();
    const apagada = x => o.escolhida && o.escolhida !== RP.obraDe(x.nome);
    const s = (nome, campo, cor, rotulo) => ({name:nome, type:'bar', stack:'os', barMaxWidth:18, itemStyle:{color:cor, borderColor:c.fundo, borderWidth:1}, cursor:o.clique ? 'pointer' : 'default', data:l.map(x => ({value:x[campo], itemStyle:{opacity:apagada(x) ? .3 : 1}})), label:rotulo});
    return {
      color:[c.critico, c.atencao], legend:{top:0, left:0}, grid:{left:8, right:40, top:34, bottom:4, containLabel:true},
      tooltip:{trigger:'axis', axisPointer:{type:'shadow'}, formatter:p => { const x = l[p[0].dataIndex]; return RP.dica(x.nome, [[c.critico,'Fora do SLA',RP.numero(x.fora)],[c.atencao,'No prazo',RP.numero(x.prazo)]]); }},
      xAxis:{type:'value', show:false, minInterval:1},
      yAxis:{type:'category', data:l.map(x => x.nome), axisLine:{show:false}, axisLabel:{color:c.texto2, width:190, overflow:'truncate'}},
      series:[s('Fora do SLA','fora',c.critico), s('No prazo','prazo',c.atencao),
        {type:'bar', stack:'os', silent:true, data:l.map(() => 0), tooltip:{show:false}, label:{show:true, position:'right', color:c.texto2, fontFamily:RP.FONTE, formatter:p => RP.numero(l[p.dataIndex].fora + l[p.dataIndex].prazo)}}],
    };
  }, {altura:itens.length * 32 + 44, clique:o.clique && (p => o.clique(p.name))});
})();
