// Simulação: entidades, ordens, combate, economia, dia/noite, vitória.
// Roda no anfitrião (ou no modo solo). O cliente online só desenha o que recebe.
var G = window.G || (window.G = {});

G.newGame = function (o) {
  var np = o.factions.length, map = G.makeMap(o.seed, o.biome, np, o.size);
  var S = {
    map: map, ents: [], byId: {}, nextId: 1, tick: 0, time: o.startTime || 20,
    players: [], fx: [], newFx: [], shells: [], strikes: [], winner: -1, msgs: [],
    mission: o.mission || null, vis: [], spot: [], explored: [], lastVent: 0,
    team: o.teams ? o.teams.slice() : o.factions.map(function (f, i) { return i; })
  };
  for (var p = 0; p < np; p++) {
    S.players.push({ f: o.factions[p], name: o.names ? o.names[p] : '', credits: o.credits ? o.credits[p] : G.START_CREDITS, queue: [], prog: 0,
      strikeCd: 0, hq: 0, income: 1, ai: o.ai && o.ai[p] ? o.ai[p] : null, lost: 0, killed: 0 });
    S.explored[p] = new Uint8Array(map.N * map.N); S.vis[p] = new Uint8Array(map.N * map.N); S.spot[p] = new Uint8Array(map.N * map.N);
  }
  for (p = 0; p < np; p++) {
    var b = map.bases[p], fac = G.FACTIONS[o.factions[p]];
    var hq = G.spawn(S, fac.hq, p, (b.x + 0.5) * G.TILE, (b.y + 0.5) * G.TILE);
    S.players[p].hq = hq.id;
    var mods = (o.structures && o.structures[p]) || ['power'];
    for (var mi = 0; mi < mods.length; mi++) { var mt = G.typeOf(o.factions[p], mods[mi]), sp = G.findSpot(S, p, mt); if (sp) G.spawn(S, mt, p, sp.x, sp.y); }
    var army = (o.armies && o.armies[p]) || ['inf', 'inf', 'inf', 'ext'];
    for (var i = 0; i < army.length; i++) {
      var ang = (i / army.length) * Math.PI * 2 + p * Math.PI, d = 70 + (i % 3) * 14;
      var mc = map.N * G.TILE / 2, dirx = Math.sign(mc - hq.x) || 1, diry = Math.sign(mc - hq.y) || 1;
      var u = G.spawn(S, G.typeOf(o.factions[p], army[i]), p, hq.x + dirx * 40 + Math.cos(ang) * d, hq.y + diry * 40 + Math.sin(ang) * d);
      if (G.TYPES[u.t].deploy && army[i] === 'tower') G.deploy(S, u, true);
    }
  }
  G.placeRelics(S);
  G.updateVision(S); G.econ(S);
  return S;
};

G.spawn = function (S, t, o, x, y) {
  var T = G.TYPES[t];
  var e = { id: S.nextId++, t: t, o: o, x: x, y: y, hp: T.hp, ang: o === 0 ? 0.8 : -2.3, cd: 0, order: null, path: null,
    target: 0, repath: 0, scan: S.nextId % 5, hit: 0, vent: 0, bp: 1, lv: 1 };
  if (T.module || T.role === 'hq') { e.q = []; e.prog = 0; }
  if (T.wall && S.team) G.setWall(S.map, Math.floor(x / G.TILE), Math.floor(y / G.TILE), S.team[o], e.id);
  S.ents.push(e); S.byId[e.id] = e;
  return e;
};

G.enemyOf = function (p) { return 1 - p; };
G.foe = function (S, a, b) { return S.team[a] !== S.team[b]; };
G.teamOf = function (S, p) { return S.team[p]; };
// avisa todos os adversários de p
G.msgFoes = function (S, p, text) { for (var q = 0; q < S.players.length; q++) if (G.foe(S, p, q)) G.msg(S, q, text); };
// base inimiga viva mais próxima de p
G.nearestFoeBase = function (S, p, x, y) {
  var best = null, bd = 1e18;
  for (var q = 0; q < S.players.length; q++) {
    if (!G.foe(S, p, q) || S.players[q].out) continue;
    var h = S.byId[S.players[q].hq], b = S.map.bases[q];
    var hx = h ? h.x : (b.x + 0.5) * G.TILE, hy = h ? h.y : (b.y + 0.5) * G.TILE, d = Math.hypot(hx - x, hy - y);
    if (d < bd) { bd = d; best = { x: hx, y: hy, p: q }; }
  }
  return best;
};
G.isNight = function (S) { return (S.time % G.DAY) >= G.DAY / 2; };
G.dayPhase = function (S) { return (S.time % G.DAY) / G.DAY; }; // 0..1 (0.5 = anoitecer)
G.favored = function (S, o) { var f = G.FACTIONS[S.players[o].f].favored; return (f === 'night') === G.isNight(S); };
G.visionOf = function (S, e) { var T = G.TYPES[e.t]; return T.vision * (G.favored(S, e.o) ? 1.15 : 0.85); };

G.msg = function (S, p, text) { S.msgs.push({ p: p, text: text, t: S.time }); };
G.addFx = function (S, fx) { fx.age = 0; S.fx.push(fx); S.newFx.push(fx); };

