// Multijogador online: conexão direta entre os dois navegadores (WebRTC via PeerJS).
// O anfitrião roda a simulação; o convidado envia comandos e recebe o estado ~10x/s.
var G = window.G || (window.G = {});

G.Net = {
  peer: null, conn: null, role: null, code: null,
  PREFIX: 'fronteira-rubra-v1-',
  ICE: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] },

  available: function () { return typeof window.Peer === 'function'; },

  // servidor de retransmissão (TURN): sem ele, celulares em 4G/5G ou redes fechadas não conseguem se ligar direto.
  // A chave fica em js/turn-config.js (G.TURN = { app: 'nome', key: 'chave' } da conta gratuita da Metered).
  loadTurn: function () {
    var self = this, T = G.TURN; if (self._turn || !T) return;
    self._turn = 1;
    if (T.servers) { self.ICE.iceServers = self.ICE.iceServers.concat(T.servers); return; }
    if (!T.app || !T.key) return;
    fetch('https://' + T.app + '.metered.live/api/v1/turn/credentials?apiKey=' + encodeURIComponent(T.key)).then(function (r) { return r.json(); }).then(function (list) {
      if (Array.isArray(list) && list.length) self.ICE.iceServers = self.ICE.iceServers.concat(list);
    }).catch(function () { });
  },
  hasTurn: function () { return this.ICE.iceServers.some(function (s) { return /^turns?:/.test([].concat(s.urls)[0] || ''); }); },

  newCode: function () {
    var a = 'abcdefghjkmnpqrstuvwxyz23456789', s = '';
    for (var i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  },

  link: function (code) { return location.origin + location.pathname + '#sala-' + code; },

  // Até 3 convidados por sala. Cada convidado se identifica com um id fixo da aba (gid), então ao reconectar volta para o mesmo lugar.
  // anfitrião  h: { status(s), open(gid, again, hello), msg(gid, obj), drop(gid), close(reason) }
  // convidado  h: { status(s), open(again), msg(obj), drop(), close(reason) }
  // A partida não termina quando a conexão cai: o anfitrião pausa e espera, o convidado tenta voltar sozinho.
  host: function (h) {
    var self = this; self.role = 'host'; self.code = self.code || self.newCode(); self.h = h; self.everOpen = false; self.loadTurn();
    self.conns = {}; self.seen = self.seen || {};
    self.peer = new Peer(self.PREFIX + self.code, { config: self.ICE, debug: 0 }); G.Talk.attach(self.peer);
    self.peer.on('open', function () { self.everOpen = true; h.status('waiting'); });
    self.peer.on('connection', function (c) { self.bindHost(c); });
    self.peer.on('error', function (err) {
      if (err.type === 'unavailable-id' && !self.everOpen) { self.peer.destroy(); self.code = self.newCode(); self.host(h); return; }
      if (err.type === 'unavailable-id' || err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'disconnected' || err.type === 'peer-unavailable') { self.retryPeer(); return; }
      if (!self.everOpen) h.close(G.Net.errText(err));
    });
    self.peer.on('disconnected', function () { self.retryPeer(); });
    self.startBeat(); self.watchFocus();
  },
  // celular: quando o anfitrião sai para o WhatsApp a aba congela e cai do servidor de salas; ao voltar, reabre a sala com o mesmo código
  watchFocus: function () {
    var self = this; if (self._wf) return; self._wf = 1;
    var fix = function () {
      if (document.hidden || self.role !== 'host' || !self.peer) return;
      if (self.peer.destroyed) { var h = self.h; self.peer = null; self.host(h); return; }
      if (self.peer.disconnected) try { self.peer.reconnect(); } catch (e) { }
    };
    document.addEventListener('visibilitychange', fix); addEventListener('online', fix); addEventListener('focus', fix);
  },

  bindHost: function (c) {
    var self = this;
    c.on('data', function (d) {
      if (!d) return;
      var gid = c._gid, rec = gid && self.conns[gid];
      if (rec && rec.c === c) rec.lastRx = Date.now();
      if (d.k === 'hb') return;
      if (d.k === 'hello') {
        gid = String(d.gid || '').slice(0, 40) || ('g' + Math.random()); c._gid = gid;
        var old = self.conns[gid]; if (old && old.c !== c) { old.c._dead = 1; try { old.c.close(); } catch (e) { } }
        self.conns[gid] = { c: c, lastRx: Date.now() };
        var again = !!self.seen[gid]; self.seen[gid] = 1;
        self.h.open(gid, again, d);
        return;
      }
      if (!rec || rec.c !== c) return;
      self.h.msg(gid, d);
    });
    c.on('close', function () { self.lostHost(c); });
    c.on('error', function () { self.lostHost(c); });
  },

  lostHost: function (c) {
    var self = this, gid = c._gid; if (!gid || c._dead) return;
    var rec = self.conns[gid]; if (!rec || rec.c !== c) return;
    delete self.conns[gid]; try { c.close(); } catch (e) { }
    if (self.h && self.h.drop) self.h.drop(gid);
  },

  // o servidor de salas caiu (comum no celular): tenta registrar a sala de novo sem perder a partida
  retryPeer: function () {
    var self = this; if (!self.peer || self.peer.destroyed || self._rp) return;
    self._rp = setTimeout(function () { self._rp = null; if (self.peer && !self.peer.destroyed && self.peer.disconnected) try { self.peer.reconnect(); } catch (e) { } }, 2000);
  },

  gid: function () {
    var g = null; try { g = sessionStorage.getItem('fr-gid'); } catch (e) { }
    if (!g) { g = 'g' + Math.random().toString(36).slice(2, 12); try { sessionStorage.setItem('fr-gid', g); } catch (e) { } }
    return g;
  },

  join: function (code, h, name) {
    var self = this; self.role = 'guest'; self.code = code; self.h = h; self.everOpen = false; self.giveUp = 0; self.seek = 0; self.name = name || ''; self.loadTurn();
    try { sessionStorage.setItem('fr-room', code); } catch (e) { }
    self.peer = new Peer({ config: self.ICE, debug: 0 }); G.Talk.attach(self.peer);
    self.peer.on('open', function () { h.status('connecting'); self.dial(); });
    self.peer.on('disconnected', function () { self.retryPeer(); });
    self.peer.on('error', function (err) {
      if (err.type === 'peer-unavailable' && self.everOpen) { self.redial(); return; } // anfitrião sumiu por um instante
      if (err.type === 'peer-unavailable') { // sala ainda não apareceu (anfitrião saiu da tela para mandar o link): continua procurando
        if (!self.seek) self.seek = Date.now() + 60000;
        if (Date.now() < self.seek) { h.status('seeking'); clearTimeout(self._sk); self._sk = setTimeout(function () { if (self.role === 'guest' && !self.everOpen) self.dial(); }, 3000); return; }
      }
      if (!self.everOpen) { h.close(G.Net.errText(err)); return; }
      self.retryPeer(); self.redial();
    });
    self.startBeat();
  },

  dial: function () {
    var self = this; if (!self.peer || self.peer.destroyed || self.peer.disconnected) { self.redial(); return; }
    var c = self.peer.connect(self.PREFIX + self.code, { reliable: true, serialization: 'json' });
    self.bind(c);
    var mine = c;
    setTimeout(function () {
      if (self.conn !== mine || mine.open) return;
      try { mine.close(); } catch (e) { }
      if (!self.everOpen) self.h.close(self.hasTurn() ? 'Não foi possível conectar ao anfitrião. Confira se ele ainda está com a sala aberta.'
        : 'A sala existe, mas a rede bloqueou a ligação entre vocês (comum em 4G/5G). Tentem os dois no Wi-Fi, ou peça ao dono do jogo para ativar o servidor de retransmissão.');
      else self.redial();
    }, 15000);
  },

  redial: function () {
    var self = this; if (self.role !== 'guest' || self._rd) return;
    if (!self.giveUp) self.giveUp = Date.now() + 180000;
    if (Date.now() > self.giveUp) { self.h.close('Não deu para reconectar com o anfitrião.'); return; }
    self._rd = setTimeout(function () { self._rd = null; if (self.role === 'guest' && !(self.conn && self.conn.open)) self.dial(); }, 3000);
  },

  bind: function (c) {
    var self = this;
    self.conn = c;
    c.on('open', function () {
      if (self.conn !== c) return;
      var again = self.everOpen; self.everOpen = true; self.giveUp = 0; self.lastRx = Date.now();
      try { c.send({ k: 'hello', gid: self.gid(), name: self.name }); } catch (e) { }
      self.h.open(again);
    });
    c.on('data', function (d) { if (self.conn !== c) return; self.lastRx = Date.now(); if (d && d.k === 'hb') return; if (d && d.k === 'vp') { G.Talk.setPeers(d.ids); G.Talk.paint(); return; } self.h.msg(d); });
    c.on('close', function () { self.lost(c); });
    c.on('error', function () { self.lost(c); });
  },

  lost: function (c) {
    var self = this; if (self.conn !== c) return;
    self.conn = null; try { c.close(); } catch (e) { }
    if (!self.everOpen) { if (self.role === 'guest') self.h.close('A conexão com o anfitrião falhou.'); return; }
    if (self.h.drop) self.h.drop();
    if (self.role === 'guest') self.redial();
  },

  // batimento: os dois lados mandam um sinal a cada 2 s; 12 s sem nada = conexão morta
  startBeat: function () {
    var self = this; clearInterval(self._hb);
    self._hb = setInterval(function () {
      var now = Date.now();
      if (self.role === 'host') {
        for (var g in self.conns) { var r = self.conns[g]; if (!r.c.open) continue; try { r.c.send({ k: 'hb' }); } catch (e) { } if (now - r.lastRx > 12000) self.lostHost(r.c); }
        G.Talk.share(); G.Talk.paint();
        return;
      }
      var c = self.conn; if (!c || !c.open) return;
      try { c.send({ k: 'hb' }); } catch (e) { }
      if (self.lastRx && now - self.lastRx > 12000) self.lost(c);
    }, 2000);
  },

  // convidado: manda ao anfitrião; anfitrião: manda a todos
  send: function (obj) {
    if (this.role === 'host') { for (var g in this.conns) this.sendTo(g, obj); return; }
    if (this.conn && this.conn.open) try { this.conn.send(obj); } catch (e) { }
  },
  sendTo: function (gid, obj) {
    var r = this.conns && this.conns[gid]; if (!r || !r.c.open) return;
    var dc = r.c.dataChannel; if (dc && dc.bufferedAmount > 1e6 && obj.k === 's' && !obj.v) return; // rede lenta: pula um quadro em vez de entupir o canal
    try { r.c.send(obj); } catch (e) { }
  },
  online: function (gid) { var r = this.conns && this.conns[gid]; return !!(r && r.c.open); },
  kick: function (gid, why) {
    var r = this.conns && this.conns[gid]; if (!r) return;
    try { r.c.send({ k: 'full', why: why || '' }); } catch (e) { }
    r.c._dead = 1; delete this.conns[gid];
    setTimeout(function () { try { r.c.close(); } catch (e) { } }, 300);
  },

  stop: function () {
    clearInterval(this._hb); clearTimeout(this._rd); clearTimeout(this._rp); this._rd = this._rp = null;
    var c = this.conn; this.conn = null;
    try { if (c) c.close(); } catch (e) { }
    for (var g in (this.conns || {})) { try { this.conns[g].c._dead = 1; this.conns[g].c.close(); } catch (e) { } }
    this.conns = {}; this.seen = {};
    try { if (this.peer) this.peer.destroy(); } catch (e) { }
    this.peer = null; this.role = null; this.code = null; this.lastRx = 0; G.Talk.stop();
    try { sessionStorage.removeItem('fr-room'); } catch (e) { }
  },

  errText: function (err) {
    var t = err && err.type;
    if (t === 'peer-unavailable') return 'Sala não encontrada. O link pode ter expirado ou o anfitrião fechou a partida.';
    if (t === 'network' || t === 'server-error' || t === 'socket-error') return 'Sem conexão com o servidor de salas. Verifique a internet.';
    if (t === 'browser-incompatible') return 'Este navegador não suporta jogo online.';
    return 'Erro de conexão (' + (t || 'desconhecido') + ').';
  }
};

