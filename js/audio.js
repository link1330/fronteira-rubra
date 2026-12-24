// Efeitos sonoros sintetizados (sem arquivos de áudio).
var G = window.G || (window.G = {});

G.Snd = {
  ctx: null, on: true, last: {},
  init: function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = 0.35; this.master.connect(this.ctx.destination); } catch (e) { this.ctx = null; }
  },
  play: function (kind, vol) {
    if (!this.on || !this.ctx) return;
    var now = this.ctx.currentTime, gap = { shot: 0.05, zap: 0.06, boom: 0.08, big: 0.2, alert: 0.8, click: 0.03, build: 0.1, land: 0.5 }[kind] || 0.05;
    if (this.last[kind] && now - this.last[kind] < gap) return;
    this.last[kind] = now;
    var c = this.ctx, g = c.createGain(), v = (vol || 1);
    g.connect(this.master);
    if (kind === 'shot' || kind === 'zap') {
      var o = c.createOscillator(); o.type = kind === 'zap' ? 'sawtooth' : 'square';
      o.frequency.setValueAtTime(kind === 'zap' ? 520 : 900, now); o.frequency.exponentialRampToValueAtTime(kind === 'zap' ? 180 : 300, now + 0.08);
      g.gain.setValueAtTime(0.08 * v, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      o.connect(g); o.start(now); o.stop(now + 0.1);
    } else if (kind === 'boom' || kind === 'big') {
      var len = kind === 'big' ? 1.0 : 0.45, buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
      var s = c.createBufferSource(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'big' ? 500 : 900;
      s.buffer = buf; s.connect(f); f.connect(g); g.gain.value = (kind === 'big' ? 0.5 : 0.25) * v; s.start(now);
    } else if (kind === 'land') { // cápsula descendo: chiado de turbina + impacto
      var ln = 2.2, bf = c.createBuffer(1, Math.floor(c.sampleRate * ln), c.sampleRate), dd = bf.getChannelData(0);
      for (var j = 0; j < dd.length; j++) { var tt = j / dd.length; dd[j] = (Math.random() * 2 - 1) * (tt < 0.8 ? tt * 0.6 : (1 - tt) * 4 + 0.3) + (tt > 0.8 && tt < 0.83 ? (Math.random() * 2 - 1) * 2 : 0); }
      var sl = c.createBufferSource(), fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 0.7;
      fl.frequency.setValueAtTime(2200, now); fl.frequency.exponentialRampToValueAtTime(300, now + 1.8);
      sl.buffer = bf; sl.connect(fl); fl.connect(g); g.gain.value = 0.35 * v; sl.start(now);
    } else if (kind === 'alert') {
      [660, 880].forEach(function (fr, k) { var o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = fr; var g2 = c.createGain(); g2.gain.setValueAtTime(0.0001, now + k * 0.16); g2.gain.exponentialRampToValueAtTime(0.12, now + k * 0.16 + 0.02); g2.gain.exponentialRampToValueAtTime(0.0001, now + k * 0.16 + 0.15); o2.connect(g2); g2.connect(G.Snd.master); o2.start(now + k * 0.16); o2.stop(now + k * 0.16 + 0.16); });
    } else {
      var o3 = c.createOscillator(); o3.type = 'sine'; o3.frequency.setValueAtTime(kind === 'build' ? 440 : 700, now); o3.frequency.exponentialRampToValueAtTime(kind === 'build' ? 880 : 900, now + 0.06);
      g.gain.setValueAtTime(0.06, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.08); o3.connect(g); o3.start(now); o3.stop(now + 0.09);
    }
  }
};

// Música ambiente: vento do deserto e um acorde grave e lento (sintetizado)
G.Snd.ambient = function (on) {
  var S = G.Snd; if (!S.ctx) return;
  if (S.amb) { try { S.amb.forEach(function (n) { n.stop(); }); } catch (e) { } S.amb = null; }
  if (!on || !S.on) return;
  var c = S.ctx, out = c.createGain(); out.gain.value = 0.22; out.connect(S.master);
  var len = 4, buf = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = buf.getChannelData(0), last = 0;
  for (var i = 0; i < d.length; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = last * 6; }
  var wind = c.createBufferSource(); wind.buffer = buf; wind.loop = true;
  var wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 500;
  var lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 300; lfo.connect(lg); lg.connect(wf.frequency);
  wind.connect(wf); wf.connect(out);
  var nodes = [wind, lfo];
  [55, 82.4, 130.8].forEach(function (fr, k) {
    var o = c.createOscillator(), og = c.createGain(), l2 = c.createOscillator(), l2g = c.createGain();
    o.type = k === 2 ? 'triangle' : 'sine'; o.frequency.value = fr; og.gain.value = 0.05;
    l2.frequency.value = 0.05 + k * 0.03; l2g.gain.value = 0.04; l2.connect(l2g); l2g.connect(og.gain);
    o.connect(og); og.connect(out); o.start(); l2.start(); nodes.push(o, l2);
  });
  wind.start(); lfo.start();
  S.amb = nodes;
};

// Vozes em português (síntese de voz do próprio navegador/celular)
G.Voice = {
  last: 0, lastEv: {},
  LINES: {
    humano: {
      move: ['Entendido', 'Em movimento', 'A caminho', 'Positivo', 'Indo pra lá'],
      attack: ['Atacando!', 'Fogo à vontade!', 'Alvo na mira!', 'Pra cima deles!'],
      deploy: ['Instalando', 'Montando posição'],
      ready: ['Unidade pronta', 'Pronto para o combate', 'Reforço a postos', 'Às ordens, comandante']
    },
    alien: {
      move: ['O enxame obedece', 'Rastejando', 'Sim, mãe', 'Seguimos'],
      attack: ['Devorar!', 'Caçar!', 'Destruir a carne!', 'Ataquem!'],
      deploy: ['Enraizando', 'Criando raízes'],
      ready: ['Nova cria', 'O ninho gerou mais um', 'Eclodiu']
    }
  },
  EVENTS: [
    [/Base sob ataque/, 'Base sob ataque!', 'O ninho está ferido!'],
    [/melhorad/, 'Melhoria concluída', 'Evolução concluída'],
    [/ pronto./, 'Construção concluída', 'O ninho cresceu'],
    [/capturou uma relíquia/, 'O inimigo pegou uma relíquia antiga', 'O inimigo pegou uma relíquia'],
    [/Relíquia/, 'Relíquia antiga encontrada!', 'Relíquia encontrada!'],
    [/erupção/, 'Nova fenda de éter detectada', 'Nova fenda de éter'],
    [/extrator foi destruído/, 'Perdemos um extrator', 'Perdemos um sifão'],
    [/mina inimiga/, 'Cuidado, mina inimiga!', 'Armadilha!'],
    [/Alerta/, 'Ataque especial chegando!', 'Perigo vindo do céu!'],
    [/Construa mais|Limite/, 'Precisamos de mais energia', 'Precisamos de mais glândulas'],
    [/insuficiente/, 'Energia insuficiente', 'Biomassa insuficiente']
  ],
  voice: null,
  pick: function () {
    if (!window.speechSynthesis) return null;
    if (this.voice) return this.voice;
    var vs = speechSynthesis.getVoices();
    this.voice = vs.filter(function (v) { return /pt.BR/i.test(v.lang); })[0] || vs.filter(function (v) { return /^pt/i.test(v.lang); })[0] || null;
    return this.voice;
  },
  say: function (text, f, prio) {
    if (!G.Snd.on || !window.speechSynthesis) return;
    var alien = G.FACTIONS[f] && G.FACTIONS[f].kind === 'alien', self = this;
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR'; var v = this.pick(); if (v) u.voice = v;
    // humanos: voz de rádio/robô (tom fixo e mais grave, ritmo marcado); alienígenas: bem grave e arrastada
    u.pitch = alien ? 0.05 : 0.55; u.rate = alien ? 0.78 : 1.0; u.volume = 0.9;
    if (prio) speechSynthesis.cancel(); else if (speechSynthesis.speaking) return;
    var kind = alien ? 'alien' : 'robo', layer = null, t0 = 0;
    u.onstart = function () { t0 = performance.now(); self.fxEdge(kind, true); layer = self.fxLayer(kind, 0.4 + text.length * 0.09); };
    u.onboundary = function () { self.fxWord(kind); };
    u.onend = u.onerror = function () { if (layer) layer.stop(); layer = null; if (t0) self.fxEdge(kind, false); t0 = 0; };
    speechSynthesis.speak(u);
  },
  // O navegador não deixa passar a voz sintetizada por filtros de áudio, então o efeito é uma camada sonora tocada junto:
  // robô = clique de rádio, chiado e zumbido metálico com bipes nas sílabas; alien = rosnado grave borbulhante e estalos.
  fxEdge: function (kind, start) {
    var S = G.Snd, c = S.ctx; if (!S.on || !c) return;
    var t = c.currentTime, g = c.createGain(); g.connect(S.master);
    if (kind === 'robo') {
      var o = c.createOscillator(); o.type = 'square'; o.frequency.value = start ? 1650 : 1100;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g); o.start(t); o.stop(t + 0.08);
    }
    var n = c.createBufferSource(); n.buffer = S.noise || (S.noise = this.mkNoise(c)); var bp = c.createBiquadFilter();
    bp.type = kind === 'robo' ? 'bandpass' : 'lowpass'; bp.frequency.value = kind === 'robo' ? 2400 : 500;
    var g2 = c.createGain(); g2.gain.setValueAtTime(kind === 'robo' ? 0.12 : 0.18, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'robo' ? 0.09 : 0.35));
    n.connect(bp); bp.connect(g2); g2.connect(S.master); n.start(t); n.stop(t + 0.4);
  },
  fxLayer: function (kind, dur) {
    var S = G.Snd, c = S.ctx; if (!S.on || !c) return null;
    var t = c.currentTime, out = c.createGain(), nodes = [];
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(1, t + 0.05); out.connect(S.master);
    function osc(type, f) { var o = c.createOscillator(); o.type = type; o.frequency.value = f; nodes.push(o); return o; }
    if (kind === 'robo') {
      var buzz = osc('sawtooth', 92), bf = c.createBiquadFilter(), bg = c.createGain(); bf.type = 'bandpass'; bf.frequency.value = 900; bf.Q.value = 3; bg.gain.value = 0.035;
      buzz.connect(bf); bf.connect(bg); bg.connect(out);
      var hiss = c.createBufferSource(); hiss.buffer = S.noise || (S.noise = this.mkNoise(c)); hiss.loop = true; nodes.push(hiss);
      var hf = c.createBiquadFilter(), hg = c.createGain(); hf.type = 'highpass'; hf.frequency.value = 3200; hg.gain.value = 0.025; hiss.connect(hf); hf.connect(hg); hg.connect(out);
    } else {
      var gr = osc('sawtooth', 46), gf = c.createBiquadFilter(), gg = c.createGain(), lfo = osc('sine', 7.5), lg = c.createGain();
      gf.type = 'lowpass'; gf.frequency.value = 260; gg.gain.value = 0.06; lg.gain.value = 0.05;
      lfo.connect(lg); lg.connect(gg.gain); gr.connect(gf); gf.connect(gg); gg.connect(out);
      var sub = osc('sine', 31), sg = c.createGain(); sg.gain.value = 0.05; sub.connect(sg); sg.connect(out);
    }
    nodes.forEach(function (n) { n.start(t); n.stop(t + dur + 4); });
    var done = false;
    function stop() { if (done) return; done = true; var e = c.currentTime; out.gain.cancelScheduledValues(e); out.gain.setValueAtTime(out.gain.value || 0.5, e); out.gain.exponentialRampToValueAtTime(0.0001, e + 0.12); nodes.forEach(function (n) { try { n.stop(e + 0.15); } catch (x) { } }); }
    setTimeout(stop, (dur + 3) * 1000);
    return { stop: stop };
  },
  fxWord: function (kind) {
    var S = G.Snd, c = S.ctx; if (!S.on || !c) return;
    var t = c.currentTime, g = c.createGain(); g.connect(S.master);
    if (kind === 'robo') {
      var o = c.createOscillator(); o.type = 'square'; o.frequency.value = 600 + Math.random() * 900;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      o.connect(g); o.start(t); o.stop(t + 0.05);
    } else {
      var n = c.createBufferSource(); n.buffer = S.noise || (S.noise = this.mkNoise(c)); var f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 2200; f.Q.value = 8;
      g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      n.connect(f); f.connect(g); n.start(t, Math.random()); n.stop(t + 0.06);
    }
  },
  mkNoise: function (c) { var b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; },
  ack: function (f, kind) {
    var now = performance.now(); if (now - this.last < (kind === 'ready' ? 2500 : 1300)) return; this.last = now;
    var L = this.LINES[G.FACTIONS[f].kind === 'alien' ? 'alien' : 'humano'][kind]; if (!L) return;
    this.say(L[Math.floor(Math.random() * L.length)], f, false);
  },
  event: function (f, text) {
    for (var i = 0; i < this.EVENTS.length; i++) {
      var e = this.EVENTS[i]; if (!e[0].test(text)) continue;
      var now = performance.now(); if (this.lastEv[i] && now - this.lastEv[i] < 8000) return; this.lastEv[i] = now;
      this.say(G.FACTIONS[f].kind === 'alien' ? e[2] : e[1], f, true); return;
    }
  }
};
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = function () { G.Voice.voice = null; };