// ---------- comandos (todas as ações dos jogadores passam por aqui) ----------
G.issue = function (S, p, c) {
  if (S.winner >= 0) return;
  var pl = S.players[p], fac = G.FACTIONS[pl.f];
  var units = [];
  if (c.ids) for (var i = 0; i < c.ids.length; i++) { var e = S.byId[c.ids[i]]; if (e && e.o === p && e.hp > 0 && !G.TYPES[e.t].building) units.push(e); }
  switch (c.c) {
    case 'build': {
      if (fac.units.indexOf(c.t) < 0) return;
      var T = G.TYPES[c.t], pr = G.producers(S, p, c.t);
      if (!pr.length) { G.msg(S, p, G.needText(S, p, c.t)); return; }
      if (pl.credits < T.cost) return;
      var qn = 0; for (var qi = 0; qi < S.ents.length; qi++) { var qe = S.ents[qi]; if (qe.o === p && qe.hp > 0 && qe.q) qn += qe.q.length; }
      if (G.popOf(S, p) + qn >= pl.popCap) { G.msg(S, p, pl.popCap >= G.POP ? 'Limite máximo de unidades atingido.' : 'Limite de unidades: construa mais ' + G.TYPES[G.typeOf(pl.f, 'power')].name + ' ou melhore o ' + G.TYPES[G.typeOf(pl.f, 'barr')].name + '.'); return; }
      pr.sort(function (a, b) { return a.q.length - b.q.length; });
      if (pr[0].q.length >= 6) return;
      pl.credits -= T.cost; pr[0].q.push(c.t);
      return;
    }
    case 'cancel': {
      for (var ci = S.ents.length - 1; ci >= 0; ci--) {
        var ce = S.ents[ci]; if (ce.o !== p || ce.hp <= 0 || !ce.q) continue;
        var k = ce.q.lastIndexOf(c.t); if (k < 0) continue;
        pl.credits += G.TYPES[c.t].cost; ce.q.splice(k, 1); if (k === 0) ce.prog = 0;
        return;
      }
      return;
    }
    case 'place': {
      if (!fac.modules || fac.modules.indexOf(c.t) < 0) return;
      var MT = G.TYPES[c.t];
      if (pl.credits < MT.cost) { if (!pl.ai) G.msg(S, p, 'Energia insuficiente.'); return; }
      var why = G.canPlace(S, p, c.t, c.x, c.y);
      if (why) { G.msg(S, p, why); return; }
      pl.credits -= MT.cost;
      var nb = G.spawn(S, c.t, p, c.x, c.y); nb.bp = 0.001; nb.hp = Math.max(1, MT.hp * 0.1);
      G.addFx(S, { k: 'land', x: c.x, y: c.y, f: pl.f, o: p, life: 2.2 });
      return;
    }
    case 'wall': {
      var WT = G.TYPES[c.t]; if (!WT || !WT.wall || fac.modules.indexOf(c.t) < 0) return;
      var tl = G.wallLine(c.x0, c.y0, c.x1, c.y1), made = 0, why2 = '';
      for (var wi = 0; wi < tl.length; wi++) {
        if (pl.credits < WT.cost) { why2 = 'Energia insuficiente.'; break; }
        var wx = (tl[wi][0] + 0.5) * G.TILE, wy = (tl[wi][1] + 0.5) * G.TILE, wr = G.canPlace(S, p, c.t, wx, wy);
        if (wr) { why2 = why2 || wr; continue; }
        pl.credits -= WT.cost; made++;
        var wb = G.spawn(S, c.t, p, wx, wy); wb.bp = 0.001; wb.hp = Math.max(1, WT.hp * 0.1);
      }
      if (made) G.addFx(S, { k: 'land', x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2, f: pl.f, o: p, life: 1.2, wall: 1 });
      if (!made && why2 && !pl.ai) G.msg(S, p, why2);
      return;
    }
    case 'research': {
      var RK = G.RES[c.k]; if (!RK) return;
      if (!pl.res) pl.res = {}; if (!pl.lvl) pl.lvl = {};
      var cur = pl.lvl[c.k] || 0, why3 = G.resBlock(S, p, c.k);
      if (why3) { if (!pl.ai) G.msg(S, p, why3); return; }
      if (pl.credits < RK.cost[cur]) { if (!pl.ai) G.msg(S, p, 'Energia insuficiente.'); return; }
      pl.credits -= RK.cost[cur]; pl.res[c.k] = 0.001;
      return;
    }
    case 'upgrade': {
      var ub = S.byId[c.id], UT = ub && G.TYPES[ub.t];
      if (!ub || ub.o !== p || ub.hp <= 0 || !UT.up || ub.lv >= 2 || ub.bp < 1 || ub.upg) return;
      if (pl.credits < UT.up.cost) { if (!pl.ai) G.msg(S, p, 'Energia insuficiente.'); return; }
      pl.credits -= UT.up.cost; ub.upg = 0.001;
      return;
    }
    case 'move': case 'amove': case 'patrol': {
      var spots = G.formation(units.length, c.x, c.y);
      // ordena para que a unidade mais próxima pegue o ponto mais próximo
      for (var j = 0; j < units.length; j++) {
        var u = units[j];
        if (G.TYPES[u.t].building) continue;
        u.order = { k: c.c, x: spots[j].x, y: spots[j].y, ox: u.x, oy: u.y };
        u.target = 0; u.path = null; u.repath = 0;
      }
      return;
    }
    case 'attack': {
      var tg = S.byId[c.tid];
      if (!tg || !G.foe(S, tg.o, p)) return;
      for (var m = 0; m < units.length; m++) { units[m].order = { k: 'attack', tid: tg.id }; units[m].target = tg.id; units[m].path = null; units[m].repath = 0; }
      return;
    }
    case 'stop': {
      for (var n = 0; n < units.length; n++) { units[n].order = null; units[n].path = null; units[n].target = 0; }
      return;
    }
    case 'deploy': {
      for (var q = 0; q < units.length; q++) G.deploy(S, units[q], false);
      return;
    }
    case 'missile': {
      if (typeof c.x !== 'number' || typeof c.y !== 'number') return;
      var MS = G.MISSILE, N0 = S.map.N * G.TILE, mx = Math.max(0, Math.min(N0, c.x)), my = Math.max(0, Math.min(N0, c.y)), silo = null;
      for (var si = 0; si < S.ents.length; si++) { var se = S.ents[si]; if (se.o === p && se.hp > 0 && se.bp >= 1 && G.TYPES[se.t].role === 'silo' && !(se.mcd > 0)) { silo = se; break; } }
      if (!silo) { if (!pl.ai) G.msg(S, p, 'Nenhum silo pronto: espere recarregar.'); return; }
      if (pl.credits < MS.cost) { if (!pl.ai) G.msg(S, p, 'Energia insuficiente.'); return; }
      pl.credits -= MS.cost; silo.mcd = MS.cd;
      var md = Math.hypot(mx - silo.x, my - silo.y), dur = Math.max(2, md / MS.speed);
      S.shells.push({ x0: silo.x, y0: silo.y, x: mx, y: my, t: 0, dur: dur, o: p, dmg: MS.dmg, splash: MS.splash, f: pl.f, src: silo.id, big: 1 });
      G.addFx(S, { k: 'shell', x1: silo.x, y1: silo.y, x2: mx, y2: my, f: pl.f, big: 1, life: dur });
      G.addFx(S, { k: 'mark', x: mx, y: my, r: MS.splash, f: pl.f, life: dur });
      G.msgFoes(S, p, 'Alerta: míssil inimigo a caminho!');
      return;
    }
    case 'strike': {
      var st = fac.strike;
      if (pl.strikeCd > 0 || pl.credits < st.cost) return;
      pl.credits -= st.cost; pl.strikeCd = st.cd;
      S.strikes.push({ x: c.x, y: c.y, o: p, t: st.delay, f: pl.f });
      G.addFx(S, { k: 'mark', x: c.x, y: c.y, r: st.radius, f: pl.f, life: st.delay });
      G.msgFoes(S, p, 'Alerta: ataque inimigo chegando!');
      return;
    }
  }
};