// ---------- serialização do estado (anfitrião -> convidado) ----------
G.packState = function (S, forP, full) {
  var e = [], P = S.players[forP];
  for (var i = 0; i < S.ents.length; i++) {
    var x = S.ents[i]; if (x.hp <= 0) continue;
    e.push([x.id, G.TYPE_KEYS.indexOf(x.t), x.o, Math.round(x.x), Math.round(x.y), Math.ceil(x.hp), Math.round(x.ang * 100), x.hit > 0 ? 1 : 0, Math.round((x.bp === undefined ? 1 : x.bp) * 100), x.lv || 1, Math.round((x.upg || 0) * 100)]);
  }
  // só dados simples: o desenho do anfitrião pendura objetos 3D nos efeitos (_o), que não podem ir pela rede
  // (antes isso quebrava o pacote e derrubava a conexão sempre que as tropas dos dois se enfrentavam)
  var fx = S.newFx.map(function (f) {
    var o = {};
    for (var k in f) {
      if (k === 'age' || k.charAt(0) === '_') continue;
      var v = f[k], ty = typeof v;
      if (ty === 'number') o[k] = Math.round(v * 100) / 100; else if (ty === 'string' || ty === 'boolean') o[k] = v;
    }
    return o;
  });
  if (!S.netMsgIdx) S.netMsgIdx = {};
  var msgs = S.msgs.slice(S.netMsgIdx[forP] || 0).filter(function (m) { return m.p === forP || m.p === -1; }).map(function (m) { return m.text; });
  S.netMsgIdx[forP] = S.msgs.length;
  var out = { k: 's', tm: Math.round(S.time * 100) / 100, w: S.winner, e: e, fx: fx, m: msgs,
    me: { cr: Math.floor(P.credits), qc: P.qc, qp: P.qp, cap: P.cap, pc: P.popCap, sh: Math.max(0, Math.round((P.shield || 0) - S.time)), rv: Math.max(0, Math.round((P.reveal || 0) - S.time)), sc: Math.round(P.strikeCd), inc: P.rate || 0, lv: G.RES_KEYS.map(function (k) { return (P.lvl && P.lvl[k]) || 0; }), rs: G.RES_KEYS.map(function (k) { return Math.round(((P.res && P.res[k]) || 0) * 100) / 100; }) },
    st: S.players.map(function (q) { return [q.lost, q.killed, q.out ? 1 : 0]; }) };
  var msi = G.siloInfo(S, forP); out.me.ms = [msi.n, msi.ready, Math.ceil(msi.cd)];
  out.r = (S.relics || []).map(function (r) { return [r.id, G.RELIC_KEYS.indexOf(r.k), Math.round(r.x), Math.round(r.y)]; });
  if (full) out.v = S.map.vents.map(function (v) { return [v.id, v.tx, v.ty, v.by]; });
  return out;
};

