/* Seção "Mapa operacional" — central de monitoramento geográfico (Leaflet + OpenStreetMap).
 * Monta tudo dentro de <div id="mapaOperacional"></div>.
 *
 * VERSÃO DE DEMONSTRAÇÃO (portfólio): todos os dados abaixo são FICTÍCIOS.
 *  - data/unidades.json        → cadastro de unidades (qualidade da coordenada, município IBGE, status das câmeras).
 *  - data/ordens_servico.json  → ordens de serviço, ligadas à unidade pelas contas da central de alarmes.
 *  - data/temperaturas.json    → leituras das câmeras térmicas (horários deslocados para "agora" ao carregar).
 *  - data/conectividade.json   → link de internet de cada unidade (roteador / satélite), horários deslocados para "agora".
 *  - geo/municipios-ne.json    → limites municipais do IBGE (dado público), carregado só quando a camada é ligada.
 *  - Ocorrências do painel de eventos só trazem a obra: aparecem no círculo da obra (camada "Obras"),
 *    no centro das unidades dela.
 *
 * Bibliotecas locais (vendor/): Leaflet 1.9.4, Leaflet.markercluster 1.5.3, Leaflet.heat 0.2.0,
 * carregadas só quando a seção chega perto da tela.
 *
 * Correção de coordenadas: marcada no mapa ou por busca de endereço (Nominatim/OpenStreetMap, só quando
 * o operador clica em "Buscar"). Fica salva neste navegador e pode ser exportada em CSV.
 */