// ---------- relíquias antigas espalhadas pelo mapa ----------
G.RELICS = {
  vida:   { name: 'Relíquia da Vida', text: 'cura todas as suas unidades', color: '#7dff9a' },
  escudo: { name: 'Relíquia do Escudo', text: 'suas tropas recebem metade do dano por 40 s', color: '#7ad8ff' },
  eter:   { name: 'Relíquia do Éter', text: '+500 de energia', color: '#ffb347' },
  visao:  { name: 'Relíquia da Visão', text: 'revela o mapa inteiro por 30 s', color: '#ffffff' },
  raio:   { name: 'Relíquia da Tempestade', text: 'raios atingem todos os inimigos à vista', color: '#c89bff' },
  colosso: { name: 'Relíquia do Colosso', text: 'um gigante desperta e luta por você', color: '#ffd23f', unique: true }
};
G.RELIC_KEYS = Object.keys(G.RELICS);
G.COLOSSO_AT = 300;
G.RELIC_RAND = G.RELIC_KEYS.filter(function (k) { return !G.RELICS[k].unique; });
G.placeRelics = function (S) {
  var m = S.map, N = m.N, r = G.rng((m.seed || 1) * 7 + 3), n = 0;
  S.relics = [];
  for (var tries = 0; tries < 400 && n < 3; tries++) {
    var tx = 8 + Math.floor(r() * (N - 16)), ty = 8 + Math.floor(r() * (N - 16));
    var cp = G.mirrors(m, tx, ty);
    if (!cp.every(function (q) { return G.isFree(m, q[0], q[1]); })) continue;
    var near = m.bases.some(function (b) { return Math.hypot(tx - b.x, ty - b.y) < 14; });
    var close = cp.some(function (q, qi) { return qi > 0 && Math.abs(tx - q[0]) + Math.abs(ty - q[1]) < 6; });
    if (near || close) continue;
    if (S.relics.some(function (q) { return Math.hypot(q.x / G.TILE - tx, q.y / G.TILE - ty) < 8; })) continue;
    var k = G.RELIC_RAND[Math.floor(r() * G.RELIC_RAND.length)];
    for (var ci = 0; ci < cp.length; ci++) S.relics.push({ id: S.relics.length + 1, k: k, x: (cp[ci][0] + 0.5) * G.TILE, y: (cp[ci][1] + 0.5) * G.TILE });
    n++;
  }
  // só uma Relíquia do Colosso por partida, no centro do mapa (mesma distância de todas as bases)
  var c0 = Math.floor(N / 2), best = null;
  for (var rr = 0; rr < 6 && !best; rr++) for (var oy = -rr; oy <= rr && !best; oy++) for (var ox = -rr; ox <= rr; ox++) if (G.isFree(m, c0 + ox, c0 + oy)) { best = [c0 + ox, c0 + oy]; break; }
  if (best) S.colosso = { id: 900, k: 'colosso', x: best[0] * G.TILE, y: best[1] * G.TILE }; // aparece aos 5 minutos
};
G.takeRelic = function (S, rl, p) {
  var pl = S.players[p], R = G.RELICS[rl.k];
  S.relics.splice(S.relics.indexOf(rl), 1);
  G.addFx(S, { k: 'relic', x: rl.x, y: rl.y, c: R.color, life: 1.2 });
  G.msg(S, p, R.name + ' encontrada: ' + R.text + '!');
  G.msgFoes(S, p, 'O inimigo capturou uma relíquia antiga!');
  if (rl.k === 'vida') S.ents.forEach(function (e) { if (e.o === p && e.hp > 0) e.hp = G.TYPES[e.t].hp; });
  else if (rl.k === 'escudo') pl.shield = S.time + 40;
  else if (rl.k === 'eter') pl.credits = Math.min(pl.cap || 9999, pl.credits + 500);
  else if (rl.k === 'visao') pl.reveal = S.time + 30;
  else if (rl.k === 'colosso') {
    var tt = G.FACTIONS[pl.f].kind === 'alien' ? 'nyx_titan' : 'aur_titan', ti = G.spawn(S, tt, p, rl.x, rl.y);
    G.addFx(S, { k: 'spawn', x: rl.x, y: rl.y, f: pl.f, o: p, u: 1, life: 1 });
    G.msg(S, p, G.TYPES[tt].name + ' despertou e está sob seu comando!');
    G.msgFoes(S, p, 'Alerta! O inimigo despertou um ' + G.TYPES[tt].name + ' no centro do mapa!');
    if (ti) ti.order = null;
  }
  else if (rl.k === 'raio') S.ents.forEach(function (e) {
    if (G.foe(S, e.o, p) && e.hp > 0 && G.seenBy(S, p, e)) { G.addFx(S, { k: 'bolt', x: e.x, y: e.y, life: 0.5 }); G.damage(S, e, G.TYPES[e.t].building ? 90 : 70, null); }
  });
};

// ---------- módulos da base ----------
// módulos prontos que podem produzir o tipo t
G.producers = function (S, p, t) {
  var need = G.PRODUCER[G.TYPES[t].role], out = [];
  if (!need) return out;
  for (var i = 0; i < S.ents.length; i++) {
    var e = S.ents[i]; if (e.o !== p || e.hp <= 0) continue;
    var T = G.TYPES[e.t];
    if (T.role === need[0] && e.bp >= 1 && e.lv >= need[1]) { if (!e.q) e.q = []; out.push(e); }
  }
  return out;
};
G.needText = function (S, p, t) {
  var need = G.PRODUCER[G.TYPES[t].role], f = S.players[p].f, nm = G.TYPES[G.typeOf(f, need[0])].name;
  return need[1] > 1 ? 'Melhore o módulo ' + nm + ' para liberar ' + G.TYPES[t].name + '.' : 'Construa um módulo ' + nm + ' para liberar ' + G.TYPES[t].name + '.';
};
// devolve '' se pode construir aqui, ou o motivo
G.canPlace = function (S, p, t, x, y) {
  var T = G.TYPES[t], N = S.map.N, r = T.size / 2, near = false;
  if (T.wall) return G.canWall(S, p, x, y);
  if (x < r + 32 || y < r + 32 || x > N * G.TILE - r - 32 || y > N * G.TILE - r - 32) return 'Fora da área de construção.';
  for (var ty = Math.floor((y - r) / G.TILE); ty <= Math.floor((y + r) / G.TILE); ty++)
    for (var tx = Math.floor((x - r) / G.TILE); tx <= Math.floor((x + r) / G.TILE); tx++)
      if (!G.isFree(S.map, tx, ty)) return 'O terreno aqui é acidentado demais.';
  for (var i = 0; i < S.ents.length; i++) {
    var e = S.ents[i]; if (e.hp <= 0) continue;
    var TE = G.TYPES[e.t], d = Math.hypot(e.x - x, e.y - y);
    if (TE.building && d < (TE.size + T.size) / 2 + 10) return 'Muito perto de outra estrutura.';
    if (e.o === p && TE.building && (TE.role === 'hq' || TE.module) && d < G.MOD_RANGE) near = true;
  }
  for (var v = 0; v < S.map.vents.length; v++) if (Math.hypot(S.map.vents[v].x - x, S.map.vents[v].y - y) < r + 20) return 'Não construa em cima de uma fenda de éter.';
  return near ? '' : 'Construa perto da sua base.';
};
G.canWall = function (S, p, x, y) {
  var N = S.map.N, tx = Math.floor(x / G.TILE), ty = Math.floor(y / G.TILE), cx = (tx + 0.5) * G.TILE, cy = (ty + 0.5) * G.TILE;
  if (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1) return 'Fora da área de construção.';
  if (S.map.solid[ty * N + tx]) return S.map.solid[ty * N + tx] >= 3 ? 'Já existe uma muralha aqui.' : 'O terreno aqui é acidentado demais.';
  if (!S.vis[p] || !S.vis[p][ty * N + tx]) return 'Só dá para erguer muralhas onde suas tropas enxergam.';
  for (var i = 0; i < S.ents.length; i++) {
    var e = S.ents[i]; if (e.hp <= 0) continue;
    var TE = G.TYPES[e.t];
    if (TE.building && !TE.wall && Math.hypot(e.x - cx, e.y - cy) < TE.size / 2 + 18) return 'Muito perto de outra estrutura.';
    if (!TE.building && !TE.air && Math.abs(e.x - cx) < 16 + TE.size / 2 - 4 && Math.abs(e.y - cy) < 16 + TE.size / 2 - 4) return 'Tem unidades no caminho.';
  }
  for (var v = 0; v < S.map.vents.length; v++) if (Math.hypot(S.map.vents[v].x - cx, S.map.vents[v].y - cy) < 30) return 'Não construa em cima de uma fenda de éter.';
  return '';
};
// tiles de uma linha reta (máx. 24) entre dois pontos do mundo
G.wallLine = function (x0, y0, x1, y1) {
  var T = G.TILE, ax = Math.floor(x0 / T), ay = Math.floor(y0 / T), bx = Math.floor(x1 / T), by = Math.floor(y1 / T);
  var nx = Math.abs(bx - ax), ny = Math.abs(by - ay), sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1, ix = 0, iy = 0, out = [[ax, ay]];
  // passos em L (sem diagonais) para a muralha não deixar frestas
  while ((ix < nx || iy < ny) && out.length < 24) {
    if ((0.5 + ix) / nx < (0.5 + iy) / ny) { ax += sx; ix++; } else { ay += sy; iy++; }
    out.push([ax, ay]);
  }
  return out;
};
// procura um lugar livre perto da base (usado pela IA e no início)
G.findSpot = function (S, p, t) {
  var hq = S.byId[S.players[p].hq]; if (!hq) return null;
  var c = S.map.N * G.TILE / 2, base = Math.atan2(c - hq.y, c - hq.x);
  for (var ring = 0; ring < 6; ring++) {
    var d = 85 + ring * 38;
    for (var k = 0; k < 14; k++) {
      var a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.42 + ring * 0.2;
      var x = hq.x + Math.cos(a) * d, y = hq.y + Math.sin(a) * d;
      if (!G.canPlace(S, p, t, x, y)) return { x: x, y: y };
    }
  }
  return null;
};
// limite de energia e de unidades conforme as usinas
G.econ = function (S) {
  for (var p = 0; p < S.players.length; p++) {
    var pl = S.players[p], n = 0, up = 0, qc = {}, qp = {};
    for (var i = 0; i < S.ents.length; i++) {
      var e = S.ents[i]; if (e.o !== p || e.hp <= 0) continue;
      var T = G.TYPES[e.t];
      if (T.role === 'power' && e.bp >= 1) n++;
      if (T.up && (e.lv || 1) >= 2) up++;
      if (e.q) for (var j = 0; j < e.q.length; j++) { qc[e.q[j]] = (qc[e.q[j]] || 0) + 1; if (j === 0) qp[e.q[0]] = Math.max(qp[e.q[0]] || 0, e.prog / G.TYPES[e.q[0]].build); }
    }
    pl.cap = G.CAP_BASE + n * G.POWER_CAP; pl.popCap = Math.min(G.POP, G.POP_BASE + n * G.POWER_POP + up * G.UP_POP); pl.qc = qc; pl.qp = qp;
    if (pl.credits > pl.cap) pl.credits = pl.cap;
  }
};

