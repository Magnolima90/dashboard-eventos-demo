/* Seção "Ordens de Serviço" (sincronização automática) — VERSÃO DE DEMONSTRAÇÃO: lê data/os_sync.json (fictício).
 * Na versão original os dados vêm de uma função de servidor sincronizada a cada 15 min com o sistema de O.S.
 * As datas fictícias são deslocadas para terminar no dia da visita, assim os filtros de 7/30/90 dias sempre têm dados.
 */
(function(){
  const FONTE = 'data/os_sync.json';
    const RECARGA_MS = 5 * 60e3;
  const POR_PAGINA = 50;

  const raiz = document.getElementById('osSync');
  if(!raiz) return;
  raiz.classList.add('os-root', 'oss');

  const STATUS = {aberta:'Aberta', em_andamento:'Em andamento', fechada:'Fechada', cancelada:'Cancelada', nao_mapeado:'Não mapeado'};
  const COR = {aberta:'var(--os-aberta)', em_andamento:'var(--os-serie)', fechada:'var(--os-fechada)', cancelada:'var(--oss-cinza)', nao_mapeado:'var(--oss-cinza)'};
  const ORDEM = ['aberta','em_andamento','fechada','cancelada','nao_mapeado'];

  const fmt = n => n.toLocaleString('pt-BR');
  const fmt1 = n => n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const p2 = n => String(n).padStart(2,'0');
  // data local do navegador (Fortaleza) a partir de ISO UTC
  const diaLocal = iso => { const d = new Date(iso); return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()); };
  const dataHora = iso => { if(!iso) return ''; const d = new Date(iso); return p2(d.getDate())+'/'+p2(d.getMonth()+1)+'/'+d.getFullYear()+' '+p2(d.getHours())+':'+p2(d.getMinutes()); };
  const dma = dia => dia.slice(8,10)+'/'+dia.slice(5,7)+'/'+dia.slice(0,4);
  const dm = dia => dia.slice(8,10)+'/'+dia.slice(5,7);
  const addDias = (dia, n) => { const d = new Date(dia+'T12:00:00'); d.setDate(d.getDate()+n); return diaLocal(d.toISOString()); };
  const tempo = h => h < 48 ? fmt1(h)+' h' : Math.floor(h/24)+' d '+Math.round(h%24)+' h';
  const ehPendente = o => o.status === 'aberta' || o.status === 'em_andamento' || o.status === 'nao_mapeado';
  const vencida = (o, agora) => ehPendente(o) && o.data_agendamento && Date.parse(o.data_agendamento) < agora;

  let D = null;                 // dados da função
  // modo "planilha" (versão original: O.S. vindas de uma exportação, sem API). Declarada aqui: cabecalho() já usa.
  const planilha = () => !!(D && D.modo === 'planilha');
  const f = {obra:'', status:'', tecnico:'', preset:'30', de:'', ate:'', busca:'', pagina:1};

  // ---------------- carga ----------------
  function abrir(j){ return Object.assign({}, j.dados, {avisos: j.avisos || []}); }

  function carregar(silencioso){
    if(!silencioso) raiz.innerHTML = cabecalho() + '<div class="os-card"><div class="os-vazio">Carregando ordens de serviço…</div></div>';
    return fetch(FONTE, {cache:'no-store', credentials:'same-origin'})
      .then(r => r.json().catch(() => ({})).then(j => { if(!r.ok){ const e = new Error(j.erro || 'HTTP '+r.status); e.status = r.status; e.avisos = j.avisos || []; throw e; } return j; }))
      .then(j => {
        D = abrir(j);
        D.os = Array.isArray(D.os) ? D.os : [];
        demoDeslocar(D);
        if(f.preset || !f.de) aplicarPreset(f.preset || '30');
        render();
      })
      .catch(e => {
        console.warn('O.S.: falha ao carregar', e);
        if(silencioso && D) { marcarFalhaRecarga(); return; }
        estadoErro(e);
      });
  }

  // DEMONSTRAÇÃO: desloca todas as datas pelo número de dias entre a referência dos dados e hoje
  function demoDeslocar(d){
    const ref = Date.parse((d.referencia || '') + 'T12:00:00'); if(isNaN(ref)) return;
    const dias = Math.round((Date.parse(diaLocal(new Date().toISOString()) + 'T12:00:00') - ref) / 864e5); if(!dias) return;
    const mv = s => s ? new Date(Date.parse(s) + dias * 864e5).toISOString() : s;
    d.atualizado_em = new Date().toISOString();
    d.os.forEach(o => { o.data_abertura = mv(o.data_abertura); o.data_fechamento = mv(o.data_fechamento); o.data_agendamento = mv(o.data_agendamento); });
  }

  function estadoErro(e){
    const titulo = e.status === 404 ? 'O.S. ainda não sincronizadas' : e.status === 401 ? 'Sessão expirada' : 'Falha ao carregar as ordens de serviço';
    const texto = e.status === 404 ? 'Verifique se data/os_sync.json foi publicado junto com a página.'
      : e.status === 401 ? 'Recarregue a página.' : 'Verifique a conexão e tente novamente.';
    raiz.innerHTML = cabecalho() + '<div class="os-card os-estado" role="status">'+
      '<div class="os-estado-tit">'+titulo+'</div><div class="os-estado-txt">'+esc(texto)+'</div>'+
      ((e.avisos||[]).length ? '<div class="os-estado-txt">'+e.avisos.map(esc).join('<br>')+'</div>' : '')+
      (e.status === 401 ? '' :
        '<span><button type="button" class="os-pill" id="ossTentar">Tentar novamente</button> '+(e.status === 404 ? '<button type="button" class="os-pill" id="ossSyncVazio">Sincronizar agora</button>' : '')+'</span>')+
      '</div>';
    const t = document.getElementById('ossTentar'); if(t) t.onclick = () => carregar(false);
    const s = document.getElementById('ossSyncVazio'); if(s) s.onclick = sincronizarAgora;
  }

  function marcarFalhaRecarga(){
    const el = document.getElementById('ossAtual');
    if(el && !el.dataset.falha){ el.dataset.falha = '1'; el.insertAdjacentHTML('beforeend', ' · <span class="oss-alerta">recarga falhou, nova tentativa em 5 min</span>'); }
  }

  function sincronizarAgora(ev){
    const b = ev && ev.currentTarget; if(b){ b.disabled = true; b.textContent = 'Sincronizando…'; }
    fetch(SYNC_AGORA, {method:'POST', credentials:'same-origin', cache:'no-store'})
      .then(r => r.json().catch(() => ({})).then(j => ({r, j})))
      .then(({r, j}) => {
        if(r.status === 429) alert('Sincronização feita há menos de 1 minuto. Aguarde um pouco.');
        else if(!r.ok) alert('Não foi possível sincronizar: '+(j.erro || 'HTTP '+r.status));
        else if(j.dados && !j.dados.ok) alert('A sincronização falhou e os dados anteriores foram mantidos:\n'+(j.dados.erro || ''));
        return carregar(false);
      })
      .catch(() => { alert('Falha de conexão ao sincronizar.'); if(b){ b.disabled = false; b.textContent = 'Sincronizar agora'; } });
  }

  setInterval(() => { if(!document.hidden) carregar(true); }, RECARGA_MS);
  document.addEventListener('visibilitychange', () => {
    if(!document.hidden && D && Date.now() - (D._carregadoEm || 0) > RECARGA_MS) carregar(true);
  });
  carregar(false);

  // ---------------- filtros ----------------
  function aplicarPreset(p){
    f.preset = p;
    const hoje = diaLocal(new Date().toISOString());
    if(p === 'tudo'){
      const ds = D.os.map(o => diaLocal(o.data_abertura)).sort();
      f.de = ds[0] || hoje;
    }else f.de = addDias(hoje, -(+p) + 1);
    f.ate = hoje;
  }
  // obra, técnico e período (abertura); status opcional
  function base(o){
    return (!f.obra || o.obra === f.obra) && (!f.tecnico || (f.tecnico === '__sem' ? !o.tecnico : o.tecnico === f.tecnico));
  }
  function noPeriodo(o){ const d = diaLocal(o.data_abertura); return d >= f.de && d <= f.ate; }
  function filtradas(){ return D.os.filter(o => base(o) && noPeriodo(o) && (!f.status || o.status === f.status)); }
  function buscadas(rows){
    const q = f.busca.trim().toLowerCase();
    if(!q) return rows;
    return rows.filter(o => [o.numero,o.obra,o.conta,o.tipo,o.descricao,o.tecnico,STATUS[o.status]].some(v => v && String(v).toLowerCase().includes(q)));
  }

  // ---------------- render ----------------
  function cabecalho(){
    return '<div class="os-head"><div><div class="os-eyebrow">'+'Sistema de O.S. · sincronização automática a cada 15 min (demonstração: dados fictícios)'+'</div><h2>Ordens de Serviço</h2></div>'+
      '<div class="oss-topo"><span class="os-sub" id="ossAtual"></span>'+''+'</div></div>';
  }

  function opcoes(lista, atual, todos){
    return '<option value="">'+todos+'</option>'+lista.map(v => '<option value="'+esc(v)+'"'+(v===atual?' selected':'')+'>'+esc(v)+'</option>').join('');
  }

  // contador de O.S. abertas no item "Ordens de Serviço" do menu lateral
  function atualizarMenu(){
    const el = document.getElementById('navOsAbertas'); if(!el) return;
    const n = D.os.filter(o => o.status === 'aberta' || o.status === 'em_andamento').length;
    el.textContent = n; el.hidden = !n;
    el.title = n+' O.S. aberta'+(n === 1 ? '' : 's')+' agora'+(D.exemplo ? ' (dados de exemplo)' : '');
  }

  function render(){
    D._carregadoEm = Date.now();
    atualizarMenu();
    const obras = [...new Set(D.os.map(o => o.obra).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'));
    const tecnicos = [...new Set(D.os.map(o => o.tecnico).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'));
    const statusPresentes = ORDEM.filter(s => D.os.some(o => o.status === s));
    raiz.innerHTML = cabecalho() +
      (D.exemplo ? '<div class="os-exemplo oss-exemplo" role="alert"><b>DADOS DE EXEMPLO</b><span>Todas as O.S. desta seção são fictícias. Nenhum número aqui representa obra, cliente ou técnico real.</span></div>' : '') +
      ((D.avisos||[]).length ? '<div class="oss-avisos" role="status">'+D.avisos.map(a => '<div>⚠ '+esc(a)+'</div>').join('')+'</div>' : '') +
      '<div class="os-filtros" role="group" aria-label="Filtros das O.S. sincronizadas">'+
        '<select class="os-ctl" id="ossObra" aria-label="Obra ou cliente">'+opcoes(obras, f.obra, 'Todas as obras')+'</select>'+
        '<select class="os-ctl" id="ossStatus" aria-label="Status"><option value="">Todos os status</option>'+statusPresentes.map(s => '<option value="'+s+'"'+(s===f.status?' selected':'')+'>'+STATUS[s]+'</option>').join('')+'</select>'+
        '<select class="os-ctl" id="ossTec" aria-label="Técnico">'+opcoes(tecnicos, f.tecnico, 'Todos os técnicos')+
          (D.os.some(o => !o.tecnico) ? '<option value="__sem"'+(f.tecnico==='__sem'?' selected':'')+'>Sem técnico</option>' : '')+'</select>'+
        ['7','30','90','tudo'].map(p => '<button type="button" class="os-pill" data-osspreset="'+p+'" aria-pressed="'+(f.preset===p)+'">'+(p==='tudo'?'Tudo':p+' dias')+'</button>').join('')+
        '<label class="os-ctl">De <input type="date" id="ossDe" value="'+f.de+'" class="oss-data"></label>'+
        '<label class="os-ctl">Até <input type="date" id="ossAte" value="'+f.ate+'" class="oss-data"></label>'+
      '</div>'+
      '<div id="ossCorpo"></div>'+
      '<div class="os-nota">Período filtrado pela data de abertura. <b>Abertas</b>, <b>em andamento</b> e <b>vencidas</b> contam as O.S. do filtro ainda pendentes; '+
        '<b>vencida</b> = pendente com data de agendamento já passada (O.S. sem agendamento não entram). <b>Fechadas no mês</b> = fechadas no mês corrente, '+
        'independentemente do período. <b>Tempo de atendimento</b> = fechamento − abertura, só O.S. fechadas. Fonte: '+esc(D.fonte || 'Sistema de O.S.')+
        (D.periodo && D.periodo.dias ? ' · sincroniza os últimos '+fmt(D.periodo.dias)+' dias.' : '.')+'</div>';

    document.getElementById('ossAtual').textContent = 'Última atualização: '+dataHora(D.atualizado_em) +
      (planilha() && D.exportado_em ? ' · exportação de '+dataHora(D.exportado_em) : '') +
      (D.sincronizacao && !D.sincronizacao.ok ? ' (última tentativa falhou)' : '');
    const bs = document.getElementById('ossSync'); if(bs) bs.onclick = sincronizarAgora;
    document.getElementById('ossObra').onchange = e => { f.obra = e.target.value; f.pagina = 1; corpo(); };
    document.getElementById('ossStatus').onchange = e => { f.status = e.target.value; f.pagina = 1; corpo(); };
    document.getElementById('ossTec').onchange = e => { f.tecnico = e.target.value; f.pagina = 1; corpo(); };
    raiz.querySelectorAll('[data-osspreset]').forEach(b => b.onclick = () => { aplicarPreset(b.dataset.osspreset); f.pagina = 1; render(); });
    document.getElementById('ossDe').onchange = e => { if(e.target.value){ f.de = e.target.value; f.preset = ''; f.pagina = 1; render(); } };
    document.getElementById('ossAte').onchange = e => { if(e.target.value){ f.ate = e.target.value; f.preset = ''; f.pagina = 1; render(); } };
    corpo();
  }

  function kpi(k, v, s, cor){
    return '<div class="os-card os-kpi"><div class="k">'+(cor ? '<span class="os-sw" style="background:'+cor+'"></span>' : '')+k+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';
  }

  function corpo(){
    const el = document.getElementById('ossCorpo');
    const rows = filtradas();
    const agora = Date.now();
    const hoje = new Date(), mesIni = new Date(hoje.getFullYear(), hoje.getMonth(), 1).getTime();
    const ab = rows.filter(o => o.status === 'aberta').length;
    const and = rows.filter(o => o.status === 'em_andamento').length;
    const fechMes = D.os.filter(o => base(o) && o.status === 'fechada' && o.data_fechamento && Date.parse(o.data_fechamento) >= mesIni).length;
    const hs = rows.filter(o => o.status === 'fechada' && typeof o.tempo_atendimento_horas === 'number').map(o => o.tempo_atendimento_horas);
    const media = hs.length ? hs.reduce((a,b) => a+b, 0) / hs.length : null;
    const pend = rows.filter(ehPendente);
    const comAgenda = pend.filter(o => o.data_agendamento).length;
    const venc = rows.filter(o => vencida(o, agora)).length;
    const nomeMes = hoje.toLocaleDateString('pt-BR', {month:'long'});

    el.innerHTML =
      '<div class="os-kpis oss-kpis">'+
        kpi('O.S. abertas', fmt(ab), 'no filtro atual', COR.aberta)+
        kpi('Em andamento', fmt(and), 'no filtro atual', COR.em_andamento)+
        kpi('Fechadas no mês', fmt(fechMes), 'em '+nomeMes, COR.fechada)+
        kpi('Tempo médio de atendimento', media == null ? '—' : tempo(media), media == null ? 'sem O.S. fechadas com datas no filtro' : 'média de '+fmt(hs.length)+' O.S. fechadas')+
        kpi('O.S. vencidas', comAgenda ? fmt(venc) : '—', comAgenda ? 'agendamento já passou · '+fmt(comAgenda)+' pendentes com agendamento' : 'nenhuma pendente com data de agendamento', null)+
      '</div>'+
      (rows.length ? (
      '<div class="os-grid oss-grid3">'+
        '<div class="os-card"><div class="os-ctitle"><span>O.S. por obra</span><span class="os-legend">'+ORDEM.filter(s => rows.some(o => o.status === s)).map(s => '<span><span class="os-sw" style="background:'+COR[s]+'"></span>'+STATUS[s]+'</span>').join('')+'</span></div><div id="ossPorObra"></div></div>'+
        '<div class="os-card"><div class="os-ctitle"><span>O.S. por status</span><span>'+fmt(rows.length)+' O.S.</span></div><div id="ossPorStatus"></div></div>'+
        '<div class="os-card"><div class="os-ctitle"><span>O.S. por técnico</span><span>total · tempo médio</span></div><div id="ossPorTec"></div></div>'+
      '</div>'+
      '<div class="os-card oss-bloco"><div class="os-ctitle"><span>Abertas × fechadas por dia</span><span class="os-legend"><span><span class="os-sw" style="background:'+COR.aberta+'"></span>Abertas (data de abertura)</span><span><span class="os-sw" style="background:'+COR.fechada+'"></span>Fechadas (data de fechamento)</span></span></div><div id="ossDia"></div></div>'
      ) : '<div class="os-card oss-bloco"><div class="os-vazio">Nenhuma ordem de serviço no filtro atual.</div></div>')+
      '<div class="os-card oss-bloco">'+
        '<div class="os-ctitle"><span>Lista de O.S.</span><span class="oss-acoes"><input type="search" class="os-ctl oss-busca" id="ossBusca" placeholder="Pesquisar nº, obra, técnico, defeito…" aria-label="Pesquisar O.S." value="'+esc(f.busca)+'"> <button type="button" class="os-pill" id="ossCsv">Exportar CSV</button></span></div>'+
        '<div class="os-tbox" id="ossTabela"></div></div>';

    if(rows.length){ porObra(rows); porStatus(rows); porTecnico(rows); porDia(); }
    tabela(rows);
    const busca = document.getElementById('ossBusca');
    busca.oninput = () => { f.busca = busca.value; f.pagina = 1; tabela(rows); };
    document.getElementById('ossCsv').onclick = () => exportarCsv(buscadas(rows));
  }

  // barras horizontais empilhadas por status (fechada → em andamento → aberta → cancelada)
  function porObra(rows){
    const g = {};
    rows.forEach(o => { const k = o.obra || 'Sem obra'; const x = g[k] = g[k] || {}; x[o.status] = (x[o.status]||0) + 1; });
    let lista = Object.entries(g).map(([k,v]) => ({k, v, t:Object.values(v).reduce((a,b) => a+b, 0)})).sort((a,b) => b.t-a.t || a.k.localeCompare(b.k));
    const extra = lista.length > 12 ? lista.length - 12 : 0; lista = lista.slice(0, 12);
    const max = Math.max(1, ...lista.map(x => x.t));
    const ordem = ['fechada','em_andamento','aberta','cancelada','nao_mapeado'];
    document.getElementById('ossPorObra').innerHTML = lista.map(x =>
      '<div class="os-row" data-tip="'+esc('<b>'+esc(x.k)+'</b><br>'+ordem.filter(s => x.v[s]).map(s => STATUS[s]+': '+fmt(x.v[s])).join('<br>'))+'">'+
        '<div class="n" title="'+esc(x.k)+'">'+esc(x.k)+'</div>'+
        '<div class="t">'+ordem.filter(s => x.v[s]).map(s => '<i style="width:'+(x.v[s]/max*100)+'%;background:'+COR[s]+'"></i>').join('')+'</div>'+
        '<div class="v">'+fmt(x.t)+'</div></div>').join('') +
      (extra ? '<div class="os-nota">+ '+fmt(extra)+' obra(s) com menos O.S. — use o filtro de obra.</div>' : '');
  }

  // barras por técnico (fechada → em andamento → aberta → cancelada) + total e tempo médio das fechadas
  function porTecnico(rows){
    const g = {};
    rows.forEach(o => { const k = o.tecnico || 'Sem técnico'; const x = g[k] = g[k] || {v:{}, hs:[]}; x.v[o.status] = (x.v[o.status]||0) + 1;
      if(o.status === 'fechada' && typeof o.tempo_atendimento_horas === 'number') x.hs.push(o.tempo_atendimento_horas); });
    const lista = Object.entries(g).map(([k,x]) => ({k, v:x.v, t:Object.values(x.v).reduce((a,b) => a+b, 0), media: x.hs.length ? x.hs.reduce((a,b) => a+b, 0) / x.hs.length : null}))
      .sort((a,b) => (a.k === 'Sem técnico') - (b.k === 'Sem técnico') || b.t-a.t || a.k.localeCompare(b.k,'pt-BR'));
    const max = Math.max(1, ...lista.map(x => x.t));
    const ordem = ['fechada','em_andamento','aberta','cancelada','nao_mapeado'];
    document.getElementById('ossPorTec').innerHTML = lista.map(x =>
      '<div class="os-row oss-row-tec" data-tip="'+esc('<b>'+esc(x.k)+'</b><br>'+ordem.filter(s => x.v[s]).map(s => STATUS[s]+': '+fmt(x.v[s])).join('<br>')+(x.media != null ? '<br>Tempo médio: '+tempo(x.media) : ''))+'">'+
        '<div class="n" title="'+esc(x.k)+'">'+esc(x.k)+'</div>'+
        '<div class="t">'+ordem.filter(s => x.v[s]).map(s => '<i style="width:'+(x.v[s]/max*100)+'%;background:'+COR[s]+'"></i>').join('')+'</div>'+
        '<div class="v">'+fmt(x.t)+'</div><div class="m">'+(x.media != null ? tempo(x.media) : '—')+'</div></div>').join('')+
      '<div class="os-nota">Última coluna: tempo médio de atendimento das O.S. fechadas do técnico. Técnicos identificados por código (dados fictícios).</div>';
  }

  function porStatus(rows){
    const lista = ORDEM.map(s => ({s, v: rows.filter(o => o.status === s).length})).filter(x => x.v);
    const max = Math.max(1, ...lista.map(x => x.v));
    document.getElementById('ossPorStatus').innerHTML = lista.map(x =>
      '<div class="os-row" data-tip="'+esc('<b>'+STATUS[x.s]+'</b><br>'+fmt(x.v)+' O.S. · '+fmt1(x.v/rows.length*100)+'%')+'">'+
        '<div class="n">'+STATUS[x.s]+'</div>'+
        '<div class="t"><i style="width:'+(x.v/max*100)+'%;background:'+COR[x.s]+';border-radius:0 4px 4px 0"></i></div>'+
        '<div class="v">'+fmt(x.v)+'</div></div>').join('');
  }

  // abertas por dia (data de abertura) × fechadas por dia (data de fechamento), no período; respeita obra/técnico
  function porDia(){
    const ab = {}, fe = {};
    D.os.filter(base).forEach(o => {
      const d = diaLocal(o.data_abertura); if(d >= f.de && d <= f.ate && (!f.status || o.status === f.status)) ab[d] = (ab[d]||0) + 1;
      if(o.data_fechamento && (!f.status || f.status === 'fechada')){ const df = diaLocal(o.data_fechamento); if(df >= f.de && df <= f.ate) fe[df] = (fe[df]||0) + 1; }
    });
    const dias = []; for(let d = f.de; d <= f.ate && dias.length <= 400; d = addDias(d, 1)) dias.push(d);
    const el = document.getElementById('ossDia');
    if(dias.length > 120){ el.innerHTML = '<div class="os-vazio">Período longo demais para a visão diária (máx. 120 dias) — reduza o período.</div>'; return; }
    const max = Math.max(1, ...dias.map(d => Math.max(ab[d]||0, fe[d]||0)));
    const passo = Math.ceil(dias.length / 12);
    el.innerHTML = '<div class="os-ymax">máx. '+fmt(max)+' O.S./dia</div>'+
      '<div class="os-cols oss-cols">'+dias.map(d =>
        '<div class="c" data-tip="'+esc('<b>'+dma(d)+'</b><br>Abertas: '+fmt(ab[d]||0)+'<br>Fechadas: '+fmt(fe[d]||0))+'">'+
          '<i style="height:'+((ab[d]||0)/max*100)+'%;background:'+COR.aberta+'"></i><i style="height:'+((fe[d]||0)/max*100)+'%;background:'+COR.fechada+'"></i></div>').join('')+'</div>'+
      '<div class="os-xax">'+dias.map((d,i) => '<span>'+(i % passo === 0 ? dm(d) : '')+'</span>').join('')+'</div>';
  }

  function tabela(rows){
    const lista = buscadas(rows);
    const vis = lista.slice(0, f.pagina * POR_PAGINA);
    const agora = Date.now();
    const el = document.getElementById('ossTabela');
    if(!lista.length){ el.innerHTML = '<div class="os-vazio">Nenhuma O.S. encontrada.</div>'; return; }
    el.innerHTML = '<table class="oss-tab"><thead><tr><th>Nº</th><th>Obra/cliente</th><th>Conta</th><th>Tipo/defeito</th><th>Descrição</th><th>Status</th><th>Técnico</th><th>Abertura</th><th>Agendamento</th><th>Fechamento</th><th>Atendimento</th></tr></thead><tbody>'+
      vis.map(o => '<tr>'+
        '<td>'+esc(o.numero)+'</td><td>'+esc(o.obra || '—')+'</td><td>'+esc(o.conta || '—')+'</td><td>'+esc(o.tipo || '—')+'</td>'+
        '<td class="oss-desc" title="'+esc(o.descricao || '')+'">'+esc(o.descricao || '—')+'</td>'+
        '<td><span class="oss-st"><span class="os-sw" style="background:'+COR[o.status]+'"></span>'+STATUS[o.status]+(vencida(o, agora) ? ' <span class="oss-venc">vencida</span>' : '')+'</span>'+
          (o.status_original && o.status === 'nao_mapeado' ? '<div class="oss-orig">'+esc(o.status_original)+'</div>' : '')+'</td>'+
        '<td>'+esc(o.tecnico || '—')+'</td><td>'+dataHora(o.data_abertura)+'</td><td>'+(dataHora(o.data_agendamento) || '—')+'</td><td>'+(dataHora(o.data_fechamento) || '—')+'</td>'+
        '<td>'+(typeof o.tempo_atendimento_horas === 'number' ? tempo(o.tempo_atendimento_horas) : '—')+'</td></tr>').join('')+
      '</tbody></table>'+
      '<div class="oss-rodape"><span>'+fmt(vis.length)+' de '+fmt(lista.length)+' O.S.</span>'+
        (vis.length < lista.length ? '<button type="button" class="os-pill" id="ossMais">Mostrar mais '+fmt(Math.min(POR_PAGINA, lista.length - vis.length))+'</button>' : '')+'</div>';
    const mais = document.getElementById('ossMais'); if(mais) mais.onclick = () => { f.pagina++; tabela(rows); };
  }

  // CSV para Excel pt-BR: separador ";", BOM UTF-8, todas as O.S. do filtro + pesquisa (não só a página visível)
  function exportarCsv(lista){
    const cols = [['numero','Número'],['obra','Obra/cliente'],['conta','Conta'],['tipo','Tipo/defeito'],['descricao','Descrição'],['status','Status'],['status_original','Status no sistema'],
      ['tecnico','Técnico'],['data_abertura','Abertura'],['data_agendamento','Agendamento'],['data_fechamento','Fechamento'],['tempo_atendimento_horas','Tempo de atendimento (h)']];
    const cel = v => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
    const val = (o, k) => k.startsWith('data_') ? dataHora(o[k]) : k === 'status' ? STATUS[o[k]] : k === 'tempo_atendimento_horas' && typeof o[k] === 'number' ? fmt1(o[k]) : o[k];
    const linhas = [cols.map(c => c[1]).join(';')].concat(lista.map(o => cols.map(([k]) => cel(val(o, k))).join(';')));
    if(D.exemplo) linhas.unshift('DADOS DE EXEMPLO – O.S. fictícias');
    const blob = new Blob(['﻿' + linhas.join('\r\n')], {type:'text/csv;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'os_demo_'+(D.exemplo ? 'EXEMPLO_' : '')+diaLocal(new Date().toISOString())+'.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // dica ao passar o mouse
  const tip = document.createElement('div'); tip.className = 'os-tip'; tip.hidden = true; document.body.appendChild(tip);
  raiz.addEventListener('mousemove', e => {
    const alvo = e.target.closest('[data-tip]');
    if(!alvo){ tip.hidden = true; return; }
    tip.innerHTML = alvo.dataset.tip; tip.hidden = false;
    tip.style.left = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8)+'px';
    tip.style.top = Math.min(e.clientY + 14, window.innerHeight - tip.offsetHeight - 8)+'px';
  });
  raiz.addEventListener('mouseleave', () => tip.hidden = true);
})();
