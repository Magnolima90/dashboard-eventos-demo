/* Dados dos eventos e regras de situação, iguais para todas as abas.
 *   RP.eventos.carregar()  → lê data/eventos.json (DEMONSTRAÇÃO: eventos fictícios; as datas são deslocadas para terminar hoje)
 *   RP.eventos.linhas      → um objeto por evento, do mais antigo ao mais novo
 *   RP.foraSLA, RP.situacaoObra → as mesmas regras na Visão de parede, no Mapa operacional e nas O.S.
 * Os horários da planilha não têm fuso: são tratados como UTC aqui dentro, para o navegador não deslocar nada.
 */
(function(raiz){
  const RP = raiz.RP = raiz.RP || {};
  const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const HORA = 36e5, DIA = 864e5;
  RP.DIAS = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];

  // ---------- regras de situação ----------
  RP.REGRAS = {
    slaHoras: 48,                                        // O.S. sem agendamento aberta há mais que isso = fora do SLA
    critico: {eventosAltos:3, totalEventos:40, osForaSLA:2},   // em 24 h
    atencao: {pendentes:2, totalEventos:15, osForaSLA:1},
  };
  RP.foraSLA = (abertura, agendamento, agora = Date.now()) =>
    agendamento ? agora > +agendamento : (agora - abertura) / HORA > RP.REGRAS.slaHoras;
  // n = {eventos, altos, pendentes, osForaSLA} → 'crit' | 'warn' | 'ok'
  RP.situacaoObra = n => {
    const c = RP.REGRAS.critico, a = RP.REGRAS.atencao;
    if(n.osForaSLA >= c.osForaSLA || n.altos >= c.eventosAltos || n.eventos >= c.totalEventos) return 'crit';
    if(n.osForaSLA >= a.osForaSLA || n.pendentes >= a.pendentes || n.eventos >= a.totalEventos) return 'warn';
    return 'ok';
  };

  // ---------- obra: um nome só para as três fontes (empresa do evento, obra da O.S., cliente do cadastro) ----------
  // Só entram aqui as ligações certas pelo próprio nome. O que não estiver na lista mantém o nome que veio da fonte.
  // DEMONSTRAÇÃO: obras e clientes fictícios (o cliente do cadastro de unidades e o nome da obra nas O.S. caem na mesma obra).
  const OBRAS = [
    ['Adutora Sertão', /^(adutora sertao|construtora horizonte)/], ['Ramal Jaguaribe', /^(ramal ferroviario jaguaribe|trilhos do jaguaribe)/],
    ['ETEs Litoral Verde', /^saneamento litoral verde/], ['Linha Azul', /^(linha azul|mobilidade atlantico)/],
    ['Parque das Dunas', /^condominio parque das dunas/], ['Usina Solar Caatinga', /^(usina solar caatinga|solar caatinga)/],
    ['Porto Seco Nordeste', /^porto seco nordeste/], ['Agroindústria Cariri', /^agroindustria cariri/],
    ['Central de Monitoramento', /^central de monitoramento/],
  ];
  const SEM_OBRA = /^(|sem obra|sem de-para|sem empresa identificada)$/, memoria = new Map();
  RP.obraDe = nome => {
    if(nome == null) return null;
    if(!memoria.has(nome)){
      const n = String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      memoria.set(nome, SEM_OBRA.test(n) ? null : (OBRAS.find(o => o[1].test(n)) || [String(nome).trim()])[0]);
    }
    return memoria.get(nome);
  };
  // nome corrigido na tela; as demais obras mantêm o nome completo da fonte, ex.: o lote
  const CORRIGIR = new Set([]);
  RP.nomeObra = nome => { const o = RP.obraDe(nome); return CORRIGIR.has(o) ? o : nome; };
  // fora do filtro de obras (ex.: a própria central): continuam somadas nos totais, gráficos e listas, só não são opção de filtro
  const FORA_DO_FILTRO = /^central de monitoramento/;
  RP.filtravel = nome => { const o = RP.obraDe(nome); return !!o && !FORA_DO_FILTRO.test(o.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()); };
  // lista do filtro: cresce conforme cada fonte chega
  const conhecidas = new Map();
  RP.registrarObras = (fonte, nomes) => { conhecidas.set(fonte, new Set(nomes.map(RP.obraDe).filter(Boolean))); window.dispatchEvent(new Event('rp-obras')); };
  RP.obras = () => [...new Set([...conhecidas.values()].flatMap(s => [...s]))].filter(RP.filtravel).sort((a,b) => a.localeCompare(b, 'pt-BR'));

  // ---------- filtro global (a barra do topo, no index.html, é quem muda) ----------
  RP.PERIODOS = {hoje:'Hoje', '7':'7 dias', '30':'30 dias', tudo:'Tudo'};
  RP.filtro = {obra:null, periodo:'30', mes:null, escolhido:false};   // escolhido: alguém clicou num período (a Visão de parede abre em 24 h)
  // primeiro e último dia (aaaa-mm-dd) do período, terminando em "ref"; null = sem limite
  RP.diasDoPeriodo = (p, mes, ref) => {
    if(mes){ const [m, a] = mes.split('/'), i = MESES.indexOf(m), ano = 2000 + +a, iso = d => new Date(d).toISOString().slice(0,10); return {de:iso(Date.UTC(ano, i, 1)), ate:iso(Date.UTC(ano, i + 1, 0))}; }
    if(p === 'tudo') return {de:null, ate:ref};
    const d = new Date(ref+'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((p === 'hoje' ? 1 : +p) - 1));
    return {de:d.toISOString().slice(0,10), ate:ref};
  };

  // ---------- eventos ----------
  const p2 = n => String(n).padStart(2, '0');
  // Leaflet: um carregamento só para o Mapa operacional e a Visão de parede (executado duas vezes, ele quebra o primeiro mapa)
  let leaflet = null;
  RP.carregarLeaflet = () => leaflet = leaflet || new Promise((ok, falha) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(l);
    const s = document.createElement('script'); s.src = 'vendor/leaflet/leaflet.js'; s.onload = ok;
    s.onerror = () => { leaflet = null; falha(new Error('biblioteca de mapas não carregou')); }; document.head.appendChild(s);
  });
  // círculos do mapa que se sobrepõem são afastados na tela (itens: {p:{x,y}, d:diâmetro}; muda p)
  RP.afastar = itens => {
    for(let v = 0; v < 60; v++){
      let mexeu = false;
      for(let i = 0; i < itens.length; i++) for(let j = i + 1; j < itens.length; j++){
        const a = itens[i], b = itens[j], min = (a.d + b.d) / 2 + 3;
        let dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dist = Math.hypot(dx, dy);
        if(dist >= min) continue;
        if(dist < .5){ dx = Math.cos(i + j); dy = Math.sin(i + j); dist = 1; }
        const e = (min - dist) / 2 / dist; a.p.x -= dx * e; a.p.y -= dy * e; b.p.x += dx * e; b.p.y += dy * e; mexeu = true;
      }
      if(!mexeu) break;
    }
    return itens;
  };

  const E = RP.eventos = {linhas:[], meta:null, erro:''};
  E.rotuloMes = ms => { const d = new Date(ms); return MESES[d.getUTCMonth()]+'/'+String(d.getUTCFullYear()).slice(2); };
  E.dma = ms => { const d = new Date(ms); return p2(d.getUTCDate())+'/'+p2(d.getUTCMonth()+1)+'/'+d.getUTCFullYear(); };
  E.hm = ms => { const d = new Date(ms); return p2(d.getUTCHours())+':'+p2(d.getUTCMinutes()); };
  E.diaDe = ms => Math.floor(ms / DIA) * DIA;
  // "agora" no relógio de parede do navegador, na mesma convenção dos eventos
  E.agora = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()); };

  // origem "dss" (alarmes exportados do VMS): não há escalonamento, EPI item a item, funcionário, veículo, IA nem
  // tempo de tratamento — esses campos ficam vazios e as telas mostram só o que existe (E.tem).
  E.abrir = function(j){
    // DEMONSTRAÇÃO: a base fictícia é deslocada em dias inteiros para o último dia ser hoje (horários do dia mantidos);
    // o que cairia depois de agora fica de fora. Assim "Hoje", "24 horas" e a Visão de parede funcionam em qualquer data.
    const ultimoDia = Date.parse(String(j.ultimo_evento || j.inicio).slice(0,10)+'T00:00:00Z'), desloc = Math.round((E.diaDe(E.agora()) - ultimoDia) / DIA) * DIA;
    const c = j.colunas, t0 = Date.parse(j.inicio+'T00:00:00Z') + desloc, pend = new Set(['Novo','Em Análise','Não tratado','Em tratamento']);
    const v = (k, i, vazio) => c[k] ? c[k][i] : vazio, nome = (lista, k, i) => { const x = v(k, i, -1); return x < 0 || x == null || !lista ? null : lista[x]; };
    const empresas = j.empresas.map(n => RP.obraDe(n));
    E.dss = j.origem === 'dss';
    // segunda linha dos gráficos de tendência: escalonados (planilha) ou não tratados (DSS)
    E.destaque = E.dss ? {campo:'pend', nome:'Não tratados'} : {campo:'esc', nome:'Escalonados'};
    E.tem = {esc:!E.dss, epi:!!c.epi, func:!!c.func, veiculo:!!c.veiculo, ia:!!c.conf, cargos:!!(j.cargos && j.cargos.length), prio:!!c.prio};
    E.linhas = c.min.map((m, i) => {
      const t = t0 + m * 6e4, d = new Date(t), status = j.status[c.status[i]], prio = nome(j.prioridades, 'prio', i);
      return {t, dia:E.diaDe(t), hora:d.getUTCHours(), semana:(d.getUTCDay() + 6) % 7, mes:E.rotuloMes(t),
        tipo:j.tipos[c.tipo[i]], empresa:nome(j.empresas, 'empresa', i), obra:c.empresa[i] < 0 ? null : empresas[c.empresa[i]], status,
        esc:status === 'Escalonado', pend:pend.has(status), tratado:status === 'Tratado', prio, alta:prio === 'Alta',
        func:!!v('func', i, 0), veiculo:nome(j.veiculos, 'veiculo', i), facial:!!v('facial', i, 0),
        desconhecida:!!v('desconhecida', i, 0), conf:v('conf', i, null), seg:v('seg', i, null), epi:v('epi', i, 0)};
    });
    const agora = E.agora(); E.linhas = E.linhas.filter(e => e.t <= agora);
    const {colunas, ...meta} = j; E.meta = meta;
    E.meses = [...new Set(E.linhas.map(e => e.mes))];
    return E;
  };
  E.carregar = async function(){
    try {
      const r = await fetch('data/eventos.json', {cache:'no-cache', credentials:'same-origin'});
      if(r.status === 401 || (r.redirected && new URL(r.url).pathname === '/login')) throw new Error('sessão expirada, entre novamente');
      if(!r.ok) throw new Error('HTTP '+r.status);
      E.abrir(await r.json()); E.erro = '';
    } catch(e){ console.warn('Eventos:', e); E.erro = e.message; }
    return E;
  };

  // ---------- contas ----------
  E.contar = (linhas, campo) => { const m = new Map(); linhas.forEach(e => { const k = typeof campo === 'function' ? campo(e) : e[campo]; if(k != null) m.set(k, (m.get(k) || 0) + 1); }); return m; };
  E.ranking = (linhas, campo) => [...E.contar(linhas, campo)].map(([nome, valor]) => ({nome, valor})).sort((a,b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
  E.media = (linhas, campo) => { const v = linhas.map(e => e[campo]).filter(x => x != null); return v.length ? v.reduce((a,b) => a+b, 0) / v.length : null; };
  // verificações de EPI: bit 1 = verificado, 2 = conforme, 4<<k = item k em uso
  E.epi = linhas => {
    const v = linhas.filter(e => e.epi), pct = n => v.length ? n / v.length * 100 : null;
    const conformes = v.filter(e => e.epi & 2).length;
    return {n:v.length, conformes, pct:pct(conformes),
      itens:((E.meta && E.meta.epi_itens) || []).map((item, k) => ({item, pct:pct(v.filter(e => e.epi & (4 << k)).length)}))};
  };
  // séries que terminam em "ref": horas cheias (n=24) ou dias (n=30)
  E.serie = (linhas, ref, n, passo) => {
    const fim = Math.floor(ref / passo) * passo, ini = fim - (n - 1) * passo;
    const s = Array.from({length:n}, (_, i) => ({t:ini + i * passo, total:0, esc:0}));
    const k = E.destaque ? E.destaque.campo : 'esc';
    linhas.forEach(e => { const i = Math.floor((e.t - ini) / passo); if(i >= 0 && i < n){ s[i].total++; if(e[k]) s[i].esc++; } });
    return s;
  };
  E.HORA = HORA; E.DIA = DIA;
})(typeof window === 'undefined' ? globalThis : window);