G.formation = function (n, x, y) {
  var out = [], sp = 32, cols = Math.ceil(Math.sqrt(n));
  for (var i = 0; i < n; i++) {
    var cx = (i % cols) - (cols - 1) / 2, cy = Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2;
    out.push({ x: x + cx * sp, y: y + cy * sp });
  }
  return out;
};

G.popOf = function (S, p) {
  var n = 0;
  for (var i = 0; i < S.ents.length; i++) { var e = S.ents[i]; if (e.o === p && e.hp > 0 && !G.TYPES[e.t].building) n++; }
  return n;
};

G.deploy = function (S, u, force) {
  var T = G.TYPES[u.t];
  if (!T.deploy) return false;
  if (T.role === 'ext') {
    var best = null, bd = 48;
    for (var i = 0; i < S.map.vents.length; i++) {
      var v = S.map.vents[i];
      if (v.by && S.byId[v.by] && S.byId[v.by].hp > 0) continue;
      var d = Math.hypot(v.x - u.x, v.y - u.y);
      if (d < bd) { bd = d; best = v; }
    }
    if (!best) { G.msg(S, u.o, 'O extrator precisa estar sobre uma fenda de éter livre.'); return false; }
    var b = G.morph(S, u, T.deploy, best.x, best.y);
    best.by = b.id; b.vent = best.id;
    return true;
  }
  // torre: não pode ficar colada em outro prédio
  for (var j = 0; j < S.ents.length; j++) {
    var e = S.ents[j];
    if (e !== u && e.hp > 0 && G.TYPES[e.t].building && Math.hypot(e.x - u.x, e.y - u.y) < 34 && !force) { G.msg(S, u.o, 'Muito perto de outra estrutura.'); return false; }
  }
  G.morph(S, u, T.deploy, u.x, u.y);
  return true;
};

G.morph = function (S, u, nt, x, y) {
  var frac = u.hp / G.TYPES[u.t].hp;
  u.hp = 0; u.dead = true; // remove o veículo sem contar como perda
  var b = G.spawn(S, nt, u.o, x, y);
  b.hp = Math.max(1, Math.round(G.TYPES[nt].hp * Math.max(0.5, frac)));
  G.addFx(S, { k: 'deploy', x: x, y: y, f: S.players[u.o].f, life: 0.6 });
  return b;
};

// ---------- visão / névoa ----------
G.updateVision = function (S) {
  var N = S.map.N, T = G.TILE, np = S.players.length;
  for (var p = 0; p < np; p++) {
    var vis = new Uint8Array(N * N), spot = new Uint8Array(N * N), ex = S.explored[p];
    for (var i = 0; i < S.ents.length; i++) {
      var e = S.ents[i];
      if (e.o !== p || e.hp <= 0) continue;
      var r = G.visionOf(S, e) / T, cx = e.x / T, cy = e.y / T, isScout = G.TYPES[e.t].role === 'scout';
      var x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(N - 1, Math.ceil(cx + r));
      var y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(N - 1, Math.ceil(cy + r));
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) { var k = y * N + x; vis[k] = 1; ex[k] = 1; if (isScout) spot[k] = 1; }
      }
    }
    if (S.players[p].reveal > S.time) { vis.fill(1); ex.fill(1); }
    S.vis[p] = vis; S.spot[p] = spot;
  }
  // aliados compartilham a visão
  if (np > 2) {
    var raw = S.vis.map(function (v) { return v.slice(); });
    for (var a = 0; a < np; a++) for (var b = 0; b < np; b++) {
      if (a === b || G.foe(S, a, b)) continue;
      var va = S.vis[a], vb = raw[b], ea = S.explored[a];
      for (var k2 = 0; k2 < va.length; k2++) if (vb[k2]) { va[k2] = 1; ea[k2] = 1; }
    }
  }
};

G.seenBy = function (S, p, e) {
  if (e.o === p || !G.foe(S, e.o, p)) return true;
  var N = S.map.N, tx = Math.floor(e.x / G.TILE), ty = Math.floor(e.y / G.TILE);
  if (tx < 0 || ty < 0 || tx >= N || ty >= N) return false;
  if (!S.vis[p][ty * N + tx]) return false;
  if (G.TYPES[e.t].hidden) { // minas enterradas: só aparecem bem de perto
    for (var i = 0; i < S.ents.length; i++) { var u = S.ents[i]; if (u.o === p && u.hp > 0 && !G.TYPES[u.t].building && Math.hypot(u.x - e.x, u.y - e.y) < 70) return true; }
    return false;
  }
  return true;
};
G.spottedBy = function (S, p, e) {
  var N = S.map.N, tx = Math.floor(e.x / G.TILE), ty = Math.floor(e.y / G.TILE);
  return !!(S.spot[p] && S.spot[p][ty * N + tx]);
};

