// Voz na sala online: cada jogador pode abrir o microfone e todos da sala escutam.
// Usa as chamadas de áudio do PeerJS em malha: quem fala liga para cada um dos outros (só envia), e quem recebe só escuta.
// O anfitrião manda para todos a lista de ids da sala ('vp'), assim os convidados também se ouvem entre si.
var G = window.G || (window.G = {});
G.Talk = {
  on: false, stream: null, out: {}, audios: {}, peers: [], talk: {}, _peer: null,

  // chamado sempre que uma conexão PeerJS nova é criada (anfitrião ou convidado)
  attach: function (peer) {
    var self = this; self._peer = peer; self.out = {}; self.peers = []; setTimeout(function () { self.paint(); }, 0);
    peer.on('call', function (call) {
      if (!call.metadata || !call.metadata.v) return;
      try { call.answer(); } catch (e) { return; }
      call.on('stream', function (s) { self.play(call.peer, s); });
      call.on('close', function () { self.unplay(call.peer); });
      call.on('error', function () { self.unplay(call.peer); });
    });
  },
  play: function (id, s) {
    var a = this.audios[id];
    if (!a) { a = this.audios[id] = document.createElement('audio'); a.autoplay = true; a.setAttribute('playsinline', ''); a.style.display = 'none'; document.body.appendChild(a); }
    a.srcObject = s; var p = a.play(); if (p && p.catch) p.catch(function () { });
    this.meter(id, s); this.paint();
  },
  unplay: function (id) {
    var a = this.audios[id]; if (a) { a.srcObject = null; a.remove(); delete this.audios[id]; }
    delete this.talk[id]; this.paint();
  },
  // nível do som de quem fala, para acender o indicador
  meter: function (id, s) {
    var self = this;
    try {
      var ctx = self.ctx || (self.ctx = new (window.AudioContext || window.webkitAudioContext)());
      if (ctx.state === 'suspended') ctx.resume();
      var an = ctx.createAnalyser(); an.fftSize = 256; ctx.createMediaStreamSource(s).connect(an);
      var buf = new Uint8Array(an.fftSize);
      var tick = function () {
        if (!self.audios[id] && id !== 'me') return;
        if (id === 'me' && !self.on) { delete self.talk.me; self.paint(); return; }
        an.getByteTimeDomainData(buf); var m = 0; for (var i = 0; i < buf.length; i += 4) m = Math.max(m, Math.abs(buf[i] - 128));
        var t = m > 14; if (t !== !!self.talk[id]) { if (t) self.talk[id] = 1; else delete self.talk[id]; self.paint(); }
        setTimeout(tick, 120);
      };
      tick();
    } catch (e) { }
  },

  // lista de ids da sala (sem o próprio)
  setPeers: function (ids) {
    var me = this._peer && this._peer.id;
    this.peers = (ids || []).filter(function (x) { return typeof x === 'string' && x && x !== me; }).slice(0, 4);
    for (var id in this.out) if (this.peers.indexOf(id) < 0) { try { this.out[id].close(); } catch (e) { } delete this.out[id]; }
    this.sync();
  },
  roomIds: function () {
    var N = G.Net, ids = [];
    if (N.role === 'host') { if (N.peer) ids.push(N.peer.id); for (var g in N.conns || {}) { var c = N.conns[g].c; if (c && c.open && c.peer) ids.push(c.peer); } }
    return ids;
  },
  // anfitrião: avisa todos quem está na sala (chamado no batimento de 2 s)
  share: function () {
    if (G.Net.role !== 'host') return;
    var ids = this.roomIds(); this.setPeers(ids);
    G.Net.send({ k: 'vp', ids: ids });
  },
  sync: function () {
    var self = this, peer = self._peer; if (!self.on || !self.stream || !peer || peer.destroyed) return;
    self.peers.forEach(function (id) {
      var c = self.out[id]; if (c && c.open !== false && !c._dead) return;
      try {
        var call = peer.call(id, self.stream, { metadata: { v: 1 } }); if (!call) return;
        self.out[id] = call;
        var drop = function () { call._dead = 1; if (self.out[id] === call) delete self.out[id]; };
        call.on('close', drop); call.on('error', drop);
      } catch (e) { }
    });
  },

  toggle: function () {
    var self = this;
    if (self.on) { self.mic(false); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { self.say('Este navegador não deixa usar o microfone.'); return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
      self.stream = s; self.on = true; self.sync(); self.meter('me', s); self.paint();
      self.say('Microfone ligado: todos da sala escutam você.');
    }).catch(function () { self.say('Sem permissão para o microfone. Libere nas configurações do navegador.'); });
  },
  mic: function (on) {
    if (on) return;
    this.on = false;
    for (var id in this.out) { try { this.out[id].close(); } catch (e) { } }
    this.out = {};
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    this.stream = null; delete this.talk.me; this.paint();
  },
  stop: function () {
    this.mic(false);
    for (var id in this.audios) this.unplay(id);
    this.peers = []; this._peer = null; this.talk = {}; this.paint();
  },
  say: function (t) { if (G.App && G.App.toast) G.App.toast(t); },

  // botões de microfone (sala e partida)
  paint: function () {
    var online = G.Net.role === 'host' || G.Net.role === 'guest';
    var others = 0; for (var k in this.talk) if (k !== 'me') others++;
    var html = (this.on ? G.ICON.mic : G.ICON.micOff);
    document.querySelectorAll('.micb').forEach(function (b) {
      b.hidden = !online; b.innerHTML = html + (b.dataset.lbl ? '<span>' + (G.Talk.on ? 'Microfone ligado' : 'Ligar microfone') + '</span>' : '');
      b.classList.toggle('on', G.Talk.on); b.classList.toggle('talk', !!G.Talk.talk.me);
    });
    var ind = document.getElementById('voiceInd');
    if (ind) { ind.hidden = !online || !others; ind.innerHTML = G.ICON.sound + '<span>' + (others > 1 ? others + ' falando' : 'falando') + '</span>'; }
  }
};
