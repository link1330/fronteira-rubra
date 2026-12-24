// Mapa: geração procedural com semente, terreno, fendas de éter e busca de caminho (A*).
var G = window.G || (window.G = {});

G.rng = function (seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Gera um mapa simétrico (espelhado pelo centro) para ser justo nos dois lados.
G.BIOMES = {
  marte: { name: 'Deserto vermelho' },
  verde: { name: 'Colônia verde (com rios)' },
  cinza: { name: 'Planície de cinzas' }
};
G.BIOME_KEYS = Object.keys(G.BIOMES);
G.makeMap = function (seed, biome) {
  if (!G.BIOMES[biome]) biome = G.BIOME_KEYS[(seed >>> 0) % G.BIOME_KEYS.length];
  var N = G.MAP, r = G.rng(seed), solid = new Uint8Array(N * N);
  var bases = [{ x: 7, y: 7 }, { x: N - 8, y: N - 8 }];
  function farFromBases(x, y, d) {
    for (var i = 0; i < 2; i++) { var b = bases[i]; if (Math.hypot(x - b.x, y - b.y) < d) return false; }
    return true;
  }
  function set(x, y) {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    if (!farFromBases(x, y, 9)) return;
    solid[y * N + x] = 1; solid[(N - 1 - y) * N + (N - 1 - x)] = 1;
  }
  // aglomerados de rocha
  var blobs = 16 + Math.floor(r() * 6);
  for (var b = 0; b < blobs; b++) {
    var cx = Math.floor(r() * N), cy = Math.floor(r() * N / 2 + r() * N / 2);
    var rad = 1.5 + r() * 3.2;
    for (var y = Math.floor(cy - rad); y <= cy + rad; y++)
      for (var x = Math.floor(cx - rad); x <= cx + rad; x++) {
        var d = Math.hypot(x - cx, y - cy) + (r() - 0.5) * 1.6;
        if (d < rad) set(x, y);
      }
  }
  // garante a diagonal central livre (corredor)
  for (var i = 0; i < N; i++) for (var w = -1; w <= 1; w++) {
    var xx = i + w; if (xx >= 0 && xx < N) { solid[i * N + xx] = 0; }
  }
  // rio sinuoso cruzando o meio do mapa (2 = água: bloqueia tropas terrestres, não bloqueia voadores)
  if (biome === 'verde') {
    var ph = r() * 6, amp = 2.5 + r() * 2;
    for (var ry = 1; ry < N - 1; ry++) for (var rx = 1; rx < N - 1; rx++) {
      var sd = rx + ry - (N - 1), td = rx - ry, wave = Math.sin(td * 0.16 + 0) * amp + Math.sin(td * 0.37) * 1.2;
      var ford = Math.abs(td) < 3 || Math.abs(Math.abs(td) - 20) < 2.5;
      if (Math.abs(sd - wave) < 1.6 && !ford) solid[ry * N + rx] = 2;
      else if (ford && Math.abs(sd - wave) < 1.6) solid[ry * N + rx] = 0;
    }
  }
  // bordas sólidas
  for (var k = 0; k < N; k++) { solid[k] = solid[(N - 1) * N + k] = solid[k * N] = solid[k * N + N - 1] = 1; }

  var map = { seed: seed, biome: biome, N: N, solid: solid, bases: bases, vents: [], r: r, ventSeq: 0 };
  // fendas iniciais (5 pares espelhados), algumas perto de cada base
  var spots = [[12, 6], [6, 13], [18, 16], [26, 9], [9, 27]];
  for (var s = 0; s < spots.length; s++) G.addVentPair(map, spots[s][0] + Math.floor(r() * 3 - 1), spots[s][1] + Math.floor(r() * 3 - 1));
  return map;
};

G.isFree = function (map, tx, ty) {
  return tx > 0 && ty > 0 && tx < map.N - 1 && ty < map.N - 1 && !map.solid[ty * map.N + tx];
};

G.addVentPair = function (map, tx, ty) {
  var N = map.N;
  function ok(x, y) {
    if (!G.isFree(map, x, y)) return false;
    for (var i = 0; i < map.vents.length; i++) if (Math.abs(map.vents[i].tx - x) + Math.abs(map.vents[i].ty - y) < 4) return false;
    for (var b = 0; b < 2; b++) if (Math.hypot(map.bases[b].x - x, map.bases[b].y - y) < 4) return false;
    return true;
  }
  // procura um tile livre próximo
  for (var tries = 0; tries < 40; tries++) {
    var x = tx + (tries ? Math.floor(map.r() * 7 - 3) : 0), y = ty + (tries ? Math.floor(map.r() * 7 - 3) : 0);
    var mx = N - 1 - x, my = N - 1 - y;
    if (ok(x, y) && ok(mx, my) && (x !== mx || y !== my)) {
      map.vents.push({ id: ++map.ventSeq, tx: x, ty: y, x: (x + 0.5) * G.TILE, y: (y + 0.5) * G.TILE, by: 0, born: 0 });
      map.vents.push({ id: ++map.ventSeq, tx: mx, ty: my, x: (mx + 0.5) * G.TILE, y: (my + 0.5) * G.TILE, by: 0, born: 0 });
      return true;
    }
  }
  return false;
};

// A* em grade 8-direções, sem cortar quinas de rocha. Retorna lista de pontos (px).
G.findPath = function (map, sx, sy, ex, ey) {
  var N = map.N, T = G.TILE;
  var s = { x: Math.floor(sx / T), y: Math.floor(sy / T) }, e = { x: Math.floor(ex / T), y: Math.floor(ey / T) };
  if (!G.isFree(map, e.x, e.y)) {
    // destino bloqueado: procura o tile livre mais perto
    var best = null, bd = 1e9;
    for (var rr = 1; rr < 8 && !best; rr++)
      for (var dy = -rr; dy <= rr; dy++) for (var dx = -rr; dx <= rr; dx++) {
        if (G.isFree(map, e.x + dx, e.y + dy)) { var d = dx * dx + dy * dy; if (d < bd) { bd = d; best = { x: e.x + dx, y: e.y + dy }; } }
      }
    if (!best) return null;
    e = best; ex = (e.x + 0.5) * T; ey = (e.y + 0.5) * T;
  }
  if (!G.isFree(map, s.x, s.y)) return [{ x: ex, y: ey }];
  if (s.x === e.x && s.y === e.y) return [{ x: ex, y: ey }];
  var size = N * N, g = new Float32Array(size).fill(1e9), from = new Int32Array(size).fill(-1), closed = new Uint8Array(size);
  var open = [], si = s.y * N + s.x, ei = e.y * N + e.x;
  function h(i) { var x = i % N, y = (i / N) | 0, dx = Math.abs(x - e.x), dy = Math.abs(y - e.y); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); }
  // heap binário simples
  function push(i, f) { open.push([f, i]); var c = open.length - 1; while (c > 0) { var p = (c - 1) >> 1; if (open[p][0] <= open[c][0]) break; var t = open[p]; open[p] = open[c]; open[c] = t; c = p; } }
  function pop() { var top = open[0], last = open.pop(); if (open.length) { open[0] = last; var c = 0; for (;;) { var l = 2 * c + 1, r = l + 1, m = c; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === c) break; var t = open[m]; open[m] = open[c]; open[c] = t; c = m; } } return top; }
  g[si] = 0; push(si, h(si));
  var dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  var found = false, iter = 0;
  while (open.length && iter++ < 6000) {
    var cur = pop()[1];
    if (closed[cur]) continue;
    if (cur === ei) { found = true; break; }
    closed[cur] = 1;
    var cx = cur % N, cy = (cur / N) | 0;
    for (var k = 0; k < 8; k++) {
      var nx = cx + dirs[k][0], ny = cy + dirs[k][1];
      if (!G.isFree(map, nx, ny)) continue;
      if (dirs[k][2] > 1 && (!G.isFree(map, cx + dirs[k][0], cy) || !G.isFree(map, cx, cy + dirs[k][1]))) continue;
      var ni = ny * N + nx, ng = g[cur] + dirs[k][2];
      if (ng < g[ni]) { g[ni] = ng; from[ni] = cur; push(ni, ng + h(ni)); }
    }
  }
  if (!found) return [{ x: ex, y: ey }];
  var pts = [], c2 = ei;
  while (c2 !== si && c2 >= 0) { pts.push(c2); c2 = from[c2]; }
  pts.reverse();
  // suaviza: remove pontos intermediários com linha de visão livre
  var out = [], ax = sx, ay = sy, idx = 0;
  while (idx < pts.length) {
    var far = idx;
    for (var j = pts.length - 1; j > idx; j--) {
      var px = (pts[j] % N + 0.5) * T, py = (((pts[j] / N) | 0) + 0.5) * T;
      if (G.lineFree(map, ax, ay, px, py)) { far = j; break; }
    }
    var fx = (pts[far] % N + 0.5) * T, fy = (((pts[far] / N) | 0) + 0.5) * T;
    out.push({ x: fx, y: fy }); ax = fx; ay = fy; idx = far + 1;
  }
  out[out.length - 1] = { x: ex, y: ey };
  return out;
};