// ---------- combate ----------
G.canHit = function (T, tgt) {
  var TT = G.TYPES[tgt.t];
  return TT.air ? !!T.hitAir : !!T.hitGround;
};
G.rangeVs = function (S, e, tgt) {
  var T = G.TYPES[e.t];
  if (T.spot && G.spottedBy(S, e.o, tgt)) return T.spot;
  return T.range;
};
G.distTo = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y) - G.TYPES[b.t].size * 0.5; };

G.acquire = function (S, e, radius) {
  var T = G.TYPES[e.t], best = null, bd = 1e9;
  for (var i = 0; i < S.ents.length; i++) {
    var t = S.ents[i];
    if (!G.foe(S, t.o, e.o) || t.hp <= 0 || !G.canHit(T, t) || !G.seenBy(S, e.o, t)) continue;
    var d = G.distTo(e, t);
    if (G.TYPES[t.t].wall) d += 160; // muralhas só quando não há coisa melhor
    if (d > radius) continue;
    if (T.minRange && d < T.minRange) continue;
    // prioriza unidades armadas a prédios passivos
    var TT = G.TYPES[t.t]; if (TT.building && !TT.dmg) d += 120; if (TT.role === 'hq') d += 60;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
};

G.fire = function (S, e, tgt) {
  var T = G.TYPES[e.t], fav = G.favored(S, e.o) ? 1.2 : 1;
  e.cd = T.rof; e.ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
  var f = S.players[e.o].f;
  if (T.shell) {
    var d = Math.hypot(tgt.x - e.x, tgt.y - e.y);
    var sh = { x0: e.x, y0: e.y, x: tgt.x, y: tgt.y, t: 0, dur: Math.max(0.6, d / 330), o: e.o, dmg: T.dmg * fav * (T.role === 'arty' && S.players[e.o].lvl ? 1 + (S.players[e.o].lvl.art || 0) * G.RES.art.step : 1), splash: T.splash, f: f, src: e.id };
    S.shells.push(sh);
    G.addFx(S, { k: 'shell', x1: e.x, y1: e.y, x2: tgt.x, y2: tgt.y, f: f, life: sh.dur });
  } else {
    G.damage(S, tgt, T.dmg * fav, e);
    G.addFx(S, { k: 'shot', x1: e.x, y1: e.y, x2: tgt.x + (Math.random() - 0.5) * 6, y2: tgt.y + (Math.random() - 0.5) * 6, f: f, heavy: T.dmg >= 18, life: 0.12 });
  }
};

// motivo para não poder pesquisar agora (ou null)
// silos do jogador: quantos prontos e quanto falta para o próximo
G.siloInfo = function (S, p) {
  var P = S.players[p]; if (S.mirror) return P.ms || { n: 0, ready: 0, cd: 0 };
  var n = 0, ready = 0, cd = 1e9;
  for (var i = 0; i < S.ents.length; i++) { var e = S.ents[i]; if (e.o !== p || e.hp <= 0 || e.bp < 1 || G.TYPES[e.t].role !== 'silo') continue; n++; if (!(e.mcd > 0)) ready++; else cd = Math.min(cd, e.mcd); }
  return { n: n, ready: ready, cd: ready ? 0 : (n ? cd : 0) };
};
G.resBlock = function (S, p, k) {
  var pl = S.players[p], RK = G.RES[k], cur = (pl.lvl && pl.lvl[k]) || 0;
  if (cur >= RK.max) return G.resName(pl.f, k) + ' já está no nível máximo.';
  if (pl.res && pl.res[k]) return G.resName(pl.f, k) + ' já está sendo pesquisado.';
  var barr = false, adv = false;
  for (var i = 0; i < S.ents.length; i++) { var e = S.ents[i], T = G.TYPES[e.t]; if (e.o !== p || e.hp <= 0 || e.bp < 1) continue; if (T.role === 'barr') barr = true; if ((T.role === 'barr' || T.role === 'fact') && (e.lv || 1) >= 2) adv = true; }
  if (RK.need === 'fact') { var fac = S.ents.some(function (e) { return e.o === p && e.hp > 0 && e.bp >= 1 && G.TYPES[e.t].role === 'fact'; }); if (!fac) return 'Construa uma ' + G.TYPES[G.typeOf(pl.f, 'fact')].name + ' para pesquisar.'; }
  else if (!barr) return 'Construa um ' + G.TYPES[G.typeOf(pl.f, 'barr')].name + ' para pesquisar.';
  if (cur >= 2 && !adv) return 'O nível 3 exige ' + G.TYPES[G.typeOf(pl.f, 'barr')].name + ' ou ' + G.TYPES[G.typeOf(pl.f, 'fact')].name + ' melhorado.';
  return null;
};
G.damage = function (S, tgt, amt, src) {
  if (tgt.hp <= 0) return;
  var owner = S.players[tgt.o];
  if (owner.shield > S.time) amt *= 0.5;
  if (src && src.o !== undefined && src.id !== undefined && S.players[src.o].lvl) amt *= 1 + (S.players[src.o].lvl.wpn || 0) * G.RES.wpn.step;
  if (owner.lvl && owner.lvl.arm && !G.TYPES[tgt.t].building) amt *= 1 - owner.lvl.arm * G.RES.arm.step;
  if (owner.lvl && owner.lvl.art && G.TYPES[tgt.t].role === 'arty') amt /= 1 + owner.lvl.art * G.RES.art.step; // artilharia mais resistente
  tgt.hp -= amt; tgt.hit = 0.15;
  if (G.TYPES[tgt.t].building && src && (!owner.alertT || S.time - owner.alertT > 25)) { owner.alertT = S.time; G.msg(S, tgt.o, 'Base sob ataque!'); }
  if (src && src.o !== undefined) tgt.lastAttacker = src.id;
  if (tgt.hp <= 0) {
    tgt.hp = 0;
    var TT = G.TYPES[tgt.t];
    G.addFx(S, { k: 'boom', x: tgt.x, y: tgt.y, r: TT.size * (TT.building ? 2.2 : 1.6), f: S.players[tgt.o].f, life: TT.building ? 1.1 : 0.7 });
    S.players[tgt.o].lost++;
    if (src && src.o !== undefined) S.players[src.o].killed++;
    if (TT.role === 'hq') G.eliminate(S, tgt.o);
    if (TT.role === 'extB') G.msg(S, tgt.o, 'Um extrator foi destruído!');
  }
};

G.eliminate = function (S, p) {
  var pl = S.players[p]; if (pl.out) return;
  pl.out = true;
  // o que sobrou do jogador desaba
  for (var i = 0; i < S.ents.length; i++) { var e = S.ents[i]; if (e.o === p && e.hp > 0) { e.hp = 0; if (G.TYPES[e.t].building) G.addFx(S, { k: 'boom', x: e.x, y: e.y, r: G.TYPES[e.t].size * 1.5, f: pl.f, life: 0.9 }); } }
  if (S.players.length > 2) { G.msg(S, -1, G.FACTIONS[pl.f].short + ' (' + (pl.name || 'Jogador ' + (p + 1)) + ') foi eliminado!'); }
  var alive = {};
  for (var q = 0; q < S.players.length; q++) if (!S.players[q].out) alive[S.team[q]] = 1;
  var teams = Object.keys(alive);
  if (teams.length <= 1) S.winner = teams.length ? +teams[0] : S.team[p] === 0 ? 1 : 0;
};
G.unwall = function (S, e) {
  var N = S.map.N, tx = Math.floor(e.x / G.TILE), ty = Math.floor(e.y / G.TILE), k = ty * N + tx;
  if (S.map.wallAt && S.map.wallAt[k] === e.id) { S.map.solid[k] = 0; S.map.wallAt[k] = 0; }
};

// ---------- passo da simulação ----------
G.step = function (S) {
  var dt = G.TICK;
  S.tick++; S.time += dt;
  if (S.winner >= 0) { G.ageFx(S, dt); return; }
  var ents = S.ents;

  // economia
  if (S.tick % 20 === 0) {
    for (var p = 0; p < S.players.length; p++) {
      var pl = S.players[p], inc = G.BASE_INCOME; if (pl.out) { pl.rate = 0; continue; }
      for (var i = 0; i < ents.length; i++) { var e = ents[i]; if (e.o === p && e.hp > 0 && G.TYPES[e.t].income) inc += G.TYPES[e.t].income; }
      pl.credits += inc * (pl.ai ? G.AI_LEVELS[pl.ai.level].income : 1);
      pl.rate = inc;
    }
  }
  // produção
  for (var pp = 0; pp < S.players.length; pp++) {
    var P0 = S.players[pp]; if (P0.strikeCd > 0) P0.strikeCd = Math.max(0, P0.strikeCd - dt);
    if (P0.res) for (var rk in P0.res) {
      if (!P0.res[rk]) continue;
      var lv0 = (P0.lvl && P0.lvl[rk]) || 0;
      P0.res[rk] += dt / G.RES[rk].time[lv0];
      if (P0.res[rk] >= 1) {
        P0.res[rk] = 0; P0.lvl[rk] = lv0 + 1;
        G.msg(S, pp, G.resName(P0.f, rk) + ' nível ' + (lv0 + 1) + ' pronto! ' + (rk === 'wpn' ? 'Suas tropas causam mais dano.' : 'Suas tropas resistem mais.'));
      }
    }
  }
  for (var bi = 0; bi < ents.length; bi++) {
    var hq = ents[bi]; if (hq.hp <= 0) continue;
    var HT = G.TYPES[hq.t], P = S.players[hq.o], pp = hq.o;
    if (hq.bp < 1) { // em construção
      var add = dt / HT.build; hq.bp = Math.min(1, hq.bp + add); hq.hp = Math.min(HT.hp, hq.hp + HT.hp * 0.9 * add);
      if (hq.bp >= 1 && !HT.wall) { G.msg(S, pp, HT.name + ' pronto.'); G.addFx(S, { k: 'spawn', x: hq.x, y: hq.y, f: P.f, life: 0.6 }); }
      continue;
    }
    if (hq.upg) {
      hq.upg += dt / HT.up.build;
      if (hq.upg >= 1) { hq.upg = 0; hq.lv = 2; G.msg(S, pp, HT.name + ' melhorado! Mais soldados e novas unidades liberadas.'); G.addFx(S, { k: 'spawn', x: hq.x, y: hq.y, f: P.f, life: 0.8 }); }
      continue;
    }
    if (!hq.q || !hq.q.length) continue;
    hq.prog += dt * (HT.up && hq.lv >= 2 ? G.UP_SPEED : 1);
    var tt = G.TYPES[hq.q[0]];
    if (hq.prog >= tt.build) {
      hq.prog = 0;
      var key = hq.q.shift(), a = Math.random() * Math.PI * 2, rr = HT.size * 0.5 + 18;
      var u = G.spawn(S, key, pp, hq.x + Math.cos(a) * rr, hq.y + Math.sin(a) * rr);
      var cx = S.map.N * G.TILE / 2, dir = Math.atan2(cx - hq.y, cx - hq.x);
      var rx = hq.x + Math.cos(dir) * 75 + (Math.random() - 0.5) * 50, ry = hq.y + Math.sin(dir) * 75 + (Math.random() - 0.5) * 50;
      if (P.rally) { rx = P.rally.x + (Math.random() - 0.5) * 40; ry = P.rally.y + (Math.random() - 0.5) * 40; }
      u.order = { k: 'move', x: rx, y: ry };
      G.addFx(S, { k: 'spawn', x: u.x, y: u.y, f: P.f, o: pp, u: 1, life: 0.5 });
    }
  }
  // novas fendas de éter
  if (S.time - S.lastVent > G.VENT_EVERY && S.map.vents.length < (S.players.length > 2 ? G.MAX_VENTS4 : G.MAX_VENTS) * (G.MAP_SIZES[S.map.size] || G.MAP_SIZES.normal).k) {
    S.lastVent = S.time;
    var N = S.map.N, r = S.map.r;
    var nv = G.addVentPair(S.map, 4 + Math.floor(r() * (N - 8)), 4 + Math.floor(r() * (N / 2)));
    if (nv) {
      for (var vi = S.map.vents.length - nv; vi < S.map.vents.length; vi++) { var v1 = S.map.vents[vi]; v1.born = S.time; G.addFx(S, { k: 'vent', x: v1.x, y: v1.y, life: 2 }); }
      G.msg(S, -1, 'Uma nova fenda de éter entrou em erupção!');
    }
  }
  G.econ(S);
  if (S.tick % 5 === 0) G.updateVision(S);

  // unidades
  for (var n = 0; n < ents.length; n++) {
    var e2 = ents[n];
    if (e2.hp <= 0) continue;
    G.think(S, e2, dt);
  }
  G.separate(S);

  for (var mc = 0; mc < ents.length; mc++) if (ents[mc].mcd > 0) ents[mc].mcd -= dt; // recarga dos silos
  // projéteis de artilharia (e mísseis)
  for (var s = S.shells.length - 1; s >= 0; s--) {
    var sh = S.shells[s]; sh.t += dt;
    if (sh.t >= sh.dur) {
      S.shells.splice(s, 1);
      for (var k = 0; k < ents.length; k++) {
        var t = ents[k];
        if (!G.foe(S, t.o, sh.o) || t.hp <= 0 || G.TYPES[t.t].air) continue;
        var d = Math.hypot(t.x - sh.x, t.y - sh.y);
        if (d < sh.splash + G.TYPES[t.t].size * 0.5) G.damage(S, t, sh.dmg * (d < sh.splash * 0.4 ? 1 : 0.6), { o: sh.o, id: sh.src });
      }
      G.addFx(S, { k: 'boom', x: sh.x, y: sh.y, r: sh.splash * 0.7, f: sh.f, small: !sh.big, life: sh.big ? 1.1 : 0.5 });
    }
  }
  // ataques especiais
  for (var q = S.strikes.length - 1; q >= 0; q--) {
    var st = S.strikes[q]; st.t -= dt;
    if (st.t <= 0) {
      S.strikes.splice(q, 1);
      var spec = G.FACTIONS[st.f].strike;
      for (var w = 0; w < ents.length; w++) {
        var tg = ents[w];
        if (!G.foe(S, tg.o, st.o) || tg.hp <= 0) continue;
        if (Math.hypot(tg.x - st.x, tg.y - st.y) < spec.radius + G.TYPES[tg.t].size * 0.5) G.damage(S, tg, spec.dmg, { o: st.o });
      }
      G.addFx(S, { k: 'strike', x: st.x, y: st.y, r: spec.radius, f: st.f, life: 1.2 });
    }
  }
  if (S.colosso && S.time >= G.COLOSSO_AT) {
    S.relics.push(S.colosso); S.colosso = null;
    G.addFx(S, { k: 'vent', x: S.relics[S.relics.length - 1].x, y: S.relics[S.relics.length - 1].y, life: 2 });
    G.msg(S, -1, 'A Relíquia do Colosso despertou no centro do mapa! Quem chegar primeiro ganha um gigante.');
  }
  // relíquias: a primeira unidade que encostar leva
  if (S.relics && S.tick % 4 === 0) {
    for (var ri = S.relics.length - 1; ri >= 0; ri--) {
      var rl = S.relics[ri];
      for (var rj = 0; rj < ents.length; rj++) { var ru = ents[rj]; if (ru.hp > 0 && !G.TYPES[ru.t].building && Math.hypot(ru.x - rl.x, ru.y - rl.y) < 26) { G.takeRelic(S, rl, ru.o); break; } }
    }
  }
  // regeneração dos organismos
  if (S.tick % 20 === 0) for (var g2 = 0; g2 < ents.length; g2++) {
    var z = ents[g2];
    if (z.hp > 0 && G.FACTIONS[S.players[z.o].f].regen && z.hp < G.TYPES[z.t].hp) z.hp = Math.min(G.TYPES[z.t].hp, z.hp + G.FACTIONS[S.players[z.o].f].regen);
  }
  // remove mortos
  if (S.tick % 10 === 0) {
    var alive = [];
    for (var a2 = 0; a2 < ents.length; a2++) { if (ents[a2].hp > 0) alive.push(ents[a2]); else { if (G.TYPES[ents[a2].t].wall) G.unwall(S, ents[a2]); delete S.byId[ents[a2].id]; } }
    S.ents = alive;
    for (var vv = 0; vv < S.map.vents.length; vv++) { var ve = S.map.vents[vv]; if (ve.by && !S.byId[ve.by]) ve.by = 0; }
  }
  // objetivo de sobrevivência
  if (S.mission && S.mission.goal === 'survive' && S.time - S.mission.start >= S.mission.time) S.winner = 0;
  G.ageFx(S, dt);
};

G.ageFx = function (S, dt) {
  for (var i = S.fx.length - 1; i >= 0; i--) { S.fx[i].age += dt; if (S.fx[i].age > S.fx[i].life) S.fx.splice(i, 1); }
};

G.think = function (S, e, dt) {
  var T = G.TYPES[e.t];
  if (e.cd > 0) e.cd -= dt;
  if (e.hit > 0) e.hit -= dt;
  var armed = T.dmg > 0;

  // prédios: só atiram
  if (T.building) {
    if (T.mine && e.bp >= 1 && (S.tick + e.scan) % 2 === 0) {
      for (var mi = 0; mi < S.ents.length; mi++) {
        var me = S.ents[mi], MT = G.TYPES[me.t];
        if (!G.foe(S, me.o, e.o) || me.hp <= 0 || MT.air || MT.building || Math.hypot(me.x - e.x, me.y - e.y) > T.mine.trigger + MT.size / 2) continue;
        e.hp = 0; e.dead = true;
        G.addFx(S, { k: 'boom', x: e.x, y: e.y, r: T.mine.splash * 0.6, f: S.players[e.o].f, life: 0.9 });
        for (var mj = 0; mj < S.ents.length; mj++) { var v = S.ents[mj]; if (G.foe(S, v.o, e.o) && v.hp > 0 && !G.TYPES[v.t].air) { var dd = Math.hypot(v.x - e.x, v.y - e.y); if (dd < T.mine.splash) G.damage(S, v, T.mine.dmg * (1 - dd / T.mine.splash * 0.6), e); } }
        G.msgFoes(S, e.o, 'Cuidado: mina inimiga!');
        return;
      }
    }
    if (!armed) return;
    var tb = S.byId[e.target];
    if (!tb || tb.hp <= 0 || G.distTo(e, tb) > T.range || !G.seenBy(S, e.o, tb)) { e.target = 0; if ((S.tick + e.scan) % 5 === 0) { tb = G.acquire(S, e, T.range); e.target = tb ? tb.id : 0; } }
    if (e.target && e.cd <= 0) G.fire(S, e, S.byId[e.target]);
    return;
  }

  if (T.heal && (S.tick + e.scan) % 10 === 0) { // médico: cura aliados por perto
    var hurt = null, hd = 1e9;
    for (var hi = 0; hi < S.ents.length; hi++) {
      var a = S.ents[hi], AT = G.TYPES[a.t];
      if (G.foe(S, a.o, e.o) || a.hp <= 0 || a === e || AT.building || a.hp >= AT.hp) continue;
      var ad = Math.hypot(a.x - e.x, a.y - e.y);
      if (ad <= T.healRange) { a.hp = Math.min(AT.hp, a.hp + T.heal * 0.5); if (S.tick % 20 === 0) G.addFx(S, { k: 'heal', x: a.x, y: a.y, f: S.players[e.o].f, life: 0.6 }); }
      else if (ad < 240 && ad < hd) { hd = ad; hurt = a; }
    }
    if (hurt && !e.order) e.order = { k: 'move', x: hurt.x + (e.x > hurt.x ? 30 : -30), y: hurt.y, auto: 1 };
  }
  var o = e.order, tgt = S.byId[e.target];
  if (tgt && (tgt.hp <= 0 || !G.seenBy(S, e.o, tgt))) { tgt = null; e.target = 0; }
  if (o && o.k === 'attack' && !tgt) { e.order = null; o = null; }

  // trombou numa muralha inimiga: derruba
  if (e.wallHit) {
    var wh = S.byId[e.wallHit]; e.wallHit = 0;
    if (armed && !tgt && wh && wh.hp > 0 && G.foe(S, wh.o, e.o) && G.canHit(T, wh)) { tgt = wh; e.target = wh.id; }
  }
  // procura alvos quando não está numa ordem de mover pura
  if (armed && !tgt && (!o || o.k === 'amove' || o.k === 'patrol') && (S.tick + e.scan) % 5 === 0) {
    var radius = o ? T.range + 60 : Math.max(T.range, G.visionOf(S, e) * 0.8);
    if (T.spot) radius = Math.max(radius, T.spot);
    tgt = G.acquire(S, e, radius);
    // revida quem o atacou, mesmo parado
    if (!tgt && !o && e.lastAttacker) { var la = S.byId[e.lastAttacker]; if (la && la.hp > 0 && G.canHit(T, la) && G.seenBy(S, e.o, la)) tgt = la; e.lastAttacker = 0; }
    e.target = tgt ? tgt.id : 0;
  }

  if (tgt && armed) {
    var d = G.distTo(e, tgt), rng = G.rangeVs(S, e, tgt);
    if (d <= rng && (!T.minRange || d >= T.minRange)) {
      e.path = null;
      e.ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
      if (e.cd <= 0) G.fire(S, e, tgt);
      return;
    }
    if (T.minRange && d < T.minRange) {
      // muito perto: recua
      var ax = e.x - tgt.x, ay = e.y - tgt.y, al = Math.hypot(ax, ay) || 1;
      G.moveToward(S, e, e.x + ax / al * 60, e.y + ay / al * 60, dt);
      return;
    }
    // persegue
    if (e.repath <= 0 || !e.path) { e.path = T.air ? [{ x: tgt.x, y: tgt.y }] : G.findPath(S.map, e.x, e.y, tgt.x, tgt.y, S.team[e.o]); e.repath = 0.8; }
    e.repath -= dt;
    G.followPath(S, e, dt);
    return;
  }

  if (!o) return;
  if (o.k === 'move' || o.k === 'amove' || o.k === 'patrol') {
    if (!e.path) { e.path = T.air ? [{ x: o.x, y: o.y }] : G.findPath(S.map, e.x, e.y, o.x, o.y, S.team[e.o]); }
    var arrived = G.followPath(S, e, dt);
    if (arrived) {
      if (o.k === 'patrol') { var tx = o.x, ty = o.y; o.x = o.ox; o.y = o.oy; o.ox = tx; o.oy = ty; e.path = null; }
      else e.order = null;
    }
  }
};

G.followPath = function (S, e, dt) {
  if (!e.path || !e.path.length) return true;
  var pt = e.path[0];
  var d = Math.hypot(pt.x - e.x, pt.y - e.y);
  if (d < 6) { e.path.shift(); if (!e.path.length) { e.path = null; return true; } return false; }
  G.moveToward(S, e, pt.x, pt.y, dt);
  return false;
};

G.moveToward = function (S, e, x, y, dt) {
  var T = G.TYPES[e.t], dx = x - e.x, dy = y - e.y, d = Math.hypot(dx, dy);
  if (d < 0.5) return;
  var sp = T.speed * dt, ux = dx / d, uy = dy / d;
  // veículos e robôs desviam do que está na frente; soldados do mesmo time saem da frente
  if (!T.air && T.size >= 16 && sepGrid) {
    var av = G.avoid(S, e, T, ux, uy, dt); ux = av[0]; uy = av[1]; sp *= av[2];
  }
  var want = Math.atan2(uy, ux), da = want - e.ang;
  while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
  e.ang += Math.max(-0.35, Math.min(0.35, da));
  var nx = e.x + ux * Math.min(sp, d), ny = e.y + uy * Math.min(sp, d);
  if (!T.air) {
    var Tl = G.TILE, tm = S.team[e.o], M = S.map;
    // olha um pouco à frente: muralha inimiga no caminho vira alvo
    var lx = Math.floor((e.x + dx / d * (T.size / 2 + 10)) / Tl), ly = Math.floor((e.y + dy / d * (T.size / 2 + 10)) / Tl), lk = ly * M.N + lx;
    if (M.solid[lk] >= 3 && M.solid[lk] - 3 !== tm) e.wallHit = M.wallAt[lk];
    var bx = Math.floor(nx / Tl), by0 = Math.floor(e.y / Tl);
    if (!G.isFree(M, bx, by0, tm)) { if (M.solid[by0 * M.N + bx] >= 3) e.wallHit = M.wallAt[by0 * M.N + bx]; nx = e.x; }
    var bx2 = Math.floor(nx / Tl), by = Math.floor(ny / Tl);
    if (!G.isFree(M, bx2, by, tm)) { if (M.solid[by * M.N + bx2] >= 3) e.wallHit = M.wallAt[by * M.N + bx2]; ny = e.y; }
  }
  e.x = nx; e.y = ny;
};

// desvio local: olha à frente, contorna obstáculos e pede passagem para soldados aliados
var sepGrid = null;
G.avoid = function (S, e, T, ux, uy, dt) {
  var L = T.size + 34, cell = 40, gx = (e.x / cell) | 0, gy = (e.y / cell) | 0, sx = 0, sy = 0, slow = 1, M = S.map, tm = S.team[e.o];
  var px = -uy, py = ux; // perpendicular (esquerda)
  for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
    var list = sepGrid[(gx + ox) + ',' + (gy + oy)]; if (!list) continue;
    for (var i = 0; i < list.length; i++) {
      var b = list[i]; if (b === e || b.hp <= 0) continue;
      var TB = G.TYPES[b.t]; if (TB.air) continue;
      var friend = !G.foe(S, e.o, b.o); if (TB.wall && friend) continue;
      var rx = b.x - e.x, ry = b.y - e.y, along = rx * ux + ry * uy; if (along <= 0 || along > L) continue;
      var lat = rx * px + ry * py, clear = (T.size + TB.size) * 0.5 + 4; if (Math.abs(lat) >= clear) continue;
      var w = 1 - along / L, side = lat >= 0 ? -1 : 1; // desvia para o lado oposto ao obstáculo
      if (friend && !TB.building && TB.size < T.size - 2) {
        // soldado aliado na frente: ele dá passo para o lado, abrindo caminho
        var step = Math.min(TB.speed * 1.2 * dt, clear - Math.abs(lat)), bs = -side;
        var nx = b.x + px * bs * step, ny = b.y + py * bs * step;
        if (G.isFree(M, Math.floor(nx / G.TILE), Math.floor(ny / G.TILE), S.team[b.o])) { b.x = nx; b.y = ny; }
        sx += px * side * w * 0.35; sy += py * side * w * 0.35;
        if (along < clear) slow = Math.min(slow, 0.6);
      } else {
        sx += px * side * w * 1.6; sy += py * side * w * 1.6;
        if (along < clear + 4) slow = Math.min(slow, friend ? 0.35 : 0.6);
      }
    }
  }
  if (!sx && !sy) return [ux, uy, 1];
  var vx = ux + sx, vy = uy + sy, vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
  // não vira para dentro de um bloco do mapa
  var tx = Math.floor((e.x + vx * (T.size * 0.5 + 8)) / G.TILE), ty = Math.floor((e.y + vy * (T.size * 0.5 + 8)) / G.TILE);
  if (!G.isFree(M, tx, ty, tm)) return [ux, uy, slow];
  return [vx, vy, slow];
};