(function(){
  const FONTE = 'data/unidades.json';
  const OS_FONTE = 'data/ordens_servico.json';
  const MALHA = 'geo/municipios-ne.json';
  const TEMP_FONTE = 'data/temperaturas.json';
  // link de internet por unidade (na versão original, API de gestão dos roteadores, somente leitura) — demonstração: arquivo fictício
  const LINK_FONTE = 'data/conectividade.json';
  const HORAS_RECENTE = 3;   // leitura de temperatura mais velha que isso não entra no calor "agora"
  const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
  const CHAVE_CORR = 'mo-correcoes', CHAVE_BASE = 'mo-base';
  const raiz = document.getElementById('mapaOperacional');
  if(!raiz) return;
  raiz.classList.add('mo-root');

  const CAT = {
    base:     {nome:'Bases operacionais',               var:'--muted2',   forma:'quadrado'},
    estacao:  {nome:'Estações e unidades operacionais', var:'--muted2',   forma:'circulo'},
    canteiro: {nome:'Canteiros de obra',                var:'--muted2',  forma:'losango'},
    unidade:  {nome:'Outras instalações',               var:'--muted2', forma:'triangulo'},
  };
  // situação operacional — da mais grave para a menos grave (p = prioridade)
  const SIT = {
    critica: {nome:'Crítica',         p:5, desc:'todas as câmeras offline (VMS ou teste de conexão), ou O.S. aberta há mais de 30 dias'},
    link:    {nome:'Link offline',    p:4, desc:'link de internet da unidade (roteador ou satélite) offline'},
    offline: {nome:'Câmeras offline', p:3, desc:'parte das câmeras offline (VMS ou teste de conexão)'},
    os:      {nome:'O.S. aberta',     p:2, desc:'ordem de serviço aberta há até 30 dias'},
    normal:  {nome:'Normal',          p:1, desc:'câmeras online (VMS ou teste de conexão) e nenhuma O.S. aberta'},
    sem:     {nome:'Sem informação',  p:0, desc:'sem status de câmeras e sem O.S. vinculada (contas da central de alarmes)'},
  };
  const PROBLEMA = new Set(['critica', 'link', 'offline', 'os']);
  const QUAL = {
    precisa:    {nome:'Precisas',       um:'precisa',            desc:'pino, plus code, endereço com número ou informada'},
    aproximada: {nome:'Aproximadas',    um:'aproximada',         desc:'rua sem número, bairro ou texto aproximado'},
    validar:    {nome:'A validar',      um:'pendente de validação', desc:'fontes divergem ou o nome cita outro município'},
    sem:        {nome:'Sem coordenada', um:'sem coordenada',     desc:'precisa de cadastro ou geocodificação'},
  };
  const PREC = {'pino':'pino do mapa (lista de endereços)', 'número':'endereço com número', 'plus code':'plus code (~14 m)',
    'rua':'rua, sem o número', 'bairro':'centro do bairro', 'aproximada':'aproximada', 'informada':'informada pela equipe',
    'manual':'marcada no mapa (correção manual)', 'endereço':'busca de endereço (correção manual)'};
  const OSM_ATR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const BASES = {
    osm:      {nome:'Mapa (OpenStreetMap)', url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', o:{maxZoom:19, attribution:OSM_ATR}},
    escuro:   {nome:'Escuro',               url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', o:{maxZoom:19, attribution:OSM_ATR, className:'mo-tile-escuro'}},
    satelite: {nome:'Satélite (Esri)',      url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
               o:{maxZoom:19, attribution:'Imagens &copy; Esri, Maxar, Earthstar Geographics e comunidade GIS'}},
    relevo:   {nome:'Relevo (OpenTopoMap)', url:'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
               o:{maxZoom:17, subdomains:'abc', attribution:OSM_ATR+' · SRTM · estilo &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)'}},
  };
  const CALOR = {
    '':          'Desligado',
    unidades:    'Unidades monitoradas',
    os:          'Ordens de serviço',
    ocorrencias: 'Ocorrências',
    equip:       'Equipamentos com problema',
    temp:        'Temperatura agora (térmicas)',
    tempal:      'Alertas de temperatura',
  };
  const GRADIENTE = {0.3:'#3FC170', 0.65:'#F5C02E', 1:'#FF6459'};   // verde → amarelo → vermelho (js/tema.js)

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => n.toLocaleString('pt-BR');
  const norm = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  const cor = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#8E9DB4';
  const dia = s => String(s||'').slice(0,10);
  const dma = s => dia(s).split('-').reverse().join('/');
  const hoje = () => new Date().toISOString().slice(0,10);
  const somaDias = (iso, n) => { const d = new Date(iso+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
  const difDias = (a, b) => Math.round((new Date(dia(b)+'T12:00:00Z') - new Date(dia(a)+'T12:00:00Z')) / 864e5);
  const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v == null ? padrao : JSON.parse(v); } catch(e){ return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} };
  const $ = id => document.getElementById(id);

  let DADOS = null, POR_ID = {}, OS = null, OSU = {}, MUNS = {}, TEMP = null, TEMPU = {}, LINK = null, LINKU = {};
  let mapa = null, bases = {}, baseAtual = null, cluster = null, soltos = null, camadaUnid = null;
  let calorCamada = null, calorPts = [], munCamada = null, munCarregando = null, corrCamada = null;
  let marcadores = {}, selecionada = null, area = null, corr = null;
  const f = {busca:'', regiao:'', mun:'', sit:'', qual:'', cats:new Set(Object.keys(CAT))};
  const vis = {obras:true, termicas:true, marcadores:false, agrupar:true, municipios:false};
  let camadaObras = null, filtrou = false;
  const calor = {modo:'', periodo:'30', de:'', ate:''};
  let ordem = 'az';
  let CORR = ler(CHAVE_CORR, {});

  raiz.innerHTML = cabecalho() + '<div class="mo-card"><div class="mo-vazio">Carregando mapa operacional…</div></div>';

  // ---------- carga ----------
  let iniciado = false;
  function iniciar(){
    if(iniciado) return; iniciado = true;
    Promise.all([carregarBibliotecas(), fetch(FONTE, {cache:'no-store'}).then(r => { if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })])
      .then(([, d]) => { DADOS = d; preparar(); RP.registrarObras('unidades', DADOS.unidades.map(u => u.cliente)); render(); filtrou = true; if(RP.filtro.obra) aoFiltrar(); carregarOS(); carregarTemp(); carregarLinks(); })
      .catch(e => {
        raiz.innerHTML = cabecalho() + '<div class="mo-card"><div class="mo-vazio">Não foi possível carregar o cadastro de unidades ('+esc(e.message)+').<br>'+
          'Verifique se o arquivo <code>data/unidades.json</code> foi publicado junto com a página.'+
          (location.protocol === 'file:' ? '<br>Abrindo o arquivo direto do disco o navegador bloqueia a leitura do JSON — use o site publicado ou um servidor local.' : '')+'</div></div>';
      });
  }
  if('IntersectionObserver' in window){
    const io = new IntersectionObserver(en => { if(en.some(e => e.isIntersecting)){ io.disconnect(); iniciar(); } }, {rootMargin:'400px 0px'});
    io.observe(raiz);
  } else iniciar();

  // modo TV (tela ligada por dias): relê câmeras, O.S. e temperaturas sem refazer o mapa
  RP.recarregarMapa = () => {
    if(!DADOS || !mapa) return;
    fetch(FONTE, {cache:'no-store'}).then(r => { if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); }).then(d => {
      d.unidades.forEach(u => { if(POR_ID[u.id]) POR_ID[u.id].cam_status = u.cam_status; });
      situacoes(); Object.values(marcadores).forEach(m => { m.setIcon(icone(m._u)); m.options.sitp = SIT[m._u._sit].p; });
      atualizar(false); carregarOS(); carregarTemp(); carregarLinks();
    }).catch(e => console.warn('Mapa: recarga', e));
  };
  // leitura mais recente das câmeras
  RP.camerasEm = () => !DADOS ? null : DADOS.unidades.map(u => u.cam_status && u.cam_status.leitura).filter(Boolean).sort().pop() || null;

  function carregarArquivo(tipo, src){
    return new Promise((ok, falha) => {
      const el = document.createElement(tipo === 'css' ? 'link' : 'script');
      if(tipo === 'css'){ el.rel = 'stylesheet'; el.href = src; ok(); }
      else { el.src = src; el.onload = ok; el.onerror = () => falha(new Error('biblioteca de mapas não carregou')); }
      document.head.appendChild(el);
    });
  }
  function carregarBibliotecas(){
    const leaflet = RP.carregarLeaflet();
    // plugins dependem do L global; se algum falhar, o mapa funciona sem agrupamento / sem calor
    return leaflet.then(() => Promise.all([
      L.markerClusterGroup ? null : Promise.all([carregarArquivo('css', 'vendor/leaflet-markercluster/MarkerCluster.css'), carregarArquivo('js', 'vendor/leaflet-markercluster/leaflet.markercluster.js')]).catch(() => null),
      L.heatLayer ? null : carregarArquivo('js', 'vendor/leaflet-heat/leaflet-heat.js').catch(() => null),
    ]));
  }

  function preparar(){
    POR_ID = {}; MUNS = {};
    DADOS.unidades.forEach(u => {
      if(!CAT[u.categoria]) u.categoria = 'unidade';
      if(!QUAL[u.qualidade]) u.qualidade = u.lat == null ? 'sem' : (u.aproximada ? 'aproximada' : 'precisa');  // JSON antigo (versão 1)
      u.contas = u.contas || [];
      u._txt = norm([u.nome, u.cliente, u.municipio, u.municipio_ibge, u.endereco].join(' '));
      POR_ID[u.id] = u;
      if(u.cod_ibge){ const m = MUNS[u.cod_ibge] = MUNS[u.cod_ibge] || {nome:u.municipio_ibge, uf:u.uf_ibge, n:0}; m.n++; }
    });
    situacoes();
  }

  // O.S. por unidade — só com dados reais e contas vinculadas
  // O.S.: resposta padrão das funções: {ok, gerado_em, fonte, dados, avisos[]} (aceita também o JSON antigo, sem envelope)
  const abrirEnvelope = j => (j && typeof j.ok === 'boolean' && 'dados' in j) ? Object.assign({}, j.dados, {gerado_em: j.gerado_em, fonte: j.fonte, avisos: j.avisos || []}) : j;
  // Link de internet: status por unidade. Falha ou exemplo = mapa sem aviso de link.
  function carregarLinks(){
    fetch(LINK_FONTE, {cache:'no-store', credentials:'same-origin'}).then(r => r.ok ? r.json() : null).then(j => { const d = abrirEnvelope(j);
      if(!d || d.exemplo || d.modo !== 'api' || !d.por_unidade) return;
      demoDeslocarLinks(d);
      LINK = {em: d.atualizado_em}; LINKU = d.por_unidade;
      situacoes();
      Object.values(marcadores).forEach(m => { m.setIcon(icone(m._u)); m.options.sitp = SIT[m._u._sit].p; });
      atualizar(false);
    }).catch(() => {});
  }
  // horário local de um ISO em UTC — as leituras do link chegam em UTC
  const dmhLocal = iso => { const d = new Date(iso); if(isNaN(d)) return ''; const p = n => String(n).padStart(2,'0');
    return p(d.getDate())+'/'+p(d.getMonth()+1)+' '+p(d.getHours())+':'+p(d.getMinutes()); };
  // "há 2 h 10 min" a partir de ISO
  const haTempo = iso => { if(!iso) return ''; const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60e3));
    if(min < 60) return min+' min'; const h = Math.floor(min/60); return h < 48 ? h+' h '+String(min%60).padStart(2,'0')+' min' : Math.floor(h/24)+' d '+(h%24)+' h'; };
  const linkCls = lk => lk.status === 'offline' ? 'mo-linkoff' : lk.status === 'atencao' ? 'mo-linkat' : lk.status === 'online' ? 'mo-linkon' : 'mo-muted';
  const linkTxt = lk => lk.status === 'offline' ? 'link offline'+(lk.offline_desde ? ' há '+(lk.aproximado ? 'pelo menos ' : '')+haTempo(lk.offline_desde) : '')
    : lk.status === 'atencao' ? 'link em atenção' : lk.status === 'online' ? 'link online' : 'link sem informação';

  function carregarOS(){
    if(!DADOS.unidades.some(u => u.contas.length)) return;
    fetch(OS_FONTE, {cache:'no-store'}).then(r => r.ok ? r.json() : null).then(j => { const d = abrirEnvelope(j);
      if(!d || d.exemplo || !Array.isArray(d.os)) return;
      const porConta = {};
      d.os.forEach(o => { if(o.abertura) (porConta[String(o.conta||'').trim()] = porConta[String(o.conta||'').trim()] || []).push(o); });
      OS = {ref: dia(d.referencia) || hoje(), fonte: d.fonte || 'Sistema de O.S.'};
      OSU = {};
      DADOS.unidades.forEach(u => {
        const l = [].concat(...u.contas.map(c => porConta[String(c).trim()] || []));
        if(l.length) OSU[u.id] = l.sort((a,b) => dia(b.abertura).localeCompare(dia(a.abertura)));
      });
      situacoes();
      Object.values(marcadores).forEach(m => { m.setIcon(icone(m._u)); m.options.sitp = SIT[m._u._sit].p; });
      montarControlesCalor();
      atualizar(false);
    }).catch(() => {});
  }
  function osDa(u){
    if(!OS || !u.contas.length) return null;
    const l = OSU[u.id] || [];
    const t = {aberta:0, fechada:0, cancelada:0, total:l.length, antigas:0, lista:l};
    l.forEach(o => { t[o.status] = (t[o.status]||0) + 1; if(o.status === 'aberta' && difDias(o.abertura, OS.ref) > 30) t.antigas++; });
    return t;
  }
  // Temperatura das câmeras térmicas — só leituras reais do coletor; câmera sem unidade no cadastro não vai ao mapa
  function carregarTemp(){
    fetch(TEMP_FONTE, {cache:'no-store'}).then(r => r.ok ? r.json() : null).then(d => {
      if(!d || d.exemplo || !Array.isArray(d.cameras) || !d.cameras.length) return;
      demoDeslocarTempo(d);
      const e = d.escala || {};
      TEMP = {ref: dia(d.gerado_em) || hoje(), gerado: d.gerado_em, fonte: d.fonte || 'coletor das câmeras térmicas',
        escala: {min: +e.min || 25, max: +e.max > (+e.min || 25) ? +e.max : 70}, total: d.cameras.length, semVinculo: []};
      TEMPU = {};
      d.cameras.forEach(c => {
        const u = POR_ID[c.unidade];
        if(!u){ TEMP.semVinculo.push(c.nome || c.id); return; }
        c.horas = (c.horas || []).filter(x => x && x.max != null && !isNaN(new Date(x.h)));
        c._tend = tendencia(c);
        (TEMPU[u.id] = TEMPU[u.id] || []).push(c);
      });
      Object.values(TEMPU).forEach(l => l.sort((a, b) => (tAgora(b) == null ? -1e9 : tAgora(b)) - (tAgora(a) == null ? -1e9 : tAgora(a))));
      Object.values(marcadores).forEach(m => m.setIcon(icone(m._u)));
      if(cluster && cluster.refreshClusters && mapa.hasLayer(cluster)) cluster.refreshClusters();   // fora do mapa (unidades desligadas) ele dá erro
      $('moLegenda').innerHTML = legendaHtml();
      montarControlesCalor();
      atualizar(false);
    }).catch(e => console.warn('Mapa: temperaturas', e));
  }
  // DEMONSTRAÇÃO: as leituras fictícias são deslocadas para terminar no momento da visita,
  // assim o calor "Temperatura agora" funciona em qualquer data em que o portfólio for aberto.
  function demoDeslocarTempo(d){
    const base = new Date(d.gerado_em); if(isNaN(base)) return;
    const off = Date.now() - base.getTime();
    const p2 = n => String(n).padStart(2,'0');
    const loc = s => { const t = new Date(new Date(s).getTime() + off); return isNaN(t) ? s : t.getFullYear()+'-'+p2(t.getMonth()+1)+'-'+p2(t.getDate())+'T'+p2(t.getHours())+':'+p2(t.getMinutes()); };
    d.gerado_em = loc(d.gerado_em);
    d.cameras.forEach(c => {
      if(c.atual && c.atual.em) c.atual.em = loc(c.atual.em);
      (c.horas || []).forEach(x => { x.h = loc(x.h); });
      (c.alertas || []).forEach(x => { x.em = loc(x.em); });
    });
  }
  // DEMONSTRAÇÃO: o mesmo para o link de internet (leitura "agora", offline "há tanto tempo")
  function demoDeslocarLinks(d){
    const off = Date.now() - Date.parse(d.atualizado_em); if(isNaN(off)) return;
    const mover = s => s ? new Date(Date.parse(s) + off).toISOString() : s;
    d.atualizado_em = mover(d.atualizado_em);
    Object.values(d.por_unidade).forEach(lk => { lk.offline_desde = mover(lk.offline_desde);
      (lk.dispositivos || []).forEach(x => { x.offline_desde = mover(x.offline_desde); x.ultimo_contato = mover(x.ultimo_contato); }); });
  }
  const recente = c => !!(c.atual && c.atual.max != null && Date.now() - new Date(c.atual.em) <= HORAS_RECENTE * 36e5);
  const tAgora = c => recente(c) ? c.atual.max : null;
  const grau = v => v == null || isNaN(v) ? '—' : (+v).toFixed(1).replace('.', ',')+' °C';
  const dmh = s => { s = String(s || ''); return s.slice(8,10)+'/'+s.slice(5,7)+' '+s.slice(11,16); };
  // tendência: variação da máxima entre a leitura atual e a hora de ~3 h antes
  function tendencia(c){
    if(!c.atual || c.atual.max == null || c.horas.length < 2) return null;
    const alvo = new Date(c.atual.em) - 3 * 36e5;
    const ant = c.horas.filter(x => new Date(x.h) <= alvo).pop();
    if(!ant || alvo - new Date(ant.h) > 2 * 36e5) return null;
    const d = c.atual.max - ant.max;
    return {d, s: d >= 1.5 ? '↑' : d <= -1.5 ? '↓' : '→', txt: (d >= 0 ? '+' : '−')+Math.abs(d).toFixed(1).replace('.', ',')+' °C em 3 h'};
  }
  function tempDa(u){
    const l = TEMPU[u.id]; if(!l) return null;
    const rec = l.filter(recente);
    const top = rec.reduce((a, c) => !a || c.atual.max > a.atual.max ? c : a, null);
    return {cams: l, top, max: top ? top.atual.max : null, acima: rec.filter(c => c.limite != null && c.atual.max >= c.limite).length};
  }
  const alertasNo = (u, de, ate) => (TEMPU[u.id] || []).reduce((a, c) => a + (c.alertas || []).filter(x => dia(x.em) >= de && dia(x.em) <= ate).length, 0);
  const camOff = u => u.cam_status ? Math.max(0, u.cam_status.total - u.cam_status.online) : 0;
  // origem do status: 'ip' = teste de conexão do coletor local (com hora); senão leitura do VMS importada (só data)
  const fonteCam = c => c.origem === 'ip' ? 'conexão '+dmh(c.leitura) : 'VMS '+dma(c.leitura);

  function situacoes(){
    DADOS.unidades.forEach(u => {
      const c = u.cam_status, os = osDa(u), off = camOff(u), mot = [];
      let s = 'sem';
      if((c && c.total) || os) s = 'normal';
      if(os && os.aberta){ s = 'os'; mot.push(fmt(os.aberta)+' O.S. aberta(s)'); }
      if(off){ s = 'offline'; mot.push(fmt(off)+' de '+fmt(c.total)+' câmeras offline ('+fonteCam(c)+')'); }
      if((c && c.total && !c.online) || (os && os.antigas)){
        s = 'critica';
        if(os && os.antigas) mot.push(fmt(os.antigas)+' O.S. aberta(s) há mais de 30 dias');
      }
      const lk = LINKU[u.id];
      if(lk){
        if(s === 'sem' && lk.status !== 'desconhecido') s = 'normal';
        if(lk.status === 'offline'){ if(SIT[s].p < SIT.link.p) s = 'link'; mot.unshift(linkTxt(lk)); }
        else if(lk.status === 'atencao') mot.push('link em atenção (satélite)');
      }
      u._sit = s; u._motivo = mot.join(' · ');
    });
  }

  function cabecalho(){
    return '<div class="mo-head"><div><div class="mo-eyebrow">Central operacional · Geolocalização</div><h2>Mapa das unidades monitoradas</h2></div>'+
      '<div class="mo-sub" id="moSub"></div></div>';
  }

  // ---------- filtros ----------
  function noMunicipio(u){
    if(u.cod_ibge) return u.cod_ibge === f.mun;
    const m = MUNS[f.mun];   // sem coordenada: compara pelo município escrito na planilha
    return !!m && norm(u.municipio) === norm(m.nome) && (!u.uf || u.uf === m.uf);
  }
  function passa(u, ignorar){
    if(ignorar !== 'cat' && !f.cats.has(u.categoria)) return false;
    if(RP.filtro.obra && RP.obraDe(u.cliente) !== RP.filtro.obra) return false;
    if(f.regiao && u.regiao !== f.regiao) return false;
    if(ignorar !== 'mun' && f.mun && !noMunicipio(u)) return false;
    if(ignorar !== 'sit' && f.sit && !(f.sit === 'problemas' ? PROBLEMA.has(u._sit) : u._sit === f.sit)) return false;
    if(ignorar !== 'qual' && f.qual && u.qualidade !== f.qual) return false;
    if(f.busca && !u._txt.includes(norm(f.busca))) return false;
    return true;
  }
  const filtradas = () => DADOS.unidades.filter(u => passa(u));
  function limparFiltros(){
    if(RP.filtro.obra) RP.mudarFiltro({obra:null});
    Object.assign(f, {busca:'', regiao:'', mun:'', sit:'', qual:''}); f.cats = new Set(Object.keys(CAT));
    area = null; sincronizarFiltros(); atualizar(true);
    esconderUnidades();
  }

  // ---------- página ----------
  function render(){
    const U = DADOS.unidades;
    const clientes = [...new Set(U.map(u => u.cliente))].filter(RP.filtravel).sort((a,b) => a.localeCompare(b,'pt-BR'));
    const regioes = [...new Set(U.map(u => u.regiao).filter(Boolean))].sort();
    const muns = Object.entries(MUNS).sort((a,b) => a[1].nome.localeCompare(b[1].nome,'pt-BR'));
    const opt = (v, t) => '<option value="'+esc(v)+'">'+esc(t)+'</option>';
    raiz.innerHTML = cabecalho() +
      '<div class="mo-kpis" id="moKpis"></div>'+
      '<div class="mo-filtros" role="group" aria-label="Filtros do mapa">'+
        '<input class="mo-ctl mo-busca" id="moBusca" type="search" placeholder="Buscar unidade, cliente ou município" aria-label="Buscar unidade, cliente ou município">'+
        '<select class="mo-ctl" id="moCliente" aria-label="Obra ou cliente (filtro do painel)">'+opt('', 'Todas as obras')+clientes.map(c => opt(c, c)).join('')+'</select>'+
        (regioes.length ? '<select class="mo-ctl" id="moRegiao" aria-label="Região">'+opt('', 'Todas as regiões')+regioes.map(r => opt(r, r)).join('')+'</select>' : '')+
        '<select class="mo-ctl" id="moMun" aria-label="Município (IBGE)">'+opt('', 'Todos os municípios')+muns.map(([c, m]) => opt(c, m.nome+' – '+m.uf)).join('')+'</select>'+
        '<select class="mo-ctl" id="moSit" aria-label="Situação operacional"></select>'+
        '<select class="mo-ctl" id="moQual" aria-label="Qualidade da coordenada"></select>'+
        '<button type="button" class="mo-ctl mo-limpar" id="moLimpar">Limpar filtros</button>'+
        '<div class="mo-pills">'+Object.entries(CAT).map(([k,c]) => '<button type="button" class="mo-pill" data-cat="'+k+'" aria-pressed="true"><span class="mo-forma mo-f-'+c.forma+'" style="--c:var('+c.var+')"></span>'+esc(c.nome)+' <b data-catn="'+k+'"></b></button>').join('')+'</div>'+
      '</div>'+
      '<div class="mo-palco" id="moPalco">'+
        '<div class="mo-barra" role="toolbar" aria-label="Controles do mapa">'+
          '<label class="mo-campo">Base <select class="mo-ctl" id="moBase" aria-label="Mapa base">'+Object.entries(BASES).map(([k,b]) => opt(k, b.nome)).join('')+'</select></label>'+
          '<label class="mo-chk" title="Um círculo por obra: cor = situação, tamanho = eventos no período do painel"><input type="checkbox" id="moVisObras" checked> Obras</label>'+
          '<label class="mo-chk" title="Câmeras térmicas, com a última temperatura máxima lida"><input type="checkbox" id="moVisTerm" checked> Câmeras térmicas</label>'+
          '<label class="mo-chk"><input type="checkbox" id="moVisMarc"> Unidades</label>'+
          '<label class="mo-chk"><input type="checkbox" id="moVisAgr" checked> Agrupar</label>'+
          '<label class="mo-chk"><input type="checkbox" id="moVisMun"> Municípios (IBGE)</label>'+
          '<label class="mo-campo">Calor <select class="mo-ctl" id="moCalor" aria-label="Mapa de calor"></select></label>'+
          '<label class="mo-campo" id="moPerWrap">Período <select class="mo-ctl" id="moPer" aria-label="Período do mapa de calor">'+opt('7','7 dias')+opt('15','15 dias')+opt('30','30 dias')+opt('custom','Personalizado')+'</select></label>'+
          '<span class="mo-campo" id="moPerCustom" hidden><input class="mo-ctl" type="date" id="moDe" aria-label="De"> a <input class="mo-ctl" type="date" id="moAte" aria-label="Até"></span>'+
          '<span class="mo-barra-dir">'+
            '<button type="button" class="mo-btn" id="moVisao" title="Mostrar todas as unidades georreferenciadas">Visão geral</button>'+
            '<button type="button" class="mo-btn" id="moEnquadrar" title="Enquadrar as unidades do filtro">Enquadrar filtro</button>'+
            '<button type="button" class="mo-btn" id="moLegBtn" aria-expanded="false" aria-controls="moLegenda">Legenda</button>'+
            '<button type="button" class="mo-btn" id="moCheia" aria-pressed="false" title="Tela cheia (Esc para sair)">Tela cheia</button>'+
          '</span>'+
        '</div>'+
        '<div class="mo-grid">'+
          '<div class="mo-card mo-mapa-card">'+
            '<div class="mo-mapa-box"><div id="moMapa" class="mo-mapa" role="region" aria-label="Mapa das unidades"></div>'+
              '<div class="mo-corr" id="moCorr" hidden></div>'+
              '<div class="mo-leg" id="moLegenda" hidden>'+legendaHtml()+'</div></div>'+
            '<div class="mo-legenda"><span id="moAviso" class="mo-aviso" role="status" hidden></span><span id="moObrasInfo"></span><span id="moCalorInfo"></span><span id="moContagem"></span></div></div>'+
          '<div class="mo-card mo-lateral" id="moLateral" aria-live="polite"></div>'+
        '</div>'+
      '</div>'+
      '<div class="mo-card mo-geo" id="moGeo"></div>'+
      '<div class="mo-nota"><b>Demonstração:</b> unidades, clientes, endereços, coordenadas, câmeras, contas, links, O.S. e temperaturas são fictícios. '+
        'Município = limite oficial do IBGE (API de malhas) que contém o ponto. '+
        'Câmeras: quantidade = inventário cadastrado; online/offline = teste de conexão periódico feito por um coletor na rede interna (indica se a câmera responde na rede, não a qualidade da imagem) ou última leitura importada do VMS. '+
        'O.S. ligadas à unidade pelas contas da central de alarmes do cadastro. Ocorrências do painel de eventos só informam a obra: entram no círculo da obra, não na unidade. '+
        'Temperatura: leituras das regras configuradas nas câmeras térmicas (coletor local), na posição da unidade da câmera. '+
        'Cadastro gerado em '+esc(dma(DADOS.gerado_em))+'. Mapas: © colaboradores do OpenStreetMap; imagens de satélite © Esri e parceiros; relevo © OpenTopoMap (CC-BY-SA).</div>';

    const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
    $('moBusca').oninput = debounce(e => { f.busca = e.target.value; area = null; atualizar(true); }, 180);
    $('moCliente').onchange = e => RP.mudarFiltro({obra:RP.obraDe(e.target.value || null)});   // é o mesmo filtro de obra da barra do topo
    if($('moRegiao')) $('moRegiao').onchange = e => { f.regiao = e.target.value; area = null; atualizar(true); };
    $('moMun').onchange = e => { escolherMunicipio(e.target.value); };
    $('moSit').onchange = e => { f.sit = e.target.value; area = null; atualizar(true); };
    $('moQual').onchange = e => { f.qual = e.target.value; area = null; atualizar(true); };
    $('moLimpar').onclick = limparFiltros;
    raiz.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
      const k = b.dataset.cat; f.cats.has(k) ? f.cats.delete(k) : f.cats.add(k);
      b.setAttribute('aria-pressed', f.cats.has(k)); area = null; atualizar(true);
    });
    $('moKpis').onclick = e => {
      const b = e.target.closest('[data-kq]'); if(!b) return;
      const [tipo, v] = b.dataset.kq.split(':');
      if(tipo === 'q'){ f.qual = f.qual === v ? '' : v; } else if(tipo === 's'){ f.sit = f.sit === v ? '' : v; } else { f.qual = ''; f.sit = ''; }
      sincronizarFiltros(); atualizar(true);
    };
    $('moVisTerm').onchange = e => { vis.termicas = e.target.checked; desenharObras(); };
    $('moVisObras').onchange = e => { vis.obras = e.target.checked; desenharObras(); };
    $('moVisMarc').onchange = e => { vis.marcadores = e.target.checked; unidadesAuto = false; mostrarUnidades(); };
    $('moVisAgr').onchange = e => { vis.agrupar = e.target.checked; trocarAgrupamento(); };
    $('moVisMun').onchange = e => { vis.municipios = e.target.checked; mostrarMunicipios(); };
    $('moBase').onchange = e => { gravar(CHAVE_BASE, e.target.value); usarBase(e.target.value); };
    $('moCalor').onchange = e => { calor.modo = e.target.value; area = null; desenharCalor(); desenharLateral(); };
    $('moPer').onchange = e => {
      calor.periodo = e.target.value; $('moPerCustom').hidden = calor.periodo !== 'custom';
      if(calor.periodo === 'custom' && !calor.de){ const r = refCalor(); calor.ate = r; calor.de = somaDias(r, -29); $('moDe').value = calor.de; $('moAte').value = calor.ate; }
      desenharCalor();
    };
    $('moDe').onchange = e => { calor.de = e.target.value; desenharCalor(); };
    $('moAte').onchange = e => { calor.ate = e.target.value; desenharCalor(); };
    $('moVisao').onclick = () => enquadrar(DADOS.unidades, true);
    $('moEnquadrar').onclick = () => enquadrar(filtradas(), true);
    $('moLegBtn').onclick = () => { const l = $('moLegenda'); l.hidden = !l.hidden; $('moLegBtn').setAttribute('aria-expanded', !l.hidden); };
    $('moCheia').onclick = () => telaCheia();
    document.addEventListener('fullscreenchange', () => { if(!document.fullscreenElement && $('moPalco') && $('moPalco').classList.contains('mo-cheia')) telaCheia(false); });
    document.addEventListener('keydown', e => {
      if(e.key !== 'Escape' || !$('moPalco')) return;
      if(corr) return sairCorrecao();
      if($('moPalco').classList.contains('mo-cheia') && !document.fullscreenElement) return telaCheia(false);
      if(area || selecionada){ area = null; selecionar(null); }
    });

    const cam = DADOS.unidades.filter(u => u.cam_status && u.cam_status.origem !== 'ip');
    const camIp = DADOS.unidades.filter(u => u.cam_status && u.cam_status.origem === 'ip');
    const leit = [...new Set(cam.map(u => u.cam_status.leitura))].map(dma);
    $('moSub').textContent = 'fontes (fictícias): cadastro de unidades, inventário de câmeras, malha municipal do IBGE'+
      (cam.length ? ', leitura do VMS de '+leit.join(', ')+' ('+fmt(cam.length)+' unidades)' : '')+
      (camIp.length ? ' e teste de conexão das câmeras de '+dmh(camIp[0].cam_status.leitura)+' ('+fmt(camIp.length)+' unidades)' : '');

    criarMapa();
    sincronizarFiltros();
    montarControlesCalor();
    atualizar(true);
  }

  function sincronizarFiltros(){
    $('moBusca').value = f.busca; $('moCliente').value = (DADOS.unidades.find(u => RP.filtro.obra && RP.obraDe(u.cliente) === RP.filtro.obra) || {cliente:''}).cliente; $('moMun').value = f.mun;
    if($('moRegiao')) $('moRegiao').value = f.regiao;
    raiz.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', f.cats.has(b.dataset.cat)));
  }

  function legendaHtml(){
    const R = RP.REGRAS, ob = (k, n, d) => '<div title="'+esc(d)+'"><span class="mo-anel mo-s-'+k+'"></span>'+n+'</div>';
    return '<div class="mo-leg-t">Obras (círculo grande)</div>'+
      '<div>tamanho = eventos no período do painel</div>'+
      ob('critica', 'Crítica', R.critico.osForaSLA+' ou mais O.S. fora do SLA, ou '+R.critico.eventosAltos+' ou mais eventos críticos em 24 h')+
      ob('os', 'Atenção', '1 O.S. fora do SLA, ou '+R.atencao.pendentes+' ou mais eventos pendentes em 24 h')+
      ob('normal', 'Normal', 'tem evento ou O.S. e nenhuma das condições acima')+
      ob('sem', 'Sem informação', 'nenhum evento nem O.S. ligados à obra')+
      '<div class="mo-leg-t">Unidades: categoria (forma)</div>'+
      Object.values(CAT).map(c => '<div><span class="mo-forma mo-f-'+c.forma+'" style="--c:var('+c.var+')"></span>'+esc(c.nome)+'</div>').join('')+
      '<div class="mo-leg-t">Situação (anel)</div>'+
      Object.entries(SIT).map(([k,s]) => '<div title="'+esc(s.desc)+'"><span class="mo-anel mo-s-'+k+'"></span>'+esc(s.nome)+'</div>').join('')+
      '<div class="mo-leg-t">Posição</div>'+
      '<div><span class="mo-anel mo-s-normal"></span>precisa</div>'+
      '<div><span class="mo-anel mo-s-normal mo-q-inc"></span>aproximada ou a validar (translúcido)</div>'+
      '<div><span class="mo-anel mo-corr-pt"></span>correção proposta (não publicada)</div>'+
      '<div class="mo-leg-t">Mapa de calor</div>'+
      '<div class="mo-escala"><span>baixa</span><i></i><span>alta</span></div>'+
      (TEMP ? '<div class="mo-leg-t">Temperatura (térmicas)</div>'+
        '<div class="mo-escala"><span>'+fmt(TEMP.escala.min)+' °C</span><i></i><span>'+fmt(TEMP.escala.max)+' °C</span></div>'+
        '<div><span class="mo-term-c mo-term-leg">'+ICO_TERM+'<b>49°</b></span>câmera térmica: última máxima</div>'+
        '<div>verde = abaixo do limite · vermelho = acima · cinza com data = leitura antiga</div>'+
        '<div><span class="mo-tbadge mo-tleg">49°↑</span>máxima atual e tendência em 3 h</div>'+
        '<div><span class="mo-tbadge mo-tleg mo-tquente">61°</span>acima do limite da regra</div>' : '');
  }

  // ---------- KPIs (classes de coordenada exclusivas: total = precisas + aproximadas + a validar + sem) ----------
  function desenharKpis(rows){
    const q = {precisa:0, aproximada:0, validar:0, sem:0};
    rows.forEach(u => q[u.qualidade]++);
    const loc = q.precisa + q.aproximada + q.validar;
    const prob = rows.filter(u => PROBLEMA.has(u._sit));
    const n = s => prob.filter(u => u._sit === s).length;
    const comInfo = rows.filter(u => u._sit !== 'sem').length;
    const k = (chave, rot, v, s, cls) => '<button type="button" class="mo-card mo-kpi'+(cls||'')+'" data-kq="'+chave+'"'+
      ((chave[0] === 'q' && f.qual === chave.slice(2)) || (chave[0] === 's' && f.sit === chave.slice(2)) ? ' aria-pressed="true"' : '')+
      '><span class="k">'+rot+'</span><span class="v">'+fmt(v)+'</span><span class="s">'+s+'</span></button>';
    $('moKpis').innerHTML =
      k('t:', 'Total no filtro', rows.length, 'unidades cadastradas') +
      k('t:', 'Localizadas', loc, 'precisas + aproximadas + a validar') +
      k('q:precisa', 'Precisas', q.precisa, QUAL.precisa.desc) +
      k('q:aproximada', 'Aproximadas', q.aproximada, QUAL.aproximada.desc) +
      k('q:validar', 'A validar', q.validar, QUAL.validar.desc, q.validar ? ' mo-alerta' : '') +
      k('q:sem', 'Sem coordenada', q.sem, 'fora do mapa — ver georreferenciamento', q.sem ? ' mo-alerta' : '') +
      k('s:problemas', 'Com problemas operacionais', prob.length,
        prob.length ? fmt(n('critica'))+' críticas · '+(n('link') ? fmt(n('link'))+' link offline · ' : '')+fmt(n('offline'))+' câm. offline · '+fmt(n('os'))+' com O.S.' : 'situação conhecida em '+fmt(comInfo)+' de '+fmt(rows.length), prob.length ? ' mo-crit' : '');
  }

  function desenharContadoresFiltros(){
    Object.keys(CAT).forEach(k => {
      const el = raiz.querySelector('[data-catn="'+k+'"]');
      if(el) el.textContent = DADOS.unidades.filter(u => u.categoria === k && passa(u, 'cat')).length;
    });
    const base = DADOS.unidades.filter(u => passa(u, 'sit'));
    $('moSit').innerHTML = '<option value="">Todas as situações</option>'+
      '<option value="problemas">Com problemas ('+base.filter(u => PROBLEMA.has(u._sit)).length+')</option>'+
      Object.entries(SIT).map(([k,s]) => '<option value="'+k+'">'+esc(s.nome)+' ('+base.filter(u => u._sit === k).length+')</option>').join('');
    $('moSit').value = f.sit;
    const bq = DADOS.unidades.filter(u => passa(u, 'qual'));
    $('moQual').innerHTML = '<option value="">Todas as posições</option>'+
      Object.entries(QUAL).map(([k,q]) => '<option value="'+k+'">'+esc(q.nome)+' ('+bq.filter(u => u.qualidade === k).length+')</option>').join('');
    $('moQual').value = f.qual;
  }

  // ---------- mapa ----------
  function criarMapa(){
    if(mapa){ mapa.remove(); mapa = null; }
    mapa = L.map('moMapa', {zoomControl:true, scrollWheelZoom:false, attributionControl:true, preferCanvas:false});
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    bases = {}; baseAtual = null;
    usarBase(basePreferida());
    mapa.on('click', aoClicarMapa);
    mapa.on('zoomend', desenharObras);
    mapa.getContainer().addEventListener('mouseleave', () => mapa.scrollWheelZoom.disable());
    soltos = L.featureGroup();
    cluster = L.markerClusterGroup ? L.markerClusterGroup({
      showCoverageOnHover:false, maxClusterRadius:46, spiderfyOnMaxZoom:true, disableClusteringAtZoom:15, chunkedLoading:true,
      iconCreateFunction: c => {
        const ms = c.getAllChildMarkers(); let p = 0; ms.forEach(m => { p = Math.max(p, m.options.sitp || 0); });
        const s = Object.keys(SIT).find(k => SIT[k].p === p), n = c.getChildCount(), t = n < 10 ? 32 : n < 50 ? 38 : 44;
        // temperatura: o grupo mostra a câmera térmica mais quente entre as unidades dele
        let tq = null; if(TEMP) ms.forEach(m => { const x = tempDa(m._u); if(x && x.max != null && (!tq || x.max > tq.max)) tq = x; });
        const selo = tq ? '<span class="mo-tbadge'+(tq.acima ? ' mo-tquente' : '')+'" title="maior temperatura atual no grupo">'+Math.round(tq.max)+'°'+(tq.top._tend ? tq.top._tend.s : '')+'</span>' : '';
        return L.divIcon({html:'<span>'+n+'</span>'+selo, className:'mo-cl mo-s-'+s, iconSize:[t, t]});
      },
    }) : null;
    if(!cluster){ vis.agrupar = false; $('moVisAgr').checked = false; $('moVisAgr').disabled = true; }
    camadaUnid = vis.agrupar ? cluster : soltos;
    if(vis.marcadores) camadaUnid.addTo(mapa);
    camadaObras = L.layerGroup().addTo(mapa);
    corrCamada = L.layerGroup().addTo(mapa);
    marcadores = {};
    // a seção some quando uma obra é aberta no menu de bases; ao voltar, o mapa precisa remedir o tamanho
    if('ResizeObserver' in window) new ResizeObserver(() => mapa && mapa.invalidateSize()).observe(mapa.getContainer());
    mapa.setView([-5.2, -39.3], 7); // Ceará — trocado pelo enquadramento das unidades logo em seguida
  }

  const basePreferida = () => document.body.classList.contains('tv') ? 'escuro' : ler(CHAVE_BASE, null) || baseDoTema();   // TV: sempre escuro
  window.addEventListener('rp-tv', () => { if(mapa) usarBase(basePreferida()); });
  const baseDoTema = () => document.documentElement.getAttribute('data-theme') === 'light' ? 'osm' : 'escuro';
  function usarBase(k){
    if(!BASES[k]) k = 'osm';
    if(baseAtual === k) return;
    if(baseAtual && bases[baseAtual]) mapa.removeLayer(bases[baseAtual]);
    const b = BASES[k];
    bases[k] = bases[k] || L.tileLayer(b.url, Object.assign({referrerPolicy:'strict-origin-when-cross-origin'}, b.o));
    bases[k].addTo(mapa); bases[k].bringToBack();
    baseAtual = k;
    if($('moBase')) $('moBase').value = k;
  }

  function icone(u){
    const c = CAT[u.categoria];
    return L.divIcon({className:'mo-mk-wrap', iconSize:[24,24], iconAnchor:[12,12], tooltipAnchor:[0,-12],
      html:'<span class="mo-mk mo-s-'+u._sit+(u.qualidade !== 'precisa' ? ' mo-q-inc' : '')+(selecionada === u.id ? ' mo-sel' : '')+'">'+
        '<span class="mo-forma mo-f-'+c.forma+'" style="--c:var('+c.var+')"></span></span>'+seloTemp(u)});
  }
  function seloTemp(u){
    const t = TEMP && tempDa(u);
    if(!t || t.max == null) return '';
    return '<span class="mo-tbadge'+(t.acima ? ' mo-tquente' : '')+'">'+Math.round(t.max)+'°'+(t.top._tend ? t.top._tend.s : '')+'</span>';
  }
  function marcador(u){
    let m = marcadores[u.id];
    if(m) return m;
    m = L.marker([u.lat, u.lng], {icon:icone(u), title:u.nome, alt:u.nome, keyboard:true, riseOnHover:true, sitp:SIT[u._sit].p});
    m._u = u;
    m.bindTooltip(() => esc(u.nome)+'<br><span class="mo-tt">'+esc(u.cliente)+(u.municipio_ibge || u.municipio ? ' · '+esc(u.municipio_ibge || u.municipio) : '')+
      ' · '+esc(SIT[u._sit].nome)+(u.qualidade !== 'precisa' ? ' · posição '+esc(QUAL[u.qualidade].um) : '')+'</span>', {direction:'top'});
    m.on('click', () => selecionar(u.id, false));
    return marcadores[u.id] = m;
  }

  function mostrarUnidades(){
    if(vis.marcadores) camadaUnid.addTo(mapa); else mapa.removeLayer(camadaUnid);
  }
  let unidadesAuto = false;   // ligadas por um filtro ou pela lista; "Limpar filtros" desliga
  function esconderUnidades(){ if(unidadesAuto){ unidadesAuto = false; vis.marcadores = false; $('moVisMarc').checked = false; mostrarUnidades(); } }
  function ligarUnidades(){ if(!vis.marcadores){ unidadesAuto = true; vis.marcadores = true; $('moVisMarc').checked = true; mostrarUnidades(); } }

  // ---------- obras: um círculo por obra, no centro das unidades localizadas dela ----------
  // Evento, O.S. e cadastro se encontram por RP.obraDe(); obra sem unidade no cadastro não é posicionada (a nota diz quais).
  function obras(){
    const E = RP.eventos, g = {}, fora = new Set(), l = E.linhas; let ref = 0;
    DADOS.unidades.forEach(u => { const n = RP.obraDe(u.cliente), x = g[n] = g[n] || {nome:n, us:[], ev:0, ev24:0, altos:0, pend:0, os:0, atr:0}; if(u.lat != null) x.us.push(u); });
    const achar = n => { const o = RP.obraDe(n); if(o && !g[o]) fora.add(o); return o && g[o]; };
    if(l.length){
      const ult = l[l.length-1].t, crit = new Set(TIPOS_EVENTO.filter(t => t.cat === 'critico').map(t => t.nome)), j = janela();
      ref = E.agora() - ult > E.DIA ? ult : E.agora();
      l.forEach(e => {
        const no = e.t >= j.de && e.t <= j.ate, dia = ref - e.t < E.DIA; if(!e.obra || !(no || dia)) return;
        const x = achar(e.obra); if(!x) return;
        if(no) x.ev++;
        if(dia){ x.ev24++; if(crit.has(e.tipo)) x.altos++; if(e.pend) x.pend++; }
      });
    }
    if(RP.os && !RP.os.exemplo) RP.os.os.filter(RP.osPendente).forEach(o => { const x = o.obra && achar(o.obra); if(x){ x.os++; if(RP.osForaSLA(o, Date.now())) x.atr++; } });
    const SITO = {crit:'critica', warn:'os', ok:'normal'};
    const lista = Object.values(g).map(x => Object.assign(x, {sit: x.ev || x.ev24 || x.os ? SITO[RP.situacaoObra({eventos:x.ev24, altos:x.altos, pendentes:x.pend, osForaSLA:x.atr})] : 'sem'}));
    return {lista, fora:[...fora], ref};
  }
  function desenharObras(){
    if(!mapa || !camadaObras) return;
    camadaObras.clearLayers();
    const nota = $('moObrasInfo'), {lista, fora, ref} = obras(), per = periodoTexto();
    // com uma obra escolhida, as unidades dela já aparecem: o círculo só taparia o que se quer ver
    const vivos = vis.obras && !RP.filtro.obra ? lista.filter(x => x.us.length) : [], max = Math.max(1, ...vivos.map(x => x.ev));
    const naTela = (lat, lng) => { const p = mapa.latLngToLayerPoint([lat, lng]); return {real:p, p:L.point(p.x, p.y)}; };
    // centro real de cada obra; o que se sobrepõe é afastado na tela, com uma linha até o ponto real
    const pos = vivos.map(x => Object.assign(naTela(x.us.reduce((s,u) => s + u.lat, 0) / x.us.length, x.us.reduce((s,u) => s + u.lng, 0) / x.us.length),
      {x, d:Math.round(x.ev ? 28 + 24 * Math.sqrt(x.ev / max) : x.sit === 'sem' ? 14 : 26)}));   // área ~ eventos
    const term = !vis.termicas || !TEMP ? [] : Object.keys(TEMPU).map(id => POR_ID[id])
      .filter(u => u.lat != null && u.id !== selecionada && (!RP.filtro.obra || RP.obraDe(u.cliente) === RP.filtro.obra))
      .map(u => { const o = naTela(u.lat, u.lng); if(RP.filtro.obra) o.p.y -= 30; return Object.assign(o, {u, d:58}); });
    RP.afastar(pos.filter(o => o.x.sit !== 'sem').concat(term));
    const puxar = o => { const onde = mapa.layerPointToLatLng(o.p);
      if(o.real.distanceTo(o.p) > 6) L.polyline([mapa.layerPointToLatLng(o.real), onde], {color:cor('--text'), weight:2, opacity:.9, interactive:false}).addTo(camadaObras);
      return onde; };
    const nomes = nomesNaTela(pos, term);
    pos.forEach(o => {
      const {x, d} = o, n = nomes.get(o);
      const m = L.marker(puxar(o), {keyboard:true, alt:x.nome, riseOnHover:true, zIndexOffset: SITP[x.sit] * 100,
        icon:L.divIcon({className:'mo-obra mo-s-'+x.sit, iconSize:[d, d], html:'<div class="mo-obra-c">'+(x.ev ? fmt(x.ev) : '')+'</div>'+(n ? '<span class="mo-obra-n mo-obra-'+n+'">'+esc(x.nome)+'</span>' : '')})});
      m.bindTooltip('<b>'+esc(x.nome)+'</b> · '+ROTO[x.sit]+'<br><span class="mo-tt">'+(x.ev ? fmt(x.ev)+' eventos no período' : 'sem eventos ligados a esta obra no período')+
        '<br>'+(x.os ? fmt(x.os)+' O.S. abertas'+(x.atr ? ' · '+fmt(x.atr)+' fora do SLA' : '') : 'nenhuma O.S. aberta')+
        '<br>'+(x.us.length > 1 ? 'centro de '+fmt(x.us.length)+' unidades localizadas' : '1 unidade localizada')+'<br>clique para abrir a obra</span>', {direction:'top'});
      m.on('click', () => { RP.filtrarObra(x.nome); mapaAVista(); });
      m.addTo(camadaObras);
    });
    term.forEach(o => {
      const t = termica(o.u);
      L.marker(puxar(o), {keyboard:true, alt:'Câmera térmica: '+t.nome, riseOnHover:true, zIndexOffset:900,
        icon:L.divIcon({className:'mo-term mo-term-'+t.cls, iconSize:[58, 26], html:'<div class="mo-term-c">'+ICO_TERM+'<b>'+(t.max == null ? '–' : Math.round(t.max)+'°')+'</b></div>'+(t.velha ? '<span class="mo-term-d">'+esc(t.dia)+'</span>' : '')})})
        .bindTooltip('<b>'+esc(t.nome)+'</b><br><span class="mo-tt">'+(t.max == null ? 'sem leitura' : 'máxima de '+grau(t.max)+' em '+esc(dmh(t.em)))+(t.limite != null ? ' · limite '+grau(t.limite) : '')+
          (t.velha ? '<br>leitura antiga: a câmera não está enviando' : '')+'<br>clique para ver a temperatura</span>', {direction:'top'})
        .on('click', () => { selecionar(o.u.id, true); mapaAVista(); }).addTo(camadaObras);
    });
    if(nota){ nota.hidden = !vivos.length; nota.textContent = 'Obras: cor = situação'+(ref && Date.now() - ref > RP.eventos.DIA ? ' nas 24 h até '+dataCurta(ref) : ' em 24 h')+' · tamanho = eventos'+(per ? ' de '+per : '')+(fora.length ? ' · sem unidade no cadastro: '+fora.join(', ') : ''); }
  }
  const ROTO = {critica:'Crítica', os:'Atenção', normal:'Normal', sem:'Sem informação'};
  const ICO_TERM = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4.5 4.5 0 1 0 4 0z"/><path d="M12 9v8"/></svg>';
  // leitura mais quente entre as câmeras térmicas da unidade; "velha" = passou de HORAS_RECENTE
  function termica(u){
    const l = TEMPU[u.id].filter(c => c.atual && c.atual.max != null), rec = l.filter(recente), c = (rec.length ? rec : l).reduce((a, b) => !a || b.atual.max > a.atual.max ? b : a, null);
    if(!c) return {nome:TEMPU[u.id][0].nome || u.nome, max:null, cls:'sem', velha:false};
    const velha = !rec.length;
    return {nome:c.nome || u.nome, max:c.atual.max, em:c.atual.em, dia:dmh(c.atual.em).slice(0,5), limite:c.limite, velha, cls: velha ? 'sem' : c.limite != null && c.atual.max >= c.limite ? 'critica' : 'normal'};
  }
  // nome ao lado do círculo, só quando cabe sem cobrir outro círculo, câmera ou nome
  function nomesNaTela(pos, term){
    const caixas = pos.concat(term).map(o => { const w = o.u ? 29 : o.d / 2, h = o.u ? 18 : o.d / 2; return [o.p.x - w, o.p.y - h, o.p.x + w, o.p.y + h, o]; }), r = new Map();
    pos.slice().sort((a, b) => SITP[b.x.sit] - SITP[a.x.sit] || b.d - a.d).forEach(o => {
      const w = o.x.nome.length * 6.9 + 8;
      for(const lado of o.p.x >= o.real.x ? ['dir', 'esq'] : ['esq', 'dir']){
        const x0 = lado === 'dir' ? o.p.x + o.d / 2 + 4 : o.p.x - o.d / 2 - 4 - w, c = [x0, o.p.y - 9, x0 + w, o.p.y + 9, o];
        const ini = mapa.layerPointToContainerPoint(L.point(c[0], c[1])).x;   // cortado pela borda do mapa também não serve
        if(ini < 0 || ini + w > mapa.getSize().x) continue;
        if(caixas.some(k => k[4] !== o && k[0] < c[2] && k[2] > c[0] && k[1] < c[3] && k[3] > c[1])) continue;
        caixas.push(c.slice(0, 4)); r.set(o, lado); break;
      }
    });
    return r;
  }
  // a barra de filtros cresce ao escolher uma obra: rola o necessário para o mapa não ficar embaixo dela
  function mapaAVista(){
    if(document.body.classList.contains('tv') || $('moPalco').classList.contains('mo-cheia')) return;
    setTimeout(() => {
      const b = $('filterbar').getBoundingClientRect(), g = mapa.getContainer().getBoundingClientRect(), fixa = getComputedStyle($('filterbar')).position === 'sticky' ? b.bottom : 0;
      if(g.top < fixa + 8) window.scrollBy({top:g.top - fixa - 8, behavior:calmo ? 'auto' : 'smooth'});
    }, 60);
  }
  const calmo = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SITP = {critica:4, os:3, normal:2, sem:1};
  ['rp-os','rp-eventos'].forEach(n => window.addEventListener(n, () => { desenharObras(); if(mapa && RP.filtro.obra && !selecionada) desenharLateral(); }));
  // filtro global: obra enquadra e mostra as unidades dela; período só muda o tamanho dos círculos
  let obraAnterior = null;
  function aoFiltrar(){
    if(!mapa) return;
    const obra = RP.filtro.obra; sincronizarFiltros();
    if(obra === obraAnterior){ desenharObras(); desenharLateral(); return; }
    const primeira = !filtrou || document.body.classList.contains('vp-ativa');
    obraAnterior = obra; area = null; selecionada = null; ordemEscolhida = false; aviso('');
    suave = !calmo && !primeira; atualizar(true); suave = false;
    $('moLateral').scrollTop = 0;
    if(!obra) esconderUnidades();
    else if(!DADOS.unidades.some(u => RP.obraDe(u.cliente) === obra)) aviso('"'+obra+'" não tem unidade no cadastro do mapa.');
  }
  window.addEventListener('rp-filtro', aoFiltrar);
  function trocarAgrupamento(){
    mapa.removeLayer(camadaUnid);
    camadaUnid.clearLayers();
    camadaUnid = vis.agrupar && cluster ? cluster : soltos;
    if(vis.marcadores) camadaUnid.addTo(mapa);
    preencher(filtradas().filter(u => u.lat != null));
  }
  function preencher(geo){
    camadaUnid.clearLayers();
    const ms = geo.map(marcador);
    if(camadaUnid.addLayers) camadaUnid.addLayers(ms); else ms.forEach(m => camadaUnid.addLayer(m));
  }

  let suave = false, foraDoQuadro = 0;
  // tudo = false: se a obra tem um grupo principal (70% ou mais em até 80 km), enquadra o grupo; o resumo avisa quantas ficaram de fora
  function enquadrar(rows, tudo){
    let us = rows.filter(u => u.lat != null); foraDoQuadro = 0;
    if(!us.length) return;
    if(RP.filtro.obra && !tudo && us.length > 3){
      const meio = k => us.map(u => u[k]).sort((a, b) => a - b)[Math.floor(us.length / 2)], c = L.latLng(meio('lat'), meio('lng'));
      const perto = us.filter(u => c.distanceTo([u.lat, u.lng]) <= 80e3);
      if(perto.length >= us.length * .7){ foraDoQuadro = us.length - perto.length; us = perto; }
    }
    const b = L.latLngBounds(us.map(u => [u.lat, u.lng])), o = {padding:[48,48], maxZoom:14};
    if(suave) mapa.flyToBounds(b, Object.assign(o, {duration:.8})); else mapa.fitBounds(b, Object.assign(o, {animate:false}));
    const q = $('moFora'); if(tudo && q) q.remove();
  }

  // atualização incremental: o mapa não é recriado, só as camadas
  function atualizar(enq){
    if(!mapa) return;
    if(enq && filtrou) ligarUnidades();   // quem filtra quer ver as unidades
    const rows = filtradas(), geo = rows.filter(u => u.lat != null);
    if(selecionada && !rows.some(u => u.id === selecionada)) selecionada = null;
    preencher(geo);
    if(enq){
      const camMun = f.mun && munCamada && munCamada.getLayers().find(l => l.feature.properties.cod === f.mun);
      if(camMun && !geo.length) mapa.fitBounds(camMun.getBounds(), {padding:[30,30], animate:false});
      else enquadrar(geo);
    }
    desenharKpis(rows);
    desenharContadoresFiltros();
    $('moContagem').textContent = fmt(geo.length)+' no mapa · '+fmt(rows.length - geo.length)+' sem coordenada no filtro';
    estilizarMunicipios();
    desenharCalor();
    desenharObras();
    desenharLateral();
    desenharGeo(rows);
    desenharCorrecoes();
  }

  function selecionar(id, voar){
    const ant = selecionada;
    selecionada = id && (selecionada !== id || voar) ? id : null;
    area = null;
    [ant, selecionada].forEach(k => { if(k && marcadores[k]){ marcadores[k].setIcon(icone(POR_ID[k])); marcadores[k].setZIndexOffset(k === selecionada ? 1000 : 0); } });
    const u = POR_ID[selecionada];
    if(u) ligarUnidades();
    desenharObras();
    if(voar && u && u.lat != null) mapa.flyTo([u.lat, u.lng], Math.max(mapa.getZoom(), 16), {duration:.6});   // zoom 16: fora do agrupamento
    desenharLateral();
  }

  // ---------- municípios (IBGE) ----------
  function carregarMalha(){
    if(munCarregando) return munCarregando;
    return munCarregando = fetch(MALHA).then(r => { if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); }).then(g => {
      munCamada = L.geoJSON(g, {
        renderer: L.canvas({padding:.3}), bubblingMouseEvents:false, style: estiloMun,
        onEachFeature: (ft, l) => {
          l.bindTooltip(() => { const p = ft.properties, n = contMun[p.cod] || 0;
            return esc(p.nome)+' – '+esc(p.uf)+'<br><span class="mo-tt">'+(n ? fmt(n)+' unidade(s) no filtro' : 'nenhuma unidade no filtro')+' · clique para filtrar</span>'; }, {sticky:true});
          l.on('click', e => {
            if(corr) return marcarCorrecao(e.latlng, 'clique no mapa', 'manual');   // no modo correção o clique marca o ponto
            escolherMunicipio(f.mun === ft.properties.cod ? '' : ft.properties.cod);
          });
        },
      });
      return munCamada;
    }).catch(e => { munCarregando = null; $('moVisMun').checked = vis.municipios = false; aviso('Não foi possível carregar os limites municipais do IBGE ('+e.message+').'); console.warn('malha IBGE:', e); });
  }
  function aviso(t){ const a = $('moAviso'); if(!a) return; a.textContent = t; a.hidden = !t; clearTimeout(aviso.t); if(t) aviso.t = setTimeout(() => { a.hidden = true; }, 9000); }
  function mostrarMunicipios(){
    if(!vis.municipios){ if(munCamada) mapa.removeLayer(munCamada); return; }
    carregarMalha().then(c => { if(c && vis.municipios){ estilizarMunicipios(); c.addTo(mapa); c.bringToBack(); } });
  }
  let contMun = {}, maxMun = 1;
  function estiloMun(ft){
    const n = contMun[ft.properties.cod] || 0, sel = f.mun === ft.properties.cod;
    return {color: sel ? cor('--sel') : cor('--muted'), weight: sel ? 2.5 : .6, opacity: sel ? 1 : .55,
      fillColor: cor('--blue'), fillOpacity: n ? .1 + .35 * n / maxMun : 0};
  }
  function estilizarMunicipios(){
    contMun = {};
    DADOS.unidades.forEach(u => { if(u.cod_ibge && passa(u, 'mun')) contMun[u.cod_ibge] = (contMun[u.cod_ibge]||0) + 1; });
    maxMun = Math.max(1, ...Object.values(contMun));
    if(munCamada) munCamada.setStyle(estiloMun);
  }
  function escolherMunicipio(cod){
    f.mun = cod || ''; area = null; selecionada = null;
    $('moMun').value = f.mun;
    atualizar(true);
  }

  // ---------- mapa de calor ----------
  function refCalor(){ return calor.modo === 'tempal' && TEMP ? TEMP.ref : OS ? OS.ref : hoje(); }
  function periodoCalor(){
    if(calor.periodo === 'custom'){ const de = calor.de || '0000-00-00', ate = calor.ate || '9999-12-31'; return de <= ate ? [de, ate] : [ate, de]; }
    const r = refCalor(); return [somaDias(r, -(+calor.periodo - 1)), r];
  }
  let calorIndisp = '';
  function montarControlesCalor(){
    const sel = $('moCalor'); if(!sel) return;
    const semCalor = !L.heatLayer, cam = DADOS.unidades.some(u => u.cam_status);
    const motivo = {
      os: OS ? '' : 'aguardando exportação do sistema de O.S. e contas vinculadas às unidades',
      ocorrencias: 'eventos sem localização por unidade',
      equip: cam ? '' : 'sem status de câmeras',
      temp: TEMP ? '' : 'sem leituras das câmeras térmicas',
      tempal: TEMP ? '' : 'sem leituras das câmeras térmicas',
    };
    sel.innerHTML = Object.entries(CALOR).map(([k, t]) => '<option value="'+k+'"'+((k && (semCalor || motivo[k])) ? ' disabled' : '')+
      (k && motivo[k] ? ' title="'+esc(motivo[k])+'"' : '')+'>'+esc(t)+(k && motivo[k] ? ' (indisponível)' : '')+'</option>').join('');
    const ind = Object.keys(motivo).filter(k => motivo[k]);
    sel.title = semCalor ? 'biblioteca do mapa de calor não carregou' : ind.map(k => CALOR[k]+': '+motivo[k]).join(' · ');
    calorIndisp = ind.filter(k => k !== 'tempal' || motivo.temp !== motivo.tempal).map(k => (k === 'temp' && motivo.tempal ? 'temperatura' : CALOR[k].toLowerCase())+' — '+motivo[k]).join('; ');
    if(sel.querySelector('option[value="'+calor.modo+'"]:disabled')) calor.modo = '';
    sel.value = calor.modo;
  }
  function pontosCalor(rows){
    const geo = rows.filter(u => u.lat != null);
    if(calor.modo === 'unidades') return geo.map(u => ({u, w:1}));
    if(calor.modo === 'equip') return geo.filter(u => camOff(u)).map(u => ({u, w:camOff(u)}));
    if(calor.modo === 'os' && OS){
      const [de, ate] = periodoCalor();
      return geo.map(u => ({u, w:(OSU[u.id] || []).filter(o => dia(o.abertura) >= de && dia(o.abertura) <= ate).length})).filter(p => p.w);
    }
    if(calor.modo === 'temp' && TEMP){
      const e = TEMP.escala;
      return geo.map(u => ({u, t:tempDa(u)})).filter(p => p.t && p.t.max != null)
        .map(p => ({u:p.u, t:p.t.max, tend:p.t.top._tend, acima:p.t.acima, w:Math.min(1, Math.max(.05, (p.t.max - e.min) / (e.max - e.min)))}));
    }
    if(calor.modo === 'tempal' && TEMP){
      const [de, ate] = periodoCalor();
      return geo.map(u => ({u, w:alertasNo(u, de, ate)})).filter(p => p.w);
    }
    return [];
  }
  function desenharCalor(){
    if(!mapa) return;
    const info = $('moCalorInfo');
    const comPer = calor.modo === 'os' || calor.modo === 'tempal';
    $('moPerWrap').hidden = !comPer; $('moPerCustom').hidden = !comPer || calor.periodo !== 'custom';
    calorPts = calor.modo && L.heatLayer ? pontosCalor(filtradas()) : [];
    mapa.getContainer().classList.toggle('mo-com-calor', !!(calor.modo && L.heatLayer));   // marcadores translúcidos para o calor aparecer
    if(!calor.modo || !L.heatLayer){ if(calorCamada) mapa.removeLayer(calorCamada); info.textContent = ''; return; }
    const max = calor.modo === 'temp' ? 1 : Math.max(1, ...calorPts.map(p => p.w));   // temperatura: peso já normalizado pela escala em °C
    const lat = calorPts.map(p => [p.u.lat, p.u.lng, p.w]);
    const op = {radius:38, blur:26, minOpacity:.5, maxZoom:7, max, gradient:GRADIENTE};   // maxZoom 7: intensidade cheia já na visão regional
    if(!calorCamada) calorCamada = L.heatLayer(lat, op); else { calorCamada.setOptions(op); calorCamada.setLatLngs(lat); }
    if(!mapa.hasLayer(calorCamada)) calorCamada.addTo(mapa);
    const tot = calorPts.reduce((a, p) => a + p.w, 0);
    let txt = 'Calor: ';
    if(calor.modo === 'unidades') txt += fmt(calorPts.length)+' unidades georreferenciadas no filtro';
    else if(calor.modo === 'equip'){ const l = [...new Set(calorPts.map(p => fonteCam(p.u.cam_status)))]; txt += fmt(tot)+' câmeras offline em '+fmt(calorPts.length)+' unidades ('+(l.length ? l.join(', ') : 'última leitura')+'; período não se aplica)'; }
    else if(calor.modo === 'temp'){
      const cams = Object.keys(TEMPU).reduce((a, id) => a + TEMPU[id].length, 0);
      const rec = Object.keys(TEMPU).reduce((a, id) => a + TEMPU[id].filter(recente).length, 0);
      const semGeo = Object.keys(TEMPU).filter(id => passa(POR_ID[id]) && POR_ID[id].lat == null).length;
      const q = calorPts.slice().sort((a, b) => b.t - a.t)[0];
      txt += 'temperatura máxima atual em '+fmt(calorPts.length)+' unidades (escala '+fmt(TEMP.escala.min)+'–'+fmt(TEMP.escala.max)+' °C'+
        (q ? '; mais alta: '+grau(q.t)+' em '+q.u.nome : '')+'; '+fmt(rec)+' de '+fmt(cams)+' câmeras térmicas com leitura nas últimas '+HORAS_RECENTE+' h'+
        (semGeo ? '; '+fmt(semGeo)+' unidade(s) com térmica sem coordenada' : '')+(TEMP.semVinculo.length ? '; '+fmt(TEMP.semVinculo.length)+' câmera(s) sem unidade no cadastro' : '')+')';
    }
    else if(calor.modo === 'tempal'){ const [de, ate] = periodoCalor(); txt += fmt(tot)+' alertas de temperatura (acima do limite da regra) de '+dma(de)+' a '+dma(ate)+' em '+fmt(calorPts.length)+' unidades'; }
    else { const [de, ate] = periodoCalor(); txt += fmt(tot)+' O.S. criadas de '+dma(de)+' a '+dma(ate)+' (qualquer status) em '+fmt(calorPts.length)+' unidades'; }
    info.textContent = txt + (calorPts.length ? ' · clique numa mancha para listar os registros' : ' · nenhum registro');
  }

  // ---------- cliques no mapa: correção > seleção de área do calor ----------
  function aoClicarMapa(e){
    mapa.scrollWheelZoom.enable();   // roda do mouse só depois de clicar no mapa (não atrapalha rolar a página)
    if(corr){ marcarCorrecao(e.latlng, 'clique no mapa', 'manual'); return; }
    if(!calor.modo || !calorPts.length) return;
    const p0 = mapa.latLngToContainerPoint(e.latlng);
    const perto = calorPts.map(p => ({p, d:mapa.latLngToContainerPoint([p.u.lat, p.u.lng]).distanceTo(p0)})).filter(x => x.d <= 45)
      .sort((a, b) => (b.p.t != null ? b.p.t - a.p.t : b.p.w - a.p.w) || a.d - b.d).map(x => x.p);
    if(!perto.length) return;
    selecionar(null);
    area = {modo:calor.modo, itens:perto};
    desenharLateral();
  }

  // ---------- tela cheia ----------
  function telaCheia(ligar){
    const p = $('moPalco');
    ligar = ligar == null ? !p.classList.contains('mo-cheia') : ligar;
    p.classList.toggle('mo-cheia', ligar);
    document.documentElement.classList.toggle('mo-sem-rolagem', ligar);
    $('moCheia').setAttribute('aria-pressed', ligar); $('moCheia').textContent = ligar ? 'Sair da tela cheia' : 'Tela cheia';
    if(ligar && p.requestFullscreen && !document.fullscreenElement) p.requestFullscreen().catch(() => {});
    if(!ligar && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(() => mapa.invalidateSize(), 60);
  }

  // ---------- painel lateral ----------
  function linha(k, v){ return v ? '<div class="mo-dl"><dt>'+k+'</dt><dd>'+v+'</dd></div>' : ''; }
  function iconeLista(u){ const c = CAT[u.categoria]; return '<span class="mo-mk mo-mini mo-s-'+u._sit+(u.qualidade !== 'precisa' ? ' mo-q-inc' : '')+'"><span class="mo-forma mo-f-'+c.forma+'" style="--c:var('+c.var+')"></span></span>'; }
  function itemLista(u, extra){
    const os = osDa(u), off = camOff(u);
    const m = [u.municipio_ibge || u.municipio, u.cameras ? fmt(u.cameras)+' câm.' : '',
      u.lat == null ? '<span class="mo-tag">sem coordenada</span>' : (u.qualidade !== 'precisa' ? '<span class="mo-tag mo-tag-n">'+esc(QUAL[u.qualidade].um)+'</span>' : '')]
      .filter(Boolean).map(x => x.startsWith('<') ? x : esc(x)).join(' · ');
    return '<li><button type="button" data-uid="'+esc(u.id)+'"'+(selecionada === u.id ? ' aria-current="true"' : '')+'>'+iconeLista(u)+
      '<span class="n">'+esc(u.nome)+'</span><span class="m">'+m+
      (LINKU[u.id] && (LINKU[u.id].status === 'offline' || LINKU[u.id].status === 'atencao') ? ' · <b class="'+linkCls(LINKU[u.id])+'">'+esc(linkTxt(LINKU[u.id]))+'</b>' : '')+
      (off ? ' · <b class="mo-off">'+fmt(off)+' offline</b>' : '')+(os && os.aberta ? ' · <b class="mo-osab">'+fmt(os.aberta)+' O.S.</b>' : '')+(extra || '')+'</span></button></li>';
  }
  function blocoMunicipio(){
    if(!f.mun || !MUNS[f.mun]) return '';
    const m = MUNS[f.mun], r = filtradas();
    const os = r.reduce((a, u) => a + ((osDa(u) || {}).aberta || 0), 0);
    const ind = (k, v) => '<div><span>'+k+'</span><b>'+v+'</b></div>';
    return '<div class="mo-munbox"><div class="mo-ltit">Município <button type="button" class="mo-link" id="moMunLimpa">limpar</button></div>'+
      '<h3>'+esc(m.nome)+' – '+esc(m.uf)+'</h3><div class="mo-ind">'+
      ind('Unidades', fmt(r.length)) + ind('No mapa', fmt(r.filter(u => u.lat != null).length)) +
      ind('Câmeras (inventário)', fmt(r.reduce((a, u) => a + (u.cameras || 0), 0))) +
      ind('Câmeras offline', fmt(r.reduce((a, u) => a + camOff(u), 0))) +
      ind('Com problemas', fmt(r.filter(u => PROBLEMA.has(u._sit)).length)) +
      ind('O.S. abertas', OS ? fmt(os) : '—') +
      '</div></div>';
  }
  let ordemEscolhida = false;
  const temFiltro = () => !!(f.busca || f.regiao || f.mun || f.sit || f.qual || f.cats.size < Object.keys(CAT).length);
  // obra escolhida (clique no círculo ou filtro do topo): o que importa dela, antes da lista de unidades
  const dataCurta = t => new Date(t).toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'});
  function resumoObra(){
    const nome = RP.filtro.obra; if(!nome) return '';
    const {lista, ref} = obras(), x = lista.find(o => o.nome === nome), us = DADOS.unidades.filter(u => RP.obraDe(u.cliente) === nome), E = RP.eventos;
    const temEv = !!E.meta && E.meta.empresas.some(n => RP.obraDe(n) === nome), temOS = RP.os && !RP.os.exemplo, agora = Date.now();
    const os = temOS ? RP.os.os.filter(o => RP.osPendente(o) && RP.obraDe(o.obra) === nome).sort((a, b) => Date.parse(a.data_abertura) - Date.parse(b.data_abertura)) : [];
    const cam = us.filter(u => u.cam_status), tot = cam.reduce((a, u) => a + u.cam_status.total, 0), on = cam.reduce((a, u) => a + u.cam_status.online, 0);
    const ind = (n, v, c) => '<div><b'+(c ? ' class="'+c+'"' : '')+'>'+v+'</b>'+n+'</div>', sit = x ? x.sit : 'sem',
      h24 = ref && agora - ref > E.DIA ? ' nas 24 h até '+dataCurta(ref) : ' em 24 h', pl = (n, um, mais) => fmt(n)+' '+(n === 1 ? um : mais);
    const mot = x ? [x.atr && fmt(x.atr)+' O.S. fora do SLA', x.altos && pl(x.altos, 'evento crítico', 'eventos críticos')+h24, x.pend && pl(x.pend, 'evento pendente', 'eventos pendentes')+h24].filter(Boolean).join(' · ') : '';
    return '<div class="mo-resumo"><button type="button" class="mo-voltar" id="moTodas">← todas as obras</button>'+
      '<h3>'+esc(nome)+'</h3>'+
      '<div class="mo-sit mo-s-'+sit+'"><b>'+ROTO[sit]+'</b>'+(mot ? ' — '+mot : '')+'</div>'+
      '<div class="mo-ind">'+ind('eventos no período', temEv && x ? fmt(x.ev) : '–')+ind('O.S. abertas', temOS ? fmt(os.length) : '–')+
        ind('O.S. fora do SLA', temOS ? fmt(os.filter(o => RP.osForaSLA(o, agora)).length) : '–', os.some(o => RP.osForaSLA(o, agora)) ? 'mo-linkoff' : '')+
        ind('câmeras online', tot ? fmt(on)+' de '+fmt(tot) : '–', tot && on < tot ? 'mo-off' : '')+'</div>'+
      (temEv ? '' : '<div class="mo-sub">A planilha de eventos não tem esta obra.</div>')+
      (os.length ? '<div class="mo-ltit mo-rtit">O.S. mais antigas</div><ul class="mo-ros">'+os.slice(0, 3).map(o => '<li><b>'+esc(o.numero)+'</b> '+esc(o.tipo || '')+'<br><span class="mo-muted">aberta há '+haTempo(o.data_abertura)+(o.tecnico ? ' · '+esc(o.tecnico) : '')+'</span>'+(RP.osForaSLA(o, agora) ? ' <span class="mo-linkoff">fora do SLA</span>' : '')+'</li>').join('')+'</ul>'+
        '<button type="button" class="mo-link" id="moVerOS">ver todas as O.S. da obra</button>' : '')+
      (foraDoQuadro ? '<div class="mo-sub"><button type="button" class="mo-link" id="moFora">'+pl(foraDoQuadro, 'unidade distante fora da vista', 'unidades distantes fora da vista')+' — mostrar no mapa</button></div>' : '')+'</div>';
  }
  function ordenar(rows, ordem){
    const nome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
    if(ordem === 'os') return rows.sort((a, b) => ((osDa(b)||{}).aberta||0) - ((osDa(a)||{}).aberta||0) || ((osDa(b)||{}).total||0) - ((osDa(a)||{}).total||0) || nome(a, b));
    if(ordem === 'prio') return rows.sort((a, b) => SIT[b._sit].p - SIT[a._sit].p || camOff(b) - camOff(a) || ((osDa(b)||{}).aberta||0) - ((osDa(a)||{}).aberta||0) || nome(a, b));
    return rows.sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR') || nome(a, b));
  }

  function desenharLateral(){
    const el = $('moLateral'); if(!el) return;
    const u = selecionada && POR_ID[selecionada];
    if(u) return desenharDetalhe(el, u);
    if(area){
      const t = p => area.modo === 'equip' ? fmt(p.w)+(p.w > 1 ? ' câmeras offline' : ' câmera offline') : area.modo === 'os' ? fmt(p.w)+' O.S. no período'
        : area.modo === 'temp' ? grau(p.t)+(p.tend ? ' '+p.tend.s : '')+(p.acima ? ' · acima do limite' : '') : fmt(p.w)+(p.w > 1 ? ' alertas de temperatura' : ' alerta de temperatura');
      el.innerHTML = '<button type="button" class="mo-voltar" id="moVoltar">← limpar seleção</button>'+
        '<div class="mo-ltit">Registros nesta concentração <b>'+fmt(area.itens.length)+'</b></div>'+
        '<div class="mo-sub">Mapa de calor: '+esc(CALOR[area.modo])+'</div>'+
        '<ul class="mo-lista">'+area.itens.map(p => itemLista(p.u, area.modo === 'unidades' ? '' : ' · <b'+(p.acima ? ' class="mo-off"' : '')+'>'+t(p)+'</b>')).join('')+'</ul>';
      $('moVoltar').onclick = () => { area = null; desenharLateral(); };
      el.querySelectorAll('[data-uid]').forEach(b => b.onclick = () => selecionar(b.dataset.uid, true));
      return;
    }
    const ord = RP.filtro.obra && !ordemEscolhida ? 'prio' : ordem;   // obra aberta: primeiro o que tem problema
    const rows = ordenar(filtradas(), ord);
    const noMapa = rows.filter(u => u.lat != null).length;
    let grupo = '';
    el.innerHTML = resumoObra()+blocoMunicipio()+
      '<div class="mo-ltit">'+(RP.filtro.obra ? 'Unidades da obra' : 'Unidades no filtro')+' <b>'+fmt(rows.length)+'</b><span>'+fmt(noMapa)+' no mapa</span></div>'+
      '<label class="mo-campo mo-ordem">Ordenar <select class="mo-ctl" id="moOrdem" aria-label="Ordenar lista">'+
        '<option value="az">Cliente e nome (A–Z)</option><option value="os">Quantidade de O.S.</option><option value="prio">Prioridade (situação)</option></select></label>'+
      (ord === 'os' && !OS ? '<div class="mo-sub">Sem O.S. vinculadas ainda — a ordem fica por nome.</div>' : '')+
      (!rows.length ? '<div class="mo-vazio">Nenhuma unidade no filtro atual. <button type="button" class="mo-link" id="moLimpa2">Limpar filtros</button></div>' :
      '<ul class="mo-lista">'+rows.map(u => {
        const g = ord === 'az' && u.cliente !== grupo ? '<li class="mo-grupo">'+esc(grupo = u.cliente)+'</li>' : '';
        return g + itemLista(u);
      }).join('')+'</ul>');
    $('moOrdem').value = ord;
    $('moOrdem').onchange = e => { ordem = e.target.value; ordemEscolhida = true; desenharLateral(); };
    if($('moTodas')) $('moTodas').onclick = () => { limparFiltros(); mapaAVista(); };
    if($('moFora')) $('moFora').onclick = () => { suave = !calmo; enquadrar(filtradas(), true); suave = false; };
    if($('moVerOS')) $('moVerOS').onclick = () => document.querySelector('.nav-item[data-target="#os-automatico"]').click();
    if($('moMunLimpa')) $('moMunLimpa').onclick = () => escolherMunicipio('');
    if($('moLimpa2')) $('moLimpa2').onclick = limparFiltros;
    el.querySelectorAll('[data-uid]').forEach(b => b.onclick = () => selecionar(b.dataset.uid, true));
  }

  function desenharDetalhe(el, u){
    const os = osDa(u), c = u.cam_status, cat = CAT[u.categoria], cr = CORR[u.id];
    const munTxt = u.municipio_ibge ? esc(u.municipio_ibge+' – '+u.uf_ibge)+' <span class="mo-mono">IBGE '+esc(u.cod_ibge)+'</span>'+
      (u.municipio && norm(u.municipio).slice(0,6) !== norm(u.municipio_ibge).slice(0,6) ? '<br><span class="mo-muted">na planilha: '+esc(u.municipio)+'</span>' : '')
      : esc([u.municipio, u.uf].filter(Boolean).join(' – '));
    el.innerHTML = '<button type="button" class="mo-voltar" id="moVoltar">← '+(RP.filtro.obra ? 'voltar para '+esc(RP.filtro.obra) : 'voltar ao mapa geral')+'</button>'+
      '<div class="mo-cat">'+iconeLista(u)+esc(cat.nome)+'</div>'+
      '<h3>'+esc(u.nome)+'</h3>'+
      '<div class="mo-sit mo-s-'+u._sit+'"><b>'+esc(SIT[u._sit].nome)+'</b>'+(u._motivo ? ' — '+esc(u._motivo) : ' — '+esc(SIT[u._sit].desc))+'</div>'+
      '<dl>'+
        (TEMPU[u.id] ? linha('Temperatura (câmera térmica)', blocoTemp(u)) : '')+
        linha('Cliente / contrato', esc(u.cliente))+
        linha('Região', esc(u.regiao))+
        linha('Município', munTxt)+
        linha('Endereço', esc(u.endereco))+
        linha('Coordenada', u.lat != null
          ? '<span class="mo-tag mo-q-'+u.qualidade+'">'+esc(QUAL[u.qualidade].um)+'</span> '+esc(PREC[u.precisao] || u.precisao)+
            (u.validar ? '<br><span class="mo-muted">'+esc(u.validar)+'</span>' : '')+
            '<br><span class="mo-mono">'+u.lat.toFixed(5)+', '+u.lng.toFixed(5)+'</span>'
          : '<span class="mo-tag">sem coordenada</span> '+esc(u.pendencia))+
        (cr ? linha('Correção proposta', '<span class="mo-mono">'+cr.lat.toFixed(5)+', '+cr.lng.toFixed(5)+'</span><br>'+esc(cr.origem)+' · '+esc(dma(cr.em))+' · <span class="mo-muted">não publicada — exporte em Georreferenciamento</span>') : '')+
        linha('Tipo de instalação', esc(cat.nome))+
        linha('Câmeras', (u.cameras ? fmt(u.cameras)+' no inventário' : '<span class="mo-muted">sem inventário</span>')+
          (c ? '<br><b class="'+(c.online < c.total ? 'mo-off' : 'mo-ok')+'">'+fmt(c.online)+' online · '+fmt(c.total - c.online)+' offline</b> de '+fmt(c.total)+
            (c.origem === 'ip'
              ? ' <span class="mo-muted">(teste de conexão de '+esc(dmh(c.leitura))+', base “'+esc(c.setor)+'”)</span>'+
                (c.offline || []).map(x => '<br><span class="mo-off">● '+esc(x.nome)+'</span> <span class="mo-muted">offline desde '+(x.desde_antes ? 'antes de ' : '')+esc(dmh(x.desde))+'</span>').join('')
              : ' <span class="mo-muted">(leitura do VMS de '+esc(dma(c.leitura))+', setor “'+esc(c.setor)+'”)</span>')
            : '<br><span class="mo-muted">sem leitura de status das câmeras</span>'))+
        (c && c.interfones ? linha('Interfones', '<b class="'+(c.interfones.online < c.interfones.total ? 'mo-off' : 'mo-ok')+'">'+fmt(c.interfones.online)+' de '+fmt(c.interfones.total)+' online</b>') : '')+
        (LINKU[u.id] ? linha('Link de internet', '<b class="'+linkCls(LINKU[u.id])+'">'+esc(linkTxt(LINKU[u.id]))+'</b>'+
          LINKU[u.id].dispositivos.map(x => '<br><span class="mo-muted">'+esc(x.tipo === 'starlink' || x.tipo === 'satelite' ? 'Satélite' : 'Roteador')+' '+esc(x.nome)+': </span><b class="'+linkCls(x)+'">'+esc({online:'online',offline:'offline',atencao:'atenção'}[x.status] || 'sem informação')+'</b><span class="mo-muted">'+
            (x.status === 'offline' && x.offline_desde ? ', offline há '+(x.aproximado ? 'pelo menos ' : '')+esc(haTempo(x.offline_desde)) : '')+
            (x.alerta ? ' · '+esc(x.alerta) : '')+
            (x.ultimo_contato ? ' · último contato '+esc(dmhLocal(x.ultimo_contato)) : '')+'</span>').join('')+
          '<br><span class="mo-muted">leitura de '+esc(dmhLocal(LINK.em))+' (a cada 30 min)</span>') : '')+
        linha('Provedor de internet', esc(u.provedor))+
        linha('Contas (central de alarmes)', u.contas.length ? esc(u.contas.join(', ')) : '<span class="mo-muted">não vinculadas</span>')+
        linha('Ordens de serviço', os ? fmt(os.aberta)+' abertas'+(os.antigas ? ' ('+fmt(os.antigas)+' há mais de 30 dias)' : '')+' · '+fmt(os.fechada)+' fechadas'+(os.cancelada ? ' · '+fmt(os.cancelada)+' canceladas' : '')+
            (os.lista.length ? '<ul class="mo-oslist">'+os.lista.slice(0,5).map(o => '<li><span class="mo-mono">'+esc(o.n)+'</span> '+esc(o.status)+' · aberta em '+esc(dma(o.abertura))+(o.fechamento ? ' · fechada em '+esc(dma(o.fechamento)) : '')+'</li>').join('')+'</ul>' : '')
          : '<span class="mo-muted">'+(u.contas.length ? (OS ? 'sem O.S. nesta exportação' : 'exportação de O.S. ainda não publicada') : 'vincule as contas da central para ver as O.S.')+'</span>')+
        linha('Últimas ocorrências', '<span class="mo-muted">os eventos do painel não têm vínculo por unidade</span>')+
        linha('Cadastro', u.planilha_atualizada ? 'planilha atualizada em '+esc(u.planilha_atualizada) : '')+
      '</dl>'+
      '<div class="mo-acoes">'+(u.lat != null ? '<button type="button" class="mo-btn" id="moIr">Centralizar no mapa</button>' : '')+
        '<button type="button" class="mo-btn" id="moCorrigir">'+(u.lat != null ? 'Corrigir posição' : 'Marcar posição')+'</button></div>';
    $('moVoltar').onclick = () => {
      selecionar(null);
      if(!RP.filtro.obra && !temFiltro()) esconderUnidades();
      suave = !calmo; enquadrar(filtradas()); suave = false;
    };
    if($('moIr')) $('moIr').onclick = () => mapa.flyTo([u.lat, u.lng], Math.max(mapa.getZoom(), 16), {duration:.6});
    $('moCorrigir').onclick = () => iniciarCorrecao(u.id);
  }

  function blocoTemp(u){
    return TEMPU[u.id].map(c => {
      const r = recente(c), desde = (r || !c.atual ? Date.now() : +new Date(c.atual.em)) - 864e5, h24 = c.horas.filter(x => new Date(x.h) >= desde);
      const m24 = h24.length ? Math.max(...h24.map(x => x.max)) : null;
      const acima = r && c.limite != null && c.atual.max >= c.limite;
      const a = c.atual;
      return '<div class="mo-tcam"><b>'+esc(c.nome || c.id)+'</b>'+(c.regra ? ' <span class="mo-muted">· regra “'+esc(c.regra)+'”</span>' : '')+'<br>'+
        (a && a.max != null
          ? '<b class="'+(acima ? 'mo-off' : 'mo-ok')+'">'+grau(a.max)+'</b> máx'+(a.media != null ? ' · '+grau(a.media)+' média' : '')+(a.min != null ? ' · '+grau(a.min)+' mín' : '')+
            (c._tend ? ' · <span title="variação da temperatura máxima nas últimas 3 horas">'+c._tend.s+' '+esc(c._tend.txt)+'</span>' : '')+
            '<br><span class="mo-muted">leitura de '+esc(dmh(a.em))+(r ? '' : ' — <b class="mo-off">leitura antiga</b>, a câmera não está enviando')+'</span>'
          : '<span class="mo-muted">sem leitura</span>')+
        (m24 != null || c.limite != null ? '<br>'+(m24 != null ? (r ? 'máx. 24 h: ' : 'máx. nas 24 h até essa leitura: ')+grau(m24) : '')+(m24 != null && c.limite != null ? ' · ' : '')+(c.limite != null ? 'limite '+grau(c.limite) : '') : '')+
        grafico(h24, c.limite)+'</div>';
    }).join('');
  }
  // gráfico da máxima por hora (24 h), com a linha do limite
  function grafico(h, lim){
    if(h.length < 2) return '';
    const v = h.map(x => x.max), W = 240, H = 44;
    const lo = Math.min(...v, lim == null ? Infinity : lim) - 1, hi = Math.max(...v, lim == null ? -Infinity : lim) + 1;
    const y = t => (H - 3 - (t - lo) / (hi - lo) * (H - 6)).toFixed(1);
    const pts = v.map((t, i) => (i * W / (v.length - 1)).toFixed(1)+','+y(t)).join(' ');
    return '<svg class="mo-spark" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="Temperatura máxima por hora nas últimas 24 horas, de '+grau(Math.min(...v))+' a '+grau(Math.max(...v))+'">'+
      (lim != null ? '<line x1="0" x2="'+W+'" y1="'+y(lim)+'" y2="'+y(lim)+'" class="mo-spark-lim"/>' : '')+
      '<polyline points="'+pts+'"/></svg><div class="mo-spark-eixo"><span>'+esc(dmh(h[0].h))+'</span><span>máxima por hora</span><span>'+esc(dmh(h[h.length-1].h))+'</span></div>';
  }

  // ---------- georreferenciamento: pendências e correções ----------
  let abaGeo = 'sem';
  function desenharGeo(rows){
    const el = $('moGeo'); if(!el) return;
    const grupos = {sem:rows.filter(u => u.qualidade === 'sem'), validar:rows.filter(u => u.qualidade === 'validar'), aproximada:rows.filter(u => u.qualidade === 'aproximada')};
    const tot = grupos.sem.length + grupos.validar.length + grupos.aproximada.length;
    const nc = Object.keys(CORR).length;
    const lista = grupos[abaGeo];
    const aberto = el.querySelector('details') ? el.querySelector('details').open : false;
    el.innerHTML = '<details'+(aberto ? ' open' : '')+'><summary><span class="mo-tag">'+fmt(tot)+'</span> Georreferenciamento — '+
        fmt(grupos.sem.length)+' sem coordenada · '+fmt(grupos.validar.length)+' a validar · '+fmt(grupos.aproximada.length)+' aproximadas'+
        (nc ? ' · <b class="mo-info">'+fmt(nc)+' correção(ões) salvas neste navegador</b>' : '')+'</summary>'+
      '<div class="mo-geo-corpo">'+
        '<div class="mo-abas" role="tablist">'+[['sem','Sem coordenada'],['validar','Pendentes de validação'],['aproximada','Aproximadas']].map(([k,t]) =>
          '<button type="button" role="tab" class="mo-pill" data-aba="'+k+'" aria-pressed="'+(abaGeo === k)+'">'+t+' <b>'+fmt(grupos[k].length)+'</b></button>').join('')+'</div>'+
        '<div class="mo-tbox"><table><thead><tr><th>Cliente</th><th>Unidade</th><th>Município</th><th>Motivo</th><th></th></tr></thead><tbody>'+
          (lista.length ? lista.sort((a,b) => a.cliente.localeCompare(b.cliente,'pt-BR') || a.nome.localeCompare(b.nome,'pt-BR')).map(u =>
            '<tr><td>'+esc(u.cliente)+'</td><td>'+esc(u.nome)+'</td><td>'+esc(u.municipio_ibge || u.municipio || '—')+'</td>'+
            '<td>'+esc(u.qualidade === 'sem' ? u.pendencia : u.qualidade === 'validar' ? u.validar : PREC[u.precisao] || u.precisao)+(CORR[u.id] ? ' <span class="mo-tag mo-tag-info">correção salva</span>' : '')+'</td>'+
            '<td class="mo-nw"><button type="button" class="mo-link" data-ver="'+esc(u.id)+'">detalhes</button> · <button type="button" class="mo-link" data-corr="'+esc(u.id)+'">'+(u.lat != null ? 'corrigir' : 'marcar')+'</button></td></tr>').join('')
          : '<tr><td colspan="5" class="mo-muted">Nada nesta lista com o filtro atual.</td></tr>')+
        '</tbody></table></div>'+
        '<div class="mo-corrbox"><b>Correções salvas neste navegador</b> — não alteram o cadastro publicado. Exporte o CSV para revisar e aplicar no cadastro '+
          '(na versão original, um script de apoio aplica o CSV antes da publicação).'+
          (nc ? '<ul class="mo-corrlista">'+Object.entries(CORR).map(([id, c]) => '<li><b>'+esc((POR_ID[id] || {}).nome || id)+'</b> <span class="mo-mono">'+c.lat.toFixed(5)+', '+c.lng.toFixed(5)+'</span> · '+
              esc(c.origem)+' · '+esc(dma(c.em))+' <button type="button" class="mo-link" data-desfaz="'+esc(id)+'">descartar</button></li>').join('')+'</ul>'+
            '<button type="button" class="mo-btn" id="moExportar">Exportar CSV ('+fmt(nc)+')</button>'
            : '<div class="mo-muted">Nenhuma correção salva. Use “corrigir” / “marcar” na lista acima ou no detalhe da unidade.</div>')+
        '</div>'+
      '</div></details>';
    el.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { abaGeo = b.dataset.aba; desenharGeo(filtradas()); });
    el.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => { selecionar(b.dataset.ver, true); $('moPalco').scrollIntoView({behavior:'smooth', block:'start'}); });
    el.querySelectorAll('[data-corr]').forEach(b => b.onclick = () => iniciarCorrecao(b.dataset.corr));
    el.querySelectorAll('[data-desfaz]').forEach(b => b.onclick = () => { delete CORR[b.dataset.desfaz]; gravar(CHAVE_CORR, CORR); atualizarCorrecoes(); });
    if($('moExportar')) $('moExportar').onclick = exportarCorrecoes;
  }

  function desenharCorrecoes(){
    if(!corrCamada) return;
    corrCamada.clearLayers();
    Object.entries(CORR).forEach(([id, c]) => {
      const u = POR_ID[id]; if(!u) return;
      L.marker([c.lat, c.lng], {icon:L.divIcon({className:'mo-mk-wrap', iconSize:[18,18], iconAnchor:[9,9], html:'<span class="mo-anel mo-corr-pt"></span>'}), keyboard:false, zIndexOffset:500})
        .bindTooltip(esc(u.nome)+'<br><span class="mo-tt">correção proposta · '+esc(c.origem)+' · não publicada</span>', {direction:'top'})
        .on('click', () => selecionar(id, false)).addTo(corrCamada);
    });
  }
  function atualizarCorrecoes(){ desenharGeo(filtradas()); desenharCorrecoes(); desenharLateral(); }

  function iniciarCorrecao(id){
    const u = POR_ID[id]; if(!u) return;
    sairCorrecao();
    corr = {id, lat:null, lng:null, origem:'', precisao:'', ponto:null};
    if(selecionada !== id){ selecionada = id; desenharLateral(); }
    const box = $('moCorr');
    const q = [u.endereco, u.municipio_ibge || u.municipio, u.uf_ibge || u.uf].filter(Boolean).join(', ');
    box.innerHTML = '<div class="mo-corr-t">Posição de <b>'+esc(u.nome)+'</b></div>'+
      '<div class="mo-corr-sub">Clique no mapa (de preferência na base Satélite) ou busque o endereço. Arraste o ponto para ajustar.</div>'+
      '<form id="moCorrForm" class="mo-corr-busca"><input class="mo-ctl" id="moCorrQ" type="search" aria-label="Endereço para buscar" value="'+esc(q)+'">'+
        '<button type="submit" class="mo-btn">Buscar</button></form>'+
      '<div class="mo-corr-sub mo-muted">A busca envia só o texto acima ao Nominatim (OpenStreetMap).</div>'+
      '<ul class="mo-corr-res" id="moCorrRes"></ul>'+
      '<div class="mo-corr-pt-info" id="moCorrInfo">Nenhum ponto escolhido.</div>'+
      '<div class="mo-acoes"><button type="button" class="mo-btn mo-btn-pri" id="moCorrSalvar" disabled>Salvar correção</button><button type="button" class="mo-btn" id="moCorrCancelar">Cancelar</button></div>';
    box.hidden = false;
    mapa.getContainer().classList.add('mo-cursor-mira');
    $('moCorrForm').onsubmit = e => { e.preventDefault(); buscarEndereco($('moCorrQ').value); };
    $('moCorrCancelar').onclick = sairCorrecao;
    $('moCorrSalvar').onclick = salvarCorrecao;
    if(u.lat != null) mapa.flyTo([u.lat, u.lng], Math.max(mapa.getZoom(), 16), {duration:.5});
    else {
      // sem coordenada: aproxima das unidades já localizadas do mesmo município (pela planilha), se houver
      const viz = DADOS.unidades.filter(x => x.lat != null && u.municipio && norm(x.municipio_ibge) === norm(u.municipio));
      if(viz.length) enquadrar(viz);
    }
    $('moPalco').scrollIntoView({behavior:'smooth', block:'start'});
  }
  function marcarCorrecao(ll, origem, precisao){
    if(!corr) return;
    Object.assign(corr, {lat:+ll.lat.toFixed(6), lng:+ll.lng.toFixed(6), origem, precisao});
    if(corr.ponto) corr.ponto.setLatLng(ll);
    else {
      corr.ponto = L.marker(ll, {draggable:true, autoPan:true, zIndexOffset:2000, keyboard:false,
        icon:L.divIcon({className:'mo-mk-wrap', iconSize:[22,22], iconAnchor:[11,11], html:'<span class="mo-anel mo-corr-pt mo-corr-ativo"></span>'})}).addTo(mapa);
      corr.ponto.on('dragend', e => marcarCorrecao(e.target.getLatLng(), corr.origem.startsWith('busca') ? corr.origem+' (ajustado no mapa)' : 'clique no mapa', 'manual'));
    }
    $('moCorrInfo').innerHTML = '<span class="mo-mono">'+corr.lat.toFixed(6)+', '+corr.lng.toFixed(6)+'</span> · '+esc(corr.origem);
    $('moCorrSalvar').disabled = false;
  }
  function buscarEndereco(q){
    const res = $('moCorrRes');
    q = String(q||'').trim(); if(!q) return;
    res.innerHTML = '<li class="mo-muted">Buscando…</li>';
    fetch(NOMINATIM+'?format=jsonv2&addressdetails=0&limit=5&countrycodes=br&accept-language=pt-BR&q='+encodeURIComponent(q), {referrerPolicy:'strict-origin-when-cross-origin'})
      .then(r => { if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
      .then(l => {
        if(!corr) return;
        if(!l.length){ res.innerHTML = '<li class="mo-muted">Nada encontrado. Tente só rua e município, ou clique no mapa.</li>'; return; }
        res.innerHTML = l.map((r, i) => '<li><button type="button" class="mo-link" data-r="'+i+'">'+esc(r.display_name)+'</button> <span class="mo-mono">'+esc(r.addresstype || r.type)+'</span></li>').join('');
        res.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
          const r = l[+b.dataset.r], t = r.addresstype || r.type || '';
          const prec = ['house','building'].includes(t) ? 'número' : t === 'road' ? 'rua' : 'bairro';
          marcarCorrecao(L.latLng(+r.lat, +r.lon), 'busca de endereço (Nominatim): '+r.display_name, 'endereço:'+prec);
          mapa.flyTo([+r.lat, +r.lon], prec === 'número' ? 18 : 16, {duration:.5});
        });
      })
      .catch(e => { res.innerHTML = '<li class="mo-muted">Busca indisponível ('+esc(e.message)+'). Clique no mapa para marcar o ponto.</li>'; });
  }
  function salvarCorrecao(){
    if(!corr || corr.lat == null) return;
    CORR[corr.id] = {lat:corr.lat, lng:corr.lng, origem:corr.origem, precisao:corr.precisao, em:hoje()};
    gravar(CHAVE_CORR, CORR);
    sairCorrecao();
    atualizarCorrecoes();
  }
  function sairCorrecao(){
    if(!corr) return;
    if(corr.ponto) mapa.removeLayer(corr.ponto);
    corr = null;
    $('moCorr').hidden = true; $('moCorr').innerHTML = '';
    mapa.getContainer().classList.remove('mo-cursor-mira');
  }
  function exportarCorrecoes(){
    const cel = v => { const s = String(v == null ? '' : v); return /[;"\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
    const linhas = [['ID','Unidade','Latitude','Longitude','Precisão','Origem','Data']].concat(
      Object.entries(CORR).map(([id, c]) => [id, (POR_ID[id] || {}).nome || '', c.lat.toFixed(6), c.lng.toFixed(6), c.precisao, c.origem, c.em]));
    const blob = new Blob(['﻿'+linhas.map(l => l.map(cel).join(';')).join('\r\n')], {type:'text/csv;charset=utf-8'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'correcoes-coordenadas-'+hoje()+'.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // troca de tema do painel: base escura/clara (se o usuário não escolheu outra) e cores dos municípios
  new MutationObserver(() => {
    if(!mapa || !DADOS) return;
    if(!ler(CHAVE_BASE, null)) usarBase(baseDoTema());
    if(munCamada) munCamada.setStyle(estiloMun);
  }).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
})();
