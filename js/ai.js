// Inteligência artificial do oponente no modo solo.
var G = window.G || (window.G = {});

G.aiThink = function (S, p, dt) {
  var pl = S.players[p], ai = pl.ai; if (!ai || S.winner >= 0) return;
  var lv = G.AI_LEVELS[ai.level];
  ai.t = (ai.t || 0) - dt;
  if (ai.t > 0) return;
  ai.t = lv.think;
  if (ai.wave === undefined) { ai.wave = lv.wave; ai.lastAttack = S.time; }

  var fac = G.FACTIONS[pl.f], hq = S.byId[pl.hq]; if (!hq) return;
  var mine = [], army = [], exts = 0, towers = 0, mines = 0, medics = 0, ents = S.ents, mods = { power: [], barr: [], fact: [] }, qlen = 0;
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.o !== p || e.hp <= 0) continue;
    var T = G.TYPES[e.t]; mine.push(e);
    if (mods[T.role]) mods[T.role].push(e);
    if (e.q) qlen += e.q.length;
    if (T.role === 'ext' || T.role === 'extB') exts++;
    else if (T.role === 'tower' || T.role === 'towerB') towers++;
    else if (T.role === 'mine' || T.role === 'mineB') mines++;
    else if (T.role === 'medic') { medics++; army.push(e); }
    else if (!T.building) army.push(e);
  }
  var queued = {}; for (var qt in pl.qc) queued[G.TYPES[qt].role] = (queued[G.TYPES[qt].role] || 0) + pl.qc[qt];
  function build(role) { G.issue(S, p, { c: 'build', t: G.typeOf(pl.f, role) }); }
  function can(role) { return G.producers(S, p, G.typeOf(pl.f, role)).length > 0; }
  function place(role) { var t = G.typeOf(pl.f, role), T = G.TYPES[t]; if (pl.credits < T.cost) return false; var sp = G.findSpot(S, p, t); if (!sp) return false; G.issue(S, p, { c: 'place', t: t, x: sp.x, y: sp.y }); return true; }
  function lvOk(list) { return list.some(function (m) { return m.lv >= 2 || m.upg; }); }
  function ready(list) { return list.filter(function (m) { return m.bp >= 1; }); }
  var pop = G.popOf(S, p);

  // ----- módulos da base -----
  var busy = false;
  if (!mods.barr.length) busy = place('barr') || true;
  else if (pop + qlen >= pl.popCap - 2 && pl.popCap < G.POP && mods.power.length === ready(mods.power).length) busy = place('power') || true;
  else if (!mods.fact.length && S.time > 50) busy = place('fact') || true;
  else if (ready(mods.barr).length && !lvOk(mods.barr) && S.time > 100) { G.issue(S, p, { c: 'upgrade', id: ready(mods.barr)[0].id }); busy = true; }
  else if (ready(mods.fact).length && !lvOk(mods.fact) && S.time > 150) { G.issue(S, p, { c: 'upgrade', id: ready(mods.fact)[0].id }); busy = true; }
  else if (mods.barr.length < 2 && S.time > 320 && pl.credits > 450) busy = place('barr') || true;
  else if (mods.fact.length < 2 && S.time > 420 && pl.credits > 550) busy = place('fact') || true;
  else if (lv.strike && !mine.some(function (m) { return G.TYPES[m.t].role === 'silo'; }) && S.time > 300 && pl.credits > 600) busy = place('silo') || true;

  // ----- míssil: mira no maior grupo de inimigos à vista -----
  var msA = G.siloInfo(S, p);
  if (msA.ready && pl.credits > G.MISSILE.cost + 120) {
    var bestT = null, bestN = 2;
    for (var mi = 0; mi < ents.length; mi++) {
      var me1 = ents[mi]; if (!G.foe(S, me1.o, p) || me1.hp <= 0 || G.TYPES[me1.t].air || G.TYPES[me1.t].wall || !G.seenBy(S, p, me1)) continue;
      var cnt = 0; for (var mj = 0; mj < ents.length; mj++) { var me2 = ents[mj]; if (me2.o === me1.o && me2.hp > 0 && Math.hypot(me2.x - me1.x, me2.y - me1.y) < G.MISSILE.splash) cnt += G.TYPES[me2.t].building ? 2 : 1; }
      if (cnt > bestN) { bestN = cnt; bestT = me1; }
    }
    if (bestT) G.issue(S, p, { c: 'missile', x: bestT.x, y: bestT.y });
  }

  // ----- pesquisas: armas e blindagem (o fácil só o primeiro nível) -----
  if (S.time > 150 && !(pl.res && G.RES_KEYS.some(function (k) { return pl.res[k]; }))) {
    var capR = lv.strike ? 3 : 1, rks = G.RES_KEYS.slice().sort(function (x1, x2) { return ((pl.lvl && pl.lvl[x1]) || 0) - ((pl.lvl && pl.lvl[x2]) || 0); });
    for (var ri = 0; ri < rks.length; ri++) { var curR = (pl.lvl && pl.lvl[rks[ri]]) || 0; if (curR < capR && !G.resBlock(S, p, rks[ri]) && pl.credits > G.RES[rks[ri]].cost[curR] + 60) { G.issue(S, p, { c: 'research', k: rks[ri] }); break; } }
  }

  // ----- economia -----
  if (!lv.wavesOnly) {
    var freeVents = S.map.vents.filter(function (v) { return !(v.by && S.byId[v.by]); });
    var wantExt = Math.min(7, 2 + Math.floor((S.time) / 90));
    if (exts + (queued.ext || 0) < wantExt && freeVents.length > (queued.ext || 0) && !queued.ext && (exts < 2 || !busy)) build('ext');
    var wantTow = Math.min(4, 1 + Math.floor(S.time / 180));
    if (towers + (queued.tower || 0) < wantTow && pl.credits > 350 && !queued.tower && can('tower')) build('tower');
    if (mines + (queued.mine || 0) < Math.min(4, Math.floor(S.time / 150)) && pl.credits > 250 && !queued.mine && can('mine')) build('mine');
  }
  // ----- exército -----
  var freeQ = qlen < (mods.barr.length + mods.fact.length) * 2;
  if (freeQ && pop + qlen < pl.popCap && (!busy || pl.credits > 450)) {
    var r = Math.random(), role = r < 0.34 ? 'inf' : r < 0.52 ? 'mech' : r < 0.72 ? 'heavy' : r < 0.87 ? 'arty' : 'scout';
    if (lv.wavesOnly && role === 'scout') role = 'inf';
    if (medics + (queued.medic || 0) < Math.floor(army.length / 7) && can('medic')) role = 'medic';
    if (!can(role)) role = can('mech') && Math.random() < 0.4 ? 'mech' : 'inf';
    if (can(role) && pl.credits >= G.TYPES[G.typeOf(pl.f, role)].cost) build(role);
  }

  // ----- muralhas: fecha parte da frente da base virada para o inimigo -----
  if (!lv.wavesOnly && lv.strike && S.time > 200 && !ai.walled && pl.credits > 500) {
    ai.walled = 1;
    var fb = G.nearestFoeBase(S, p, hq.x, hq.y);
    if (fb) {
      var wd = Math.atan2(fb.y - hq.y, fb.x - hq.x), wr = 230, cx0 = hq.x + Math.cos(wd) * wr, cy0 = hq.y + Math.sin(wd) * wr, px = -Math.sin(wd) * 90, py = Math.cos(wd) * 90;
      G.issue(S, p, { c: 'wall', t: G.typeOf(pl.f, 'wall'), x0: cx0 + px, y0: cy0 + py, x1: cx0 + px * 0.35, y1: cy0 + py * 0.35 });
      G.issue(S, p, { c: 'wall', t: G.typeOf(pl.f, 'wall'), x0: cx0 - px * 0.35, y0: cy0 - py * 0.35, x1: cx0 - px, y1: cy0 - py });
    }
  }
  // ----- comanda extratores e torres -----
  var claimed = {};
  for (var m = 0; m < mine.length; m++) {
    var u = mine[m], TU = G.TYPES[u.t];
    if (TU.role === 'ext') {
      var best = null, bd = 1e9;
      for (var v = 0; v < S.map.vents.length; v++) {
        var vt = S.map.vents[v];
        if ((vt.by && S.byId[vt.by]) || claimed[vt.id]) continue;
        var d = Math.hypot(vt.x - u.x, vt.y - u.y) + Math.hypot(vt.x - hq.x, vt.y - hq.y) * 0.6;
        if (d < bd) { bd = d; best = vt; }
      }
      if (!best) continue;
      claimed[best.id] = 1;
      if (Math.hypot(best.x - u.x, best.y - u.y) < 30) G.deploy(S, u, false);
      else if (!u.order || Math.hypot(u.order.x - best.x, u.order.y - best.y) > 10) G.issue(S, p, { c: 'move', ids: [u.id], x: best.x, y: best.y });
    } else if (TU.role === 'tower' || TU.role === 'mine') {
      if (!u.aiSpot) {
        var ehq = G.nearestFoeBase(S, p, hq.x, hq.y) || { x: S.map.N * G.TILE / 2, y: S.map.N * G.TILE / 2 }, dir = Math.atan2(ehq.y - hq.y, ehq.x - hq.x) + (Math.random() - 0.5) * 1.6;
        var far = TU.role === 'mine' ? 260 + Math.random() * 260 : 110 + Math.random() * 90;
        u.aiSpot = { x: hq.x + Math.cos(dir) * far, y: hq.y + Math.sin(dir) * far };
        if (!G.isFree(S.map, Math.floor(u.aiSpot.x / G.TILE), Math.floor(u.aiSpot.y / G.TILE))) u.aiSpot = { x: hq.x + Math.cos(dir) * 120, y: hq.y + Math.sin(dir) * 120 };
      }
      if (Math.hypot(u.aiSpot.x - u.x, u.aiSpot.y - u.y) < 20 || (!u.order && u.aiTried)) { if (!G.deploy(S, u, false)) { u.aiSpot = null; } }
      else if (!u.order) { G.issue(S, p, { c: 'move', ids: [u.id], x: u.aiSpot.x, y: u.aiSpot.y }); u.aiTried = 1; }
    }
  }

  // ----- defesa: inimigos perto das minhas estruturas -----
  var threat = null;
  for (var k = 0; k < ents.length && !threat; k++) {
    var en = ents[k]; if (!G.foe(S, en.o, p) || en.hp <= 0 || G.TYPES[en.t].wall || !G.seenBy(S, p, en)) continue;
    for (var b = 0; b < mine.length; b++) {
      if (G.TYPES[mine[b].t].building && Math.hypot(mine[b].x - en.x, mine[b].y - en.y) < 330) { threat = en; break; }
    }
  }
  var idle = army.filter(function (a) { return !a.order && !a.target; });
  if (threat) {
    var def = army.filter(function (a) { return !a.attacking; });
    if (def.length) G.issue(S, p, { c: 'amove', ids: def.map(function (a) { return a.id; }), x: threat.x, y: threat.y });
  } else if (idle.length >= ai.wave || (idle.length >= 4 && S.time - ai.lastAttack > 240)) {
    // ----- ataque -----
    // com vários inimigos, mira o QG vivo mais perto (às vezes outro, para não ficar previsível)
    var tb = G.nearestFoeBase(S, p, hq.x, hq.y); if (!tb) return;
    if (S.players.length > 2 && Math.random() < 0.3) {
      var others = []; for (var qq = 0; qq < S.players.length; qq++) if (G.foe(S, p, qq) && !S.players[qq].out && qq !== tb.p) others.push(qq);
      if (others.length) { var oq = others[Math.floor(Math.random() * others.length)], oh = S.byId[S.players[oq].hq]; if (oh) tb = { x: oh.x, y: oh.y, p: oq }; }
    }
    var tx = tb.x, ty = tb.y;
    // às vezes mira um extrator inimigo
    if (Math.random() < 0.35) {
      for (var z = 0; z < ents.length; z++) { var ex = ents[z]; if (G.foe(S, ex.o, p) && G.TYPES[ex.t].role === 'extB' && S.explored[p][Math.floor(ex.y / G.TILE) * S.map.N + Math.floor(ex.x / G.TILE)]) { tx = ex.x; ty = ex.y; break; } }
    }
    var ids = idle.map(function (a) { a.attacking = 1; return a.id; });
    G.issue(S, p, { c: 'amove', ids: ids, x: tx, y: ty });
    ai.wave += lv.waveGrow; ai.lastAttack = S.time;
  } else {
    // unidades que voltaram de ataque ficam perto da base
    for (var w = 0; w < army.length; w++) if (!army[w].order && !army[w].target) army[w].attacking = 0;
  }

  // ----- ataque especial em grupos de inimigos -----
  if (lv.strike && pl.strikeCd <= 0 && pl.credits > fac.strike.cost + 150) {
    var bestC = null, bestN = 3;
    for (var c = 0; c < ents.length; c++) {
      var ce = ents[c]; if (!G.foe(S, ce.o, p) || ce.hp <= 0 || G.TYPES[ce.t].building || !G.seenBy(S, p, ce)) continue;
      var n = 0;
      for (var c2 = 0; c2 < ents.length; c2++) { var o2 = ents[c2]; if (G.foe(S, o2.o, p) && o2.hp > 0 && Math.hypot(o2.x - ce.x, o2.y - ce.y) < fac.strike.radius) n++; }
      if (n > bestN) { bestN = n; bestC = ce; }
    }
    if (bestC) G.issue(S, p, { c: 'strike', x: bestC.x, y: bestC.y });
  }
};