// afasta unidades sobrepostas (o menor é empurrado mais: soldados abrem espaço para os blindados)
G.separate = function (S) {
  var ents = S.ents, cell = 40, grid = {}; sepGrid = grid;
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.hp <= 0) continue;
    var k = ((e.x / cell) | 0) + ',' + ((e.y / cell) | 0);
    (grid[k] || (grid[k] = [])).push(e);
  }
  for (var j = 0; j < ents.length; j++) {
    var a = ents[j]; if (a.hp <= 0) continue;
    var TA = G.TYPES[a.t]; if (TA.building) continue;
    var gx = (a.x / cell) | 0, gy = (a.y / cell) | 0;
    for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
      var list = grid[(gx + ox) + ',' + (gy + oy)]; if (!list) continue;
      for (var m = 0; m < list.length; m++) {
        var b = list[m]; if (b === a || b.hp <= 0) continue;
        var TB = G.TYPES[b.t];
        if (!!TA.air !== !!TB.air) continue;
        if (TB.wall && !G.foe(S, a.o, b.o)) continue; // passa pela muralha do próprio time
        var min = (TA.size + TB.size) * 0.5 + 2, dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 0.01) { dx = (a.id % 7) - 3 + 0.5; dy = (a.id % 5) - 2 + 0.5; d = Math.hypot(dx, dy); }
        var push = (min - d) * (TB.building ? 1 : TB.size / (TA.size + TB.size));
        var nx = a.x + dx / d * push, ny = a.y + dy / d * push;
        if (TA.air || G.isFree(S.map, Math.floor(nx / G.TILE), Math.floor(ny / G.TILE), S.team[a.o])) { a.x = nx; a.y = ny; }
      }
    }
  }
};
