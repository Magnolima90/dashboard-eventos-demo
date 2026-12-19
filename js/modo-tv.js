/* Modo TV da Visão de parede — abrir com /?visao=parede&tv=1 (ou só /?tv=1).
 *   Sem menu, tema escuro, tela cheia, e alterna a cada 30 s: Visão de parede → Mapa operacional → Ordens de Serviço.
 *   As três telas ficam montadas uma sobre a outra (visao-parede.js, mapa-operacional.js, os-sync.js); aqui só se troca
 *   qual está à vista, então mapa e gráficos já estão prontos quando chega a vez deles. Estilo: modo-tv.css.
 *   Canto inferior direito: até quando vão os dados de cada fonte (nunca a hora em que a tela foi desenhada).
 *   O navegador só aceita tela cheia depois de um toque/tecla; aberto em quiosque ou com F11 já entra cheio.
 */
(function(){
  const TROCA_S = 30, RECARGA_MIN = 15, VELHO_MS = 864e5;
  const TELAS = [
    {id:'visao-parede',     nome:'Visão de parede'},
    {id:'mapa-operacional', nome:'Mapa operacional', antes:prepararMapa},
    {id:'os-automatico',    nome:'Ordens de Serviço', antes:caberOS},
  ];
  if(!TELAS.every(t => document.getElementById(t.id))) return;

  const $ = id => document.getElementById(id), corpo = document.body, html = document.documentElement;
  const ligado = () => corpo.classList.contains('tv');
  const p2 = n => String(n).padStart(2, '0');
  const cheia = () => !!document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches;
  let barra = null, atual = 0, desde = 0, recarregado = 0, trava = null, mouse = null;

  // ---------- telas ----------
  function mostrar(i){
    atual = i; desde = Date.now();
    TELAS.forEach((t, k) => $(t.id).classList.toggle('tv-atual', k === i));
    if(TELAS[i].antes) TELAS[i].antes();
    barra.querySelector('.tv-nome').textContent = TELAS[i].nome;
    barra.querySelectorAll('.tv-pt').forEach((p, k) => p.classList.toggle('tv-pt-on', k === i));
  }
  function prepararMapa(){
    const raiz = $('mapaOperacional'), o = $('moOrdem');
    raiz.style.zoom = Math.max(.9, Math.min(innerWidth / 1400, innerHeight / 780, 3)).toFixed(2);
    if(o && o.value !== 'prio'){ o.value = 'prio'; o.onchange({target:o}); }   // lista: unidades com problema primeiro
    setTimeout(() => { const b = $(RP.filtro.obra ? 'moEnquadrar' : 'moVisao'); if(b && ligado()) b.click(); }, 150);
  }
  // O.S.: a maior letra com que os cartões cabem na tela sem rolagem
  function caberOS(){
    const secao = $('os-automatico'), raiz = $('osSync');
    let z = Math.min(innerWidth / 1150, 3);
    do { raiz.style.zoom = z.toFixed(2); z -= .05; } while(z > .5 && (raiz.scrollHeight > raiz.clientHeight + 1 || secao.scrollHeight > secao.clientHeight + 1));
  }

  // ---------- horário dos dados ----------
  const local = iso => { const d = new Date(iso || NaN); return isNaN(d) ? null : d; };
  function fontes(){
    const E = RP.eventos, ult = E && E.linhas.length ? new Date(E.linhas[E.linhas.length - 1].t) : null, O = RP.os;
    return [
      // hora dos eventos: relógio de parede da planilha, guardado como UTC (js/dados.js)
      ['Eventos', ult && new Date(ult.getUTCFullYear(), ult.getUTCMonth(), ult.getUTCDate(), ult.getUTCHours(), ult.getUTCMinutes())],
      [O && O.exemplo ? 'O.S. de exemplo' : 'O.S.', O && local(O.exportado_em || O.atualizado_em)],
      ['Câmeras', RP.camerasEm ? local(RP.camerasEm()) : null],
    ];
  }
  const quando = d => p2(d.getDate())+'/'+p2(d.getMonth() + 1)+(d.getFullYear() !== new Date().getFullYear() ? '/'+d.getFullYear() : '')+' '+p2(d.getHours())+':'+p2(d.getMinutes());
  function horarios(){
    const agora = Date.now();
    barra.querySelector('.tv-dados').innerHTML = '<span>Última atualização</span>'+(navigator.onLine ? '' : '<b class="tv-velho">SEM REDE</b>')+
      fontes().map(([n, d]) => '<span>'+n+' <b'+(d && agora - d < VELHO_MS ? '' : ' class="tv-velho"')+'>'+(d ? quando(d) : 'sem dados')+'</b></span>').join('');
  }
  function segundo(){
    if(!ligado()) return;
    const d = new Date(); barra.querySelector('.tv-hora').textContent = p2(d.getHours())+':'+p2(d.getMinutes());
    if(Date.now() - desde >= TROCA_S * 1000) mostrar((atual + 1) % TELAS.length);
    if(Date.now() - recarregado >= RECARGA_MIN * 6e4) recarregar();
    if(d.getSeconds() % 10 === 0) horarios();
  }
  // a Visão de parede e as O.S. já se recarregam sozinhas a cada 5 min; aqui, os eventos do painel e o mapa
  function recarregar(){
    recarregado = Date.now();
    if(RP.recarregarEventos) RP.recarregarEventos();
    if(RP.recarregarMapa) RP.recarregarMapa();
  }

  // ---------- tela cheia e mouse ----------
  function pedirCheia(){ if(!cheia() && html.requestFullscreen) return html.requestFullscreen().catch(() => {}); }
  function dica(){ barra.parentNode && ($('tvDica').hidden = cheia() || !ligado()); }
  function aoTocar(e){
    if(!ligado() || cheia() || e.target.closest && e.target.closest('#tvSair')) return;
    if(e.type === 'keydown' && ['F11','Escape','F5','Control','Alt','Meta','Shift'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation(); pedirCheia();   // o primeiro toque só abre a tela cheia, não filtra nada
  }
  function aoMover(){
    if(!ligado()) return;
    corpo.classList.add('tv-mouse'); clearTimeout(mouse); mouse = setTimeout(() => corpo.classList.remove('tv-mouse'), 4000);
  }
  async function naoApagar(){   // evita a proteção de tela
    if(!ligado() || document.hidden || trava || !navigator.wakeLock) return;
    try { trava = await navigator.wakeLock.request('screen'); trava.onrelease = () => { trava = null; }; } catch(e){}
  }

  // ---------- ligar e desligar ----------
  function montar(){
    barra = document.createElement('div'); barra.className = 'tv-barra';
    barra.innerHTML = '<span class="tv-pts" aria-hidden="true">'+TELAS.map(() => '<i class="tv-pt"><i style="animation-duration:'+TROCA_S+'s"></i></i>').join('')+'</span>'+
      '<b class="tv-nome"></b><button type="button" id="tvSair">Sair do modo TV</button><span class="tv-dados" role="status"></span><b class="tv-hora"></b>';
    const d = document.createElement('div'); d.id = 'tvDica'; d.className = 'tv-dica'; d.hidden = true; d.textContent = 'Toque na tela ou aperte uma tecla para abrir em tela cheia';
    const l = document.createElement('div'); l.className = 'tv-legenda';
    l.innerHTML = [['crit','Crítico'],['amber','Atenção'],['teal','Normal'],['muted','Sem informação']].map(([c, t]) => '<span><i style="background:var(--'+c+')"></i>'+t+'</span>').join('');
    corpo.append(barra, d); $('mapa-operacional').append(l);
    $('tvSair').onclick = desligar;
    setInterval(segundo, 1000);
    window.addEventListener('click', aoTocar, true); window.addEventListener('keydown', aoTocar, true);
    window.addEventListener('mousemove', aoMover);
    document.addEventListener('fullscreenchange', dica);
    document.addEventListener('visibilitychange', naoApagar);
    ['online','offline','rp-os','rp-eventos'].forEach(n => window.addEventListener(n, () => { if(ligado()) horarios(); }));
    // O.S. novas ou tela de outro tamanho: refaz o encaixe
    ['rp-os','rp-filtro','resize'].forEach(n => window.addEventListener(n, () => { if(ligado()) setTimeout(() => { if(!ligado()) return; caberOS(); if(n === 'resize'){ prepararMapa(); dica(); } }, 200); }));
  }
  function ligar(){
    corpo.classList.add('tv');
    if(!barra) montar();
    html.setAttribute('data-theme', 'dark');            // só nesta tela: a preferência guardada não muda
    RP.abrirParede();
    if(navigator.userActivation && navigator.userActivation.isActive) pedirCheia();   // veio do botão; pelo endereço, espera o toque
    window.dispatchEvent(new Event('rp-tv')); window.dispatchEvent(new Event('rp-filtro'));
    recarregado = Date.now(); mostrar(0); horarios(); dica(); naoApagar(); segundo();
    window.dispatchEvent(new Event('resize'));
  }
  function desligar(){
    corpo.classList.remove('tv', 'tv-mouse'); $('tvDica').hidden = true;
    TELAS.forEach(t => $(t.id).classList.remove('tv-atual'));
    $('mapaOperacional').style.zoom = $('osSync').style.zoom = '';
    let tema = 'dark'; try { tema = localStorage.getItem('demo-tema') === 'light' ? 'light' : 'dark'; } catch(e){}
    html.setAttribute('data-theme', tema);
    if(trava) trava.release();
    if(document.fullscreenElement) document.exitFullscreen().catch(() => {});
    window.dispatchEvent(new Event('rp-tv')); window.dispatchEvent(new Event('rp-filtro'));
    window.dispatchEvent(new Event('resize'));
  }
  RP.modoTv = ligar;                                     // botão "Modo TV" da Visão de parede
  if(ligado()) ligar();                                  // index.html marcou ?tv=1
})();