// O convidado monta um "estado espelho" com a mesma forma do estado real, para reaproveitar o desenho.
G.newMirror = function (init) {
  var np = init.factions.length, map = G.makeMap(init.seed, init.biome, np, init.size);
  var C = { map: map, ents: [], byId: {}, players: [], fx: [], time: 0, winner: -1, msgs: [], vis: [], spot: [], explored: [], mirror: true, shells: [], strikes: [],
    team: init.teams ? init.teams.slice() : init.factions.map(function (f, i) { return i; }) };
  for (var p = 0; p < np; p++) {
    C.players.push({ f: init.factions[p], name: init.names ? init.names[p] : '', credits: 0, qc: {}, qp: {}, cap: G.CAP_BASE, popCap: G.POP_BASE, strikeCd: 0, rate: 0, lost: 0, killed: 0 });
    C.explored[p] = new Uint8Array(map.N * map.N); C.vis[p] = new Uint8Array(map.N * map.N); C.spot[p] = new Uint8Array(map.N * map.N);
  }
  return C;
};

G.applyState = function (C, s, me) {
  var now = performance.now(), seen = {};
  C.time = s.tm; C.winner = s.w;
  for (var i = 0; i < s.e.length; i++) {
    var a = s.e[i], id = a[0], e = C.byId[id];
    if (!e) { e = { id: id, t: G.TYPE_KEYS[a[1]], o: a[2], x: a[3], y: a[4], px: a[3], py: a[4], nx: a[3], ny: a[4], ang: a[6] / 100, hp: a[5], hit: 0 }; C.byId[id] = e; C.ents.push(e); }
    e.px = e.x; e.py = e.y; e.nx = a[3]; e.ny = a[4]; e.t = G.TYPE_KEYS[a[1]];
    e.ang = a[6] / 100; e.hp = a[5]; e.hit = a[7] ? 0.15 : 0; e.bp = a[8] / 100; e.lv = a[9]; e.upg = a[10] / 100; e.ts = now;
    seen[id] = 1;
  }
  C.ents = C.ents.filter(function (e) { if (!seen[e.id]) { delete C.byId[e.id]; return false; } return true; });
  for (var f = 0; f < s.fx.length; f++) { var fx = s.fx[f]; fx.age = 0; C.fx.push(fx); }
  var P = C.players[me]; P.credits = s.me.cr; P.qc = s.me.qc; P.qp = s.me.qp; P.cap = s.me.cap; P.popCap = s.me.pc; P.shield = s.me.sh ? s.tm + s.me.sh : 0; P.reveal = s.me.rv ? s.tm + s.me.rv : 0;
  C.relics = (s.r || []).map(function (r) { return { id: r[0], k: G.RELIC_KEYS[r[1]], x: r[2], y: r[3] }; }); P.strikeCd = s.me.sc; P.rate = s.me.inc; if (s.me.ms) P.ms = { n: s.me.ms[0], ready: s.me.ms[1], cd: s.me.ms[2] };
  if (s.me.lv) { P.lvl = {}; P.res = {}; G.RES_KEYS.forEach(function (k, i) { P.lvl[k] = s.me.lv[i] || 0; P.res[k] = (s.me.rs && s.me.rs[i]) || 0; }); }
  for (var q = 0; q < s.st.length && q < C.players.length; q++) { C.players[q].lost = s.st[q][0]; C.players[q].killed = s.st[q][1]; C.players[q].out = !!s.st[q][2]; }
  // muralhas também bloqueiam no espelho (para a prévia de construção)
  var sol = C.map.solid, wa = C.map.wallAt;
  for (var z = 0; z < sol.length; z++) if (sol[z] >= 3) { sol[z] = 0; wa[z] = 0; }
  for (var zi = 0; zi < C.ents.length; zi++) { var we = C.ents[zi]; if (G.TYPES[we.t].wall) G.setWall(C.map, Math.floor(we.nx / G.TILE), Math.floor(we.ny / G.TILE), C.team[we.o], we.id); }
  if (s.v) {
    C.map.vents = s.v.map(function (v) { return { id: v[0], tx: v[1], ty: v[2], x: (v[1] + 0.5) * G.TILE, y: (v[2] + 0.5) * G.TILE, by: v[3] }; });
  }
  for (var m = 0; m < s.m.length; m++) C.msgs.push({ p: me, text: s.m[m], t: C.time });
  G.updateVision(C);
};

// interpola posições entre dois pacotes para movimento suave
G.lerpMirror = function (C) {
  var now = performance.now();
  for (var i = 0; i < C.ents.length; i++) {
    var e = C.ents[i], k = Math.min(1, (now - e.ts) / 100);
    e.x = e.px + (e.nx - e.px) * k; e.y = e.py + (e.ny - e.py) * k;
  }
};
