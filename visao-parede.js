/* Aba "Visão de parede" (modo TV/NOC). Monta tudo dentro de <section id="visao-parede"> (index.html).
 * VERSÃO DE DEMONSTRAÇÃO: todas as fontes são arquivos estáticos com dados FICTÍCIOS.
 *   Eventos: data/eventos.json (RP.eventos, js/dados.js)
 *   O.S.:    data/os.json        ← a mesma fonte da aba "Ordens de Serviço" (datas deslocadas para "agora")
 *   Mapa:    data/unidades.json  (posição das obras)
 * Só busca dados com a aba aberta. Nunca mostra dado inventado: fonte fora do ar vira aviso no topo.
 * Abrir direto na TV: /?visao=parede&tv=1 (modo TV: js/modo-tv.js)
 */
(function(){
  const raiz = document.getElementById('visao-parede');
  if(!raiz) return;

  const CONFIG = {
    fonte: 'data/eventos_parede.json',
    fonteOS: 'data/os.json',
    fonteUnidades: 'data/unidades.json',
    slaHoras: RP.REGRAS.slaHoras,   // regras de situação: js/dados.js (iguais no Mapa operacional e nas O.S.)
    atualizarCadaMin: 5,
  };

  // Nomes de coluna aceitos (sem acento, minúsculo). O primeiro de cada lista é o nome da fonte atual.
  const COLUNAS = {
    data:       ['data','data/hora','datahora','data_hora','data hora','timestamp'],
    hora:       ['hora','horario'],
    site:       ['empresa','site','obra','local','unidade','cliente','posto'],
    tipo:       ['tipo de evento','tipo','evento','tipo_evento','ocorrencia','descricao','analitico'],
    camera:     ['camera','dispositivo','equipamento','canal'],
    severidade: ['severidade','prioridade','criticidade','nivel','gravidade'],
    status:     ['status evento','status','situacao','tratativa'],
    escalonado: ['escalonado','escalonamento','escalado','escalonada'],
  };
  const COLUNAS_OS = {
    numero:     ['numero','n os','no os','n. os','os','ordem de servico','numero da os','numero os','id','protocolo'],
    abertura:   ['data_abertura','data abertura','abertura','data de abertura','aberta em','data'],
    fechamento: ['data_fechamento','data fechamento','fechamento','data de fechamento','encerramento'],
    previsao:   ['data_agendamento','previsao','prazo','data prevista','agendamento','data agendada'],
    site:       ['obra','cliente','conta','local','unidade','site','razao social'],
    defeito:    ['tipo','defeito','motivo','servico','descricao','problema','solicitacao'],
    status:     ['status','situacao','estado'],
    tecnico:    ['tecnico','responsavel','atendente','executor'],
    prioridade: ['prioridade','criticidade','urgencia'],
  };
  // Posição aproximada por palavra-chave: só para obra que não está no cadastro de unidades (o balão avisa).
  const COORDS = {};   // demonstração: todas as obras fictícias estão no cadastro de unidades
  const SEM_SITE = 'Sem empresa identificada';

  let EVENTOS = [], OS = [], UNIDADES = [], osExemplo = false, osEm = null;   // osEm: quando as O.S. saíram do sistema
  let erroEventos = '', erroOS = '', carregou = false, iniciado = false, mapa = null, camada = null, tiles = null, enquadrado = '', ultimoMapa = null, zoomMapa = 0;
  const $ = id => document.getElementById('vp-' + id);
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ativa = () => document.body.classList.contains('vp-ativa');

  // endereço da tela com os filtros, para a TV voltar igual ao recarregar
  function urlParede(){
    const q = new URLSearchParams({visao:'parede'}), g = RP.filtro;
    if(g.escolhido) g.mes ? q.set('mes', g.mes) : q.set('p', g.periodo);
    if(g.obra) q.set('base', g.obra);
    if(document.body.classList.contains('tv')) q.set('tv', '1');
    return '?'+q;
  }

  // ---------- leitura das fontes ----------
  function acharColuna(headers, chave, lista){
    const hs = headers.map(norm);
    for(const c of lista[chave]){ const i = hs.indexOf(c); if(i >= 0) return headers[i]; }
    return null;
  }
  function paraData(v){
    if(v instanceof Date) return v;
    const s = String(v || '').trim(), m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
    if(m) return new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
    const d = new Date(s); return !s || isNaN(d) ? null : d;
  }
  const simNao = v => ['sim','s','true','1','yes','x','escalonado'].includes(norm(v));
  const ALTA = s => ['alta','critica','critico','grave','urgente','1'].includes(s);
  const PEND = s => ['novo','em analise','pendente','aberto','em aberto','nao tratado','aguardando','em andamento'].includes(s);

  // categoria "crítico" = a mesma classificação da aba Tipos de evento (TIPOS_EVENTO, no index.html)
  const criticos = new Set((typeof TIPOS_EVENTO === 'undefined' ? [] : TIPOS_EVENTO).filter(t => t.cat === 'critico').map(t => norm(t.nome)));

  function normalizarLinhas(linhas){
    if(!linhas.length) return [];
    const h = Object.keys(linhas[0]), col = {};
    for(const k in COLUNAS) col[k] = acharColuna(h, k, COLUNAS);
    return linhas.map(r => {
      const tipo = String(r[col.tipo] ?? 'Evento').trim(), status = String(r[col.status] ?? '').trim();
      return {
        data: paraData(col.hora ? r[col.data] + ' ' + r[col.hora] : r[col.data]),
        site: String(r[col.site] ?? '').trim() || SEM_SITE, tipo, status,
        camera: String(r[col.camera] ?? '').trim(),
        alta: col.severidade ? ALTA(norm(r[col.severidade])) : criticos.has(norm(tipo)),
        pend: PEND(norm(status)),
        esc: col.escalonado ? simNao(r[col.escalonado]) : norm(status) === 'escalonado',
      };
    }).filter(e => e.data && !isNaN(e.data) && e.data <= Date.now());
  }
  const FECHADA = s => /(fechad|conclu|finaliz|encerrad|resolvid|cancelad)/.test(s);
  function normalizarOS(linhas){
    if(!linhas.length) return [];
    const h = Object.keys(linhas[0]), col = {};
    for(const k in COLUNAS_OS) col[k] = acharColuna(h, k, COLUNAS_OS);
    return linhas.map(r => {
      const st = norm(r[col.status]).replace(/_/g, ' ');
      return { numero: String(r[col.numero] ?? '').trim(), abertura: paraData(r[col.abertura]), fechamento: paraData(r[col.fechamento]),
        previsao: paraData(r[col.previsao]), site: RP.nomeObra(String(r[col.site] ?? '').trim()) || 'Sem obra', defeito: String(r[col.defeito] ?? '').trim(),
        status: st, tecnico: String(r[col.tecnico] ?? '').trim(), prio: norm(r[col.prioridade]),
        aberta: !FECHADA(st), concluida: FECHADA(st) && !st.startsWith('cancelad') };
    }).filter(o => o.abertura);
  }

  async function buscar(url){
    const r = await fetch(url, {cache:'no-store', credentials:'same-origin'});
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  // os eventos são os de data/eventos.json, os mesmos das outras abas (RP.eventos);
  // o horário vem sem fuso (UTC por convenção em js/dados.js) e aqui vira hora local do navegador
  function deRPEventos(){
    const E = RP.eventos;
    if(E.erro) throw new Error(E.erro);
    return E.linhas.map(e => { const d = new Date(e.t); return {
      data: new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()),
      site: e.empresa ? RP.nomeObra(e.empresa) : SEM_SITE, tipo: e.tipo, status: e.status, camera: '',
      alta: criticos.has(norm(e.tipo)), pend: e.pend, esc: e.esc }; }).filter(e => e.data <= Date.now());
  }
  // alarmes exportados do VMS não têm escalonamento: a segunda linha do gráfico passa a ser "não tratados" (amarelo)
  const dssAtivo = () => !!(RP.eventos && RP.eventos.dss);
  const destaque = e => dssAtivo() ? e.pend : e.esc;
  async function carregarFonte(){
    try {
      if(RP.eventos && RP.eventos.carregar){ await RP.eventos.carregar(); EVENTOS = deRPEventos(); }
      else EVENTOS = normalizarLinhas((await buscar(CONFIG.fonte)).eventos || []);
      erroEventos = EVENTOS.length ? '' : 'SEM EVENTOS';
    }
    catch(e){ console.warn('Visão de parede: eventos', e); erroEventos = EVENTOS.length ? 'EVENTOS SEM ATUALIZAR' : 'EVENTOS INDISPONÍVEIS'; }
  }
  async function carregarFonteOS(){
    try { const d = (await buscar(CONFIG.fonteOS)).dados || {}; demoDeslocarOS(d); OS = normalizarOS(d.os || []); osExemplo = !!d.exemplo; osEm = paraData(d.exportado_em || d.atualizado_em); erroOS = ''; }
    catch(e){ console.warn('Visão de parede: O.S.', e); erroOS = OS.length ? 'O.S. SEM ATUALIZAR' : 'O.S. INDISPONÍVEIS'; }
  }
  // DEMONSTRAÇÃO: datas das O.S. fictícias deslocadas para "atualizado_em" cair agora (a mesma regra de os-sync.js)
  function demoDeslocarOS(d){
    const off = Date.now() - Date.parse(d.atualizado_em); if(isNaN(off)) return;
    const mover = s => s ? new Date(Date.parse(s) + off).toISOString() : s;
    ['atualizado_em','exportado_em'].forEach(k => { if(d[k]) d[k] = mover(d[k]); });
    (d.os || []).forEach(o => ['data_abertura','data_agendamento','data_fechamento'].forEach(k => { o[k] = mover(o[k]); }));
  }
  async function carregarUnidades(){
    if(UNIDADES.length) return;
    try { UNIDADES = ((await buscar(CONFIG.fonteUnidades)).unidades || []).map(u => ({obra:u.obra, latitude:u.lat, longitude:u.lng})).filter(u => u.obra && u.latitude != null); }
    catch(e){ console.warn('Visão de parede: unidades', e); }
  }
  async function carregar(){
    await Promise.all([carregarFonte(), carregarFonteOS(), carregarUnidades()]);
    carregou = true; if(ativa()) render();
  }

  // ---------- regras ----------
  const foraSLA = o => RP.foraSLA(o.abertura, o.previsao);
  const dma = d => d.toLocaleDateString('pt-BR');
  const hm = d => d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
  function ha(d){ const m = Math.round((Date.now() - d) / 6e4); return m < 60 ? 'há '+m+' min' : m < 1440 ? 'há '+Math.round(m/60)+' h' : dma(d).slice(0,5)+' '+hm(d); }
  function idade(ms){ const h = ms / 36e5; return h < 1 ? Math.round(h*60)+' min' : h < 48 ? Math.round(h)+' h' : Math.round(h/24)+' dias'; }

  function coordSite(nome){
    const n = norm(nome);
    const obra = [...new Set(UNIDADES.map(u => u.obra))].filter(o => { const k = norm(o); return n.includes(k) || k.includes(n); }).sort((a,b) => b.length - a.length)[0];
    if(obra){
      const us = UNIDADES.filter(u => u.obra === obra), media = k => us.reduce((s,u) => s + u[k], 0) / us.length;
      return {p:[media('latitude'), media('longitude')], nota: us.length > 1 ? 'centro de '+us.length+' unidades' : ''};
    }
    for(const k in COORDS) if(n.includes(k)) return {p:COORDS[k], nota:'posição aproximada'};
    return null;
  }

  // ---------- estrutura ----------
  const card = (titulo, lado, corpo) => '<div class="vp-card"><h3>'+titulo+lado+'</h3>'+corpo+'</div>';
  const ponto = c => '<i class="vp-ponto" style="background:var(--vp-'+c+')"></i>';
  function montar(){
    raiz.innerHTML = '<div class="vp-root" id="vp-root">'+
      '<div class="vp-topo"><img class="vp-logo" id="vp-logo" alt="Central de Monitoramento">'+
        '<div class="vp-titulo"><h2>Dashboard de Eventos</h2><p id="vp-subtitulo">Visão de parede</p></div>'+
        '<div class="vp-avisos" id="vp-avisos" role="status"></div>'+
        '<div class="vp-controles"><select id="vp-periodo" aria-label="Período"><option value="hoje">24 horas</option><option value="7">7 dias</option><option value="30">30 dias</option></select><select id="vp-obra" aria-label="Obra"></select><button type="button" id="vp-menos" aria-label="Diminuir o texto">A−</button><span id="vp-zoomv">100%</span><button type="button" id="vp-mais" aria-label="Aumentar o texto">A+</button>'+
          '<button type="button" id="vp-tema">Tema</button><button type="button" id="vp-cheia">Tela cheia</button><button type="button" id="vp-tv" title="Tela cheia, sem menu, alternando Visão de parede, Mapa e O.S. a cada 30 s">Modo TV</button></div>'+
        '<div class="vp-relogio"><div class="vp-hora" id="vp-hora"></div><div class="vp-data" id="vp-data"></div></div></div>'+
      '<div class="vp-grade">'+
        card('Obras e unidades', '<small class="vp-janela"></small>', '<div class="vp-chips" id="vp-chips"></div><div class="vp-lista" id="vp-piores"></div><div class="vp-rodape" id="vp-pioresFoot"></div>')+
        card('Mapa', '<small class="vp-legenda"><span>'+ponto('crit')+'Crítico</span><span>'+ponto('warn')+'Atenção</span><span>'+ponto('ok')+'Saudável</span></small>', '<div class="vp-mapa" id="vp-mapa"></div>')+
        card('Ordens de serviço', '<small id="vp-osFonte">Sistema de O.S.</small>', '<div class="vp-osnums"><div class="vp-osnum"><b id="vp-osAbertas">–</b><span>Abertas</span></div>'+
          '<div class="vp-osnum"><b class="vp-crit-t" id="vp-osAtrasadas">–</b><span title="Agendamento vencido ou, sem agendamento, aberta há mais de '+CONFIG.slaHoras+' h">Fora do SLA (&gt; '+CONFIG.slaHoras+' h)</span></div>'+
          '<div class="vp-osnum"><b class="vp-ok-t" id="vp-osFechHoje">–</b><span>Concluídas hoje</span></div></div><div class="vp-lista" id="vp-osFila"></div>')+
        card('Últimos eventos', '', '<div class="vp-lista" id="vp-eventos"></div>')+
        card('<span id="vp-grafTit">Eventos por hora</span>', '<small class="vp-janela"></small>', '<div class="vp-hora-graf"><div class="vp-hora-nums"><span>'+ponto('info')+'Total</span><b id="vp-tot24">–</b><span>'+ponto(dssAtivo() ? 'warn' : 'crit')+'<span id="vp-escRot">'+(dssAtivo() ? 'Não tratados' : 'Escalonados')+'</span></span><b class="'+(dssAtivo() ? 'vp-warn-t' : 'vp-crit-t')+'" id="vp-esc24">–</b></div>'+
          '<div class="vp-graf"><svg id="vp-chart" preserveAspectRatio="none" role="img" aria-label="Eventos por hora"></svg><div class="vp-eixo"><span id="vp-x0"></span><span id="vp-x1"></span><span id="vp-x2"></span></div></div></div>')+
        card('<span id="vp-diaTit">Eventos hoje</span>', '', '<div class="vp-grande"><b id="vp-kHoje">–</b><div id="vp-kResumo"></div></div>')+
      '</div></div>';
    $('periodo').onchange = e => RP.mudarFiltro({periodo:e.target.value});
    $('obra').onchange = e => RP.mudarFiltro({obra:e.target.value || null});
    $('piores').onclick = e => { const l = e.target.closest('[data-obra]'); if(l) RP.filtrarObra(l.dataset.obra); };
    $('menos').onclick = () => zoom(-.1);
    $('mais').onclick = () => zoom(.1);
    $('tema').onclick = () => document.getElementById('themeToggle').click();   // mesmo tema do site inteiro
    $('cheia').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('root').requestFullscreen();
    $('tv').onclick = () => RP.modoTv && RP.modoTv();
    zoom(0); aplicarTema();
  }

  // ---------- desenho ----------
  // preenche a lista e tira do fim o que não coube (nenhuma linha aparece cortada)
  function listar(el, itens, vazio){
    el.innerHTML = itens.join('') || '<div class="vp-vazio">'+vazio+'</div>';
    while(el.children.length > 1 && el.scrollHeight > el.clientHeight + 1) el.lastElementChild.remove();
    return itens.length ? el.children.length : 0;
  }

  function render(){
    const agora = Date.now(), dia = 864e5, carregando = carregou ? '' : 'Carregando…';
    const ultimo = EVENTOS.length ? new Date(EVENTOS.reduce((m, e) => Math.max(m, +e.data), -Infinity)) : null;   // sem "...": 250 mil alarmes estouram a pilha
    // planilha parada há mais de 24 h: mostra as últimas 24 h DA BASE, sempre com a data à vista
    const antiga = !!ultimo && agora - ultimo > dia;
    const ref = antiga ? +ultimo : agora;
    // filtro global. Sem período escolhido a parede mostra 24 h; "Tudo" e mês viram 30 dias (o arquivo desta tela tem um mês)
    const g = RP.filtro, dias = !g.escolhido ? 1 : g.mes || g.periodo === 'tudo' ? 30 : g.periodo === 'hoje' ? 1 : +g.periodo;
    const daObra = x => !g.obra || RP.obraDe(x.site) === g.obra;
    const EV = EVENTOS.filter(daObra), OSF = OS.filter(daObra);
    const ini0 = new Date(ref); ini0.setHours(0,0,0,0); ini0.setDate(ini0.getDate() - dias + 1);
    const ult24 = EV.filter(e => ref - e.data < dia && e.data <= ref), ult = dias === 1 ? ult24 : EV.filter(e => e.data >= ini0 && e.data <= ref);
    const abertas = OSF.filter(o => o.aberta);
    $('periodo').value = String(dias === 1 ? 'hoje' : dias);
    const lista = RP.obras(); if(g.obra && !lista.includes(g.obra)) lista.push(g.obra);
    $('obra').innerHTML = '<option value="">Todas as obras</option>'+lista.map(o => '<option'+(o === g.obra ? ' selected' : '')+'>'+esc(o)+'</option>').join('');

    $('avisos').innerHTML = [antiga && 'EVENTOS ATÉ '+dma(ultimo), erroEventos, osExemplo ? 'O.S. DE EXEMPLO' : osEm && agora - osEm > dia && 'O.S. ATÉ '+dma(osEm), erroOS].filter(Boolean).map(a => '<span class="vp-aviso">'+esc(a)+'</span>').join('');
    raiz.querySelectorAll('.vp-janela').forEach(el => { el.textContent = dias > 1 ? dias+' dias'+(antiga ? ' até '+dma(ultimo) : '') : antiga ? '24 h até '+dma(ultimo)+' '+hm(ultimo) : 'últimas 24 h'; });
    $('data').textContent = new Date().toLocaleDateString('pt-BR', {weekday:'long', day:'numeric', month:'long'}) + (ultimo && !antiga ? ' · último evento '+hm(ultimo) : '');

    // obras
    const nomes = [...new Set(EV.map(e => e.site).filter(s => s !== SEM_SITE).concat(abertas.map(o => o.site)))];
    const peso = {crit:0, warn:1, ok:2}, rot = {crit:'Crítico', warn:'Atenção', ok:'Saudável'};
    const sites = nomes.map(s => {
      const ev = ult24.filter(e => e.site === s), os = abertas.filter(o => o.site === s);
      const altos = ev.filter(e => e.alta).length, pend = ev.filter(e => e.pend).length, osAtr = os.filter(foraSLA).length;
      const st = RP.situacaoObra({eventos:ev.length, altos, pendentes:pend, osForaSLA:osAtr});
      return {nome:s, st, n:dias === 1 ? ev.length : ult.filter(e => e.site === s).length, osAb:os.length, osAtr, coord:coordSite(s)};
    }).sort((a,b) => peso[a.st] - peso[b.st] || b.osAtr - a.osAtr || b.n - a.n);
    const cont = k => sites.filter(s => s.st === k).length;
    $('subtitulo').textContent = 'Visão de parede'+(g.obra ? ' · Obra: '+g.obra : nomes.length ? ' · '+nomes.length+' obras' : '');
    $('chips').innerHTML = [['crit','✕'],['warn','⚠'],['ok','✓']].map(([k,i]) => '<div class="vp-chip vp-'+k+'-t">'+i+' <b>'+cont(k)+'</b> '+rot[k]+'</div>').join('');
    const semEmpresa = ult.filter(e => e.site === SEM_SITE).length;
    $('pioresFoot').textContent = ' ';   // reserva a linha do rodapé antes de medir a lista
    const visiveis = listar($('piores'), sites.slice(0,8).map(s => '<div class="vp-linha '+s.st+'"'+(RP.filtravel(s.nome) ? ' data-obra="'+esc(s.nome)+'" title="Clique para filtrar"' : '')+'><div class="vp-nome">'+esc(s.nome)+'</div><div class="vp-sit vp-'+s.st+'-t">'+rot[s.st]+(s.n ? ' · '+s.n+' ev.' : '')+(s.osAb ? ' · '+s.osAb+' O.S.' : '')+'</div></div>'), carregando || 'Sem obras.');
    $('pioresFoot').textContent = [visiveis && visiveis+' de '+sites.length+' obras', semEmpresa && semEmpresa+' eventos sem obra identificada'].filter(Boolean).join(' · ') || ' ';

    // O.S.
    const ini = new Date(); ini.setHours(0,0,0,0);
    const semOS = !OS.length;   // fonte fora do ar (e não "obra sem O.S.")
    $('osFonte').textContent = 'Sistema de O.S.'+(osEm ? ' · dados de '+dma(osEm).slice(0,5)+' '+hm(osEm) : '');
    $('osAbertas').textContent = semOS ? '–' : abertas.length;
    $('osAtrasadas').textContent = semOS ? '–' : abertas.filter(foraSLA).length;
    $('osFechHoje').textContent = semOS ? '–' : OSF.filter(o => o.concluida && o.fechamento && o.fechamento >= ini).length;
    listar($('osFila'), abertas.slice().sort((a,b) => a.abertura - b.abertura).slice(0,8).map(o => {
      const atr = foraSLA(o), alta = ALTA(o.prio);
      return '<div class="vp-item"><div><div class="vp-item-t">O.S. '+esc(o.numero || 's/nº')+' <i>· '+esc(o.defeito)+'</i></div><div class="vp-item-s">'+esc([o.site, o.tecnico, o.status].filter(Boolean).join(' · '))+'</div></div>'+
        '<div class="vp-quando"><div'+(atr ? ' class="vp-crit-t"' : '')+'>há '+idade(agora - o.abertura)+'</div>'+(atr ? '<span class="vp-tag vp-crit-t">fora do SLA</span>' : alta ? '<span class="vp-tag vp-warn-t">prioridade alta</span>' : '')+'</div></div>'; }),
      carregando || (semOS ? 'O.S. indisponíveis no momento.' : 'Nenhuma O.S. aberta.'));

    // últimos eventos
    listar($('eventos'), EV.slice().sort((a,b) => b.data - a.data).slice(0,9).map(e => {
      const k = e.alta || e.esc ? 'crit' : e.pend ? 'warn' : 'ok';
      return '<div class="vp-item"><div><div class="vp-item-t"><span class="vp-'+k+'-t">'+({crit:'✕',warn:'⚠',ok:'✓'}[k])+'</span> '+esc(e.tipo)+(e.camera ? ' <i>· '+esc(e.camera)+'</i>' : '')+'</div>'+
        '<div class="vp-item-s">'+esc([e.site, e.status].filter(Boolean).join(' · '))+'</div></div><div class="vp-quando">'+ha(e.data)+'</div></div>'; }),
      carregando || 'Sem eventos.');

    // gráfico por hora
    const n = dias === 1 ? 24 : dias, total = Array(n).fill(0), escal = Array(n).fill(0);
    ult.forEach(e => { const i = dias === 1 ? 23 - Math.floor((ref - e.data) / 36e5) : Math.floor((e.data - ini0) / dia); if(i >= 0 && i < n){ total[i]++; if(destaque(e)) escal[i]++; } });
    $('grafTit').textContent = dias === 1 ? 'Eventos por hora' : 'Eventos por dia';
    $('tot24').textContent = ultimo ? ult.length : '–';
    $('esc24').textContent = ultimo ? ult.filter(destaque).length : '–';
    $('escRot').textContent = dssAtivo() ? 'Não tratados' : 'Escalonados'; $('esc24').className = dssAtivo() ? 'vp-warn-t' : 'vp-crit-t';
    $('escRot').previousElementSibling.style.background = 'var(--vp-'+(dssAtivo() ? 'warn' : 'crit')+')';
    grafico(total, escal);
    const eixo = dias > 1 ? [0, (dias-1)/2, dias-1].map(k => dma(new Date(+ini0 + Math.round(k) * dia)).slice(0,5))
      : antiga ? [dia, dia/2, 0].map(k => hm(new Date(ref - k))) : ['há 24 h', 'há 12 h', 'agora'];
    eixo.forEach((x, i) => { $('x'+i).textContent = x; });

    // número do dia
    const d0 = new Date(ref); d0.setHours(0,0,0,0);
    const hoje = dias > 1 ? ult : EV.filter(e => e.data >= d0 && e.data <= ref);
    $('diaTit').textContent = dias > 1 ? 'Eventos em '+dias+' dias' : antiga ? 'Eventos em '+dma(ultimo) : 'Eventos hoje';
    $('kHoje').textContent = ultimo ? hoje.length : '–';
    $('kResumo').innerHTML = !ultimo ? '' : (dssAtivo() ? '' : '<b class="vp-crit-t">'+hoje.filter(e => e.esc).length+'</b> escalonados · ')+'<b class="vp-warn-t">'+hoje.filter(e => e.pend).length+'</b> '+(dssAtivo() ? 'não tratados' : 'pendentes')+' · <b class="vp-ok-t">'+hoje.filter(e => norm(e.status) === 'tratado').length+'</b> tratados';

    desenharMapa(sites, rot, peso);
  }

  function grafico(a, b){
    const W = 400, H = 200, max = Math.max(1, ...a);
    const p = arr => arr.map((v,i) => (i/(arr.length-1)*W).toFixed(1)+','+(H-2-v/max*(H-12)).toFixed(1)).join(' ');
    const svg = $('chart'); svg.setAttribute('viewBox', '0 0 '+W+' '+H);
    svg.innerHTML = '<polygon points="0,'+H+' '+p(a)+' '+W+','+H+'" style="fill:var(--vp-info);opacity:.14"/>'+
      '<polyline points="'+p(a)+'" style="fill:none;stroke:var(--vp-info);stroke-width:2.5" vector-effect="non-scaling-stroke"/>'+
      '<polyline points="'+p(b)+'" style="fill:none;stroke:var(--vp-'+(dssAtivo() ? 'warn' : 'crit')+');stroke-width:2" vector-effect="non-scaling-stroke"/>';
  }

  function desenharMapa(sites, rot, peso){
    if(!window.L) return;
    if(!mapa){
      mapa = L.map('vp-mapa', {zoomControl:false, scrollWheelZoom:false}).setView([-5.2,-39.3], 7);
      camada = L.layerGroup().addTo(mapa);
      mapa.on('zoomend', () => { if(ultimoMapa && mapa.getZoom() !== zoomMapa) desenharMapa(...ultimoMapa); });
      aplicarTema();
    }
    ultimoMapa = null;   // o enquadramento abaixo também dispara 'zoomend': não redesenhar por cima
    camada.clearLayers();
    // obras na mesma posição viram um pino só (pior situação, eventos somados)
    const grupos = {};
    sites.filter(s => s.coord).forEach(s => { const k = s.coord.p.map(x => x.toFixed(3)).join(); (grupos[k] = grupos[k] || []).push(s); });
    const lista = Object.values(grupos), pts = lista.map(g => g[0].coord.p);
    const chave = pts.join('|');   // só reenquadra quando as posições mudam
    const novo = pts.length && chave !== enquadrado;
    if(novo){ enquadrado = chave; mapa.fitBounds(pts, {padding:[44,44], maxZoom:9, animate:false}); }
    ultimoMapa = [sites, rot, peso]; zoomMapa = mapa.getZoom();
    // pinos que se sobrepõem são afastados, com uma linha até o ponto real
    const pos = lista.map(g => {
      const n = g.reduce((t,s) => t + s.n, 0), p = mapa.latLngToLayerPoint(g[0].coord.p);
      return {g, n, real:p, p:L.point(p.x, p.y), d:26 + Math.min(n, 30) / 2};
    });
    RP.afastar(pos);
    if(novo){   // pino empurrado para fora do quadro: desloca o mapa até caber
      const t = mapa.getSize(), c = pos.map(o => ({r:o.d / 2 + 4, q:mapa.layerPointToContainerPoint(o.p)}));
      const falta = (eixo, lado) => Math.min(0, ...c.map(o => o.q[eixo] - o.r)) || Math.max(0, ...c.map(o => o.q[eixo] + o.r - lado));
      const dx = falta('x', t.x), dy = falta('y', t.y);
      if(dx || dy) mapa.panBy([dx, dy], {animate:false});
    }
    pos.forEach(({g, n, real, p, d}) => {
      const st = g.map(s => s.st).sort((a,b) => peso[a] - peso[b])[0], onde = mapa.layerPointToLatLng(p);
      const texto = g.map(s => '<b>'+esc(s.nome)+'</b>: '+rot[s.st]+' · '+(s.n ? s.n+' eventos' : 'sem eventos ligados a esta obra')+' · '+s.osAb+' O.S. abertas'+(s.osAtr ? ' ('+s.osAtr+' fora do SLA)' : '')).join('<br>');
      if(real.distanceTo(p) > 6) L.polyline([g[0].coord.p, onde], {color:getComputedStyle($('root')).color, weight:2, opacity:.9, interactive:false}).addTo(camada);
      L.marker(onde, {alt:g[0].nome, riseOnHover:true, icon:L.divIcon({className:'', iconSize:[d,d], html:'<div class="vp-pino '+st+'" style="width:'+d+'px;height:'+d+'px">'+(n || '')+'</div>'})})
        .bindTooltip(texto+(g[0].coord.nota ? '<br><i>'+g[0].coord.nota+'</i>' : '')).on('click', () => RP.filtrarObra(g[0].nome)).addTo(camada);
    });
  }

  function aplicarTema(){
    if(!$('root')) return;
    const claro = document.documentElement.getAttribute('data-theme') === 'light';
    $('logo').src = claro ? 'assets/logo-escuro.svg' : 'assets/logo-branco.svg';
    if(!mapa) return;
    if(tiles) tiles.remove();
    tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap', className: claro ? '' : 'vp-tile-escuro', referrerPolicy:'strict-origin-when-cross-origin'}).addTo(mapa);
  }
  new MutationObserver(aplicarTema).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});

  // ---------- controles ----------
  let fator = 1;
  try { fator = Math.min(1.8, Math.max(.6, +localStorage.getItem('demo-parede-zoom') || 1)); } catch(e){}
  function zoom(d){
    fator = Math.min(1.8, Math.max(.6, +(fator + d).toFixed(1)));
    $('root').style.setProperty('--vp-zoom', fator);
    $('zoomv').textContent = Math.round(fator * 100)+'%';
    try { localStorage.setItem('demo-parede-zoom', fator); } catch(e){}
    if(d) ajustar();
  }
  window.addEventListener('rp-filtro', () => { if(ativa()){ history.replaceState(null, '', location.pathname+urlParede()); render(); } });
  window.addEventListener('rp-obras', () => { if(ativa() && iniciado) render(); });
  let espera;
  function ajustar(){ clearTimeout(espera); espera = setTimeout(() => { if(!ativa()) return; if(mapa){ mapa.invalidateSize(); enquadrado = ''; } render(); }, 150); }
  function relogio(){ if(ativa()) $('hora').textContent = hm(new Date()); }
  window.addEventListener('resize', () => { if(iniciado) ajustar(); });
  document.addEventListener('fullscreenchange', () => { if(iniciado){ $('cheia').textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia'; ajustar(); } });

  function biblioteca(){   // o mesmo Leaflet do Mapa operacional, servido pelo próprio site
    return RP.carregarLeaflet().catch(() => {});
  }

  // ---------- entrar e sair da aba ----------
  function entrar(){
    if(ativa()) return;
    document.body.classList.add('vp-ativa');
    history.replaceState(null, '', location.pathname+urlParede());
    if(!iniciado){
      iniciado = true; montar();
      setInterval(relogio, 1000);
      setInterval(() => { if(ativa()) render(); }, 60e3);
      setInterval(() => { if(ativa()) carregar(); }, CONFIG.atualizarCadaMin * 60e3);
      biblioteca().then(() => { if(ativa()) render(); });
    }
    relogio(); ajustar(); carregar();
  }
  function sair(alvo){
    if(!ativa()) return;
    document.body.classList.remove('vp-ativa');
    sincronizarUrl();                              // index.html: volta a URL dos filtros
    window.dispatchEvent(new Event('resize'));     // o Mapa operacional refaz o tamanho
    manterNaSecao(document.querySelector(alvo));
  }
  // Aberta direto na TV, o Mapa operacional só se monta ao sair daqui: ele cresce e empurraria a seção escolhida
  // para fora da tela. Por 3 s, realinha a seção a cada mudança de altura; para se a pessoa rolar ou clicar.
  function manterNaSecao(secao){
    const mapaOp = document.getElementById('mapa-operacional');
    if(!secao || !mapaOp || !('ResizeObserver' in window)) return;
    let altura = mapaOp.offsetHeight;
    const ro = new ResizeObserver(() => { if(mapaOp.offsetHeight !== altura){ altura = mapaOp.offsetHeight; secao.scrollIntoView({block:'start'}); } });
    const gestos = ['wheel','touchstart','keydown','pointerdown'];
    const parar = () => { ro.disconnect(); gestos.forEach(g => window.removeEventListener(g, parar)); };
    ro.observe(mapaOp); gestos.forEach(g => window.addEventListener(g, parar, {passive:true})); setTimeout(parar, 3000);
  }
  // captura: troca a tela antes do clique normal do menu (que marca o item ativo e rola até a seção)
  document.getElementById('navGrupo').addEventListener('click', e => {
    const item = e.target.closest('.nav-item'); if(!item) return;
    item.dataset.target === '#visao-parede' ? entrar() : sair(item.dataset.target);
  }, true);
  RP.abrirParede = () => { if(!ativa()) document.querySelector('.nav-item[data-target="#visao-parede"]').click(); };
  if(window.ABRIR_VISAO_PAREDE) RP.abrirParede();
})();
