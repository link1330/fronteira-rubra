// Motor gráfico 3D (Three.js): terreno com relevo, unidades, luz, sombras, dia/noite, névoa e efeitos.
var G = window.G || (window.G = {});

G.whenThree = function (cb) {
  if (window.THREE) return cb(true);
  var done = false;
  window.addEventListener('three-ready', function () { if (!done) { done = true; cb(true); } });
  setTimeout(function () { if (!done) { done = true; cb(!!window.THREE); } }, 15000);
};

(function () {
  var K = 1 / 32;              // px do mundo -> unidades 3D
  var R = G.R = { ready: false };
  var T3, renderer, scene, camera, sun, hemi, sunTarget, fogTex, fogData, terrain, models, N;
  var heights, HRES = 3;      // vértices por tile
  var objs = new Map(), fxObjs = [], ventObjs = new Map(), pingObjs = [];
  var mats = {}, tex = {}, lpool = [], lreqs = [];

  G.quality = (function () { try { return localStorage.getItem('frubra_q') || 'alto'; } catch (e) { return 'alto'; } })();
  G.setQuality = function (q) { G.quality = q; try { localStorage.setItem('frubra_q', q); } catch (e) { } };

  // ---------------- ruído simples ----------------
  function hash(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) { return vnoise(x, y) * 0.5 + vnoise(x * 2.1, y * 2.1) * 0.27 + vnoise(x * 4.3, y * 4.3) * 0.15 + vnoise(x * 8.7, y * 8.7) * 0.08; }

  // ---------------- texturas desenhadas em canvas ----------------
  function canvasTex(size, draw, repeat) {
    var c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
    var t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; }
    t.anisotropy = 4;
    return t;
  }
  function makeTextures() {
    tex.ground = canvasTex(512, function (x, s) {
      x.fillStyle = '#d9c2b4'; x.fillRect(0, 0, s, s);
      for (var i = 0; i < 9000; i++) { var v = Math.random(); x.fillStyle = v < 0.5 ? 'rgba(90,45,30,' + (0.05 + Math.random() * 0.12) + ')' : 'rgba(255,235,220,' + (0.04 + Math.random() * 0.1) + ')'; var r = Math.random() * 2.2 + 0.4; x.fillRect(Math.random() * s, Math.random() * s, r, r); }
      for (var k = 0; k < 2200; k++) { x.strokeStyle = 'rgba(70,35,22,' + (0.04 + Math.random() * 0.06) + ')'; x.lineWidth = 0.6 + Math.random(); var sx = Math.random() * s, sy = Math.random() * s, a = Math.random() * 6; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * (3 + Math.random() * 10), sy + Math.sin(a) * (3 + Math.random() * 10)); x.stroke(); }
      for (var p = 0; p < 260; p++) { var px = Math.random() * s, py = Math.random() * s, pr = 1 + Math.random() * 2.5; x.fillStyle = 'rgba(60,30,20,0.55)'; x.beginPath(); x.arc(px + 0.8, py + 0.8, pr, 0, 7); x.fill(); x.fillStyle = 'rgba(240,200,180,0.5)'; x.beginPath(); x.arc(px, py, pr * 0.8, 0, 7); x.fill(); }
    }, true);
    tex.glow = canvasTex(128, function (x, s) {
      var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)'); g.addColorStop(0.6, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
    });
    tex.smoke = canvasTex(128, function (x, s) {
      for (var i = 0; i < 14; i++) { var cx = s / 2 + (Math.random() - 0.5) * s * 0.4, cy = s / 2 + (Math.random() - 0.5) * s * 0.4, r = s * (0.15 + Math.random() * 0.2); var g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); }
    });
    // espaço profundo: nebulosas e estrelas (além da borda da colônia)
    tex.space = canvasTex(1024, function (x, s) {
      x.fillStyle = '#04030b'; x.fillRect(0, 0, s, s);
      var neb = [['90,40,200', 0.22], ['20,160,190', 0.18], ['220,50,150', 0.14], ['40,70,200', 0.2]];
      for (var i = 0; i < 46; i++) {
        var nb = neb[i % neb.length], cx = Math.random() * s, cy = Math.random() * s, r = s * (0.06 + Math.random() * 0.2);
        for (var w = -1; w <= 1; w++) for (var h = -1; h <= 1; h++) { // repete nas bordas para a textura emendar
          var g = x.createRadialGradient(cx + w * s, cy + h * s, 0, cx + w * s, cy + h * s, r);
          g.addColorStop(0, 'rgba(' + nb[0] + ',' + nb[1] + ')'); g.addColorStop(1, 'rgba(' + nb[0] + ',0)'); x.fillStyle = g; x.fillRect(0, 0, s, s);
        }
      }
      for (var k = 0; k < 2600; k++) { var b = Math.random(), sz = b > 0.985 ? 2.4 : b > 0.9 ? 1.4 : 0.8; x.fillStyle = b > 0.97 ? (Math.random() < 0.5 ? '#bfe6ff' : '#ffd9f4') : 'rgba(255,255,255,' + (0.35 + Math.random() * 0.65) + ')'; x.fillRect(Math.random() * s, Math.random() * s, sz, sz); }
      for (var q = 0; q < 26; q++) { var qx = Math.random() * s, qy = Math.random() * s, gg = x.createRadialGradient(qx, qy, 0, qx, qy, 7); gg.addColorStop(0, 'rgba(255,255,255,0.95)'); gg.addColorStop(1, 'rgba(160,200,255,0)'); x.fillStyle = gg; x.fillRect(qx - 8, qy - 8, 16, 16); }
    }, true);
    tex.ring = canvasTex(128, function (x, s) { x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(s / 2, s / 2, s / 2 - 6, 0, 7); x.stroke(); });
  }

  // ---------------- névoa de guerra no shader ----------------
  function fogPatch(m) {
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uFog = { value: fogTex }; sh.uniforms.uMapN = { value: N };
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 fw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nfw = instanceMatrix * fw;\n#endif\nvWP = (modelMatrix * fw).xyz;');
      sh.fragmentShader = 'uniform sampler2D uFog; uniform float uMapN; varying vec3 vWP;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nfloat fv = texture2D(uFog, vWP.xz / uMapN).r;\ngl_FragColor.rgb *= mix(0.035, 1.0, fv);');
    };
    return m;
  }

  // ---------------- paletas por bioma ----------------
  var PAL = {
    marte: { sand: '#8e4a30', sand2: '#6a3322', dust: '#a8673f', grey: '#6e4c40', wall: '#4e2818', wall2: '#9a5a38', wall3: '#6c3a24', top: '#5f3424', deep: '#3a1810', wet: '#4a2618',
      rock: '#5a2c1c', rock2: '#6e3522', bush: ['#3d2a16', '#5a4422'], outer: '#070302', mini: ['#3a1a10', '#8a3e22', '#843a20', '#2d6f8a'], bushes: 1 },
    verde: { sand: '#4f7a34', sand2: '#3b5f27', dust: '#7a7044', grey: '#5f6650', wall: '#463c34', wall2: '#7a6a58', wall3: '#5a5048', top: '#5a7440', deep: '#2a2a20', wet: '#4d4a30',
      rock: '#57504a', rock2: '#6a625a', bush: ['#2f5a22', '#5a7a30'], outer: '#03060a', mini: ['#3b352e', '#4f7a34', '#4a7230', '#2d6f8a'], bushes: 2.4 },
    cinza: { sand: '#5a5652', sand2: '#45423f', dust: '#77706a', grey: '#3e3d3e', wall: '#2e2c2c', wall2: '#5e5a58', wall3: '#45413f', top: '#4a4744', deep: '#1e1c1c', wet: '#333',
      rock: '#3a3838', rock2: '#4a4644', bush: ['#2a2826', '#4a4038'], outer: '#050505', mini: ['#262424', '#5a5652', '#55514d', '#2d6f8a'], bushes: 0.8 }
  };
  PAL.gelo = { sand: '#c9d6e2', sand2: '#a9bccd', dust: '#e6eef5', grey: '#8597a8', wall: '#5d7187', wall2: '#9fb6cc', wall3: '#7890a8', top: '#dfe9f2', deep: '#3a5670', wet: '#4f7c9c',
    rock: '#6f8398', rock2: '#93a8bc', bush: ['#9fb4c4', '#c6d6e2'], outer: '#02040a', mini: ['#56697c', '#c9d6e2', '#b8c8d6', '#7fd8ff'], bushes: 0.5, liquid: '#8fe3ff', liqE: [0.12, 0.32, 0.42], liqO: 0.78 };
  PAL.lava = { sand: '#2c2422', sand2: '#1f1918', dust: '#4a3a32', grey: '#3a3030', wall: '#1a1414', wall2: '#4a2a22', wall3: '#2e1e1a', top: '#352a26', deep: '#4a1a08', wet: '#5a2208',
    rock: '#241c1a', rock2: '#3a2a24', bush: ['#2a1e18', '#4a2a1a'], outer: '#050101', mini: ['#1a1212', '#2c2422', '#3a2e2a', '#ff6a1a'], bushes: 0.4, liquid: '#ff5a10', liqE: [0.9, 0.28, 0.04], liqO: 0.95 };
  PAL.cristal = { sand: '#3b3156', sand2: '#2d2545', dust: '#5a4a7a', grey: '#463e5e', wall: '#2a2244', wall2: '#7a5ab8', wall3: '#4a3a7a', top: '#5a4a8a', deep: '#1a1430', wet: '#2a2050',
    rock: '#5a3ea0', rock2: '#8a6ae0', bush: ['#6a4ac0', '#3dffc8'], outer: '#03020a', mini: ['#2a2244', '#3b3156', '#463e5e', '#b48aff'], bushes: 1.2 };
  function pal(map) { return PAL[map.biome] || PAL.marte; }

  // ---------------- terreno ----------------
  function buildTerrain(map) {
    N = map.N;
    var V = N * HRES + 1;
    // campo sólido suavizado
    var soft = new Float32Array(N * N), wsoft = new Float32Array(N * N), P = pal(map);
    for (var ty = 0; ty < N; ty++) for (var tx = 0; tx < N; tx++) {
      var s = 0, w = 0, sw = 0;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var x = tx + dx, y = ty + dy, ww = Math.exp(-(dx * dx + dy * dy) / 1.6);
        var v = (x < 0 || y < 0 || x >= N || y >= N) ? 1 : map.solid[y * N + x];
        s += (v === 1 ? 1 : 0) * ww; sw += (v === 2 ? 1 : 0) * ww; w += ww;
      }
      soft[ty * N + tx] = s / w; wsoft[ty * N + tx] = sw / w;
    }
    function sampleSoft(fx, fy, F) { // coordenadas em tiles (centros em .5)
      F = F || soft;
      var x = fx - 0.5, y = fy - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), ax = x - x0, ay = y - y0;
      function g(i, j) { i = Math.max(0, Math.min(N - 1, i)); j = Math.max(0, Math.min(N - 1, j)); return F[j * N + i]; }
      return (g(x0, y0) * (1 - ax) + g(x0 + 1, y0) * ax) * (1 - ay) + (g(x0, y0 + 1) * (1 - ax) + g(x0 + 1, y0 + 1) * ax) * ay;
    }
    // crateras decorativas em áreas livres
    var r = G.rng(map.seed ^ 0x51f0), craters = [];
    for (var c = 0; c < 26; c++) { var cx = 3 + r() * (N - 6), cy = 3 + r() * (N - 6); if (!map.solid[Math.floor(cy) * N + Math.floor(cx)] && map.biome !== 'verde') craters.push([cx, cy, 0.8 + r() * 1.8]); }
    heights = new Float32Array(V * V);
    var pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2), col = new Float32Array(V * V * 3);
    for (var j = 0; j < V; j++) for (var i = 0; i < V; i++) {
      var fx = i / HRES, fy = j / HRES, b = sampleSoft(fx, fy);
      var bn = b + (fbm(fx * 0.9 + 3, fy * 0.9) - 0.5) * 0.18;
      var cliff = bn < 0.36 ? 0 : bn > 0.52 ? 1 : (function (t) { return t * t * (3 - 2 * t); })((bn - 0.36) / 0.16);
      var h = cliff * (1.9 + fbm(fx * 0.35, fy * 0.35) * 1.1);
      h += (fbm(fx * 0.18 + 10, fy * 0.18) - 0.5) * 0.35 * (1 - cliff);
      h += cliff * (fbm(fx * 1.7, fy * 1.7) - 0.5) * 0.45 + cliff * Math.max(0, fbm(fx * 0.6 + 9, fy * 0.6) - 0.55) * 1.6;
      for (var k = 0; k < craters.length; k++) {
        var cr = craters[k], d = Math.hypot(fx - cr[0], fy - cr[1]) / cr[2];
        if (d < 1.35) h += d < 1 ? -0.22 * (1 - d * d) * cr[2] * 0.5 : 0.12 * (1 - (d - 1) / 0.35) * cr[2] * 0.4;
      }
      var wb = sampleSoft(fx, fy, wsoft); if (wb > 0.05) h -= Math.min(1, wb / 0.45) * 0.8;
      heights[j * V + i] = h;
      var o = (j * V + i) * 3; pos[o] = fx; pos[o + 1] = h; pos[o + 2] = fy;
      uv[(j * V + i) * 2] = fx * 0.22; uv[(j * V + i) * 2 + 1] = fy * 0.22;
    }
    var idx = [];
    for (var y2 = 0; y2 < V - 1; y2++) for (var x2 = 0; x2 < V - 1; x2++) {
      var a = y2 * V + x2, bb = a + 1, cc = a + V, dd = cc + 1;
      idx.push(a, cc, bb, bb, cc, dd);
    }
    var geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T3.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // cores: areia, manchas, paredes de penhasco em camadas, topos
    var nor = geo.attributes.normal.array, C = new T3.Color(), sand = new T3.Color(P.sand), sand2 = new T3.Color(P.sand2), dust = new T3.Color(P.dust), grey = new T3.Color(P.grey),
      wall = new T3.Color(P.wall), wall2 = new T3.Color(P.wall2), wall3 = new T3.Color(P.wall3), top = new T3.Color(P.top), deep = new T3.Color(P.deep), wet = new T3.Color(P.wet), W2 = new T3.Color();
    for (var q = 0; q < V * V; q++) {
      var px = pos[q * 3], pz = pos[q * 3 + 2], ph = pos[q * 3 + 1], ny = nor[q * 3 + 1];
      var n1 = fbm(px * 0.25, pz * 0.25), n2 = fbm(px * 1.3 + 5, pz * 1.3);
      var n3 = fbm(px * 0.07 + 20, pz * 0.07);
      C.copy(sand).lerp(sand2, Math.max(0, Math.min(1, (n1 - 0.35) * 2))).lerp(dust, Math.max(0, n2 - 0.55) * 1.4).lerp(grey, Math.max(0, n3 - 0.5) * 1.2);
      var steep = Math.max(0, Math.min(1, (0.93 - ny) / 0.3));
      if (steep > 0) {
        var band = Math.sin(ph * 7.5 + n2 * 3), band2 = Math.sin(ph * 19 + n1 * 6);
        W2.copy(wall).lerp(wall2, Math.max(0, band) * 0.8).lerp(wall3, Math.max(0, band2) * 0.4);
        C.lerp(W2, steep);
      }
      if (ph > 1.0) { var tp = Math.min(1, (ph - 1.0) / 0.6) * (ny > 0.8 ? 1 : 0.3); C.lerp(top, tp * 0.65); C.lerp(grey, tp * Math.max(0, n2 - 0.4)); }
      if (ph < -0.05) C.lerp(map.biome === 'verde' ? wet : deep, Math.min(1, -ph * 2.5));
      col[q * 3] = C.r; col[q * 3 + 1] = C.g; col[q * 3 + 2] = C.b;
    }
    geo.setAttribute('color', new T3.BufferAttribute(col, 3));
    var mat = fogPatch(new T3.MeshStandardMaterial({ map: tex.ground, vertexColors: true, roughness: 0.96, metalness: 0.0 }));
    terrain = new T3.Mesh(geo, mat); terrain.receiveShadow = true;
    scene.add(terrain);
    // chão escuro fora do mapa
    if (map.solid.indexOf(2) >= 0) { // água do rio
      var wg = new T3.PlaneGeometry(N, N, 1, 1); wg.rotateX(-Math.PI / 2); wg.translate(N / 2, -0.36, N / 2);
      var LP = pal(map); R.liqE = LP.liqE || [0.04, 0.12, 0.18];
      R.water = new T3.Mesh(wg, fogPatch(new T3.MeshStandardMaterial({ color: LP.liquid || '#2b6f8f', roughness: 0.12, metalness: 0.2, transparent: true, opacity: LP.liqO || 0.85, emissive: '#0a2a3a' })));
      R.water.receiveShadow = true; scene.add(R.water);
    } else R.water = null;
    var sp = tex.space.clone(); sp.needsUpdate = true; sp.repeat.set(5, 5);
    var outer = new T3.Mesh(new T3.PlaneGeometry(N * 8, N * 8), new T3.MeshBasicMaterial({ map: sp, color: '#c8d4ff' }));
    outer.rotation.x = -Math.PI / 2; outer.position.set(N / 2, -9, N / 2); scene.add(outer);
    // borda luminosa da plataforma
    var rim = new T3.Mesh(new T3.BoxGeometry(N + 0.6, 8.6, N + 0.6), new T3.MeshStandardMaterial({ color: '#141824', roughness: 0.5, metalness: 0.6, emissive: '#0b1a2a' }));
    rim.position.set(N / 2, -4.75, N / 2); scene.add(rim);
    [[N / 2, 0, N + 0.31, N + 0.62, 0.06], [N / 2, 0, -0.31, N + 0.62, 0.06], [-0.31, 0, N / 2, 0.06, N + 0.62], [N + 0.31, 0, N / 2, 0.06, N + 0.62]].forEach(function (q) {
      var ln = new T3.Mesh(new T3.BoxGeometry(q[3], 0.08, q[4]), new T3.MeshBasicMaterial({ color: '#4fd6ff', toneMapped: false })); ln.position.set(q[0], -0.55, q[2]); scene.add(ln);
      var ln2 = ln.clone(); ln2.material = new T3.MeshBasicMaterial({ color: '#ff4fd8', toneMapped: false }); ln2.position.y = -2.2; scene.add(ln2);
    });
    makeMotes(map, r);
    scatter(map, r);
  }

  R.h = function (wx, wy) { // altura em px do mundo
    if (!heights) return 0;
    var V = N * HRES + 1, fx = wx * K * HRES, fy = wy * K * HRES;
    fx = Math.max(0, Math.min(V - 1.001, fx)); fy = Math.max(0, Math.min(V - 1.001, fy));
    var x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    var a = heights[y0 * V + x0], b = heights[y0 * V + x0 + 1], c = heights[(y0 + 1) * V + x0], d = heights[(y0 + 1) * V + x0 + 1];
    return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay;
  };

  // pedras e arbustos secos espalhados
  function scatter(map, r) {
    var lite = G.quality === 'leve';
    var rockGeo = new T3.DodecahedronGeometry(0.16, 0);
    var nR = lite ? 260 : 620, rocks = new T3.InstancedMesh(rockGeo, fogPatch(new T3.MeshStandardMaterial({ roughness: 0.9, flatShading: true })), nR);
    var m = new T3.Matrix4(), q = new T3.Quaternion(), s = new T3.Vector3(), p = new T3.Vector3(), c = new T3.Color(), e = new T3.Euler();
    var placed = 0;
    for (var i = 0; i < nR * 3 && placed < nR; i++) {
      var x = 1 + r() * (N - 2), y = 1 + r() * (N - 2), sv0 = map.solid[Math.floor(y) * N + Math.floor(x)], solid = sv0 === 1;
      if (sv0 === 2) continue;
      var nearBase = map.bases.some(function (b) { return Math.hypot(b.x - x, b.y - y) < 3; });
      if (nearBase || (!solid && r() < 0.35)) continue;
      var sc = solid ? 0.8 + r() * 2.4 : 0.25 + r() * 0.8;
      e.set(r() * 3, r() * 6, r() * 3); q.setFromEuler(e); s.set(sc * (0.8 + r() * 0.6), sc * (0.5 + r() * 0.5), sc * (0.8 + r() * 0.6));
      p.set(x, R.h(x * 32, y * 32) - 0.04 * sc, y);
      m.compose(p, q, s); rocks.setMatrixAt(placed, m);
      c.set(solid ? pal(map).rock : pal(map).rock2).offsetHSL(0, 0, (r() - 0.5) * 0.08); rocks.setColorAt(placed, c);
      placed++;
    }
    rocks.count = placed; rocks.castShadow = !lite; rocks.receiveShadow = true; scene.add(rocks);
    // arbustos: tufos de galhos finos
    var bushGeo = (function () {
      var parts = [];
      for (var k = 0; k < 7; k++) { var g = new T3.ConeGeometry(0.012, 0.26, 3); g.translate(0, 0.13, 0); g.rotateZ((Math.random() - 0.5) * 1.6); g.rotateY(k / 7 * Math.PI * 2); parts.push(g.toNonIndexed()); }
      var n = 0; parts.forEach(function (g) { n += g.attributes.position.count; });
      var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), o = 0;
      parts.forEach(function (g) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; });
      var bg = new T3.BufferGeometry(); bg.setAttribute('position', new T3.BufferAttribute(pos, 3)); bg.setAttribute('normal', new T3.BufferAttribute(nor, 3)); return bg;
    })();
    var nB = Math.round((lite ? 120 : 320) * pal(map).bushes * Math.min(2.6, N * N / 4096)), bushes = new T3.InstancedMesh(bushGeo, fogPatch(new T3.MeshStandardMaterial({ roughness: 1 })), nB), pb = 0;
    for (var j = 0; j < nB * 3 && pb < nB; j++) {
      var bx = 1 + r() * (N - 2), by = 1 + r() * (N - 2);
      if (map.solid[Math.floor(by) * N + Math.floor(bx)]) continue;
      if (map.bases.some(function (b) { return Math.hypot(b.x - bx, b.y - by) < 3; })) continue;
      var bs = 0.7 + r() * 1.1; e.set(0, r() * 6, 0); q.setFromEuler(e); s.set(bs, bs, bs); p.set(bx, R.h(bx * 32, by * 32), by);
      m.compose(p, q, s); bushes.setMatrixAt(pb, m); c.set(pal(map).bush[r() < 0.5 ? 0 : 1]); bushes.setColorAt(pb, c); pb++;
    }
    bushes.count = pb; scene.add(bushes);
  }

  // ---------------- inicialização ----------------
  R.init = function (S, canvas) {
    T3 = window.THREE;
    if (!renderer) {
      try { renderer = new T3.WebGLRenderer({ canvas: canvas, antialias: G.quality !== 'leve' && (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' }); }
      catch (e) { R.failed = true; return false; }
      renderer.outputColorSpace = T3.SRGBColorSpace;
      renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.type = T3.PCFSoftShadowMap;
      makeTextures();
      models = G.buildModels(T3);
      R.env = makeEnv();
      // humanos: metal pintado com reflexo; alienígenas: carapaça orgânica brilhante (verniz)
      mats.body = new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 });
      mats.flesh = G.quality === 'leve' ? new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.1 })
        : new T3.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.22, sheen: 0.3, sheenRoughness: 0.6, sheenColor: new T3.Color('#4fffd2') });
      mats.glow = new T3.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      mats.selMe = new T3.MeshBasicMaterial({ map: tex.ring, color: '#7dff9a', transparent: true, depthWrite: false, opacity: 0.9 });
      mats.selEn = new T3.MeshBasicMaterial({ map: tex.ring, color: '#ff5a4a', transparent: true, depthWrite: false, opacity: 0.9 });
      mats.selAl = new T3.MeshBasicMaterial({ map: tex.ring, color: '#4fd6ff', transparent: true, depthWrite: false, opacity: 0.9 });
      // marca de cor do jogador no chão (partidas com 3 ou 4)
      mats.pc = G.PCOLORS.map(function (c) { return new T3.MeshBasicMaterial({ map: tex.ring, color: c, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false }); });
      mats.ghostOk = new T3.MeshBasicMaterial({ color: '#7dff9a', transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
      mats.ghostNo = new T3.MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
      R.geoTile = new T3.BoxGeometry(0.94, 0.5, 0.94); R.geoTile.translate(0, 0.25, 0);
      mats.hpBg = new T3.SpriteMaterial({ color: '#000000', opacity: 0.65, transparent: true, depthTest: false });
      mats.hp = ['#ff4a3a', '#ffd24a', '#5dff8f'].map(function (c) { return new T3.SpriteMaterial({ color: c, depthTest: false }); });
      R.geoRing = new T3.PlaneGeometry(1, 1); R.geoRing.rotateX(-Math.PI / 2);
      R.geoTracer = new T3.BoxGeometry(1, 1, 1); R.geoTracer.translate(0.5, 0, 0);
      R.geoBall = new T3.SphereGeometry(1, 10, 8);
    }
    renderer.shadowMap.enabled = G.quality !== 'leve';
    R.pixelRatio = Math.min(G.quality === 'leve' ? 1 : 1.75, window.devicePixelRatio || 1);
    renderer.setPixelRatio(R.pixelRatio);
    // cena nova a cada partida
    scene = new T3.Scene();
    scene.background = new T3.Color('#04030b');
    scene.environment = R.env; scene.environmentIntensity = 0.8;
    R.composer = null;
    camera = new T3.PerspectiveCamera(38, 1, 0.5, 200);
    hemi = new T3.HemisphereLight('#ffd9bf', '#5a2414', 0.9); scene.add(hemi);
    sun = new T3.DirectionalLight('#fff0dc', 2.6); sun.castShadow = true;
    sun.shadow.mapSize.set(G.quality === 'leve' ? 512 : 2048, G.quality === 'leve' ? 512 : 2048);
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    sunTarget = new T3.Object3D(); scene.add(sunTarget); sun.target = sunTarget; scene.add(sun);
    lpool = []; for (var li = 0; li < 6; li++) { var pl = new T3.PointLight('#ffffff', 0, 6, 1.8); scene.add(pl); lpool.push(pl); }
    N = S.map.N;
    fogData = new Uint8Array(N * N * 4);
    fogTex = new T3.DataTexture(fogData, N, N, T3.RGBAFormat); fogTex.magFilter = T3.LinearFilter; fogTex.minFilter = T3.LinearFilter; fogTex.needsUpdate = true;
    R.motes = null; R.tm = {}; objs.clear(); fxObjs = []; ventObjs.clear(); pingObjs = []; relicObjs.clear(); ghostObj = null; ghostTiles = [];
    if (terrain) terrain.geometry.dispose();
    buildTerrain(S.map);
    R.ready = true;
    return true;
  };

  R.resize = function (w, h) { if (!renderer) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); R.W = w; R.H = h; if (R.composer) { R.composer.setSize(w, h); R.bloom.resolution.set(w, h); } };

  // ambiente para reflexos: céu quente em cima, chão escuro, alguns painéis claros para brilhos nas bordas
  function makeEnv() {
    var pm = new T3.PMREMGenerator(renderer), sc = new T3.Scene();
    var sg = new T3.SphereGeometry(10, 32, 16), col = [], p = sg.attributes.position, c = new T3.Color(), top = new T3.Color('#e8f2ff'), hor = new T3.Color('#8a5fd0'), bot = new T3.Color('#0a0716');
    for (var i = 0; i < p.count; i++) { var y = p.getY(i) / 10; if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6)); else c.copy(hor).lerp(bot, Math.min(1, -y * 3)); col.push(c.r, c.g, c.b); }
    sg.setAttribute('color', new T3.Float32BufferAttribute(col, 3));
    sc.add(new T3.Mesh(sg, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide })));
    [[6, 6, 2, '#ffffff', 3], [-7, 4, -3, '#4fd6ff', 2.6], [2, 7, -6, '#ff7ae0', 2.2], [-3, 2, 7, '#ffb347', 1.6]].forEach(function (q) {
      var m = new T3.Mesh(new T3.PlaneGeometry(q[4], q[4] * 0.6), new T3.MeshBasicMaterial({ color: q[3], side: T3.DoubleSide }));
      m.position.set(q[0], q[1], q[2]); m.lookAt(0, 0, 0); sc.add(m);
    });
    var env = pm.fromScene(sc, 0.03).texture; pm.dispose(); sg.dispose();
    return env;
  }

  // brilho (bloom) nas luzes, só na qualidade alta
  function ensureComposer() {
    var FX = window.THREE_FX;
    if (R.composer || !FX || G.quality === 'leve' || R.noFx) return R.composer;
    try {
      var w = R.W || innerWidth, h = R.H || innerHeight;
      R.composer = new FX.EffectComposer(renderer);
      R.composer.setPixelRatio(R.pixelRatio);
      R.composer.setSize(w, h);
      R.rpass = new FX.RenderPass(scene, camera); R.composer.addPass(R.rpass);
      R.bloom = new FX.UnrealBloomPass(new T3.Vector2(w, h), 0.42, 0.5, 0.93); R.composer.addPass(R.bloom);
      R.composer.addPass(new FX.OutputPass());
    } catch (e) { R.composer = null; R.noFx = true; }
    return R.composer;
  }

  // ---------------- câmera ----------------
  var view = G.view = { x: 0, y: 0, d: 15, pitch: 0.95 };
  function placeCamera() {
    var tx = view.x * K, tz = view.y * K, th = R.h(view.x, view.y) * 0.5;
    camera.position.set(tx, th + Math.sin(view.pitch) * view.d, tz + Math.cos(view.pitch) * view.d);
    camera.lookAt(tx, th, tz);
    camera.updateMatrixWorld();
  }
  G.screenToWorld = function (sx, sy) {
    if (!camera) return { x: 0, y: 0 };
    placeCamera();
    var v = new T3.Vector3((sx / R.W) * 2 - 1, -(sy / R.H) * 2 + 1, 0.5).unproject(camera);
    var dir = v.sub(camera.position).normalize();
    var gh = R.h(view.x, view.y) * 0.5;
    var t = (gh - camera.position.y) / dir.y; if (!(t > 0)) t = 200;
    var p = camera.position.clone().add(dir.multiplyScalar(t));
    return { x: p.x / K, y: p.z / K };
  };
  G.worldToScreen = function (x, y, hUp) {
    var v = new T3.Vector3(x * K, R.h(x, y) + (hUp || 0), y * K).project(camera);
    return { x: (v.x + 1) / 2 * R.W, y: (1 - v.y) / 2 * R.H, z: v.z };
  };
  view.clamp = function () {
    var ws = N * 32;
    view.d = Math.max(7, Math.min(34, view.d));
    view.x = Math.max(64, Math.min(ws - 64, view.x)); view.y = Math.max(96, Math.min(ws + 32, view.y));
  };
  view.center = function (x, y) { view.x = x; view.y = y + 60; view.clamp(); };
  view.pan = function (sx0, sy0, sx1, sy1) { var a = G.screenToWorld(sx0, sy0), b = G.screenToWorld(sx1, sy1); view.x -= b.x - a.x; view.y -= b.y - a.y; view.clamp(); };
  view.zoomAt = function (sx, sy, f) { var a = G.screenToWorld(sx, sy); view.d /= f; view.clamp(); var b = G.screenToWorld(sx, sy); view.x -= b.x - a.x; view.y -= b.y - a.y; view.clamp(); };
  view.corners = function () { return [G.screenToWorld(0, 0), G.screenToWorld(R.W, 0), G.screenToWorld(R.W, R.H), G.screenToWorld(0, R.H)]; };

  // ---------------- unidades ----------------
  // jogadores da mesma facção: o primeiro fica com as cores originais, os outros ganham a cor do jogador na armadura e nas luzes
  function teamMats(S, o) {
    var f = S.players[o].f, first = -1;
    for (var i = 0; i < S.players.length; i++) if (S.players[i].f === f) { first = i; break; }
    if (first === o) return null;
    if (R.tm[o]) return R.tm[o];
    var c = new T3.Color(G.PCOLORS[o % G.PCOLORS.length]), alien = G.FACTIONS[f].kind === 'alien';
    var body = (alien ? mats.flesh : mats.body).clone(); body.color = new T3.Color(1, 1, 1).lerp(c, alien ? 0.7 : 0.55); body._shared = true;
    var glow = new T3.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.5), toneMapped: false }); glow._shared = true;
    return (R.tm[o] = { body: body, glow: glow });
  }
  function makeObj(e, S) {
    var T = G.TYPES[e.t], md = models[e.t], f = G.FACTIONS[S.players[e.o].f];
    var g = new T3.Group(), alien = f.kind === 'alien', tm = teamMats(S, e.o);
    var bodyMat = tm ? tm.body : alien ? mats.flesh : mats.body, glowMat = tm ? tm.glow : mats.glow;
    function meshes(geo, parent) {
      if (geo.body) { var b = new T3.Mesh(geo.body, bodyMat); b.castShadow = true; parent.add(b); }
      if (geo.glow) { var gl = new T3.Mesh(geo.glow, glowMat); parent.add(gl); }
    }
    var inner = new T3.Group(); g.add(inner);
    meshes(md.main, inner);
    var parts = {};
    for (var k in md.parts) {
      var pd = md.parts[k], pg = new T3.Group();
      pg.position.set(pd.pivot[0], pd.pivot[1], pd.pivot[2]);
      meshes(pd.geo, pg); inner.add(pg); parts[k] = { g: pg, d: pd };
    }
    // escala do visual conforme o tamanho
    var vis = T.building ? (T.role === 'hq' ? 1.0 : 1.05) : 1.15;
    inner.scale.setScalar(vis * (md.scale || 1));
    var ring = new T3.Mesh(R.geoRing, e.o === R.me ? mats.selMe : G.foe(S, e.o, R.me) ? mats.selEn : mats.selAl);
    if (S.players.length > 2 && !T.wall && T.role !== 'mineB') { // cor do dono sempre visível
      var pm = new T3.Mesh(R.geoRing, mats.pc[e.o % mats.pc.length]), ps = T.size * K * (T.building ? 1.25 : 1.5);
      pm.scale.set(ps, 1, ps); pm.position.y = 0.025; g.add(pm);
    }
    var rs = T.size * K * (T.building ? 1.5 : 1.9); ring.scale.set(rs, 1, rs); ring.position.y = 0.03; ring.visible = false; g.add(ring);
    var hpBg = new T3.Sprite(mats.hpBg), hp = new T3.Sprite(mats.hp[2]); hp.center.set(0, 0.5);
    var bw = Math.max(0.45, T.size * K * 1.4), top = T.building ? (T.role === 'hq' ? 1.5 : 1.15) : (T.air ? 0.55 : 0.95);
    hpBg.scale.set(bw + 0.04, 0.075, 1); hp.scale.set(bw, 0.05, 1);
    hpBg.position.y = hp.position.y = top; hp.position.x = -bw / 2; hpBg.renderOrder = 10; hp.renderOrder = 11;
    hpBg.visible = hp.visible = false; g.add(hpBg); g.add(hp);
    g.userData = { inner: inner, parts: parts, ring: ring, hp: hp, hpBg: hpBg, bw: bw, lx: e.x, ly: e.y, walk: 0, T: T, md: md, rot: -e.ang };
    if (T.role === 'hq') g.userData.lreq = { c: new T3.Color(alien ? f.color2 : f.color), i: 0, d: 7, p: new T3.Vector3(), prio: 1 };
    scene.add(g);
    return g;
  }

  R.objOf = function (id) { return objs.get(id); }; // para testes
  function syncEnts(S, me, ui, t, dt) {
    var seen = new Set(), sel = ui.sel || {};
    for (var i = 0; i < S.ents.length; i++) {
      var e = S.ents[i]; if (e.hp <= 0) continue;
      var vis = e.o === me || G.seenBy(S, me, e);
      var o = objs.get(e.id);
      if (!vis) { if (o) o.visible = false; seen.add(e.id); continue; }
      if (!o) { o = makeObj(e, S); objs.set(e.id, o); }
      o.visible = true; seen.add(e.id);
      var u = o.userData, T = u.T;
      var moved = Math.hypot(e.x - u.lx, e.y - u.ly); u.lx = e.x; u.ly = e.y;
      u.walk = u.walk * 0.85 + (moved > 0.05 ? 1 : 0) * 0.15;
      var gy = R.h(e.x, e.y);
      var air = T.air ? 1.6 + Math.sin(t * 3 + e.id) * 0.08 : (u.md.hover ? 0.12 + Math.sin(t * 2.5 + e.id) * 0.05 : 0);
      var bp = e.bp === undefined ? 1 : e.bp, pf = 2.2 / (T.build || 10), drop = 0;
      if (bp < pf) { var kk = bp / pf; drop = 14 * Math.pow(1 - kk, 2); }
      o.position.set(e.x * K, gy + air + drop, e.y * K);
      if (bp < 1) {
        if (!u.flame) { u.flame = sprite(G.FACTIONS[S.players[e.o].f].kind === 'alien' ? '#9dff6a' : '#ffb15a', true); u.flame.scale.set(1.2, 2.2, 1); o.add(u.flame); }
        u.flame.visible = drop > 0.05; u.flame.position.y = -0.6; u.flame.material.opacity = 0.7 + Math.random() * 0.3;
      } else if (u.flame) { o.remove(u.flame); u.flame.material.dispose(); u.flame = null; }
      if (!T.building) {
        var target = -e.ang, d = target - u.rot;
        while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        u.rot += d * Math.min(1, dt * 12); u.inner.rotation.y = u.rot;
      }
      // animações
      var P = u.parts;
      if (P.legL) { var sw = Math.sin(t * 11 + e.id) * 0.6 * u.walk; P.legL.g.rotation.z = sw; P.legR.g.rotation.z = -sw; u.inner.position.y = Math.abs(Math.sin(t * 11 + e.id)) * 0.03 * u.walk; }
      if (P.legs) { P.legs.g.rotation.x = Math.sin(t * 22 + e.id) * 0.12 * u.walk; P.legs.g.position.y = P.legs.d.pivot[1] + Math.sin(t * 22 + e.id) * 0.015 * u.walk; }
      if (u.md.bob) u.inner.position.y = Math.abs(Math.sin(t * 5 + e.id)) * 0.035 * (0.3 + u.walk);
      for (var k in P) {
        var pd = P[k].d;
        if (pd.spin) P[k].g.rotation.y += pd.spin * dt;
        if (pd.flap) P[k].g.rotation.x = pd.flap * Math.sin(t * 16 + e.id) * 0.55;
        if (pd.pulse) { var sc = 1 + Math.sin(t * 3 + e.id) * 0.1; P[k].g.scale.setScalar(sc); }
        if (pd.aim && T.building) P[k].g.rotation.y = -e.ang;
        if (pd.lv2) P[k].g.visible = (e.lv || 1) >= 2 || (e.upg > 0 && Math.sin(t * 10) > 0);
      }
      if (T.air) o.rotation.z = 0;
      // flash ao ser atingido
      var vs = (T.building ? (T.role === 'hq' ? 1 : 1.05) : 1.15) * (e.hit > 0 ? 1.06 : 1) * ((models[e.t] && models[e.t].scale) || 1);
      u.inner.scale.setScalar(vs);
      if (bp < 1 && bp >= pf) u.inner.scale.y = vs * (0.35 + 0.65 * (bp - pf) / (1 - pf));
      // seleção e vida
      u.ring.visible = !!sel[e.id];
      if (T.air) u.ring.position.y = -air + 0.03 - (gy - R.h(e.x, e.y));
      var showHp = !!sel[e.id] || e.hp < T.hp;
      u.hp.visible = u.hpBg.visible = showHp;
      if (showHp) { var fr = Math.max(0, e.hp / T.hp); u.hp.scale.x = u.bw * fr; u.hp.material = mats.hp[fr > 0.6 ? 2 : fr > 0.3 ? 1 : 0]; }
      if (u.lreq) { u.lreq.i = (R.dark * 3 + 0.5) * (0.85 + 0.15 * Math.sin(t * 2)); u.lreq.p.set(o.position.x, o.position.y + 1.4, o.position.z); lreqs.push(u.lreq); }
    }
    objs.forEach(function (o, id) { if (!seen.has(id)) { scene.remove(o); objs.delete(id); } });
  }

  // ---------------- fendas de éter ----------------
  function syncVents(S, me, t) {
    var ex = S.explored[me];
    for (var i = 0; i < S.map.vents.length; i++) {
      var v = S.map.vents[i], o = ventObjs.get(v.id);
      if (!o) {
        o = new T3.Group();
        var lava = new T3.Group(), lavaMat = new T3.MeshBasicMaterial({ color: '#ffb347', toneMapped: false }), rockMat = new T3.MeshStandardMaterial({ color: '#3a1a10', roughness: 0.9, flatShading: true });
        for (var cs = 0; cs < 5; cs++) { var ca = cs / 5 * Math.PI * 2 + v.id, cl = 0.3 + (cs % 2) * 0.25; var seg = new T3.Mesh(new T3.BoxGeometry(cl, 0.03, 0.045), lavaMat); seg.position.set(Math.cos(ca) * cl / 2, 0.02, Math.sin(ca) * cl / 2); seg.rotation.y = -ca; lava.add(seg); }
        var pool = new T3.Mesh(new T3.CircleGeometry(0.1, 8), lavaMat); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.025; lava.add(pool);
        o.add(lava);
        for (var rs = 0; rs < 6; rs++) { var ra = rs / 6 * Math.PI * 2 + 0.4, rk = new T3.Mesh(new T3.DodecahedronGeometry(0.07 + (rs % 3) * 0.03, 0), rockMat); rk.position.set(Math.cos(ra) * 0.42, 0.03, Math.sin(ra) * 0.42); rk.rotation.set(rs, rs * 2, 0); rk.castShadow = true; o.add(rk); }
        lava.userData.mat = lavaMat;
        var halo = new T3.Sprite(new T3.SpriteMaterial({ map: tex.glow, color: '#ff8a2a', transparent: true, blending: T3.AdditiveBlending, depthWrite: false }));
        halo.scale.set(1.8, 1.8, 1); halo.position.y = 0.15; o.add(halo);
        var puffs = [];
        for (var k = 0; k < 4; k++) { var p = new T3.Sprite(new T3.SpriteMaterial({ map: tex.smoke, color: '#ffcf9a', transparent: true, depthWrite: false, opacity: 0.4 })); o.add(p); puffs.push(p); }
        o.userData = { halo: halo, puffs: puffs, lava: lava };
        o.position.set(v.x * K, R.h(v.x, v.y), v.y * K);
        scene.add(o); ventObjs.set(v.id, o);
      }
      var k2 = Math.floor(v.y / G.TILE) * N + Math.floor(v.x / G.TILE);
      o.visible = !!ex[k2];
      if (!o.visible) continue;
      var pulse = 0.75 + 0.25 * Math.sin(t * 3 + v.id), taken = v.by && S.byId[v.by];
      o.userData.halo.material.opacity = (taken ? 0.35 : 0.85) * pulse;
      o.userData.lava.userData.mat.color.setRGB(1, 0.45 + 0.25 * pulse, 0.12);
      o.userData.puffs.forEach(function (p, j) {
        var ph = (t * 0.35 + j / 4 + v.id * 0.17) % 1;
        p.position.set(Math.sin(ph * 5 + j) * 0.2, 0.2 + ph * 1.8, Math.cos(ph * 4 + j) * 0.2);
        var s = 0.4 + ph * 1.2; p.scale.set(s, s, 1); p.material.opacity = 0.35 * (1 - ph) * (taken ? 0.4 : 1);
      });
    }
  }

  // ---------------- efeitos ----------------
  function facColor(f, alt) { var F = G.FACTIONS[f] || G.FACTIONS.aurora; return F.kind === 'alien' ? (alt ? F.color : F.color2) : (alt ? '#ffffff' : F.color); }
  function sprite(color, add, texr) { return new T3.Sprite(new T3.SpriteMaterial({ map: texr || tex.glow, color: color, transparent: true, depthWrite: false, blending: add ? T3.AdditiveBlending : T3.NormalBlending })); }
  function makeFx(fx) {
    var o = new T3.Group(), u = { parts: [] };
    var x1 = (fx.x1 !== undefined ? fx.x1 : fx.x), y1 = (fx.y1 !== undefined ? fx.y1 : fx.y);
    switch (fx.k) {
      case 'shot': {
        var c = facColor(fx.f), m = new T3.Mesh(R.geoTracer, new T3.MeshBasicMaterial({ color: c, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false }));
        var a = new T3.Vector3(fx.x1 * K, R.h(fx.x1, fx.y1) + 0.45, fx.y1 * K), b = new T3.Vector3(fx.x2 * K, R.h(fx.x2, fx.y2) + 0.35, fx.y2 * K);
        var len = a.distanceTo(b); m.position.copy(a); m.scale.set(len, fx.heavy ? 0.06 : 0.03, fx.heavy ? 0.06 : 0.03);
        m.quaternion.setFromUnitVectors(new T3.Vector3(1, 0, 0), b.clone().sub(a).normalize());
        o.add(m); u.parts.push(m);
        var fl = sprite(c, true); fl.position.copy(b); fl.scale.setScalar(fx.heavy ? 0.6 : 0.3); o.add(fl); u.parts.push(fl);
        var mz = sprite('#ffffff', true); mz.position.copy(a); mz.scale.setScalar(fx.heavy ? 0.5 : 0.25); o.add(mz); u.parts.push(mz);
        u.upd = function (k) { m.material.opacity = 1 - k; fl.material.opacity = 1 - k; mz.material.opacity = 1 - k; };
        break;
      }
      case 'shell': {
        var alien = (G.FACTIONS[fx.f] || {}).kind === 'alien';
        var ball = new T3.Mesh(R.geoBall, new T3.MeshBasicMaterial({ color: alien ? '#b8ff6a' : '#fff1c8', toneMapped: false }));
        ball.scale.setScalar((alien ? 0.09 : 0.06) * (fx.big ? 2.6 : 1)); o.add(ball);
        var gl = sprite(alien ? '#7dff6a' : '#ffbf6a', true); gl.scale.setScalar(fx.big ? 1.6 : 0.6); o.add(gl);
        var trail = [];
        if (fx.big) for (var ti = 0; ti < 10; ti++) { var tr = sprite(alien ? '#6aff8a' : '#ffcf8a', true); tr.scale.setScalar(0.9 - ti * 0.07); o.add(tr); trail.push(tr); }
        var arc = fx.big ? 9 : 2.6;
        u.upd = function (k) {
          function at(kk, v) { var x = fx.x1 + (fx.x2 - fx.x1) * kk, y = fx.y1 + (fx.y2 - fx.y1) * kk; v.set(x * K, R.h(x, y) + 0.4 + Math.sin(kk * Math.PI) * arc, y * K); }
          at(k, ball.position); gl.position.copy(ball.position);
          for (var j = 0; j < trail.length; j++) { at(Math.max(0, k - (j + 1) * 0.012), trail[j].position); trail[j].material.opacity = 0.55 * (1 - j / trail.length); }
        };
        break;
      }
      case 'boom': {
        var r = fx.r * K * (fx.small ? 1.6 : 2.2), al = (G.FACTIONS[fx.f] || {}).kind === 'alien' && fx.small;
        var fb = sprite(al ? '#9dff7a' : '#ffb15a', true); o.add(fb);
        var core = sprite('#fff6dc', true); o.add(core);
        var smokes = [];
        for (var s = 0; s < (fx.small ? 2 : 4); s++) { var sm = sprite(al ? '#3c5a2a' : '#2a1a14', false, tex.smoke); sm.userData.dx = (Math.random() - 0.5) * r; sm.userData.dz = (Math.random() - 0.5) * r; o.add(sm); smokes.push(sm); }
        var gy = R.h(fx.x, fx.y);
        o.position.set(fx.x * K, gy, fx.y * K);
        var lt = u.lreq = { c: new T3.Color(al ? '#9dff7a' : '#ff9a4a'), i: 0, d: r * 5 + 2, p: new T3.Vector3(fx.x * K, gy + 0.6, fx.y * K) };
        u.upd = function (k) {
          fb.scale.setScalar(r * (0.8 + k * 1.6)); fb.position.y = 0.3 + k * 0.4; fb.material.opacity = Math.max(0, 1 - k * 1.4);
          core.scale.setScalar(r * 0.7 * (1 - k)); core.position.y = 0.3; core.material.opacity = Math.max(0, 1 - k * 2);
          smokes.forEach(function (sm, j) { sm.position.set(sm.userData.dx * k, 0.4 + k * (1.2 + j * 0.3), sm.userData.dz * k); sm.scale.setScalar(r * (0.6 + k * 1.8)); sm.material.opacity = 0.75 * Math.sin(Math.min(1, k * 1.3) * Math.PI); });
          lt.i = 5 * Math.max(0, 1 - k * 2);
        };
        break;
      }
      case 'mark': {
        var ring = new T3.Mesh(R.geoRing, new T3.MeshBasicMaterial({ map: tex.ring, color: '#ff3a3a', transparent: true, depthWrite: false, toneMapped: false }));
        var rr = fx.r * K * 2; ring.scale.set(rr, 1, rr); o.add(ring);
        o.position.set(fx.x * K, R.h(fx.x, fx.y) + 0.06, fx.y * K);
        u.upd = function (k, t) { ring.material.opacity = 0.5 + 0.5 * Math.sin(t * 14); ring.rotation.y = t * 0.8; var s = rr * (1.2 - k * 0.2); ring.scale.set(s, 1, s); };
        break;
      }
      case 'strike': {
        var alien2 = (G.FACTIONS[fx.f] || {}).kind === 'alien', R2 = fx.r * K;
        o.position.set(fx.x * K, R.h(fx.x, fx.y), fx.y * K);
        var flash = sprite(alien2 ? '#c8ff7a' : '#bff2ff', true); o.add(flash);
        var lt2 = u.lreq = { c: new T3.Color(alien2 ? '#9dff7a' : '#8fdcff'), i: 0, d: R2 * 7, p: new T3.Vector3(fx.x * K, R.h(fx.x, fx.y) + 1, fx.y * K), prio: 2 };
        var beam = null, clouds = [];
        if (!alien2) { beam = new T3.Mesh(new T3.CylinderGeometry(R2 * 0.25, R2 * 0.45, 30, 12, 1, true), new T3.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, toneMapped: false })); beam.position.y = 15; o.add(beam); }
        for (var c2 = 0; c2 < 6; c2++) { var cl = sprite(alien2 ? '#7a3aa8' : '#3a2a24', false, tex.smoke); cl.userData.a = c2 / 6 * Math.PI * 2; o.add(cl); clouds.push(cl); }
        u.upd = function (k) {
          flash.scale.setScalar(R2 * 2.4 * (0.6 + k)); flash.position.y = 0.5; flash.material.opacity = Math.max(0, 1 - k * 1.3);
          lt2.i = 12 * Math.max(0, 1 - k * 1.5);
          if (beam) { beam.material.opacity = Math.max(0, 0.9 - k * 2.2); beam.scale.x = beam.scale.z = 1 - k * 0.6; }
          clouds.forEach(function (cl) { var d = R2 * (0.3 + k * 0.9); cl.position.set(Math.cos(cl.userData.a) * d, 0.4 + k * 1.2, Math.sin(cl.userData.a) * d); cl.scale.setScalar(R2 * (0.8 + k * 1.4)); cl.material.opacity = 0.8 * Math.sin(Math.min(1, k * 1.2) * Math.PI); });
        };
        break;
      }
      case 'land': { // poeira e fogo quando a cápsula toca o chão
        o.position.set(fx.x * K, R.h(fx.x, fx.y), fx.y * K);
        var dusts = [];
        for (var di = 0; di < 7; di++) { var ds = sprite('#8a5a40', false, tex.smoke); ds.userData.a = di / 7 * Math.PI * 2; ds.visible = false; o.add(ds); dusts.push(ds); }
        var lf = sprite('#ffd27a', true); lf.visible = false; o.add(lf);
        u.upd = function (k) {
          var t0 = 0.68, q = (k - t0) / (1 - t0);
          dusts.forEach(function (d) { d.visible = q > 0; if (q <= 0) return; var dd = 0.4 + q * 1.6; d.position.set(Math.cos(d.userData.a) * dd, 0.25 + q * 0.4, Math.sin(d.userData.a) * dd); d.scale.setScalar(0.8 + q * 1.8); d.material.opacity = 0.75 * (1 - q); });
          lf.visible = q > 0 && q < 0.4; lf.scale.setScalar(2.5); lf.position.y = 0.3; lf.material.opacity = Math.max(0, 1 - q * 2.5);
        };
        break;
      }
      case 'heal': {
        var hc = sprite((G.FACTIONS[fx.f] || {}).kind === 'alien' ? '#9dff9a' : '#ff7a7a', true); o.add(hc);
        var cr1 = new T3.Mesh(R.geoTracer, new T3.MeshBasicMaterial({ color: '#ffffff', transparent: true, toneMapped: false })); cr1.scale.set(0.16, 0.05, 0.05); cr1.position.x = -0.08; o.add(cr1);
        var cr2 = new T3.Mesh(R.geoTracer, cr1.material); cr2.scale.set(0.05, 0.16, 0.05); cr2.position.set(-0.025, -0.055, 0); o.add(cr2);
        o.position.set(fx.x * K, R.h(fx.x, fx.y) + 0.7, fx.y * K);
        u.upd = function (k) { o.position.y = R.h(fx.x, fx.y) + 0.7 + k * 0.5; hc.scale.setScalar(0.5); hc.material.opacity = 1 - k; cr1.material.opacity = 1 - k; o.quaternion.copy(camera.quaternion); };
        break;
      }
      case 'relic': {
        var rr2 = new T3.Mesh(R.geoRing, new T3.MeshBasicMaterial({ map: tex.ring, color: fx.c || '#ffffff', transparent: true, depthWrite: false, blending: T3.AdditiveBlending, toneMapped: false }));
        o.add(rr2); var rfl = sprite(fx.c || '#ffffff', true); o.add(rfl);
        o.position.set(fx.x * K, R.h(fx.x, fx.y) + 0.06, fx.y * K);
        u.lreq = { c: new T3.Color(fx.c || '#ffffff'), i: 0, d: 8, p: new T3.Vector3(fx.x * K, R.h(fx.x, fx.y) + 1, fx.y * K), prio: 2 };
        u.upd = function (k) { var s2 = 0.5 + k * 6; rr2.scale.set(s2, 1, s2); rr2.material.opacity = 1 - k; rfl.scale.setScalar(3 * (1 - k) + 0.5); rfl.position.y = 0.8; rfl.material.opacity = 1 - k; u.lreq.i = 8 * (1 - k); };
        break;
      }
      case 'bolt': {
        o.position.set(fx.x * K, R.h(fx.x, fx.y), fx.y * K);
        var bm = new T3.MeshBasicMaterial({ color: '#e2c8ff', transparent: true, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false }), segs = [];
        var px2 = 0, pz2 = 0;
        for (var bs = 0; bs < 6; bs++) { var sg = new T3.Mesh(R.geoTracer, bm), nx2 = (Math.random() - 0.5) * 0.8, nz2 = (Math.random() - 0.5) * 0.8, y0 = 12 - bs * 2, y1 = y0 - 2; if (bs === 5) { nx2 = 0; nz2 = 0; y1 = 0.2; } var a3 = new T3.Vector3(px2, y0, pz2), b3 = new T3.Vector3(nx2, y1, nz2); sg.position.copy(a3); sg.scale.set(a3.distanceTo(b3), 0.06, 0.06); sg.quaternion.setFromUnitVectors(new T3.Vector3(1, 0, 0), b3.clone().sub(a3).normalize()); o.add(sg); segs.push(sg); px2 = nx2; pz2 = nz2; }
        var bf2 = sprite('#d8b8ff', true); bf2.position.y = 0.4; o.add(bf2);
        u.lreq = { c: new T3.Color('#c89bff'), i: 0, d: 6, p: new T3.Vector3(fx.x * K, R.h(fx.x, fx.y) + 1, fx.y * K) };
        u.upd = function (k) { bm.opacity = k < 0.5 ? (Math.random() > 0.3 ? 1 : 0.2) : 1 - (k - 0.5) * 2; bf2.scale.setScalar(1.6 * (1 - k)); bf2.material.opacity = 1 - k; u.lreq.i = 6 * (1 - k); };
        break;
      }
      case 'spawn': case 'deploy': case 'vent': {
        var col = fx.k === 'vent' ? '#ffb347' : facColor(fx.f);
        var rg = new T3.Mesh(R.geoRing, new T3.MeshBasicMaterial({ map: tex.ring, color: col, transparent: true, depthWrite: false, blending: T3.AdditiveBlending, toneMapped: false }));
        o.add(rg); o.position.set(fx.x * K, R.h(fx.x, fx.y) + 0.06, fx.y * K);
        var big = fx.k === 'vent' ? 5 : 1.6;
        u.upd = function (k) { var s = 0.3 + k * big; rg.scale.set(s, 1, s); rg.material.opacity = 1 - k; };
        break;
      }
      default: return null;
    }
    o.userData = u; scene.add(o);
    return o;
  }
  function disposeObj(o) {
    o.traverse(function (c) { if (c.material && c.material !== mats.glow && c.material.dispose && !c.material._shared) c.material.dispose(); if (c.geometry && c.geometry !== R.geoTracer && c.geometry !== R.geoBall && c.geometry !== R.geoRing && c.geometry.type === 'CylinderGeometry') c.geometry.dispose(); });
    scene.remove(o);
  }
  function syncFx(S, me, t) {
    var vis = S.vis[me];
    for (var i = 0; i < S.fx.length; i++) {
      var fx = S.fx[i];
      if (!fx._o && fx._o !== null) {
        var fxX = fx.x !== undefined ? fx.x : fx.x2, fxY = fx.y !== undefined ? fx.y : fx.y2;
        var k = Math.floor(fxY / G.TILE) * N + Math.floor(fxX / G.TILE), k1 = fx.x1 !== undefined ? Math.floor(fx.y1 / G.TILE) * N + Math.floor(fx.x1 / G.TILE) : k;
        if (!vis[k] && !vis[k1] && fx.k !== 'strike') { fx._o = null; continue; }
        fx._o = makeFx(fx); if (fx._o) fxObjs.push(fx);
      }
      if (fx._o) { fx._o.userData.upd(Math.min(1, fx.age / fx.life), t); if (fx._o.userData.lreq) lreqs.push(fx._o.userData.lreq); }
    }
    for (var j = fxObjs.length - 1; j >= 0; j--) {
      var f = fxObjs[j];
      if (f.age > f.life || S.fx.indexOf(f) < 0) { disposeObj(f._o); f._o = null; fxObjs.splice(j, 1); }
    }
  }

  var relicObjs = new Map(), ghostObj = null;
  function syncRelics(S, me, t) {
    var ex = S.explored[me], seen = {};
    (S.relics || []).forEach(function (r) {
      seen[r.id] = 1;
      var o = relicObjs.get(r.id);
      if (!o) {
        var md = models.relic, col = (G.RELICS[r.k] || {}).color || '#ffffff';
        o = new T3.Group();
        var base = new T3.Mesh(md.main.body, mats.body); base.castShadow = true; o.add(base);
        var core = new T3.Group(); core.position.fromArray(md.parts.core.pivot);
        var cm = new T3.Mesh(md.parts.core.geo.glow, new T3.MeshBasicMaterial({ color: col, toneMapped: false })); core.add(cm); o.add(core);
        var halo = sprite(col, true); halo.scale.set(1.6, 1.6, 1); halo.position.y = 0.62; o.add(halo);
        var beam = new T3.Mesh(new T3.CylinderGeometry(0.06, 0.12, 6, 8, 1, true), new T3.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false }));
        beam.position.y = 3.6; o.add(beam);
        o.userData = { core: core, halo: halo, lreq: { c: new T3.Color(col), i: 1.5, d: 4, p: new T3.Vector3(), prio: 0 } };
        o.position.set(r.x * K, R.h(r.x, r.y), r.y * K);
        if (r.k === 'colosso') { o.scale.setScalar(1.9); o.userData.lreq.i = 3; o.userData.lreq.d = 7; }
        scene.add(o); relicObjs.set(r.id, o);
      }
      o.visible = !!ex[Math.floor(r.y / G.TILE) * N + Math.floor(r.x / G.TILE)];
      if (!o.visible) return;
      o.userData.core.rotation.y = t * 1.5; o.userData.core.position.y = 0.62 + Math.sin(t * 2 + r.id) * 0.06;
      o.userData.halo.material.opacity = 0.6 + 0.3 * Math.sin(t * 3 + r.id);
      o.userData.lreq.p.set(o.position.x, o.position.y + 0.8, o.position.z); lreqs.push(o.userData.lreq);
    });
    relicObjs.forEach(function (o, id) { if (!seen[id]) { disposeObj(o); relicObjs.delete(id); } });
  }
  var ghostTiles = [];
  function syncGhost(ui) {
    var gt = ui.ghostTiles && ui.pending && ui.pending.indexOf('place:') === 0 ? ui.ghostTiles : [];
    for (var gi = 0; gi < Math.max(gt.length, ghostTiles.length); gi++) {
      var gm = ghostTiles[gi];
      if (gi >= gt.length) { if (gm) gm.visible = false; continue; }
      if (!gm) { gm = new T3.Mesh(R.geoTile, mats.ghostOk); scene.add(gm); ghostTiles[gi] = gm; }
      var wx = (gt[gi][0] + 0.5) * G.TILE, wy = (gt[gi][1] + 0.5) * G.TILE;
      gm.visible = true; gm.material = gt[gi][2] ? mats.ghostOk : mats.ghostNo; gm.position.set(wx * K, R.h(wx, wy), wy * K);
    }
    var g = ui.ghost;
    if (!g) { if (ghostObj) ghostObj.visible = false; return; }
    if (!ghostObj) { ghostObj = new T3.Mesh(R.geoRing, new T3.MeshBasicMaterial({ map: tex.ring, transparent: true, depthWrite: false, toneMapped: false })); scene.add(ghostObj); }
    var sz = G.TYPES[g.t].size * K * 1.4;
    ghostObj.visible = true; ghostObj.scale.set(sz, 1, sz); ghostObj.position.set(g.x * K, R.h(g.x, g.y) + 0.05, g.y * K);
    ghostObj.material.color.set(g.ok ? '#7dff9a' : '#ff4a3a');
  }
  function syncPings(ui) {
    pingObjs.forEach(function (p) { scene.remove(p); p.material.dispose(); }); pingObjs = [];
    if (!ui.pings) return;
    for (var i = ui.pings.length - 1; i >= 0; i--) {
      var pg = ui.pings[i], a = 1 - pg.age / 0.6;
      if (a <= 0) { ui.pings.splice(i, 1); continue; }
      var m = new T3.Mesh(R.geoRing, new T3.MeshBasicMaterial({ map: tex.ring, color: pg.c === 'amove' ? '#ff6a5a' : pg.c === 'patrol' ? '#7ab4ff' : '#7dff9a', transparent: true, opacity: a, depthWrite: false, toneMapped: false }));
      var s = 0.3 + (1 - a) * 0.7; m.scale.set(s, 1, s); m.position.set(pg.x * K, R.h(pg.x, pg.y) + 0.05, pg.y * K);
      scene.add(m); pingObjs.push(m);
    }
  }

  // ---------------- luz do dia e da noite ----------------
  function lighting(S) {
    var ph = G.dayPhase(S), dark;
    if (ph < 0.42) dark = 0; else if (ph < 0.5) dark = (ph - 0.42) / 0.08; else if (ph < 0.92) dark = 1; else dark = 1 - (ph - 0.92) / 0.08;
    R.dark = dark;
    var dusk = Math.max(0, 1 - Math.abs(ph - 0.46) / 0.06) + Math.max(0, 1 - Math.abs(ph - 0.96) / 0.06);
    // sol cruza o céu durante o dia; à noite a "lua" fica fixa e azulada
    var ang = ph < 0.5 ? (ph / 0.5) * Math.PI : Math.PI * 0.35;
    var el = dark > 0.5 ? 0.9 : 0.45 + Math.sin(ang) * 0.6;
    var dir = new T3.Vector3(Math.cos(ang) * 0.8 + 0.3, el, 0.55).normalize();
    var tx = view.x * K, tz = view.y * K;
    sunTarget.position.set(tx, 0, tz - 3);
    sun.position.set(tx + dir.x * 30, dir.y * 30, tz - 3 + dir.z * 30);
    var sc = new T3.Color('#fff0dc').lerp(new T3.Color('#ff8a4a'), Math.min(1, dusk)).lerp(new T3.Color('#b8c4ff'), dark * 0.85);
    sun.color.copy(sc); sun.intensity = 2.7 * (1 - dark) + 1.5 * dark;
    hemi.color.copy(new T3.Color('#ffd9bf').lerp(new T3.Color('#ff9a6a'), dusk * 0.6).lerp(new T3.Color('#6a74b8'), dark));
    hemi.groundColor.copy(new T3.Color('#5a2414').lerp(new T3.Color('#3a2030'), dark));
    hemi.intensity = 0.95 - dark * 0.25;
    scene.background.copy(new T3.Color('#04030b').lerp(new T3.Color('#020208'), dark));
    var sz = view.d * 1.25;
    var cam = sun.shadow.camera; cam.left = -sz; cam.right = sz; cam.top = sz; cam.bottom = -sz; cam.near = 1; cam.far = 80; cam.updateProjectionMatrix();
    renderer.toneMappingExposure = 0.95 - dark * 0.1;
    scene.environmentIntensity = 0.85 - dark * 0.5;
    if (R.bloom) R.bloom.strength = 0.5 + dark * 0.32;
  }

  // ---------------- névoa (textura) ----------------
  function updateFog(S, me) {
    var vis = S.vis[me], ex = S.explored[me];
    for (var i = 0; i < N * N; i++) { var v = vis[i] ? 255 : (ex[i] ? 105 : 0); fogData[i * 4] = v; fogData[i * 4 + 3] = 255; }
    fogTex.needsUpdate = true;
  }

  // partículas de éter flutuando sobre o campo (clima de planeta alienígena)
  function makeMotes(map, r) {
    var n = G.quality === 'leve' ? 160 : 520, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), cs = ['#4fd6ff', '#ff4fd8', '#ffb347', '#3dffc8'].map(function (c) { return new T3.Color(c); });
    var base = new Float32Array(n * 4);
    for (var i = 0; i < n; i++) {
      var x = r() * N, z = r() * N, y = 0.6 + r() * 3.2, c = cs[i % cs.length];
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; base[i * 4] = x; base[i * 4 + 1] = y; base[i * 4 + 2] = z; base[i * 4 + 3] = r() * 6.28;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    var g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(col, 3));
    var m = new T3.Points(g, new T3.PointsMaterial({ size: 0.16, map: tex.glow, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, blending: T3.AdditiveBlending, toneMapped: false }));
    m.userData.base = base; m.frustumCulled = false; scene.add(m); R.motes = m;
  }
  function syncMotes(t) {
    var m = R.motes; if (!m) return;
    var p = m.geometry.attributes.position, a = p.array, b = m.userData.base, n = p.count;
    for (var i = 0; i < n; i++) {
      var ph = b[i * 4 + 3];
      a[i * 3] = (b[i * 4] + t * 0.12 + Math.sin(t * 0.3 + ph) * 0.4) % N;
      a[i * 3 + 1] = b[i * 4 + 1] + Math.sin(t * 0.7 + ph) * 0.35;
      a[i * 3 + 2] = b[i * 4 + 2] + Math.cos(t * 0.25 + ph) * 0.4;
    }
    p.needsUpdate = true;
    m.material.opacity = 0.45 + R.dark * 0.45;
  }

  // ---------------- quadro ----------------
  R.render = function (S, me, ui, dt) {
    if (!R.ready) return;
    R.me = me;
    var t = S.time;
    placeCamera();
    lighting(S);
    updateFog(S, me);
    syncVents(S, me, performance.now() / 1000);
    syncEnts(S, me, ui, performance.now() / 1000, dt);
    syncFx(S, me, performance.now() / 1000);
    syncMotes(performance.now() / 1000);
    if (R.water) { var lw = 1 + 0.25 * Math.sin(performance.now() / 700), le = R.liqE; R.water.material.emissive.setRGB(le[0] * lw, le[1] * lw, le[2] * lw); }
    syncPings(ui);
    syncRelics(S, me, performance.now() / 1000);
    syncGhost(ui);
    lreqs.sort(function (a, b) { return ((b.prio || 0) * 10 + b.i) - ((a.prio || 0) * 10 + a.i); });
    for (var li = 0; li < lpool.length; li++) { var q = lreqs[li], L = lpool[li]; if (q && q.i > 0.01) { L.color.copy(q.c); L.intensity = q.i; L.distance = q.d; L.position.copy(q.p); } else L.intensity = 0; }
    lreqs = [];
    var cp = ensureComposer();
    if (cp) { R.rpass.scene = scene; R.rpass.camera = camera; cp.render(dt); } else renderer.render(scene, camera);
  };

  // ícones das unidades para a barra de produção
  R.icon = function (canvas, type, f) {
    if (!renderer || !models[type]) return;
    var sz = 112, rt = new T3.WebGLRenderTarget(sz, sz), sc = new T3.Scene(); sc.environment = R.env; sc.environmentIntensity = 0.9;
    sc.add(new T3.HemisphereLight('#ffffff', '#553322', 1.4));
    var dl = new T3.DirectionalLight('#ffffff', 2.4); dl.position.set(2, 4, 3); sc.add(dl);
    var md = models[type], g = new T3.Group(), alien = G.FACTIONS[f].kind === 'alien';
    function add(geo, parent) { if (geo.body) parent.add(new T3.Mesh(geo.body, alien ? mats.flesh : mats.body)); if (geo.glow) parent.add(new T3.Mesh(geo.glow, mats.glow)); }
    add(md.main, g);
    for (var k in md.parts) { var p = new T3.Group(); p.position.fromArray(md.parts[k].pivot); add(md.parts[k].geo, p); g.add(p); }
    g.rotation.y = -0.6; sc.add(g);
    var box = new T3.Box3().setFromObject(g), c = box.getCenter(new T3.Vector3()), s = box.getSize(new T3.Vector3()).length();
    var cam = new T3.PerspectiveCamera(30, 1, 0.01, 50); cam.position.set(c.x + s * 0.9, c.y + s * 1.0, c.z + s * 1.4); cam.lookAt(c);
    var prevSh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
    var px = new Uint8Array(sz * sz * 4); renderer.readRenderTargetPixels(rt, 0, 0, sz, sz, px);
    renderer.setRenderTarget(null); renderer.shadowMap.enabled = prevSh; rt.dispose();
    canvas.width = canvas.height = sz;
    var x = canvas.getContext('2d'), img = x.createImageData(sz, sz);
    for (var y = 0; y < sz; y++) img.data.set(px.subarray((sz - 1 - y) * sz * 4, (sz - y) * sz * 4), y * sz * 4);
    x.putImageData(img, 0, 0);
  };

  // ---------------- minimapa ----------------
  G.drawMini = function (mc, S, me) {
    var x = mc.getContext('2d'), w = mc.width, h = mc.height, sc = w / (N * G.TILE);
    x.drawImage(G.miniGround, 0, 0, w, h);
    var ex = S.explored[me], vis = S.vis[me], cs = w / N;
    for (var ty = 0; ty < N; ty++) for (var tx = 0; tx < N; tx++) {
      var k = ty * N + tx;
      if (!vis[k]) { x.fillStyle = ex[k] ? 'rgba(10,4,3,0.5)' : 'rgba(10,4,3,0.92)'; x.fillRect(tx * cs, ty * cs, cs + 0.5, cs + 0.5); }
    }
    for (var v = 0; v < S.map.vents.length; v++) { var vt = S.map.vents[v], kk = Math.floor(vt.y / G.TILE) * N + Math.floor(vt.x / G.TILE); if (ex[kk]) { x.fillStyle = '#ffb347'; x.fillRect(vt.x * sc - 1.5, vt.y * sc - 1.5, 3, 3); } }
    for (var i = 0; i < S.ents.length; i++) {
      var e = S.ents[i]; if (e.hp <= 0) continue;
      if (e.o !== me && !G.seenBy(S, me, e)) continue;
      var sz = G.TYPES[e.t].building ? 4 : 2.5;
      var many = S.players.length > 2;
      x.fillStyle = e.o === me ? '#6dff9a' : many ? G.PCOLORS[e.o % 4] : (G.foe(S, e.o, me) ? '#ff5a5a' : '#4fd6ff');
      if (G.TYPES[e.t].wall) { x.fillStyle = e.o === me ? '#b8f5c8' : G.foe(S, e.o, me) ? '#ffa0a0' : '#a8e8ff'; sz = cs; }
      x.fillRect(e.x * sc - sz / 2, e.y * sc - sz / 2, sz, sz);
    }
    var c = view.corners();
    x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1; x.beginPath();
    c.forEach(function (p, j) { var px = Math.max(-5, Math.min(w + 5, p.x * sc)), py = Math.max(-5, Math.min(h + 5, p.y * sc)); if (j) x.lineTo(px, py); else x.moveTo(px, py); });
    x.closePath(); x.stroke();
  };
  G.initMini = function (S) {
    var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), n = S.map.N, cs = 128 / n;
    for (var ty = 0; ty < n; ty++) for (var tx = 0; tx < n; tx++) { var mp = pal(S.map).mini, sv = S.map.solid[ty * n + tx]; x.fillStyle = sv === 2 ? mp[3] : sv ? mp[0] : ((tx + ty) % 2 ? mp[1] : mp[2]); x.fillRect(tx * cs, ty * cs, cs + 0.5, cs + 0.5); }
    G.miniGround = c;
  };
})();