G.lineFree = function (map, x0, y0, x1, y1) {
  var T = G.TILE, d = Math.hypot(x1 - x0, y1 - y0), steps = Math.ceil(d / (T / 3));
  for (var i = 1; i <= steps; i++) {
    var x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
    // verifica com folga lateral para não raspar nas rochas
    for (var o = -1; o <= 1; o += 2) {
      if (!G.isFree(map, Math.floor((x + o * 7) / T), Math.floor(y / T))) return false;
      if (!G.isFree(map, Math.floor(x / T), Math.floor((y + o * 7) / T))) return false;
    }
  }
  return true;
};

// Desenha o terreno uma vez numa tela fora da vista.
G.renderGround = function (map) {
  var T = G.TILE, N = map.N, c = document.createElement('canvas');
  c.width = c.height = N * T;
  var x = c.getContext('2d'), r = G.rng(map.seed ^ 0x9e3779b9);
  var g = x.createLinearGradient(0, 0, N * T, N * T);
  g.addColorStop(0, '#5a2a1c'); g.addColorStop(0.5, '#6b3322'); g.addColorStop(1, '#552618');
  x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  // manchas e poeira
  for (var i = 0; i < 900; i++) {
    var px = r() * c.width, py = r() * c.height, rad = 4 + r() * 40;
    x.fillStyle = r() < 0.5 ? 'rgba(140,70,40,' + (0.05 + r() * 0.08) + ')' : 'rgba(40,15,10,' + (0.05 + r() * 0.08) + ')';
    x.beginPath(); x.arc(px, py, rad, 0, 7); x.fill();
  }
  // crateras
  for (var k = 0; k < 40; k++) {
    var cx = r() * c.width, cy = r() * c.height, cr = 10 + r() * 34;
    x.strokeStyle = 'rgba(25,8,5,0.35)'; x.lineWidth = 3;
    x.beginPath(); x.arc(cx, cy, cr, 0, 7); x.stroke();
    x.strokeStyle = 'rgba(190,110,70,0.18)'; x.lineWidth = 2;
    x.beginPath(); x.arc(cx - 2, cy - 2, cr, Math.PI * 0.9, Math.PI * 1.7); x.stroke();
  }
  // rochas
  for (var ty = 0; ty < N; ty++) for (var tx = 0; tx < N; tx++) {
    if (!map.solid[ty * N + tx]) continue;
    var bx = tx * T, by = ty * T;
    x.fillStyle = '#2b1610'; x.fillRect(bx, by, T, T);
    for (var q = 0; q < 3; q++) {
      var rx = bx + 4 + r() * (T - 8), ry = by + 4 + r() * (T - 8), rs = 6 + r() * 10;
      x.fillStyle = q === 0 ? '#3d2118' : (q === 1 ? '#4a2a1e' : '#1f0f0a');
      x.beginPath(); x.moveTo(rx - rs, ry + rs * 0.6); x.lineTo(rx - rs * 0.3, ry - rs); x.lineTo(rx + rs, ry - rs * 0.2); x.lineTo(rx + rs * 0.6, ry + rs); x.closePath(); x.fill();
    }
    x.fillStyle = 'rgba(220,140,90,0.10)'; x.fillRect(bx, by, T, 3);
  }
  return c;
};
