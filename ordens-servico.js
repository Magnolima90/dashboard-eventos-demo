/* Seção "Ordens de Serviço" — indicadores do sistema de O.S. da central.
 * Monta tudo dentro de <div id="osPainel"></div> (index.html e cliente.html).
 *
 * VERSÃO DE DEMONSTRAÇÃO (portfólio): lê o arquivo estático data/ordens_servico.json, com O.S. FICTÍCIAS.
 * Na versão original os dados vinham de uma função de servidor protegida por login, que entregava a cada
 * cliente apenas as O.S. das suas obras. Aqui o portal do cliente simula esse filtro no navegador
 * (window.OS_DEMO_OBRAS).
 */
(function(){
  const OS_FONTE = 'data/ordens_servico.json';   // demonstração: arquivo estático com dados fictícios

  const raiz = document.getElementById('osPainel');
  if(!raiz) return;
  raiz.classList.add('os-root');

  const fmt = n => n.toLocaleString('pt-BR');
  const fmt1 = n => n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dia = iso => iso.slice(0,10);
  const dm = iso => iso.slice(8,10)+'/'+iso.slice(5,7);
  const dma = iso => iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4);
  const addDias = (iso, n) => { const d = new Date(iso.slice(0,10)+'T12:00:00'); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); };
  const difDias = (a, b) => (new Date(b.slice(0,10)+'T12:00:00') - new Date(a.slice(0,10)+'T12:00:00')) / 864e5;
  // tempo em horas → texto curto ("5,2 h" ou "3 d 4 h")
  const tempo = h => h < 48 ? fmt1(h)+' h' : Math.floor(h/24)+' d '+Math.round(h%24)+' h';
  const STATUS = {aberta:'Aberta', fechada:'Fechada', cancelada:'Cancelada'};

  // resposta padrão das funções: {ok, gerado_em, fonte, dados, avisos[]} (aceita também o JSON antigo, sem envelope)
  const abrir = j => (j && typeof j.ok === 'boolean' && 'dados' in j) ? Object.assign({}, j.dados, {gerado_em: j.gerado_em, fonte: j.fonte, avisos: j.avisos || []}) : j;
  let DADOS = null;
  const f = {obra:'', status:'', de:'', ate:'', preset:'tudo', escala:'semana'};

  // carrega (e recarrega pelo botão "Tentar novamente"); erro técnico vai só para o console
  function carregar(){
    raiz.innerHTML = cabecalho() + '<div class="os-card"><div class="os-vazio">Carregando ordens de serviço…</div></div>';
    fetch(OS_FONTE, {cache:'no-store'})
      .then(r => { if(!r.ok){ const e = new Error('HTTP '+r.status); e.status = r.status; throw e; } return r.json(); })
      .then(j => { const d = abrir(j); DADOS = d; DADOS.os = (d.os||[]).filter(o => o.abertura);
        // portal do cliente (demo): mostra só as O.S. das obras do cliente escolhido
        if(Array.isArray(window.OS_DEMO_OBRAS)) DADOS.os = DADOS.os.filter(o => window.OS_DEMO_OBRAS.includes(o.obra));
        aplicarPreset('tudo'); render(); })
      .catch(e => {
        console.warn('Ordens de Serviço: falha ao carregar', e);
        const naoPublicado = e.status === 404;
        raiz.innerHTML = cabecalho() + '<div class="os-card os-estado" role="status">'+
          '<div class="os-estado-tit">'+(naoPublicado ? 'Dados de O.S. ainda não publicados' : 'Falha ao carregar as ordens de serviço')+'</div>'+
          '<div class="os-estado-txt">'+(naoPublicado
            ? 'A exportação do sistema de O.S. ainda não foi publicada neste site. Assim que for, as ordens de serviço aparecem aqui.'
            : (location.protocol === 'file:' ? 'Abrindo o arquivo direto do disco o navegador bloqueia a leitura dos dados — use o site publicado ou um servidor local.' : 'Verifique a conexão e tente novamente.'))+'</div>'+
          '<button type="button" class="os-pill" id="osTentar">Tentar novamente</button></div>';
        document.getElementById('osTentar').onclick = carregar;
      });
  }
  carregar();

  function cabecalho(){
    return '<div class="os-head"><div><div class="os-eyebrow">Manutenção técnica · Sistema de O.S.</div><h2>Ordens de Serviço</h2></div>'+
      '<div class="os-sub" id="osSub"></div></div>';
  }

  function aplicarPreset(p){
    f.preset = p;
    const ref = DADOS.referencia || new Date().toISOString().slice(0,10);
    if(p === 'tudo'){
      const ds = DADOS.os.map(o => dia(o.abertura)).sort();
      f.de = ds[0] || ref; f.ate = ref;
    }else{
      f.de = addDias(ref, -(+p) + 1); f.ate = ref;
    }
  }

  // filtro por obra, status e período (pela data de abertura)
  function filtradas(semStatus){
    return DADOS.os.filter(o => (!f.obra || o.obra === f.obra) && (semStatus || !f.status || o.status === f.status) &&
      dia(o.abertura) >= f.de && dia(o.abertura) <= f.ate);
  }

  function render(){
    const obras = [...new Set(DADOS.os.map(o => o.obra))].sort((a,b) => a.localeCompare(b,'pt-BR'));
    const ref = DADOS.referencia;
    raiz.innerHTML = cabecalho() +
      (DADOS.exemplo ? '<div class="os-exemplo" role="note"><b>DADOS DE EXEMPLO</b><span>Esta seção está com dados fictícios só para testar o layout. Substitua data/ordens_servico.json pela exportação do sistema de O.S. antes de apresentar.</span></div>' : '') +
      '<div class="os-filtros" role="group" aria-label="Filtros das ordens de serviço">'+
        (obras.length > 1 ? '<select class="os-ctl" id="osObra" aria-label="Obra"><option value="">Todas as obras</option>'+obras.map(o => '<option value="'+esc(o)+'">'+esc(o)+'</option>').join('')+'</select>' : '')+
        '<select class="os-ctl" id="osStatus" aria-label="Status"><option value="">Todos os status</option><option value="aberta">Abertas</option><option value="fechada">Fechadas</option>'+
          (DADOS.os.some(o => o.status === 'cancelada') ? '<option value="cancelada">Canceladas</option>' : '')+'</select>'+
        ['7','30','90','tudo'].map(p => '<button type="button" class="os-pill" data-preset="'+p+'" aria-pressed="'+(f.preset===p)+'">'+(p==='tudo'?'Tudo':p+' dias')+'</button>').join('')+
        '<label class="os-ctl">De <input class="os-ctl" type="date" id="osDe" value="'+f.de+'" style="border:0;padding:0;background:none"></label>'+
        '<label class="os-ctl">Até <input class="os-ctl" type="date" id="osAte" value="'+f.ate+'" style="border:0;padding:0;background:none"></label>'+
      '</div>'+
      '<div id="osCorpo"></div>'+
      '<div class="os-nota" id="osNota"></div>';
    const so = document.getElementById('osObra'); if(so) so.value = f.obra;
    document.getElementById('osStatus').value = f.status;
    if(so) so.onchange = e => { f.obra = e.target.value; corpo(); };
    document.getElementById('osStatus').onchange = e => { f.status = e.target.value; corpo(); };
    raiz.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { aplicarPreset(b.dataset.preset); render(); });
    document.getElementById('osDe').onchange = e => { if(e.target.value){ f.de = e.target.value; f.preset = ''; render(); } };
    document.getElementById('osAte').onchange = e => { if(e.target.value){ f.ate = e.target.value; f.preset = ''; render(); } };
    document.getElementById('osSub').textContent = 'exportação de '+dma(DADOS.gerado_em)+' · referência '+dma(ref) +
      ((DADOS.avisos||[]).length ? ' · ⚠ '+DADOS.avisos.join(' · ') : '');
    document.getElementById('osNota').innerHTML =
      'Tempo de atendimento = data de fechamento − data de abertura, só para OS fechadas. Idade das pendentes contada até '+dma(ref)+' (data da exportação). '+
      'Período filtrado pela data de abertura. Fonte: '+esc(DADOS.fonte || 'Sistema de O.S.')+'.';
    corpo();
  }

  function corpo(){
    const rows = filtradas(false);
    const el = document.getElementById('osCorpo');
    if(!rows.length){ el.innerHTML = '<div class="os-card"><div class="os-vazio">Nenhuma ordem de serviço no filtro atual.</div></div>'; return; }
    const ab = rows.filter(o => o.status === 'aberta'), fe = rows.filter(o => o.status === 'fechada'), ca = rows.filter(o => o.status === 'cancelada');
    const hs = fe.map(o => o.horas).filter(h => typeof h === 'number').sort((a,b) => a-b);
    const media = hs.length ? hs.reduce((a,b) => a+b, 0) / hs.length : null;
    const mediana = hs.length ? (hs.length % 2 ? hs[(hs.length-1)/2] : (hs[hs.length/2-1] + hs[hs.length/2]) / 2) : null;
    const sw = c => '<span class="os-sw" style="background:'+c+'"></span>';
    el.innerHTML =
      '<div class="os-kpis">'+
        kpi('Total de OS', fmt(rows.length), 'criadas no período'+(ca.length ? ' · '+fmt(ca.length)+' cancelada(s)' : '')) +
        kpi(sw('var(--os-aberta)')+'Abertas', fmt(ab.length), rows.length ? fmt1(ab.length/rows.length*100)+'% das OS do período ainda pendentes' : '') +
        kpi(sw('var(--os-fechada)')+'Fechadas', fmt(fe.length), rows.length ? fmt1(fe.length/rows.length*100)+'% do total' : '') +
        kpi('Tempo médio de atendimento', media == null ? '—' : tempo(media), mediana == null ? 'sem OS fechadas no filtro' : 'mediana '+tempo(mediana)+' · '+fmt(hs.length)+' OS') +
      '</div>'+
      '<div class="os-grid">'+
        '<div class="os-card"><div class="os-ctitle"><span>OS por obra · abertas × fechadas</span><span class="os-legend"><span>'+sw('var(--os-fechada)')+'Fechadas</span><span>'+sw('var(--os-aberta)')+'Abertas</span></span></div><div id="osPorObra"></div></div>'+
        '<div class="os-card"><div class="os-ctitle"><span>Motivos mais frequentes</span><span>'+fmt(rows.length)+' OS</span></div><div id="osMotivos"></div></div>'+
      '</div>'+
      '<div class="os-grid">'+
        '<div class="os-card"><div class="os-ctitle"><span>Todas as OS pendentes, por idade</span><span>em '+dma(DADOS.referencia)+'</span></div><div class="os-tbox" id="osIdade"></div></div>'+
        '<div class="os-card"><div class="os-ctitle"><span>OS abertas por '+(f.escala==='dia'?'dia':'semana')+'</span>'+
          '<span><button type="button" class="os-pill" data-esc="dia" aria-pressed="'+(f.escala==='dia')+'">Diária</button> <button type="button" class="os-pill" data-esc="semana" aria-pressed="'+(f.escala==='semana')+'">Semanal</button></span></div><div id="osEvol"></div></div>'+
      '</div>';
    el.querySelectorAll('[data-esc]').forEach(b => b.onclick = () => { f.escala = b.dataset.esc; corpo(); });
    porObra(rows); motivos(rows); idade(); evolucao(rows);
  }

  function kpi(k, v, s){ return '<div class="os-card os-kpi"><div class="k">'+k+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>'; }

  function porObra(rows){
    const g = {};
    rows.forEach(o => { const x = g[o.obra] = g[o.obra] || {ab:0, fe:0, ca:0}; if(o.status === 'aberta') x.ab++; else if(o.status === 'fechada') x.fe++; else x.ca++; });
    const lista = Object.entries(g).map(([k,v]) => ({k, ...v, t:v.ab+v.fe})).sort((a,b) => b.t-a.t || a.k.localeCompare(b.k));
    const max = Math.max(1, ...lista.map(x => x.t));
    document.getElementById('osPorObra').innerHTML = lista.map(x =>
      '<div class="os-row" data-tip="'+esc('<b>'+esc(x.k)+'</b><br>Fechadas: '+fmt(x.fe)+'<br>Abertas: '+fmt(x.ab)+(x.ca?'<br>Canceladas: '+fmt(x.ca):''))+'">'+
        '<div class="n" title="'+esc(x.k)+'">'+esc(x.k)+'</div>'+
        '<div class="t">'+(x.fe?'<i style="width:'+(x.fe/max*100)+'%;background:var(--os-fechada)"></i>':'')+(x.ab?'<i style="width:'+(x.ab/max*100)+'%;background:var(--os-aberta)"></i>':'')+'</div>'+
        '<div class="v">'+fmt(x.t)+'</div></div>').join('');
  }

  function motivos(rows){
    const g = {};
    rows.forEach(o => { const k = o.motivo || 'Não informado'; g[k] = (g[k]||0) + 1; });
    let lista = Object.entries(g).map(([k,v]) => ({k,v})).sort((a,b) => b.v-a.v);
    if(lista.length > 10){ const resto = lista.slice(9).reduce((a,b) => a+b.v, 0); lista = lista.slice(0,9).concat({k:'Outros ('+(Object.keys(g).length-9)+' motivos)', v:resto}); }
    const max = Math.max(1, ...lista.map(x => x.v));
    document.getElementById('osMotivos').innerHTML = lista.map(x =>
      '<div class="os-row" data-tip="'+esc('<b>'+esc(x.k)+'</b><br>'+fmt(x.v)+' OS · '+fmt1(x.v/rows.length*100)+'%')+'">'+
        '<div class="n" title="'+esc(x.k)+'">'+esc(x.k)+'</div>'+
        '<div class="t"><i style="width:'+(x.v/max*100)+'%;background:var(--os-serie);border-radius:0 4px 4px 0"></i></div>'+
        '<div class="v">'+fmt(x.v)+'</div></div>').join('');
  }

  // pendentes = todas as OS ainda abertas na data de referência (independe do filtro de período e de status)
  function idade(){
    const ref = DADOS.referencia;
    const pend = DADOS.os.filter(o => o.status === 'aberta' && (!f.obra || o.obra === f.obra));
    const faixa = o => { const d = difDias(o.abertura, ref); return d <= 7 ? 0 : d <= 30 ? 1 : 2; };
    const g = {};
    pend.forEach(o => { (g[o.obra] = g[o.obra] || [0,0,0])[faixa(o)]++; });
    const lista = Object.entries(g).sort((a,b) => b[1][2]-a[1][2] || (b[1][0]+b[1][1]+b[1][2])-(a[1][0]+a[1][1]+a[1][2]));
    const tot = [0,1,2].map(i => lista.reduce((a,[,v]) => a+v[i], 0));
    const cel = (n, crit) => '<td class="'+(n===0?'zero':crit?'crit':'')+'">'+(crit && n ? '<span class="os-tag">▲ '+fmt(n)+'</span>' : fmt(n))+'</td>';
    document.getElementById('osIdade').innerHTML = !pend.length ? '<div class="os-vazio">Nenhuma OS pendente.</div>' :
      '<table><thead><tr><th>Obra</th><th>Até 7 dias</th><th>7–30 dias</th><th>+30 dias</th><th>Total</th></tr></thead><tbody>'+
      lista.map(([k,v]) => '<tr><td>'+esc(k)+'</td>'+cel(v[0])+cel(v[1])+cel(v[2],true)+'<td>'+fmt(v[0]+v[1]+v[2])+'</td></tr>').join('')+
      '</tbody><tfoot><tr><td>Total</td>'+cel(tot[0])+cel(tot[1])+cel(tot[2],true)+'<td>'+fmt(tot[0]+tot[1]+tot[2])+'</td></tr></tfoot></table>'+
      '<div class="os-nota">▲ +30 dias destacado como crítico. A tabela considera todas as OS ainda abertas, independentemente do período.</div>';
  }

  // OS abertas (criadas) por dia ou por semana dentro do período
  function evolucao(rows){
    const semana = iso => { const d = new Date(iso.slice(0,10)+'T12:00:00'); const w = (d.getDay()+6)%7; d.setDate(d.getDate()-w); return d.toISOString().slice(0,10); };
    const chave = f.escala === 'dia' ? (iso => dia(iso)) : semana;
    const cont = {}; rows.forEach(o => { const k = chave(o.abertura); cont[k] = (cont[k]||0) + 1; });
    const baldes = [];
    for(let d = chave(f.de+'T00:00'); d <= f.ate; d = addDias(d, f.escala === 'dia' ? 1 : 7)) baldes.push(d);
    if(baldes.length > 120){ document.getElementById('osEvol').innerHTML = '<div class="os-vazio">Período longo demais para a visão diária — use a semanal.</div>'; return; }
    const max = Math.max(1, ...baldes.map(b => cont[b]||0));
    const passo = Math.ceil(baldes.length / 10);
    document.getElementById('osEvol').innerHTML =
      '<div class="os-ymax">máx. '+fmt(max)+' OS/'+(f.escala==='dia'?'dia':'semana')+' · total '+fmt(rows.length)+'</div>'+
      '<div class="os-cols">'+baldes.map(b => '<div class="c" data-tip="'+esc('<b>'+(f.escala==='dia'?dma(b):'Semana de '+dma(b))+'</b><br>'+fmt(cont[b]||0)+' OS abertas')+'"><i style="height:'+((cont[b]||0)/max*100)+'%"></i></div>').join('')+'</div>'+
      '<div class="os-xax">'+baldes.map((b,i) => '<span>'+(i % passo === 0 ? dm(b) : '')+'</span>').join('')+'</div>';
  }

  // dica ao passar o mouse/tocar em barras e colunas
  const tip = document.createElement('div'); tip.className = 'os-tip'; tip.hidden = true; document.body.appendChild(tip);
  raiz.addEventListener('mousemove', e => {
    const alvo = e.target.closest('[data-tip]');
    if(!alvo){ tip.hidden = true; return; }
    tip.innerHTML = alvo.dataset.tip; tip.hidden = false;
    const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8), y = Math.min(e.clientY + 14, window.innerHeight - tip.offsetHeight - 8);
    tip.style.left = x+'px'; tip.style.top = y+'px';
  });
  raiz.addEventListener('mouseleave', () => tip.hidden = true);
})();
