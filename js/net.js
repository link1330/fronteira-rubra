// Multijogador online: conexão direta entre os dois navegadores (WebRTC via PeerJS).
// O anfitrião roda a simulação; o convidado envia comandos e recebe o estado ~10x/s.
var G = window.G || (window.G = {});

G.Net = {
  peer: null, conn: null, role: null, code: null,
  PREFIX: 'fronteira-rubra-v1-',
  ICE: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] },

  available: function () { return typeof window.Peer === 'function'; },

  newCode: function () {
    var a = 'abcdefghjkmnpqrstuvwxyz23456789', s = '';
    for (var i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  },

  link: function (code) { return location.origin + location.pathname + '#sala-' + code; },

  // h: { status(text), open(), msg(obj), close(reason) }
  host: function (h) {
    var self = this; self.role = 'host'; self.code = self.newCode(); self.h = h;
    self.peer = new Peer(self.PREFIX + self.code, { config: self.ICE, debug: 0 });
    self.peer.on('open', function () { h.status('waiting'); });
    self.peer.on('connection', function (c) {
      if (self.conn && self.conn.open) { c.on('open', function () { c.send({ k: 'full' }); setTimeout(function () { c.close(); }, 300); }); return; }
      self.bind(c);
    });
    self.peer.on('error', function (err) {
      if (err.type === 'unavailable-id') { self.peer.destroy(); self.host(h); return; }
      h.close(G.Net.errText(err));
    });
    self.peer.on('disconnected', function () { if (self.peer && !self.peer.destroyed) self.peer.reconnect(); });
  },

  join: function (code, h) {
    var self = this; self.role = 'guest'; self.code = code; self.h = h;
    self.peer = new Peer({ config: self.ICE, debug: 0 });
    self.peer.on('open', function () {
      h.status('connecting');
      var c = self.peer.connect(self.PREFIX + code, { reliable: true, serialization: 'json' });
      self.bind(c);
      setTimeout(function () { if (!self.conn || !self.conn.open) h.close('Não foi possível conectar ao anfitrião. Confira se ele ainda está com a partida aberta.'); }, 20000);
    });
    self.peer.on('error', function (err) { h.close(G.Net.errText(err)); });
  },

  bind: function (c) {
    var self = this;
    self.conn = c;
    c.on('open', function () { self.h.open(); });
    c.on('data', function (d) { self.h.msg(d); });
    c.on('close', function () { self.h.close('A conexão com o outro jogador caiu.'); });
    c.on('error', function () { self.h.close('Erro na conexão com o outro jogador.'); });
  },

  send: function (obj) { if (this.conn && this.conn.open) try { this.conn.send(obj); } catch (e) { } },

  stop: function () {
    try { if (this.conn) this.conn.close(); } catch (e) { }
    try { if (this.peer) this.peer.destroy(); } catch (e) { }
    this.conn = this.peer = null; this.role = null;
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
  var fx = S.newFx.map(function (f) { var o = {}; for (var k in f) if (k !== 'age') o[k] = typeof f[k] === 'number' ? Math.round(f[k] * 100) / 100 : f[k]; return o; });
  var msgs = S.msgs.slice(S.netMsgIdx || 0).filter(function (m) { return m.p === forP || m.p === -1; }).map(function (m) { return m.text; });
  S.netMsgIdx = S.msgs.length;
  var out = { k: 's', tm: Math.round(S.time * 100) / 100, w: S.winner, e: e, fx: fx, m: msgs,
    me: { cr: Math.floor(P.credits), qc: P.qc, qp: P.qp, cap: P.cap, pc: P.popCap, sh: Math.max(0, Math.round((P.shield || 0) - S.time)), rv: Math.max(0, Math.round((P.reveal || 0) - S.time)), sc: Math.round(P.strikeCd), inc: P.rate || 0 },
    st: [S.players[0].lost, S.players[0].killed, S.players[1].lost, S.players[1].killed] };
  out.r = (S.relics || []).map(function (r) { return [r.id, G.RELIC_KEYS.indexOf(r.k), Math.round(r.x), Math.round(r.y)]; });
  if (full) out.v = S.map.vents.map(function (v) { return [v.id, v.tx, v.ty, v.by]; });
  return out;
};

// O convidado monta um "estado espelho" com a mesma forma do estado real, para reaproveitar o desenho.
G.newMirror = function (init) {
  var map = G.makeMap(init.seed, init.biome);
  var C = { map: map, ents: [], byId: {}, players: [], fx: [], time: 0, winner: -1, msgs: [], vis: [null, null], spot: [null, null], explored: [null, null], mirror: true, shells: [], strikes: [] };
  for (var p = 0; p < 2; p++) {
    C.players.push({ f: init.factions[p], credits: 0, qc: {}, qp: {}, cap: G.CAP_BASE, popCap: G.POP_BASE, strikeCd: 0, rate: 0, lost: 0, killed: 0 });
    C.explored[p] = new Uint8Array(map.N * map.N);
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
  C.relics = (s.r || []).map(function (r) { return { id: r[0], k: G.RELIC_KEYS[r[1]], x: r[2], y: r[3] }; }); P.strikeCd = s.me.sc; P.rate = s.me.inc;
  C.players[0].lost = s.st[0]; C.players[0].killed = s.st[1]; C.players[1].lost = s.st[2]; C.players[1].killed = s.st[3];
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
