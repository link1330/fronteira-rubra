// Interface, controles (toque e mouse), menus e laço principal.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var A = G.App = { mode: null, S: null, me: 0, ui: { sel: {}, pings: [], box: null, pending: null, boxMode: false }, paused: false, cfg: {}, msgIdx: 0, ended: false };
  var cv = $('cv'), mini = $('mini'), boxEl = $('boxsel');
  var W = 0, H = 0, isTouch = matchMedia('(pointer: coarse)').matches;

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  // ================= fundo do menu =================
  var bg = $('bgc'), bgx = bg.getContext('2d'), stars = [];
  for (var i = 0; i < 160; i++) stars.push([Math.random(), Math.random(), Math.random() * 1.4 + 0.3, Math.random() * 6]);
  function drawBg(t) {
    if (!$('menu').classList.contains('on')) return;
    var w = bg.width = innerWidth, h = bg.height = innerHeight;
    var g = bgx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#07040a'); g.addColorStop(1, '#1a0806');
    bgx.fillStyle = g; bgx.fillRect(0, 0, w, h);
    for (var s = 0; s < stars.length; s++) { var st = stars[s]; bgx.fillStyle = 'rgba(255,240,230,' + (0.4 + 0.4 * Math.sin(t / 900 + st[3])) + ')'; bgx.fillRect(st[0] * w, st[1] * h, st[2], st[2]); }
    var R = Math.max(w, h) * 0.7, cx = w * 0.5, cy = h + R * 0.55;
    var pg = bgx.createRadialGradient(cx - R * 0.3, cy - R * 0.5, R * 0.1, cx, cy, R);
    pg.addColorStop(0, '#d9582a'); pg.addColorStop(0.6, '#7a2412'); pg.addColorStop(1, '#2a0a05');
    bgx.fillStyle = pg; bgx.beginPath(); bgx.arc(cx, cy, R, 0, 7); bgx.fill();
    var hg = bgx.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1.12); hg.addColorStop(0, 'rgba(255,120,60,0.35)'); hg.addColorStop(1, 'rgba(255,120,60,0)');
    bgx.fillStyle = hg; bgx.beginPath(); bgx.arc(cx, cy, R * 1.12, 0, 7); bgx.fill();
    requestAnimationFrame(drawBg);
  }
  requestAnimationFrame(drawBg);

  // ================= painéis =================
  function panel(id, on) { $(id).classList.toggle('on', !!on); }
  document.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = function () { b.closest('.panel').classList.remove('on'); }; });
  var facPick = 'aurora', diffPick = 'normal', misPick = 0, facFor = 'skir', mapPick = 'rand', sizePick = 'grande';
  function pickIn(sel, attr, val) { document.querySelectorAll(sel).forEach(function (b) { b.classList.toggle('sel', b.getAttribute(attr) === val); }); }
  document.querySelectorAll('[data-fac]').forEach(function (b) { b.onclick = function () { facPick = b.dataset.fac; pickIn('[data-fac]', 'data-fac', facPick); }; });
  document.querySelectorAll('[data-diff]').forEach(function (b) { b.onclick = function () { diffPick = b.dataset.diff; pickIn('[data-diff]', 'data-diff', diffPick); }; });
  document.querySelectorAll('[data-map]').forEach(function (b) { b.onclick = function () { mapPick = b.dataset.map; pickIn('[data-map]', 'data-map', mapPick); }; });
  document.querySelectorAll('[data-msz]').forEach(function (b) { b.onclick = function () { sizePick = b.dataset.msz; pickIn('[data-msz]', 'data-msz', sizePick); }; });
  function biomePick() { return mapPick === 'rand' ? G.BIOME_KEYS[Math.floor(Math.random() * G.BIOME_KEYS.length)] : mapPick; }

  // só joga quem tem acesso (login com Google + convite); sem contas configuradas o jogo fica livre
  // o sistema de contas carrega depois deste arquivo: até ele decidir, ninguém entra em sala (antes isso deixava entrar sem convite)
  function canPlay() { return !!G.Social && (!G.Social.canPlay || G.Social.canPlay()); }
  A.onAccess = function () { tryJoinFromHash(); };
  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.onclick = function () {
      G.Snd.init(); G.Snd.play('click');
      var go = b.dataset.go;
      if (go === 'help') return panel('pHelp', 1);
      if (!canPlay()) return;
      if (go === 'online') { resetOnline(); return panel('pOnline', 1); }
      facFor = go;
      $('facTitle').textContent = go === 'camp' ? 'Campanha' : 'Contra o computador';
      $('facSub').textContent = go === 'camp' ? 'Escolha sua facção e a missão.' : 'Escolha sua facção e a dificuldade. O computador fica com a outra.';
      $('diffRow').hidden = go === 'camp'; $('mapRow').hidden = go === 'camp';
      var ml = $('misList'); ml.innerHTML = ''; ml.hidden = go !== 'camp';
      if (go === 'camp') {
        var unlocked = parseInt(store('frubra_prog') || '0', 10);
        misPick = Math.min(unlocked, G.MISSIONS.length - 1);
        G.MISSIONS.forEach(function (m, k) {
          var o = document.createElement('button'); o.className = 'opt' + (k === misPick ? ' sel' : ''); o.disabled = k > unlocked;
          var bb = document.createElement('b'); bb.textContent = (k + 1) + '. ' + m.name; var sm = document.createElement('small'); sm.textContent = k > unlocked ? 'Complete a missão anterior para liberar.' : m.brief;
          o.appendChild(bb); o.appendChild(sm);
          o.onclick = function () { misPick = k; ml.querySelectorAll('.opt').forEach(function (x, j) { x.classList.toggle('sel', j === k); }); };
          ml.appendChild(o);
        });
      }
      panel('pFac', 1);
    };
  });
  $('facGo').onclick = function () {
    panel('pFac', 0);
    var other = facPick === 'aurora' ? 'nyx' : 'aurora';
    if (facFor === 'camp') startSolo({ factions: [facPick, other], mission: misPick });
    else startSolo({ factions: [facPick, other], diff: diffPick, biome: biomePick(), size: sizePick });
  };

  // ================= online: sala para até 4 jogadores =================
  // O anfitrião monta a sala (lugares: anfitrião, amigos que entram pelo link, computador ou vazio) e começa quando quiser.
  var LOB = null;      // anfitrião: { slots: [...4], mode: 'ffa'|'2v2', biome }
  A.NG = null;         // anfitrião durante a partida: { seed, factions, biome, teams, names, gids: {gid: jogador}, away: {} }
  function myName() { var So = G.Social; return (So && So.prof && So.prof.name) || ''; }
  function myFac() { return store('frubra_ofac') === 'nyx' ? 'nyx' : 'aurora'; }
  // usado pela lista de amigos: cria a sala (ou usa a que já está aberta) e devolve o código para o convite
  A.hostFor = function (cb, txt) {
    if (G.Net.role === 'host' && G.Net.code && LOB && !A.S) { panel('pOnline', 1); cb(G.Net.code); if (txt) onStatus(txt); return; }
    G.Net.stop(); resetOnline(); panel('pOnline', 1); A.onRoom = cb; $('onCreate').click(); if (txt) setTimeout(function () { onStatus(txt); }, 50);
  };
  A.onlineStatus = function (t) { onStatus(t); };
  A.panel = panel; A.toast = function (t) { toast(t); };
  function onStatus(t) { var s = $('onStatus'); s.hidden = !t; s.textContent = t || ''; }
  function resetOnline() { $('onStep1').hidden = false; $('onStep2').hidden = true; onStatus(''); LOB = null; A.lobView = null; }
  function whenPeer(cb) {
    var n = 0; (function wait() { if (G.Net.available()) return cb(true); if (++n > 100) return cb(false); setTimeout(wait, 100); })();
  }
  $('onBack').onclick = function () { G.Net.stop(); LOB = null; A.lobView = null; panel('pOnline', 0); if (location.hash) history.replaceState(null, '', location.pathname + location.search); };

  var FNAME = { aurora: 'Humanos', nyx: 'Alienígenas' }, LVNAME = { facil: 'fácil', normal: 'normal', dificil: 'difícil', brutal: 'brutal' };
  function lobPublic() { return LOB.slots.map(function (s) { return { k: s.k, name: s.name, f: s.f, lv: s.lv, hasUid: !!s.uid, on: s.k !== 'human' || G.Net.online(s.gid) }; }); }
  function syncLobby() {
    if (!LOB) return;
    var pub = lobPublic();
    LOB.slots.forEach(function (s, i) { if (s.k === 'human') G.Net.sendTo(s.gid, { k: 'lobby', slots: pub, mode: LOB.mode, biome: LOB.biome, size: LOB.size, you: i }); });
    drawLobby({ slots: pub, mode: LOB.mode, biome: LOB.biome, size: LOB.size, you: 0 }, true);
  }
  // desenha os 4 lugares; o anfitrião pode mexer em tudo, o convidado só na própria facção
  function drawLobby(v, isHost) {
    var box = $('lobby'); box.innerHTML = '';
    var two = v.mode === '2v2';
    v.slots.forEach(function (s, i) {
      var row = document.createElement('div'); row.className = 'slot' + (s.k === 'open' ? ' open' : '') + (i === v.you ? ' me' : '');
      var dot = document.createElement('i'); dot.className = 'dot'; dot.style.background = G.PCOLORS[i]; row.appendChild(dot);
      var sn = document.createElement('div'); sn.className = 'sn';
      var nb = document.createElement('b'), sm = document.createElement('small');
      if (s.k === 'open') { nb.textContent = 'Lugar livre'; sm.textContent = isHost ? 'Mande o link ou adicione o computador' : 'Esperando alguém entrar'; }
      else {
        nb.textContent = s.k === 'ai' ? 'Computador' : (s.name || (s.k === 'host' ? 'Anfitrião' : 'Amigo ' + i)) + (i === v.you ? ' (você)' : '');
        sm.textContent = (s.k === 'host' ? 'Anfitrião' : s.k === 'ai' ? 'Nível ' + LVNAME[s.lv || 'normal'] : s.on ? 'Conectado' : 'Desconectado…');
      }
      sn.appendChild(nb); sn.appendChild(sm); row.appendChild(sn);
      if (two) { var tm = document.createElement('span'); tm.className = 'tm t' + (i % 2); tm.textContent = i % 2 ? 'Time B' : 'Time A'; row.appendChild(tm); }
      if (s.k !== 'open') {
        var fb = document.createElement('button'); fb.className = 'fbtn fac ' + s.f; fb.textContent = FNAME[s.f];
        var mineSlot = i === v.you, canF = mineSlot || (isHost && s.k === 'ai');
        fb.disabled = !canF; fb.title = canF ? 'Trocar facção' : '';
        fb.onclick = function () {
          var nf = s.f === 'aurora' ? 'nyx' : 'aurora'; G.Snd.play('click');
          if (mineSlot) store('frubra_ofac', nf);
          if (isHost) { LOB.slots[i].f = nf; syncLobby(); }
          else { G.Net.send({ k: 'fac', f: nf }); s.f = nf; drawLobby(v, false); }
        };
        row.appendChild(fb);
      }
      if (isHost && i > 0) {
        if (s.k === 'open') { var add = document.createElement('button'); add.className = 'fbtn add'; add.innerHTML = G.ICON.cpu + '<span>Computador</span>'; add.onclick = function () { LOB.slots[i] = { k: 'ai', f: i % 2 ? (LOB.slots[0].f === 'aurora' ? 'nyx' : 'aurora') : LOB.slots[0].f, lv: 'dificil', name: 'Computador' }; G.Snd.play('click'); syncLobby(); }; row.appendChild(add); }
        if (s.k === 'ai') { var lvb = document.createElement('button'); lvb.className = 'fbtn lv'; lvb.textContent = LVNAME[s.lv || 'normal']; lvb.title = 'Trocar dificuldade'; lvb.onclick = function () { var o = ['facil', 'normal', 'dificil', 'brutal'], sl = LOB.slots[i]; sl.lv = o[(o.indexOf(sl.lv || 'dificil') + 1) % 4]; syncLobby(); }; row.appendChild(lvb); }
        if (s.k === 'ai' || s.k === 'human') { var rm = document.createElement('button'); rm.className = 'fbtn x'; rm.innerHTML = G.ICON.close; rm.title = 'Tirar da sala'; rm.onclick = function () { var sl = LOB.slots[i]; if (sl.k === 'human') G.Net.kick(sl.gid, 'O anfitrião tirou você da sala.'); LOB.slots[i] = { k: 'open' }; syncLobby(); }; row.appendChild(rm); }
      }
      box.appendChild(row);
    });
    document.querySelectorAll('[data-lm]').forEach(function (bt) { bt.classList.toggle('on', bt.dataset.lm === v.mode); bt.disabled = !isHost; });
    document.querySelectorAll('[data-lb]').forEach(function (bt) { bt.classList.toggle('on', bt.dataset.lb === v.biome); bt.disabled = !isHost; });
    document.querySelectorAll('[data-ls]').forEach(function (bt) { bt.classList.toggle('on', bt.dataset.ls === (v.size || 'grande')); bt.disabled = !isHost; });
    $('lobStart').hidden = !isHost; $('onShare').hidden = !isHost; $('lobWait').hidden = isHost;
    var n = v.slots.filter(function (s) { return s.k !== 'open'; }).length;
    $('lobStart').textContent = n >= 2 ? 'Começar partida (' + n + ' jogadores)' : 'Começar partida';
    $('lobStart').classList.toggle('off', n < 2 || (two && n < 4));
  }
  document.querySelectorAll('[data-lm]').forEach(function (bt) { bt.onclick = function () { if (!LOB) return; LOB.mode = bt.dataset.lm; G.Snd.play('click'); syncLobby(); }; });
  document.querySelectorAll('[data-lb]').forEach(function (bt) { bt.onclick = function () { if (!LOB) return; LOB.biome = bt.dataset.lb; G.Snd.play('click'); syncLobby(); }; });
  document.querySelectorAll('[data-ls]').forEach(function (bt) { bt.onclick = function () { if (!LOB) return; LOB.size = bt.dataset.ls; G.Snd.play('click'); syncLobby(); }; });

  function showRoom() {
    var link = G.Net.link(G.Net.code);
    $('onLink').value = link; $('onStep1').hidden = true; $('onStep2').hidden = false;
    $('onWa').href = 'https://wa.me/?text=' + encodeURIComponent('Bora jogar Fronteira Raso da Catarina? Entra na minha sala: ' + link);
    onStatus('Mande o link para até 3 amigos. Quem abrir entra direto na sala. Deixe esta tela aberta.');
    syncLobby();
  }
  $('onCreate').onclick = function () {
    onStatus('Criando sala…');
    whenPeer(function (ok) {
      if (!ok) return onStatus('Não consegui carregar o módulo online. Verifique a internet e tente de novo.');
      LOB = { slots: [{ k: 'host', name: myName(), f: myFac() }, { k: 'open' }, { k: 'open' }, { k: 'open' }], mode: 'ffa', biome: 'rand', size: 'grande' };
      G.Net.host({
        status: function (s) {
          if (s !== 'waiting' || A.S || !LOB) return;
          showRoom();
          if (A.onRoom) { var f = A.onRoom; A.onRoom = null; f(G.Net.code); }
        },
        open: hostOpen, msg: hostMsg, drop: hostDrop, close: lost
      });
    });
  };
  function initFor(idx) { var g = A.NG; return { k: 'init', seed: g.seed, factions: g.factions, biome: g.biome, size: g.size, teams: g.teams, names: g.names, uids: g.uids, me: idx }; }
  function hostOpen(gid, again, hello) {
    var name = String((hello && hello.name) || '').slice(0, 24);
    if (A.S && A.mode === 'host' && A.NG) { // partida em andamento: só quem já estava nela pode voltar
      var idx = A.NG.gids[gid];
      if (idx === undefined) { G.Net.kick(gid, 'A partida desta sala já começou.'); return; }
      G.Net.sendTo(gid, initFor(idx)); if (!A.S.netMsgIdx) A.S.netMsgIdx = {}; A.S.netMsgIdx[idx] = A.S.msgs.length; G.Net.sendTo(gid, G.packState(A.S, idx, true));
      var P = A.S.players[idx]; if (P.tookOver) { P.ai = null; P.tookOver = false; }
      delete A.NG.away[gid]; toast((A.NG.names[idx] || 'Seu amigo') + ' voltou!'); refreshWait(); return;
    }
    if (!LOB) { G.Net.kick(gid, 'Essa sala foi fechada.'); return; }
    var si = -1; LOB.slots.forEach(function (s, i) { if (s.gid === gid) si = i; });
    if (si < 0) LOB.slots.forEach(function (s, i) { if (si < 0 && s.k === 'open') si = i; });
    if (si < 0) { G.Net.kick(gid, 'Essa sala já está cheia (4 jogadores).'); return; }
    var prev = LOB.slots[si];
    LOB.slots[si] = { k: 'human', gid: gid, name: name || 'Amigo ' + si, f: prev.gid === gid ? prev.f : (hello && hello.f === 'nyx' ? 'nyx' : (LOB.slots[0].f === 'aurora' ? 'nyx' : 'aurora')) };
    if (!again) { toast((name || 'Um amigo') + ' entrou na sala.'); G.Snd.play('alert'); }
    syncLobby();
  }
  function hostMsg(gid, d) {
    if (A.S && A.mode === 'host' && A.NG) {
      var idx = A.NG.gids[gid]; if (idx === undefined || !d) return;
      if (d.k === 'c' && d.c && typeof d.c === 'object') {
        var c = d.c, ok = { c: String(c.c) };
        if (Array.isArray(c.ids)) ok.ids = c.ids.slice(0, 60).map(Number);
        ['x', 'y', 'tid', 'id', 'x0', 'y0', 'x1', 'y1'].forEach(function (k) { if (typeof c[k] === 'number' && isFinite(c[k])) ok[k] = c[k]; });
        if (typeof c.t === 'string') ok.t = c.t;
        if (G.RES[c.k]) ok.k = c.k;
        G.issue(A.S, idx, ok);
      }
      return;
    }
    if (LOB && d && d.k === 'name') { LOB.slots.forEach(function (s) { if (s.gid === gid) { s.name = String(d.name || '').slice(0, 24) || s.name; if (typeof d.uid === 'string' && /^[A-Za-z0-9]{10,64}$/.test(d.uid)) s.uid = d.uid; } }); syncLobby(); return; }
    if (LOB && d && d.k === 'fac') { LOB.slots.forEach(function (s) { if (s.gid === gid) s.f = d.f === 'nyx' ? 'nyx' : 'aurora'; }); syncLobby(); }
  }
  function hostDrop(gid) {
    if (A.S && A.mode === 'host' && A.NG) { if (A.NG.gids[gid] === undefined || A.ended) return; A.NG.away[gid] = 1; refreshWait(); return; }
    if (LOB) { LOB.slots.forEach(function (s, i) { if (s.gid === gid) LOB.slots[i] = { k: 'open' }; }); syncLobby(); }
  }
  // anfitrião: pausa enquanto alguém está fora; se não voltar, o computador assume o lugar
  function refreshWait() {
    var away = Object.keys(A.NG.away);
    if (!away.length) { netWait(''); last = performance.now(); return; }
    var names = away.map(function (g) { return A.NG.names[A.NG.gids[g]] || 'Seu amigo'; }).join(', ');
    netWait(names + (away.length > 1 ? ' desconectaram' : ' desconectou') + '. A partida está pausada esperando voltar…', 120, function () {
      away.forEach(function (g) { var P = A.S && A.S.players[A.NG.gids[g]]; if (P && !P.ai) { P.ai = { level: 'dificil' }; P.tookOver = true; } });
      A.NG.away = {}; toast(names + ' não voltou: o computador assumiu o lugar.'); last = performance.now();
    });
  }
  $('lobStart').onclick = function () {
    if (!LOB) return;
    var filled = []; LOB.slots.forEach(function (s, i) { if (s.k !== 'open') filled.push(s); });
    if (filled.length < 2) return onStatus('Precisa de pelo menos 2 jogadores. Mande o link para um amigo ou adicione o computador.');
    if (LOB.mode === '2v2' && filled.length !== 4) return onStatus('O modo 2 contra 2 precisa dos 4 lugares ocupados. Complete com o computador.');
    var off = filled.filter(function (s) { return s.k === 'human' && !G.Net.online(s.gid); })[0];
    if (off) return onStatus(off.name + ' está desconectado. Espere ele voltar ou tire da sala.');
    if (LOB.mode === 'ffa') { // sem times, mas com facções iguais dos dois lados tudo bem
    }
    var seed = (Math.random() * 1e9) | 0, bio = LOB.biome === 'rand' ? G.BIOME_KEYS[seed % G.BIOME_KEYS.length] : LOB.biome;
    var facs = filled.map(function (s) { return s.f; }), names = filled.map(function (s, i) { return s.k === 'ai' ? 'Computador' : (s.name || 'Jogador ' + (i + 1)); });
    var teams = LOB.mode === '2v2' ? [0, 1, 0, 1] : filled.map(function (s, i) { return i; });
    var ai = filled.map(function (s) { return s.k === 'ai' ? { level: s.lv || 'normal' } : null; });
    var uids = filled.map(function (s) { return s.k === 'host' ? (G.Social && G.Social.uid ? G.Social.uid() : '') : s.k === 'human' ? (s.uid || '') : ''; });
    A.NG = { seed: seed, factions: facs, biome: bio, size: LOB.size || 'grande', teams: teams, names: names, uids: uids, gids: {}, away: {} };
    if (G.Social && G.Social.befriend) G.Social.befriend(uids);
    filled.forEach(function (s, idx) { if (s.k === 'human') A.NG.gids[s.gid] = idx; });
    for (var g in A.NG.gids) G.Net.sendTo(g, initFor(A.NG.gids[g]));
    panel('pOnline', 0);
    startGame({ mode: 'host', seed: seed, factions: facs, teams: teams, names: names, ai: ai, me: 0, biome: bio, size: A.NG.size });
  };
  $('onCopy').onclick = function () {
    var v = $('onLink').value;
    try { navigator.clipboard.writeText(v).then(function () { $('onCopy').textContent = 'Copiado!'; }, function () { $('onLink').select(); }); } catch (e) { $('onLink').select(); }
  };
  function lost(reason) {
    if ((A.mode === 'host' || A.mode === 'guest') && A.S) {
      if (!A.ended) { A.ended = true; showEnd(null, reason || 'A conexão caiu.'); }
    } else { onStatus(reason); $('onStep2').hidden = true; }
    G.Net.stop(); LOB = null;
  }
  // aviso por cima do jogo enquanto a conexão volta
  var nwTimer = null;
  function netWait(t, secs, onTimeout) {
    var el = $('netWait'); clearInterval(nwTimer); A.netWait = !!t;
    if (!t) { el.hidden = true; return; }
    el.hidden = false; $('netWaitT').textContent = t;
    if (secs) {
      var end = Date.now() + secs * 1000;
      nwTimer = setInterval(function () {
        var left = Math.ceil((end - Date.now()) / 1000);
        if (!A.netWait) return clearInterval(nwTimer);
        if (left <= 0) { clearInterval(nwTimer); netWait(''); if (onTimeout) onTimeout(); else lost('Seu amigo não voltou a tempo.'); return; }
        $('netWaitT').textContent = t + ' (' + Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2) + ')';
      }, 1000);
    }
  }
  $('netWaitQuit').onclick = function () { netWait(''); quitToMenu(); };
  addEventListener('beforeunload', function (e) { if ((A.mode === 'host' || A.mode === 'guest') && A.S && !A.ended) { e.preventDefault(); e.returnValue = ''; } });

  function tryJoinFromHash() {
    if (!canPlay()) return; // volta aqui quando o acesso for liberado (A.onAccess)
    var m = /^#sala-([a-z0-9]{4,12})$/.exec(location.hash);
    if (!m) { // recarregou a página no meio de uma partida online como convidado: volta para a mesma sala
      var r = null; try { r = sessionStorage.getItem('fr-room'); } catch (e) { }
      if (!r || A.S) return; m = [0, r];
    }
    if (G.Net.role === 'guest' && G.Net.code === m[1]) return;
    G.Net.stop(); LOB = null;
    panel('pOnline', 1); $('onStep1').hidden = true; $('onStep2').hidden = true;
    onStatus('Entrando na sala do seu amigo…');
    whenPeer(function (ok) {
      if (!ok) return onStatus('Não consegui carregar o módulo online. Verifique a internet e recarregue a página.');
      G.Net.join(m[1], {
        status: function (s) { if (!A.S) onStatus(s === 'seeking' ? 'Procurando a sala do anfitrião… (se ele saiu da tela do jogo, peça para voltar)' : 'Conectando…'); },
        open: function () { if (!A.S) onStatus('Conectado! Entrando na sala…'); },
        msg: function (d) {
          if (!d) return;
          if (d.k === 'full') return lost(d.why || 'Essa sala já está cheia.');
          if (d.k === 'lobby') {
            if (A.S && A.mode === 'guest') { if (!A.ended) return; leaveGame(); } // partida acabou e o anfitrião voltou para a sala
            var nm = myName(); var su = G.Social && G.Social.uid ? G.Social.uid() : ''; if (nm && d.slots[d.you] && (d.slots[d.you].name !== nm || (su && !d.slots[d.you].hasUid))) G.Net.send({ k: 'name', name: nm, uid: su });
            A.lobView = d; panel('pOnline', 1); $('onStep1').hidden = true; $('onStep2').hidden = false;
            onStatus(''); drawLobby(d, false); return;
          }
          if (d.k === 'init') {
            if (A.mode === 'guest' && A.S && A.cfg.init.seed === d.seed) { netWait(''); toast('Conexão restabelecida!'); return; }
            if (A.S) leaveGame();
            panel('pOnline', 0); history.replaceState(null, '', location.pathname + location.search); startGame({ mode: 'guest', init: d, me: d.me });
            if (G.Social && G.Social.befriend && Array.isArray(d.uids)) G.Social.befriend(d.uids);
            return;
          }
          if (d.k === 's' && A.mode === 'guest' && A.S) { A.lastSnap = performance.now(); G.applyState(A.S, d, A.me); }
        },
        drop: function () { if (A.mode === 'guest' && A.S && !A.ended) netWait('A conexão caiu. Reconectando…'); else if (!A.S) onStatus('A conexão caiu. Reconectando…'); },
        close: lost
      }, myName());
    });
  }

  // ================= iniciar partidas =================
  function startSolo(o) {
    var seed = (Math.random() * 1e9) | 0, mission = o.mission !== undefined ? G.MISSIONS[o.mission] : null;
    var cfg = { mode: 'solo', seed: seed, factions: o.factions, me: 0, diff: o.diff, missionIdx: o.mission, biome: mission ? mission.biome : o.biome, size: mission ? 'normal' : (o.size || 'grande') };
    if (mission) {
      cfg.ai = mission.ai; cfg.armies = [mission.startArmy, mission.enemyArmy]; cfg.structures = [mission.startMods, mission.enemyMods]; cfg.credits = [mission.credits, mission.goal === 'survive' ? 400 : G.START_CREDITS];
      cfg.mission = { goal: mission.goal, time: mission.time, name: mission.name };
    } else cfg.ai = o.diff;
    startGame(cfg);
  }

  function startGame(cfg) {
    if (window.THREE) return startGameNow(cfg);
    toast('Carregando gráficos 3D…');
    G.whenThree(function (ok) { if (ok) startGameNow(cfg); else alertBox('Não consegui carregar os gráficos 3D. Verifique a internet e recarregue a página.'); });
  }
  function alertBox(t) { panel('pOnline', 1); $('onStep1').hidden = true; $('onStep2').hidden = true; onStatus(t); }
  function startGameNow(cfg) {
    A.cfg = cfg; A.mode = cfg.mode; A.me = cfg.me; A.ended = false; A.recorded = false; A.paused = false; A.msgIdx = 0; A.lastSnap = 0; A.awayShown = false; netWait('');
    if (cfg.mode !== 'host') A.NG = null;
    A.ui = { sel: {}, pings: [], box: null, pending: null, boxMode: false, groups: {}, tab: 'u', ghost: null, wallStart: null, ghostTiles: null };
    if (cfg.mode === 'guest') {
      A.S = G.newMirror(cfg.init);
    } else {
      var aiArr = cfg.mode === 'solo' ? [null, { level: cfg.ai }] : cfg.ai;
      A.S = G.newGame({ seed: cfg.seed, biome: cfg.biome, size: cfg.size, factions: cfg.factions, teams: cfg.teams, names: cfg.names, ai: aiArr, armies: cfg.armies, structures: cfg.structures, credits: cfg.credits });
      if (cfg.mission) A.S.mission = { goal: cfg.mission.goal, time: cfg.mission.time, start: A.S.time };
    }
    G.initMini(A.S);
    $('menu').classList.remove('on'); $('game').classList.add('on');
    if (!G.R.init(A.S, cv)) { quitToMenu(); alertBox('Seu navegador não conseguiu iniciar os gráficos 3D (WebGL).'); return; }
    resize();
    var b = A.S.map.bases[A.me];
    G.view.d = W < H ? 19 : 15;
    centerOn((b.x + 0.5) * G.TILE, (b.y + 0.5) * G.TILE);
    A.ui.tab = 'u'; buildBar(); cmdSig = ''; lastHud = 0; A.resetCoach(); A.clkN = null;
    G.Snd.init(); G.Snd.ambient(true);
    var fac = G.FACTIONS[(cfg.factions || cfg.init.factions)[A.me]];
    if (cfg.mission) toast(cfg.mission.name + ': ' + G.MISSIONS[cfg.missionIdx].brief);
    else if (A.S.players.length > 2) toast('Você comanda o ' + fac.name + '. ' + (A.S.team.some(function (t, i) { return i !== A.me && t === A.S.team[A.me]; }) ? 'Junto com seu aliado, destrua os QGs inimigos!' : 'Todos contra todos: seja o último QG de pé!'));
    else toast('Você comanda o ' + fac.name + '. Destrua o QG inimigo!');
    A.outShown = false;
    last = performance.now(); acc = 0;
  }

  function leaveGame() {
    netWait(''); A.NG = null; A.mode = null; A.S = null; G.Snd.ambient(false); if (window.speechSynthesis) speechSynthesis.cancel();
    ['pPause', 'end'].forEach(function (p) { panel(p, 0); });
    $('game').classList.remove('on'); $('menu').classList.add('on');
    requestAnimationFrame(drawBg);
  }
  function quitToMenu() {
    if (A.S && !A.ended && A.S.time > 60) recordGame(null);
    if (A.mode === 'host' || A.mode === 'guest') { G.Net.stop(); LOB = null; }
    leaveGame();
  }

  // ================= comandos =================
  A.cmd = function (c) {
    if (!A.S || A.S.winner >= 0) return;
    if (A.mode === 'guest') G.Net.send({ k: 'c', c: c }); else G.issue(A.S, A.me, c);
    if (c.c === 'build' || c.c === 'place' || c.c === 'upgrade') G.Snd.play('build'); else G.Snd.play('click');
    var fac = A.S.players[A.me].f;
    if (c.c === 'move' || c.c === 'patrol') G.Voice.ack(fac, 'move');
    else if (c.c === 'amove' || c.c === 'attack') G.Voice.ack(fac, 'attack');
    else if (c.c === 'deploy') G.Voice.ack(fac, 'deploy');
  };
  function selIds(filter) {
    var out = [];
    for (var id in A.ui.sel) { var e = A.S.byId[id]; if (e && e.hp > 0 && e.o === A.me && !G.TYPES[e.t].building && (!filter || filter(e))) out.push(e.id); }
    return out;
  }
  function order(kind, x, y) {
    var ids = selIds(); if (!ids.length) return false;
    A.cmd({ c: kind, ids: ids, x: x, y: y });
    A.ui.pings.push({ x: x, y: y, c: kind, age: 0 });
    return true;
  }

  // ================= câmera e entrada =================
  function resize() {
    W = innerWidth; H = innerHeight;
    if (G.R.ready) G.R.resize(W, H);
  }
  addEventListener('resize', resize);
  function worldSize() { return A.S ? A.S.map.N * G.TILE : 2048; }
  function clampCam() { G.view.clamp(); }
  function centerOn(x, y) { G.view.center(x, y); }
  function toWorld(sx, sy) { return G.screenToWorld(sx, sy); }
  function onScreen(x, y, m) { var p = G.worldToScreen(x, y, 0.3); m = m || 0; return p.x > -m && p.y > -m && p.x < W + m && p.y < H + m; }

  function pick(sx, sy, touch) {
    var S = A.S, best = null, bd = 1e9, tol = touch ? 18 : 6;
    for (var i = 0; i < S.ents.length; i++) {
      var e = S.ents[i]; if (e.hp <= 0) continue;
      if (e.o !== A.me && !G.seenBy(S, A.me, e)) continue;
      var T = G.TYPES[e.t], hh = T.air ? 1.9 : (T.building ? 0.5 : 0.35);
      var p = G.worldToScreen(e.x, e.y, hh), q = G.worldToScreen(e.x + T.size * 0.75, e.y, hh), rad = Math.abs(q.x - p.x);
      var d = Math.hypot(p.x - sx, p.y - sy);
      if (d < rad + tol && d < bd) { bd = d; best = e; }
    }
    return best;
  }

  var ptrs = new Map(), pinch = null, gesture = null, lastTap = { t: 0, type: null };
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  cv.addEventListener('pointerdown', function (e) {
    G.Snd.init();
    cv.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), b: e.button, touch: e.pointerType !== 'mouse' });
    if (ptrs.size === 2) {
      var p = Array.from(ptrs.values());
      pinch = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), mx: (p[0].x + p[1].x) / 2, my: (p[0].y + p[1].y) / 2 };
      gesture = 'pinch'; A.ui.box = null;
    } else if (ptrs.size === 1) gesture = null;
  });
  cv.addEventListener('pointermove', function (e) {
    if (A.S && A.ui.pending && A.ui.pending.indexOf('place:') === 0 && e.pointerType === 'mouse') {
      var gw = toWorld(e.clientX, e.clientY), gt = A.ui.pending.slice(6);
      if (G.TYPES[gt].wall) wallPreview(gt, gw.x, gw.y);
      else A.ui.ghost = { t: gt, x: gw.x, y: gw.y, ok: !G.canPlace(A.S, A.me, gt, gw.x, gw.y) };
    }
    var p = ptrs.get(e.pointerId); if (!p) return;
    var px = p.x, py = p.y; p.x = e.clientX; p.y = e.clientY;
    if (gesture === 'pinch' && ptrs.size >= 2) {
      var a = Array.from(ptrs.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
      G.view.pan(pinch.mx, pinch.my, mx, my);
      if (pinch.d > 0) G.view.zoomAt(mx, my, d / pinch.d);
      pinch.mx = mx; pinch.my = my; pinch.d = d;
      return;
    }
    if (ptrs.size !== 1) return;
    if (!gesture && Math.hypot(p.x - p.sx, p.y - p.sy) > 9) {
      if (p.touch) gesture = A.ui.boxMode ? 'box' : 'pan';
      else gesture = p.b === 0 ? 'box' : 'pan';
    }
    if (gesture === 'pan') G.view.pan(px, py, p.x, p.y);
    else if (gesture === 'box') A.ui.box = { x0: p.sx, y0: p.sy, x1: p.x, y1: p.y };
  });
  function endPtr(e) {
    var p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId);
    if (gesture === 'pinch') { if (ptrs.size === 0) gesture = null; return; }
    if (gesture === 'box' && A.ui.box) { boxSelect(A.ui.box, e.shiftKey); A.ui.box = null; gesture = null; return; }
    if (!gesture && e.type === 'pointerup') tap(p.x, p.y, p.touch, p.b, e.shiftKey);
    gesture = null;
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('wheel', function (e) { e.preventDefault(); G.view.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });

  function boxSelect(b, add) {
    var x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (!add) A.ui.sel = {};
    var n = 0;
    A.S.ents.forEach(function (e) {
      if (e.o !== A.me || e.hp <= 0 || G.TYPES[e.t].building) return;
      var p = G.worldToScreen(e.x, e.y, G.TYPES[e.t].air ? 1.9 : 0.35);
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) { A.ui.sel[e.id] = 1; n++; }
    });
    if (n) G.Snd.play('click');
    if (isTouch) { A.ui.boxMode = false; cmdSig = ''; }
  }

  // prévia da linha de muralha: verde onde dá para construir, vermelho onde não dá
  function wallPreview(t, x, y) {
    var ui = A.ui, s = ui.wallStart || { x: x, y: y }, tl = G.wallLine(s.x, s.y, x, y), cr = A.S.players[A.me].credits, c = G.TYPES[t].cost;
    ui.ghost = null;
    ui.ghostTiles = tl.map(function (q) { var ok = !G.canPlace(A.S, A.me, t, (q[0] + 0.5) * G.TILE, (q[1] + 0.5) * G.TILE) && cr >= c; if (ok) cr -= c; return [q[0], q[1], ok]; });
  }
  function tap(sx, sy, touch, button, shift) {
    if (!A.S) return;
    var w = toWorld(sx, sy), e = pick(sx, sy, touch), ui = A.ui, hasSel = selIds().length > 0, now = performance.now();
    if (ui.pending === 'strike') { A.cmd({ c: 'strike', x: w.x, y: w.y }); ui.pending = null; cmdSig = ''; return; }
    if (ui.pending === 'missile') { A.cmd({ c: 'missile', x: w.x, y: w.y }); ui.pending = null; cmdSig = ''; G.Snd.play('click'); return; }
    if (ui.pending && ui.pending.indexOf('place:') === 0) {
      if (!touch && button === 2) { ui.pending = null; ui.ghost = null; ui.wallStart = null; ui.ghostTiles = null; cmdSig = ''; return; }
      var pt = ui.pending.slice(6);
      if (G.TYPES[pt].wall) {
        if (!ui.wallStart) { ui.wallStart = { x: w.x, y: w.y }; wallPreview(pt, w.x, w.y); toast('Agora toque onde a muralha termina (ou no mesmo lugar para um bloco só).'); return; }
        var tl = G.wallLine(ui.wallStart.x, ui.wallStart.y, w.x, w.y), okN = 0, firstWhy = '';
        tl.forEach(function (q) { var r = G.canPlace(A.S, A.me, pt, (q[0] + 0.5) * G.TILE, (q[1] + 0.5) * G.TILE); if (!r) okN++; else firstWhy = firstWhy || r; });
        if (!okN) { toast(firstWhy); G.Voice.say(firstWhy, A.S.players[A.me].f); ui.wallStart = null; ui.ghostTiles = null; return; }
        var cost = okN * G.TYPES[pt].cost, P0 = A.S.players[A.me];
        if (P0.credits < G.TYPES[pt].cost) { toast('Energia insuficiente.'); G.Voice.say('Energia insuficiente', P0.f); return; }
        A.cmd({ c: 'wall', t: pt, x0: ui.wallStart.x, y0: ui.wallStart.y, x1: w.x, y1: w.y });
        if (P0.credits < cost) toast('A energia só deu para parte da muralha.');
        ui.wallStart = null; ui.ghostTiles = null; cmdSig = ''; // continua no modo muralha para a próxima linha
        return;
      }
      var why = G.canPlace(A.S, A.me, pt, w.x, w.y);
      if (why) { toast(why); G.Voice.say(why, A.S.players[A.me].f); return; }
      A.cmd({ c: 'place', t: pt, x: w.x, y: w.y });
      if (!shift) { ui.pending = null; ui.ghost = null; cmdSig = ''; }
      return;
    }
    var right = !touch && button === 2;
    if (ui.pending === 'amove' || ui.pending === 'patrol') {
      if (e && e.o !== A.me && hasSel) A.cmd({ c: 'attack', ids: selIds(), tid: e.id });
      else order(ui.pending, w.x, w.y);
      if (!shift) { ui.pending = null; cmdSig = ''; }
      return;
    }
    if (right || (touch && hasSel && (!e || e.o !== A.me))) {
      if (e && e.o !== A.me) { var ids = selIds(); if (ids.length) { A.cmd({ c: 'attack', ids: ids, tid: e.id }); ui.pings.push({ x: e.x, y: e.y, c: 'amove', age: 0 }); } }
      else order('move', w.x, w.y);
      return;
    }
    // seleção
    if (e) {
      var dbl = now - lastTap.t < 350 && lastTap.type === e.t;
      if (!shift) ui.sel = {};
      if (dbl && e.o === A.me) {
        A.S.ents.forEach(function (x) { if (x.o === A.me && x.t === e.t && x.hp > 0 && onScreen(x.x, x.y)) ui.sel[x.id] = 1; });
      } else if (shift && ui.sel[e.id]) delete ui.sel[e.id];
      else ui.sel[e.id] = 1;
      lastTap = { t: now, type: e.t };
      G.Snd.play('click');
    } else if (!touch) ui.sel = {};
  }

  // teclado
  var keys = {};
  addEventListener('keydown', function (e) {
    if (!A.S || !$('game').classList.contains('on')) return;
    keys[e.key] = 1;
    var k = e.key.toLowerCase();
    if (k === 'a') { A.ui.pending = 'amove'; cmdSig = ''; }
    else if (k === 'p') { A.ui.pending = 'patrol'; cmdSig = ''; }
    else if (k === 'h' || k === 's') A.cmd({ c: 'stop', ids: selIds() });
    else if (k === 'd') A.cmd({ c: 'deploy', ids: selIds() });
    else if (k === 'b') { A.ui.pending = 'strike'; cmdSig = ''; }
    else if (k === 'escape') { if (A.ui.pending) { A.ui.pending = null; A.ui.ghost = null; A.ui.wallStart = null; A.ui.ghostTiles = null; } else A.ui.sel = {}; cmdSig = ''; }
    else if (k === ' ') { var hq = A.S.byId[A.S.players[A.me].hq]; var b = A.S.map.bases[A.me]; centerOn(hq ? hq.x : (b.x + .5) * G.TILE, hq ? hq.y : (b.y + .5) * G.TILE); e.preventDefault(); }
    else if (/^[1-9]$/.test(k)) {
      if (e.ctrlKey || e.metaKey) { A.ui.groups[k] = selIds(); e.preventDefault(); toast('Grupo ' + k + ' definido.'); }
      else if (A.ui.groups[k]) { A.ui.sel = {}; A.ui.groups[k].forEach(function (id) { if (A.S.byId[id]) A.ui.sel[id] = 1; }); }
    }
  });
  addEventListener('keyup', function (e) { delete keys[e.key]; });

  // minimapa: toque/clique move a câmera
  function miniMove(e) {
    var r = mini.getBoundingClientRect(), ws = worldSize();
    centerOn((e.clientX - r.left) / r.width * ws, (e.clientY - r.top) / r.height * ws);
  }
  mini.addEventListener('pointerdown', function (e) {
    mini.setPointerCapture(e.pointerId);
    if (e.button === 2 || (A.ui.pending && A.ui.pending !== 'strike' && A.ui.pending !== 'missile')) {
      var r = mini.getBoundingClientRect(), ws = worldSize();
      order(A.ui.pending || 'move', (e.clientX - r.left) / r.width * ws, (e.clientY - r.top) / r.height * ws);
      A.ui.pending = null; cmdSig = ''; return;
    }
    miniMove(e);
  });
  mini.addEventListener('pointermove', function (e) { if (e.buttons) miniMove(e); });
  mini.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ================= HUD =================
  function icon(c, t, f) {
    G.R.icon(c, t, f);
  }
  // módulos prontos que ainda podem ser melhorados (ou estão melhorando)
  function upgradables() {
    var S = A.S; if (!S) return [];
    return S.ents.filter(function (e) { var T = G.TYPES[e.t]; return e.o === A.me && e.hp > 0 && T.up && T.role !== 'hq' && e.bp >= 1 && (e.lv || 1) < 2; });
  }
  var upSig = '';
  function buildBar() {
    upSig = upgradables().map(function (e) { return e.id; }).join(',');
    var bar = $('buildBar'); bar.innerHTML = '';
    var f = A.S.players[A.me].f;
    document.querySelectorAll('.tabs [data-tab]').forEach(function (tb) { tb.classList.toggle('on', tb.dataset.tab === A.ui.tab); });
    if (A.ui.tab === 'b') {
      G.FACTIONS[f].modules.forEach(function (t) {
        var T = G.TYPES[t], b = document.createElement('button');
        b.className = 'ub mod'; b.dataset.m = t; b.title = T.name + ' — ' + T.desc;
        var c = document.createElement('canvas'); icon(c, t, f); b.appendChild(c);
        var n = document.createElement('span'); n.className = 'n'; n.textContent = T.name; b.appendChild(n);
        var co = document.createElement('span'); co.className = 'c'; co.innerHTML = G.ICON.bolt + T.cost; b.appendChild(co);
        b.onclick = function () {
          var P = A.S.players[A.me];
          if (P.credits < T.cost) { toast('Energia insuficiente.'); G.Voice.say('Energia insuficiente', f); return; }
          A.ui.pending = A.ui.pending === 'place:' + t ? null : 'place:' + t; A.ui.ghost = null; A.ui.wallStart = null; A.ui.ghostTiles = null; cmdSig = '';
          if (A.ui.pending) toast(T.wall ? 'Muralha: toque onde ela começa e depois onde termina. Cada bloco custa ' + T.cost + '. Toque de novo no botão para sair.' : 'Toque no chão perto da base para construir: ' + T.name + '.');
        };
        bar.appendChild(b);
      });
      // pesquisas: armas e blindagem das tropas
      G.RES_KEYS.forEach(function (rk) {
        var RK = G.RES[rk], b = document.createElement('button');
        b.className = 'ub mod resb'; b.dataset.r = rk;
        b.title = G.resName(f, rk) + ': ' + (rk === 'wpn' ? '+20% de dano por nível para soldados, robôs e veículos' : rk === 'arm' ? '-15% de dano recebido por nível para soldados, robôs e veículos' : '+25% de dano e +25% de vida por nível para ' + G.TYPES[G.typeOf(f, 'arty')].name);
        var ic = document.createElement('span'); ic.className = 'ri'; ic.innerHTML = G.ICON[RK.icon]; b.appendChild(ic);
        var n = document.createElement('span'); n.className = 'n'; b.appendChild(n);
        var co = document.createElement('span'); co.className = 'c'; b.appendChild(co);
        var pg = document.createElement('span'); pg.className = 'pg'; b.appendChild(pg);
        b.onclick = function () {
          var S = A.S, P = S.players[A.me], cur = (P.lvl && P.lvl[rk]) || 0, why = G.resBlock(S, A.me, rk);
          if (why) { toast(why); G.Voice.say(why, f); return; }
          if (P.credits < RK.cost[cur]) { toast('Energia insuficiente.'); G.Voice.say('Energia insuficiente', f); return; }
          A.cmd({ c: 'research', k: rk }); toast('Pesquisando ' + G.resName(f, rk) + ' nível ' + (cur + 1) + '…');
        };
        bar.appendChild(b);
      });
      upgradables().forEach(function (ub) {
        var T = G.TYPES[ub.t], b = document.createElement('button'), alien = G.FACTIONS[f].kind === 'alien';
        b.className = 'ub mod upb'; b.dataset.u = ub.id; b.title = (alien ? 'Evoluir ' : 'Melhorar ') + T.name + ': mais unidades no limite, produção mais rápida e unidades novas';
        var c = document.createElement('canvas'); icon(c, ub.t, f); b.appendChild(c);
        var n = document.createElement('span'); n.className = 'n'; n.textContent = (alien ? 'Evoluir ' : 'Melhorar ') + T.name.split(' ')[0]; b.appendChild(n);
        var co = document.createElement('span'); co.className = 'c'; co.innerHTML = G.ICON.up + T.up.cost; b.appendChild(co);
        var pg = document.createElement('span'); pg.className = 'pg'; b.appendChild(pg);
        b.onclick = function () {
          var P = A.S.players[A.me], e = A.S.byId[ub.id]; if (!e || e.upg) return;
          if (P.credits < T.up.cost) { toast('Energia insuficiente.'); G.Voice.say('Energia insuficiente', f); return; }
          A.cmd({ c: 'upgrade', id: ub.id }); toast((alien ? 'Evoluindo ' : 'Melhorando ') + T.name + '…');
        };
        bar.appendChild(b);
      });
      return;
    }
    G.FACTIONS[f].units.forEach(function (t) {
      var T = G.TYPES[t], b = document.createElement('button');
      b.className = 'ub'; b.dataset.t = t; b.title = T.name + ' — ' + T.desc;
      var c = document.createElement('canvas'); icon(c, t, f); b.appendChild(c);
      var n = document.createElement('span'); n.className = 'n'; n.textContent = T.name; b.appendChild(n);
      var co = document.createElement('span'); co.className = 'c'; co.innerHTML = G.ICON.bolt + T.cost; b.appendChild(co);
      var nd = document.createElement('span'); nd.className = 'need'; nd.hidden = true; b.appendChild(nd);
      var q = document.createElement('span'); q.className = 'q'; q.hidden = true; b.appendChild(q);
      var pg = document.createElement('span'); pg.className = 'pg'; b.appendChild(pg);
      var lk = document.createElement('span'); lk.className = 'lk'; lk.innerHTML = G.ICON.lock; lk.hidden = true; b.appendChild(lk);
      var press = 0, held = false;
      b.addEventListener('pointerdown', function () { held = false; press = setTimeout(function () { held = true; A.cmd({ c: 'cancel', t: t }); }, 550); });
      b.addEventListener('pointerup', function () { clearTimeout(press); });
      b.addEventListener('pointerleave', function () { clearTimeout(press); });
      b.onclick = function () {
        if (held) return;
        if (!G.producers(A.S, A.me, t).length) {
          var need = G.PRODUCER[T.role], mod = need && need[1] > 1 && A.S.ents.find(function (e) { return e.o === A.me && e.hp > 0 && e.bp >= 1 && G.TYPES[e.t].role === need[0]; });
          if (mod) {
            A.ui.sel = {}; A.ui.sel[mod.id] = 1; centerOn(mod.x, mod.y); cmdSig = '';
            var MT2 = G.TYPES[mod.t]; toast(mod.upg ? MT2.name + ' já está melhorando: ' + Math.floor(mod.upg * 100) + '%.' : 'Toque em ' + (G.FACTIONS[f].kind === 'alien' ? 'Evoluir' : 'Melhorar') + ' (' + MT2.up.cost + ') para liberar ' + T.name + '.');
            return;
          }
          var nt = G.needText(A.S, A.me, t); toast(nt); G.Voice.say(nt, f); return;
        }
        A.cmd({ c: 'build', t: t });
      };
      b.oncontextmenu = function (e) { e.preventDefault(); clearTimeout(press); if (!held) A.cmd({ c: 'cancel', t: t }); held = true; };
      bar.appendChild(b);
    });
  }

  document.querySelectorAll('.tabs [data-tab]').forEach(function (tb) {
    tb.onclick = function () { if (!A.S) return; A.ui.tab = tb.dataset.tab; A.ui.pending = null; A.ui.ghost = null; A.ui.wallStart = null; A.ui.ghostTiles = null; cmdSig = ''; G.Snd.play('click'); buildBar(); };
  });
  document.querySelectorAll('[data-ico]').forEach(function (el) { el.innerHTML = G.ICON[el.dataset.ico] || ''; });
  $('pause').innerHTML = G.ICON.pause; $('coachX').innerHTML = G.ICON.close;

  var cmdSig = '';
  function cmdBar() {
    var S = A.S, ids = selIds(), P = S.players[A.me], st = G.FACTIONS[P.f].strike;
    var canDeploy = ids.some(function (id) { return G.TYPES[S.byId[id].t].deploy; });
    var selB = null; var sk = Object.keys(A.ui.sel); if (sk.length === 1) { var sb = S.byId[sk[0]]; if (sb && sb.o === A.me && G.TYPES[sb.t].up) selB = sb; }
    var canUp = selB && selB.lv < 2 && selB.bp >= 1 && !selB.upg;
    var msi = G.siloInfo(S, A.me);
    var sig = [msi.n, msi.ready, Math.ceil(msi.cd), P.credits >= G.MISSILE.cost, ids.length > 0, canDeploy, A.ui.pending, A.ui.boxMode, Math.ceil(P.strikeCd), P.credits >= st.cost, selB && selB.id, canUp, canUp && P.credits >= G.TYPES[selB.t].up.cost].join('|');
    if (sig === cmdSig) return; cmdSig = sig;
    var bar = $('cmdBar'); bar.innerHTML = '';
    function btn(label, on, fn, cls, ic, tip) {
      var b = document.createElement('button'); b.className = 'cb' + (on ? ' on' : '') + (cls ? ' ' + cls : '');
      b.innerHTML = (ic ? G.ICON[ic] : '') + '<span class="l"></span>'; b.querySelector('.l').textContent = label; b.title = tip || label; b.setAttribute('aria-label', label);
      b.onclick = function () { G.Snd.play('click'); fn(); cmdSig = ''; }; bar.appendChild(b);
    }
    if (ids.length) {
      btn('Atacar', A.ui.pending === 'amove', function () { A.ui.pending = A.ui.pending === 'amove' ? null : 'amove'; }, '', 'attack', 'Atacar (A): vão até o ponto atacando o que encontrarem');
      btn('Patrulhar', A.ui.pending === 'patrol', function () { A.ui.pending = A.ui.pending === 'patrol' ? null : 'patrol'; }, '', 'patrol', 'Patrulhar (P): vai e volta entre dois pontos');
      btn('Parar', false, function () { A.cmd({ c: 'stop', ids: selIds() }); }, '', 'stop');
      if (canDeploy) btn('Instalar', false, function () { A.cmd({ c: 'deploy', ids: selIds() }); }, 'up', 'deploy', 'Instalar no lugar (extrator sobre a fenda, torre, mina)');
      btn('Desmarcar', false, function () { A.ui.sel = {}; A.ui.pending = null; }, '', 'close');
    } else if (selB) {
      var UT = G.TYPES[selB.t];
      if (canUp) btn((G.FACTIONS[P.f].kind === 'alien' ? 'Evoluir · ' : 'Melhorar · ') + UT.up.cost, false, function () { if (P.credits < UT.up.cost) { toast('Energia insuficiente.'); G.Voice.say('Energia insuficiente', P.f); return; } A.cmd({ c: 'upgrade', id: selB.id }); }, P.credits >= UT.up.cost ? 'up' : 'off', 'up', 'Libera unidades mais fortes');
      btn('Desmarcar', false, function () { A.ui.sel = {}; }, '', 'close');
    } else {
      btn('Exército', false, function () { A.ui.sel = {}; S.ents.forEach(function (e) { var r = G.TYPES[e.t].role; if (e.o === A.me && e.hp > 0 && !G.TYPES[e.t].building && r !== 'ext' && r !== 'tower') A.ui.sel[e.id] = 1; }); }, '', 'army', 'Seleciona todas as tropas de combate');
    }
    if (msi.n) {
      var mName = G.FACTIONS[P.f].kind === 'alien' ? 'Esporo' : 'Míssil';
      btn(msi.ready ? mName + ' · ' + G.MISSILE.cost + (msi.n > 1 ? ' (' + msi.ready + ')' : '') : mName + ' (' + Math.ceil(msi.cd) + 's)', A.ui.pending === 'missile', function () {
        if (!msi.ready || P.credits < G.MISSILE.cost) { toast(!msi.ready ? 'Recarregando.' : 'Energia insuficiente.'); return; }
        A.ui.pending = A.ui.pending === 'missile' ? null : 'missile'; if (A.ui.pending) toast('Toque em qualquer lugar do mapa (ou no minimapa) para lançar.');
      }, 'up', 'target', 'Lança um míssil no ponto que você tocar');
    }
    var stLabel = P.strikeCd > 0 ? st.name + ' (' + Math.ceil(P.strikeCd) + 's)' : st.name + ' · ' + st.cost;
    btn(stLabel, A.ui.pending === 'strike', function () { if (P.strikeCd > 0 || P.credits < st.cost) { toast(P.strikeCd > 0 ? 'Recarregando.' : 'Créditos insuficientes.'); return; } A.ui.pending = A.ui.pending === 'strike' ? null : 'strike'; if (A.ui.pending) toast('Toque no alvo do ataque.'); }, P.strikeCd > 0 || P.credits < st.cost ? 'off' : '', 'strike', 'Ataque especial em área (B)');
    if (isTouch) btn('Caixa', A.ui.boxMode, function () { A.ui.boxMode = !A.ui.boxMode; if (A.ui.boxMode) toast('Arraste para selecionar várias unidades.'); }, '', 'box', 'Seleção em caixa');
    btn('Base', false, function () { var hq = S.byId[P.hq], b = S.map.bases[A.me]; centerOn(hq ? hq.x : (b.x + .5) * G.TILE, hq ? hq.y : (b.y + .5) * G.TILE); }, '', 'home', 'Volta a câmera para a base');
  }

  var lastHud = 0;
  function hud(now) {
    var S = A.S, P = S.players[A.me];
    // limpa seleção de mortos
    for (var id in A.ui.sel) { var e = S.byId[id]; if (!e || e.hp <= 0) delete A.ui.sel[id]; }
    cmdBar();
    if (now - lastHud < 150) return; lastHud = now;
    var cap = P.cap || 1;
    $('hCr').textContent = Math.floor(P.credits); $('hCap').textContent = '/' + cap; $('hRate').textContent = '+' + (P.rate || 0) + '/s';
    $('hCrBar').style.setProperty('--p', Math.min(100, P.credits / cap * 100) + '%');
    var pop = 0; S.ents.forEach(function (e) { if (e.o === A.me && e.hp > 0 && !G.TYPES[e.t].building) pop++; });
    var pc = P.popCap || G.POP;
    $('hPop').textContent = pop + '/' + pc; $('hPopBar').style.setProperty('--p', Math.min(100, pop / pc * 100) + '%'); $('hPopBar').classList.toggle('full', pop >= pc);
    var ph = (S.time % G.DAY), night = ph >= G.DAY / 2, left = Math.ceil((night ? G.DAY : G.DAY / 2) - ph);
    $('hClock').textContent = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2);
    if (A.clkN !== night) { A.clkN = night; $('hClockI').innerHTML = night ? G.ICON.moon : G.ICON.sun; }
    var fav = G.favored(S, A.me), ck = $('hClock').parentNode.parentNode; ck.classList.toggle('good', fav); ck.classList.toggle('bad', !fav);
    ck.title = (night ? 'Noite' : 'Dia') + ' — ' + (fav ? 'sua facção está mais forte agora.' : 'o inimigo está mais forte agora.');
    var obj = '';
    if (S.mission && S.mission.goal === 'survive') { var rem = Math.max(0, Math.ceil(S.mission.time - (S.time - S.mission.start))); obj = 'Resista: ' + Math.floor(rem / 60) + ':' + ('0' + rem % 60).slice(-2); }
    else obj = A.mode === 'solo' ? 'Destrua o QG inimigo' : (A.mode === 'host' ? 'Online · anfitrião' : 'Online · convidado');
    $('hObj').textContent = obj;
    // botões de produção
    if (A.ui.tab === 'b') { var us = upgradables().map(function (e) { return e.id; }).join(','); if (us !== upSig) buildBar(); }
    var counts = P.qc || {}, prog = P.qp || {};
    document.querySelectorAll('#buildBar .ub').forEach(function (b) {
      if (b.dataset.r) {
        var rk = b.dataset.r, RK = G.RES[rk], cur = (P.lvl && P.lvl[rk]) || 0, rp = (P.res && P.res[rk]) || 0, maxed = cur >= RK.max;
        b.querySelector('.n').textContent = G.resName(P.f, rk) + ' ' + (maxed ? 'máx.' : 'nv.' + (cur + 1));
        b.querySelector('.c').innerHTML = maxed ? '+' + Math.round(cur * RK.step * 100) + '%' : rp ? Math.floor(rp * 100) + '%' : G.ICON.bolt + RK.cost[cur];
        b.querySelector('.pg').style.width = rp ? Math.min(100, rp * 100) + '%' : '0';
        b.classList.toggle('on', !!rp); b.classList.toggle('off', !rp && (maxed || !!G.resBlock(S, A.me, rk) || P.credits < RK.cost[cur]));
        return;
      }
      if (b.dataset.u) { var ue = S.byId[b.dataset.u]; if (!ue) return; var UT2 = G.TYPES[ue.t]; b.classList.toggle('off', !ue.upg && P.credits < UT2.up.cost); b.classList.toggle('on', !!ue.upg); b.querySelector('.pg').style.width = ue.upg ? Math.min(100, ue.upg * 100) + '%' : '0'; if (ue.upg) b.querySelector('.c').textContent = Math.floor(ue.upg * 100) + '%'; return; }
      if (b.dataset.m) { var MT = G.TYPES[b.dataset.m]; b.classList.toggle('off', P.credits < MT.cost); b.classList.toggle('on', A.ui.pending === 'place:' + b.dataset.m); return; }
      var t = b.dataset.t; if (!t) return;
      var T = G.TYPES[t], q = b.querySelector('.q'), pg = b.querySelector('.pg'), lk = b.querySelector('.lk');
      q.hidden = !counts[t]; q.textContent = counts[t] || '';
      pg.style.width = prog[t] ? Math.min(100, prog[t] * 100) + '%' : '0';
      var locked = !G.producers(S, A.me, t).length; lk.hidden = !locked;
      var nd = b.querySelector('.need'), co = b.querySelector('.c');
      if (locked) { var need = G.PRODUCER[T.role], nm = G.TYPES[G.typeOf(P.f, need[0])].name; nd.textContent = (need[1] > 1 ? 'Melhore ' : 'Requer ') + nm.split(' ')[0]; }
      nd.hidden = !locked; co.hidden = locked;
      b.classList.toggle('locked', locked);
      b.classList.toggle('off', locked || P.credits < T.cost);
    });
    // informação da seleção
    var ids = Object.keys(A.ui.sel), info = '';
    if (ids.length === 1) { var se = S.byId[ids[0]]; if (se) { var ST = G.TYPES[se.t]; info = ST.name + (ST.up ? ' nv.' + (se.lv || 1) : '') + ' · ' + Math.ceil(se.hp) + '/' + ST.hp + (se.o !== A.me ? ' (inimigo)' : '');
      if (se.o === A.me && se.bp < 1) info += ' — construindo ' + Math.floor(se.bp * 100) + '%';
      else if (se.o === A.me && se.upg) info += ' — melhorando ' + Math.floor(se.upg * 100) + '%';
      else if (ST.desc && se.o === A.me) info += ' — ' + ST.desc; } }
    else if (ids.length > 1) info = ids.length + ' unidades selecionadas';
    if (A.ui.pending === 'amove') info = 'Toque no destino: as unidades atacam o que encontrarem.';
    if (A.ui.pending === 'patrol') info = 'Toque no ponto de patrulha.';
    if (A.ui.pending === 'strike') info = 'Toque no alvo do ataque especial.';
    if (A.ui.pending === 'missile') info = 'Toque no alvo do míssil.';
    if (A.ui.pending && A.ui.pending.indexOf('place:') === 0) { var PT = G.TYPES[A.ui.pending.slice(6)]; info = PT.wall ? (A.ui.wallStart ? 'Agora toque onde a muralha termina.' : 'Muralha: toque onde ela começa (Esc ou o botão de novo para sair).') : 'Toque no chão perto da base para construir ' + PT.name + '.'; }
    $('selinfo').textContent = A.ui.pending ? info : (ids.length > 1 ? info : '');
    selCard(S, ids);
    coach(S, P, pop, pc);
  }

  // cartão da seleção: retrato, vida e descrição
  var picCache = {}, lastSel = '';
  function selCard(S, ids) {
    var el = $('selcard');
    if (ids.length !== 1 || A.ui.pending) { el.hidden = true; lastSel = ''; return; }
    var e = S.byId[ids[0]]; if (!e) { el.hidden = true; return; }
    var T = G.TYPES[e.t], f = S.players[e.o].f;
    el.hidden = false;
    if (lastSel !== e.t + e.o) {
      lastSel = e.t + e.o;
      var key = e.t, src = picCache[key];
      if (!src) { src = document.createElement('canvas'); G.R.icon(src, e.t, f); picCache[key] = src; }
      var pc = $('selPic').getContext('2d'); pc.clearRect(0, 0, 112, 112); pc.drawImage(src, 0, 0, 112, 112);
    }
    $('selName').textContent = T.name + (T.up ? ' · nível ' + (e.lv || 1) : '') + (e.o !== A.me ? ' (inimigo)' : '');
    var fr = Math.max(0, e.hp / T.hp), hb = $('selHp'); hb.style.width = (fr * 100) + '%'; hb.className = fr < 0.3 ? 'low' : fr < 0.6 ? 'mid' : '';
    var sub = Math.ceil(e.hp) + '/' + T.hp + ' de vida';
    if (e.o === A.me && e.bp < 1) sub = 'Construindo… ' + Math.floor(e.bp * 100) + '%';
    else if (e.o === A.me && e.upg) sub = 'Melhorando… ' + Math.floor(e.upg * 100) + '%';
    else if (T.desc && e.o === A.me) sub += ' · ' + T.desc;
    $('selSub').textContent = sub;
  }

  // dicas de próximo passo para quem está começando
  var coachDone = {}, coachCur = '', coachT0 = 0;
  A.resetCoach = function () { coachDone = {}; coachCur = ''; $('coach').hidden = true; };
  $('coachX').onclick = function () { if (coachCur) coachDone[coachCur] = 1; $('coach').hidden = true; coachCur = ''; };
  function coach(S, P, pop, pc) {
    if (A.mode === 'guest' && !S.players) return;
    var me = A.me, f = P.f, cnt = {}, army = 0, idleExt = 0, barr = null, fact = 0;
    S.ents.forEach(function (e) {
      if (e.o !== me || e.hp <= 0) return; var T = G.TYPES[e.t]; cnt[T.role] = (cnt[T.role] || 0) + 1;
      if (T.role === 'barr' && e.bp >= 1) barr = e; if (T.role === 'fact' && e.bp >= 1) fact++;
      if (!T.building && ['ext', 'tower', 'mine', 'medic'].indexOf(T.role) < 0) army++;
    });
    var nm = function (r) { return G.TYPES[G.typeOf(f, r)].name; };
    var tips = [
      ['ext', !cnt.ext && !cnt.extB, 'Treine um ' + nm('ext') + ' (aba Unidades). Ele gera energia sobre uma fenda de éter.'],
      ['extgo', cnt.ext && !cnt.extB, 'Selecione o ' + nm('ext') + ', leve até uma fenda brilhante e toque em Instalar.'],
      ['barr', (cnt.extB || 0) >= 1 && !cnt.barr, 'Abra a aba Módulos e construa um ' + nm('barr') + ' para treinar soldados.'],
      ['army', barr && army < 3, 'Treine soldados: toque nas unidades liberadas pelo ' + nm('barr') + '.'],
      ['pop', pop >= pc - 1, 'Limite de unidades atingido: construa mais uma ' + nm('power') + ' ou melhore o ' + nm('barr') + ' (aba Módulos).'],
      ['ext2', S.time > 70 && (cnt.extB || 0) < 2, 'Mais energia: instale outro ' + nm('ext') + ' em uma fenda livre.'],
      ['up', barr && barr.lv < 2 && S.time > 100, 'Abra a aba Módulos e toque em Melhorar ' + nm('barr').split(' ')[0] + ': mais soldados e unidades novas.'],
      ['fact', S.time > 120 && !cnt.fact, 'Construa uma ' + nm('fact') + ' para robôs, minas, tanques e artilharia.'],
      ['atk', army >= 8, 'Seu exército está pronto: toque em Exército, depois Atacar, e toque perto do QG inimigo.']
    ];
    var pick = null;
    for (var i = 0; i < tips.length; i++) if (tips[i][1] && !coachDone[tips[i][0]]) { pick = tips[i]; break; }
    if (coachCur && (!pick || pick[0] !== coachCur)) { coachDone[coachCur] = 1; } // passo cumprido
    if (!pick) { $('coach').hidden = true; coachCur = ''; return; }
    if (pick[0] !== coachCur) { coachCur = pick[0]; $('coachT').textContent = pick[2]; $('coach').hidden = false; coachT0 = S.time; }
    if (pick[0] === 'atk' && S.time - coachT0 > 25) { coachDone.atk = 1; }
  }

  function toast(text) {
    var box = $('toasts'), d = document.createElement('div'); d.className = 'toast'; d.textContent = text;
    box.appendChild(d); setTimeout(function () { d.remove(); }, 3300);
    while (box.children.length > 3) box.firstChild.remove();
  }

  // ================= fim de jogo =================
  function recordGame(won) {
    var S = A.S, me = A.me;
    if (S && !A.recorded && G.Social && G.Social.record) {
      A.recorded = true;
      var online = A.mode === 'host' || A.mode === 'guest', P = S.players[me];
      G.Social.record({ won: won, mode: online ? 'online' : (A.cfg.mission ? 'camp' : 'skir'), online: online, players: S.players.length,
        teams: S.team && S.team.some(function (t, i) { return i !== me && t === S.team[me]; }), fac: P.f, min: Math.max(1, Math.round(S.time / 60)), kills: P.killed || 0, lost: P.lost || 0,
        vs: S.players.map(function (q, i) { return i === me ? null : (q.name || (online ? 'Jogador ' + (i + 1) : 'Computador')); }).filter(Boolean) });
    }
  }
  function showEnd(won, reason) {
    var S = A.S, me = A.me;
    recordGame(won);
    $('endT').textContent = won === null ? 'Partida encerrada' : won ? 'Vitória!' : 'Derrota';
    $('endT').style.color = won === null ? '' : won ? '#6dff9a' : '#ff6a5a';
    $('endS').textContent = reason || '';
    var st = $('endStats'); st.innerHTML = '';
    if (S) {
      var rows = [['Tempo de partida', Math.floor(S.time / 60) + ' min'], ['Inimigos destruídos', S.players[me].killed], ['Unidades perdidas', S.players[me].lost]];
      rows.forEach(function (r) { var a = document.createElement('span'); a.textContent = r[0]; var b = document.createElement('b'); b.textContent = r[1]; st.appendChild(a); st.appendChild(b); });
    }
    var camp = A.cfg.mission && A.cfg.missionIdx !== undefined;
    $('endNext').hidden = !(camp && won && A.cfg.missionIdx < G.MISSIONS.length - 1);
    $('endAgain').hidden = !(A.mode === 'solo' || (A.mode === 'host' && LOB));
    $('endAgain').textContent = A.mode === 'host' ? 'Nova partida na mesma sala' : 'Jogar de novo';
    if (camp && won) {
      var prog = parseInt(store('frubra_prog') || '0', 10);
      if (A.cfg.missionIdx + 1 > prog) store('frubra_prog', String(Math.min(G.MISSIONS.length - 1, A.cfg.missionIdx + 1)));
      if (A.cfg.missionIdx === G.MISSIONS.length - 1) $('endS').textContent = 'Campanha concluída! A fronteira é sua.';
    }
    panel('end', 1);
    G.Snd.play(won ? 'alert' : 'big');
  }
  $('endMenu').onclick = quitToMenu;
  $('endAgain').onclick = function () {
    if (A.mode === 'host' && LOB) { // volta todo mundo para a sala, sem precisar mandar link de novo
      leaveGame(); LOB.slots.forEach(function (s, i) { if (s.k === 'human' && !G.Net.online(s.gid)) LOB.slots[i] = { k: 'open' }; });
      panel('pOnline', 1); showRoom(); return;
    }
    panel('end', 0); var c = A.cfg; startSolo({ factions: c.factions, mission: c.missionIdx, diff: c.diff, biome: c.biome, size: c.size }); };
  $('endNext').onclick = function () { panel('end', 0); var c = A.cfg; startSolo({ factions: c.factions, mission: c.missionIdx + 1 }); };
  $('pause').onclick = function () {
    if (A.mode === 'solo') A.paused = true;
    $('pauseInfo').textContent = A.mode === 'solo' ? 'O jogo está pausado.' : 'Partidas online não pausam: o jogo continua rodando.';
    panel('pPause', 1);
  };
  $('resume').onclick = function () { A.paused = false; panel('pPause', 0); last = performance.now(); };
  $('quit').onclick = quitToMenu;
  function qLabel() { $('quality').textContent = 'Gráficos: ' + (G.quality === 'leve' ? 'leves (para celular antigo)' : 'alto') + ' — vale na próxima partida'; }
  qLabel();
  $('quality').onclick = function () { G.setQuality(G.quality === 'leve' ? 'alto' : 'leve'); qLabel(); };
  $('mute').onclick = function () { G.Snd.on = !G.Snd.on; $('mute').innerHTML = G.Snd.on ? G.ICON.sound : G.ICON.mute; store('frubra_mute', G.Snd.on ? '0' : '1'); G.Snd.ambient(G.Snd.on && !!A.S); if (!G.Snd.on && window.speechSynthesis) speechSynthesis.cancel(); };
  if (store('frubra_mute') === '1') { G.Snd.on = false; }
  $('mute').innerHTML = G.Snd.on ? G.ICON.sound : G.ICON.mute;
  document.querySelectorAll('.micb').forEach(function (b) { b.onclick = function () { G.Talk.toggle(); }; }); G.Talk.paint();
  document.addEventListener('visibilitychange', function () { if (document.hidden && A.mode === 'solo' && A.S && !A.ended) { A.paused = true; $('pauseInfo').textContent = 'O jogo está pausado.'; panel('pPause', 1); } });

  // ================= instalar como app (atalho na tela do celular) =================
  var deferredInstall = null;
  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var mobile = isTouch || /android|iphone|ipad|mobile/i.test(navigator.userAgent);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { }); });
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; if (!standalone) $('installBtn').hidden = false; });
  addEventListener('appinstalled', function () { $('installBtn').hidden = true; deferredInstall = null; toast('App instalado! Agora é só abrir pelo ícone Fronteira Raso da Catarina.'); });
  if (!standalone && mobile) $('installBtn').hidden = false; // no iPhone (e em navegadores sem o aviso) mostra o passo a passo
  $('installBtn').onclick = function () {
    G.Snd.init(); G.Snd.play('click');
    if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.then(function (r) { if (r.outcome === 'accepted') $('installBtn').hidden = true; deferredInstall = null; }); return; }
    var st = $('instSteps');
    if (ios) st.innerHTML = '<p>No iPhone ou iPad, pelo <b>Safari</b>:</p><ol><li>Toque no botão <b>Compartilhar</b> (o quadrado com a seta para cima).</li><li>Role e toque em <b>Adicionar à Tela de Início</b>.</li><li>Toque em <b>Adicionar</b>. O ícone do Fronteira Raso da Catarina aparece na tela.</li></ol>';
    else if (/WhatsApp|Instagram|FBAN|FBAV/i.test(navigator.userAgent)) st.innerHTML = '<p>Abra primeiro no navegador: toque nos <b>⋮</b> e escolha <b>Abrir no Chrome</b>. Depois toque em <b>Instalar como app</b> de novo.</p>';
    else st.innerHTML = '<p>No Android, pelo <b>Chrome</b>:</p><ol><li>Toque nos <b>⋮</b> (canto de cima).</li><li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li><li>Confirme. O ícone do Fronteira Raso da Catarina aparece na tela.</li></ol>';
    panel('pInstall', 1);
  };

  // ================= laço principal =================
  var last = performance.now(), acc = 0, frameN = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!A.S || !$('game').classList.contains('on')) return;
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    var S = A.S;
    if (A.mode === 'guest') {
      G.lerpMirror(S); G.ageFx(S, dt);
      if (!A.netWait && !A.ended && A.lastSnap && now - A.lastSnap > 3000) { $('netWait').hidden = false; $('netWaitT').textContent = 'O anfitrião saiu da tela do jogo. A partida continua quando ele voltar…'; A.awayShown = true; }
      else if (A.awayShown && now - A.lastSnap < 1000) { A.awayShown = false; if (!A.netWait) $('netWait').hidden = true; }
    }
    else if (!A.paused && !A.netWait) {
      acc += dt;
      var steps = 0;
      while (acc >= G.TICK && steps++ < 5) {
        acc -= G.TICK;
        G.step(S);
        for (var ap = 0; ap < S.players.length; ap++) if (S.players[ap].ai) G.aiThink(S, ap, G.TICK);
        if (A.mode === 'host' && A.NG) {
          if (S.tick % 2 === 0) { for (var gg in A.NG.gids) if (G.Net.online(gg)) G.Net.sendTo(gg, G.packState(S, A.NG.gids[gg], S.tick % 40 === 0)); S.newFx = []; }
        }
        else S.newFx = [];
      }
      if (steps >= 5) acc = 0;
    }
    // câmera por teclado
    var sp = 700 * dt * G.view.d / 15;
    if (keys.ArrowLeft) G.view.x -= sp; if (keys.ArrowRight) G.view.x += sp; if (keys.ArrowUp) G.view.y -= sp; if (keys.ArrowDown) G.view.y += sp;
    clampCam();
    A.ui.pings.forEach(function (p) { p.age += dt; });
    // sons dos efeitos visíveis
    for (var i = 0; i < S.fx.length; i++) {
      var f = S.fx[i]; if (f._s) continue; f._s = 1;
      var fx = f.x !== undefined ? f.x : f.x1, fy = f.y !== undefined ? f.y : f.y1;
      if (f.k === 'spawn' && f.o === A.me && f.u) G.Voice.ack(S.players[A.me].f, 'ready');
      if (f.k === 'land' && f.o === A.me) G.Snd.play('land');
      if (!onScreen(fx, fy, 60)) continue;
      if (f.k === 'shot') G.Snd.play(G.FACTIONS[f.f] && G.FACTIONS[f.f].kind === 'alien' ? 'zap' : 'shot', f.heavy ? 1.4 : 0.7);
      else if (f.k === 'boom') G.Snd.play(f.small ? 'boom' : 'big', 0.8);
      else if (f.k === 'strike') G.Snd.play('big', 1.3);
      else if (f.k === 'relic') G.Snd.play('alert');
      else if (f.k === 'bolt') G.Snd.play('zap', 1.5);
    }
    // mensagens
    while (A.msgIdx < S.msgs.length) {
      var m = S.msgs[A.msgIdx++];
      if (m.p === A.me || m.p === -1) { toast(m.text); if (/Alerta|destruído|erupção|ataque|mina/.test(m.text)) G.Snd.play('alert'); G.Voice.event(S.players[A.me].f, m.text); }
    }
    G.R.render(S, A.me, A.ui, dt);
    if (++frameN % 3 === 0) G.drawMini(mini, S, A.me);
    var bx = A.ui.box;
    if (bx) { boxEl.hidden = false; boxEl.style.left = Math.min(bx.x0, bx.x1) + 'px'; boxEl.style.top = Math.min(bx.y0, bx.y1) + 'px'; boxEl.style.width = Math.abs(bx.x1 - bx.x0) + 'px'; boxEl.style.height = Math.abs(bx.y1 - bx.y0) + 'px'; } else boxEl.hidden = true;
    hud(now);
    if (S.winner >= 0 && !A.ended) {
      A.ended = true;
      var won = S.winner === S.team[A.me], many = S.players.length > 2;
      var why = won ? (S.mission && S.mission.goal === 'survive' ? 'Você resistiu até a chegada dos reforços.' : many ? 'Todos os QGs inimigos foram destruídos.' : 'O QG inimigo foi destruído.')
        : S.players[A.me].out ? 'Seu QG foi destruído.' : 'Seu aliado caiu e o time inimigo venceu.';
      setTimeout(function () { showEnd(won, why); }, 1200);
    } else if (!A.outShown && S.players[A.me] && S.players[A.me].out) {
      A.outShown = true; toast('Seu QG foi destruído! Você pode continuar assistindo a partida.');
    }
  }
  requestAnimationFrame(frame);
  tryJoinFromHash();
  addEventListener('hashchange', tryJoinFromHash);
})();
