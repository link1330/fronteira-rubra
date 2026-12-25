// Modelos 3D das unidades, montados em código a partir de formas simples.
// Cada modelo vira poucas malhas (corpo + luzes + partes animadas) para rodar bem no celular.
// Convenção: a unidade olha para +X, Y é para cima, 1 unidade = 1 tile (32 px).
var G = window.G || (window.G = {});

G.buildModels = function (THREE) {
  var V = THREE.Vector3, Q = THREE.Quaternion, E = THREE.Euler, M4 = THREE.Matrix4;

  function Part() { this.b = []; this.g = []; }
  Part.prototype.add = function (geo, color, p, r, s, glow) {
    var m = new M4().compose(new V(p[0], p[1], p[2]), new Q().setFromEuler(new E(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0)), new V(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1));
    geo.applyMatrix4(m);
    (glow ? this.g : this.b).push({ g: geo, c: color });
    return this;
  };
  // caixa com cantos arredondados (chanfro com normais suaves): tira o visual "quadrado"
  function roundBox(w, h, d, rf) {
    var r = Math.min(w, h, d) * (rf === undefined ? 0.24 : rf);
    var g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), pa = g.attributes.position, na = g.attributes.normal;
    var hx = w / 2, hy = h / 2, hz = d / 2, v = new V(), inner = new V(), n = new V();
    function remap(x, hh) { var a = Math.abs(x); if (a > hh * 0.999) return x; return Math.sign(x) * (hh - r); } // grade: borda, borda-r
    for (var i = 0; i < pa.count; i++) {
      v.set(remap(pa.getX(i), hx), remap(pa.getY(i), hy), remap(pa.getZ(i), hz));
      inner.set(Math.max(-hx + r, Math.min(hx - r, v.x)), Math.max(-hy + r, Math.min(hy - r, v.y)), Math.max(-hz + r, Math.min(hz - r, v.z)));
      n.copy(v).sub(inner); if (n.lengthSq() < 1e-12) n.set(na.getX(i), na.getY(i), na.getZ(i)); n.normalize();
      v.copy(inner).addScaledVector(n, r);
      pa.setXYZ(i, v.x, v.y, v.z); na.setXYZ(i, n.x, n.y, n.z);
    }
    return g;
  }
  Part.prototype.box = function (w, h, d, c, p, r, glow) { return this.add(glow ? new THREE.BoxGeometry(w, h, d) : roundBox(w, h, d), c, p, r, null, glow); };
  Part.prototype.cyl = function (rt, rb, h, c, p, r, seg, glow) { return this.add(new THREE.CylinderGeometry(rt, rb, h, Math.max(16, seg || 0)), c, p, r, null, glow); };
  Part.prototype.sph = function (rad, c, p, s, glow, seg) { var sg = Math.max(18, seg || 0); return this.add(new THREE.SphereGeometry(rad, sg, Math.max(10, sg * 0.7 | 0)), c, p, null, s, glow); };
  Part.prototype.cone = function (rad, h, c, p, r, seg, glow) { return this.add(new THREE.ConeGeometry(rad, h, Math.max(14, seg || 0)), c, p, r, null, glow); };
  Part.prototype.torus = function (R, t, c, p, r, glow) { return this.add(new THREE.TorusGeometry(R, t, 10, 32), c, p, r, null, glow); };
  // cápsula: membros e corpos orgânicos mais lisos
  Part.prototype.cap = function (rad, len, c, p, r, s, glow) { return this.add(new THREE.CapsuleGeometry(rad, len, 6, 14), c, p, r, s, glow); };
  Part.prototype.ico = function (rad, c, p, s, r) { return this.add(new THREE.IcosahedronGeometry(rad, 0), c, p, r, s); };

  function merge(list) {
    if (!list.length) return null;
    var n = 0, i;
    for (i = 0; i < list.length; i++) { if (list[i].g.index) list[i].g = list[i].g.toNonIndexed(); n += list[i].g.attributes.position.count; }
    var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), o = 0, c = new THREE.Color();
    for (i = 0; i < list.length; i++) {
      var a = list[i].g.attributes, cnt = a.position.count;
      pos.set(a.position.array, o * 3); nor.set(a.normal.array, o * 3);
      c.set(list[i].c);
      for (var k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
      o += cnt; list[i].g.dispose();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }
  function done(part) { return { body: merge(part.b), glow: merge(part.g) }; }

  // ---------- paletas ----------
  // humanos: militar de colônia (verde-oliva, aço, detalhes areia e faixas de perigo); alienígenas: quitina escura, carne viva, osso e bioluminescência
  var AU = { armor: '#dfe4ea', armor2: '#9fabb9', mid: '#5d6876', dark: '#2a313b', black: '#11141a', glow: '#4fd6ff', warm: '#ffb347', red: '#ff3b5c', white: '#f4fbff', tan: '#c7cfd9', haz: '#ff8f2e' };
  var NY = { shell: '#1b1a2c', shell2: '#35305c', dark: '#0f0e1a', flesh: '#b8336e', bone: '#e9dfc4', glow: '#3dffc8', glow2: '#ff4fd8', mem: '#6b55c8', warm: '#ffb347', skin: '#8496bf' };
  var H = Math.PI / 2;

  var M = {};

  // ======================= CONSÓRCIO AURORA =======================
  // Fuzileiro (soldado de armadura com capacete e fuzil)
  (function () {
    var b = new Part();
    b.cap(0.085, 0.06, AU.mid, [0, 0.36, 0], [H, 0, 0]);                    // quadril
    b.cap(0.11, 0.1, AU.armor, [0.01, 0.49, 0], [H, 0, 0], [1, 1.25, 0.95]); // tronco
    b.box(0.06, 0.15, 0.2, AU.armor2, [0.1, 0.5, 0]);                       // placa do peito
    b.box(0.02, 0.03, 0.16, AU.haz, [0.135, 0.56, 0]);                      // faixa
    b.sph(0.07, AU.armor, [0, 0.6, 0.15], [1, 0.8, 1]); b.sph(0.07, AU.armor, [0, 0.6, -0.15], [1, 0.8, 1]); // ombreiras
    b.box(0.1, 0.2, 0.18, AU.dark, [-0.14, 0.51, 0]);                        // mochila
    b.cyl(0.025, 0.025, 0.16, AU.mid, [-0.17, 0.66, 0.06], null, 8);         // antena
    b.sph(0.092, AU.armor2, [0.02, 0.69, 0], [1.05, 1, 0.95]);               // capacete
    b.sph(0.07, AU.black, [0.06, 0.68, 0], [0.8, 0.75, 1.05]);               // rosto
    b.cap(0.03, 0.12, AU.dark, [0.1, 0.47, 0.15], [0, 0.2, -1.2]);           // braços
    b.cap(0.03, 0.12, AU.dark, [0.13, 0.46, -0.04], [0, 0.6, -1.25]);
    b.box(0.44, 0.05, 0.05, AU.black, [0.24, 0.44, 0.07]);                  // fuzil
    b.box(0.12, 0.08, 0.055, AU.mid, [0.14, 0.42, 0.07]);
    b.cyl(0.018, 0.018, 0.1, AU.black, [0.5, 0.44, 0.07], [0, 0, -H], 8);
    b.box(0.03, 0.035, 0.13, AU.glow, [0.112, 0.69, 0], null, true);         // visor
    b.box(0.02, 0.05, 0.06, AU.warm, [-0.195, 0.53, 0], null, true);
    function leg() { var l = new Part(); l.cap(0.05, 0.1, AU.armor2, [0, -0.09, 0]); l.cap(0.052, 0.08, AU.armor, [0.015, -0.23, 0]); l.box(0.16, 0.05, 0.1, AU.dark, [0.035, -0.31, 0]); return done(l); }
    M.aur_fuz = { main: done(b), parts: { legL: { geo: leg(), pivot: [0, 0.33, 0.075] }, legR: { geo: leg(), pivot: [0, 0.33, -0.075] } } };
  })();

  // Blindado Ônix
  (function () {
    var b = new Part();
    [-1, 1].forEach(function (s) {
      b.box(0.84, 0.2, 0.17, AU.black, [0, 0.11, s * 0.26]);
      for (var i = 0; i < 4; i++) b.cyl(0.075, 0.075, 0.19, AU.dark, [-0.3 + i * 0.2, 0.09, s * 0.26], [H, 0, 0]);
      b.box(0.8, 0.09, 0.05, AU.armor2, [0, 0.23, s * 0.36]);
    });
    b.box(0.74, 0.15, 0.44, AU.armor, [0, 0.27, 0]);
    b.box(0.2, 0.1, 0.42, AU.armor2, [0.36, 0.25, 0], [0, 0, -0.45]);
    b.box(0.14, 0.05, 0.3, AU.dark, [-0.33, 0.36, 0]);
    b.box(0.03, 0.045, 0.07, AU.white, [0.43, 0.29, 0.15], null, true); b.box(0.03, 0.045, 0.07, AU.white, [0.43, 0.29, -0.15], null, true);
    b.box(0.03, 0.03, 0.3, AU.red, [-0.37, 0.3, 0], null, true);
    var t = new Part();
    t.cyl(0.19, 0.22, 0.08, AU.armor2, [0, 0.04, 0], null, 12);
    t.box(0.38, 0.13, 0.32, AU.armor, [-0.03, 0.13, 0]);
    t.box(0.12, 0.1, 0.3, AU.armor2, [0.17, 0.12, 0], [0, 0, -0.5]);
    t.cyl(0.035, 0.04, 0.5, AU.dark, [0.4, 0.14, 0], [0, 0, -H], 8);
    t.cyl(0.055, 0.055, 0.08, AU.black, [0.66, 0.14, 0], [0, 0, -H], 8);
    t.cyl(0.06, 0.06, 0.04, AU.mid, [-0.08, 0.21, 0.07], null, 8);
    t.box(0.22, 0.02, 0.012, AU.glow, [-0.02, 0.15, 0.163], null, true); t.box(0.22, 0.02, 0.012, AU.glow, [-0.02, 0.15, -0.163], null, true);
    M.aur_onix = { main: done(b), parts: { turret: { geo: done(t), pivot: [0, 0.34, 0], aim: true } } };
  })();

  // Drone Falcão
  (function () {
    var b = new Part();
    b.sph(0.14, AU.armor, [0, 0, 0], [1.35, 0.55, 1]);
    b.sph(0.1, AU.dark, [0, -0.05, 0], [1.2, 0.5, 0.9]);
    b.sph(0.045, AU.glow, [0.17, -0.02, 0], null, true, 8);
    [H / 2, H * 1.5].forEach(function (a) { b.box(0.62, 0.03, 0.045, AU.dark, [0, 0.02, 0], [0, a, 0]); });
    var motors = [[0.22, 0.22], [0.22, -0.22], [-0.22, 0.22], [-0.22, -0.22]];
    motors.forEach(function (m) { b.cyl(0.045, 0.05, 0.07, AU.black, [m[0], 0.04, m[1]], null, 8); b.box(0.02, 0.02, 0.02, AU.glow, [m[0], 0.0, m[1]], null, true); });
    var parts = {};
    motors.forEach(function (m, i) {
      var r = new Part(); r.box(0.3, 0.008, 0.035, AU.mid, [0, 0, 0]); r.box(0.035, 0.008, 0.3, AU.mid, [0, 0, 0]);
      parts['rotor' + i] = { geo: done(r), pivot: [m[0], 0.085, m[1]], spin: 28 + i };
    });
    M.aur_falc = { main: done(b), parts: parts, air: true };
  })();

  // Obuseiro
  (function () {
    var b = new Part();
    [-1, 1].forEach(function (s) { for (var i = 0; i < 3; i++) b.cyl(0.095, 0.095, 0.09, AU.black, [-0.26 + i * 0.25, 0.095, s * 0.23], [H, 0, 0], 12); });
    b.box(0.78, 0.13, 0.36, AU.armor2, [0, 0.2, 0]);
    b.box(0.22, 0.15, 0.34, AU.armor, [0.29, 0.33, 0]);
    b.box(0.02, 0.05, 0.26, AU.glow, [0.405, 0.35, 0], null, true);
    b.box(0.28, 0.06, 0.3, AU.dark, [-0.25, 0.29, 0]);
    var t = new Part();
    t.box(0.28, 0.12, 0.26, AU.armor, [0, 0.06, 0]);
    t.cyl(0.042, 0.055, 0.68, AU.dark, [0.28, 0.22, 0], [0, 0, -H + 0.5], 10);
    t.cyl(0.06, 0.06, 0.08, AU.black, [0.57, 0.38, 0], [0, 0, -H + 0.5], 10);
    t.box(0.1, 0.1, 0.06, AU.armor2, [0.02, 0.12, 0.14]); t.box(0.1, 0.1, 0.06, AU.armor2, [0.02, 0.12, -0.14]);
    t.box(0.02, 0.02, 0.27, AU.glow, [-0.14, 0.1, 0], null, true);
    M.aur_obus = { main: done(b), parts: { turret: { geo: done(t), pivot: [-0.08, 0.3, 0], aim: true } } };
  })();

  function auTruck(b, cargoColor) {
    [-1, 1].forEach(function (s) { [-0.2, 0.2].forEach(function (x) { b.cyl(0.085, 0.085, 0.08, AU.black, [x, 0.085, s * 0.2], [H, 0, 0], 10); }); });
    b.box(0.62, 0.1, 0.34, AU.dark, [0, 0.17, 0]);
    b.box(0.2, 0.16, 0.32, AU.armor, [0.2, 0.3, 0]);
    b.box(0.02, 0.05, 0.24, AU.glow, [0.305, 0.33, 0], null, true);
    b.box(0.34, 0.16, 0.32, cargoColor, [-0.12, 0.3, 0]);
  }
  // Extrator
  (function () {
    var b = new Part(); auTruck(b, AU.armor2);
    b.cone(0.09, 0.22, AU.mid, [0.4, 0.2, 0], [0, 0, -H], 10);
    b.cyl(0.04, 0.04, 0.06, AU.warm, [-0.12, 0.41, 0], null, 8, true);
    M.aur_ext = { main: done(b), parts: {} };
  })();
  // Égide (veículo)
  (function () {
    var b = new Part(); auTruck(b, AU.armor2);
    b.box(0.26, 0.08, 0.2, AU.armor, [-0.14, 0.42, 0]);
    b.cyl(0.02, 0.02, 0.3, AU.dark, [0.0, 0.44, 0.05], [0, 0, -H], 6); b.cyl(0.02, 0.02, 0.3, AU.dark, [0.0, 0.44, -0.05], [0, 0, -H], 6);
    b.box(0.02, 0.02, 0.2, AU.glow, [-0.27, 0.44, 0], null, true);
    M.aur_egide = { main: done(b), parts: {} };
  })();

  // Extrator instalado
  (function () {
    var b = new Part();
    b.cyl(0.48, 0.54, 0.12, AU.dark, [0, 0.06, 0], null, 6);
    b.cyl(0.42, 0.46, 0.08, AU.armor2, [0, 0.16, 0], null, 6);
    for (var i = 0; i < 4; i++) { var a = i / 4 * Math.PI * 2 + Math.PI / 4; b.box(0.05, 0.85, 0.05, AU.armor, [Math.cos(a) * 0.17, 0.6, Math.sin(a) * 0.17], [Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18]); }
    b.box(0.16, 0.06, 0.16, AU.dark, [0, 1.03, 0]);
    b.cyl(0.03, 0.03, 0.04, AU.red, [0, 1.08, 0], null, 6, true);
    b.box(0.2, 0.16, 0.2, AU.armor, [0.3, 0.26, 0.1]); b.box(0.16, 0.12, 0.16, AU.armor, [-0.28, 0.24, -0.15]);
    b.sph(0.12, AU.warm, [0, 0.26, 0], null, true, 10);
    var r = new Part(); r.torus(0.3, 0.025, AU.glow, [0, 0, 0], [H, 0, 0], true); r.box(0.6, 0.02, 0.02, AU.mid, [0, 0, 0]);
    M.aur_extB = { main: done(b), parts: { ring: { geo: done(r), pivot: [0, 0.42, 0], spin: 2.2 } } };
  })();

  // Torre Égide
  (function () {
    var b = new Part();
    b.cyl(0.42, 0.5, 0.18, AU.dark, [0, 0.09, 0], null, 6);
    b.cyl(0.3, 0.36, 0.1, AU.armor2, [0, 0.22, 0], null, 6);
    b.cyl(0.14, 0.18, 0.28, AU.armor, [0, 0.4, 0], null, 10);
    b.torus(0.5, 0.012, AU.glow, [0, 0.12, 0], [H, 0, 0], true);
    var t = new Part();
    t.box(0.34, 0.17, 0.28, AU.armor, [0, 0.05, 0]);
    t.box(0.1, 0.1, 0.26, AU.armor2, [0.16, 0.04, 0], [0, 0, -0.6]);
    t.cyl(0.028, 0.03, 0.44, AU.dark, [0.34, 0.06, 0.07], [0, 0, -H], 8); t.cyl(0.028, 0.03, 0.44, AU.dark, [0.34, 0.06, -0.07], [0, 0, -H], 8);
    t.box(0.02, 0.05, 0.15, AU.glow, [0.172, 0.1, 0], null, true);
    M.aur_towerB = { main: done(b), parts: { turret: { geo: done(t), pivot: [0, 0.6, 0], aim: true } } };
  })();

  // Centro de Comando
  (function () {
    var b = new Part();
    b.cyl(1.0, 1.1, 0.22, AU.dark, [0, 0.11, 0], null, 8);
    b.cyl(0.88, 0.94, 0.14, AU.armor2, [0, 0.29, 0], null, 8);
    b.sph(0.5, AU.armor, [0, 0.36, 0], [1, 0.62, 1], false, 20);
    b.torus(0.52, 0.025, AU.glow, [0, 0.42, 0], [H, 0, 0], true);
    for (var i = 0; i < 4; i++) {
      var a = i / 4 * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * 0.72, z = Math.sin(a) * 0.72;
      b.box(0.36, 0.28, 0.32, AU.armor, [x, 0.46, z], [0, -a, 0]);
      b.box(0.37, 0.05, 0.33, AU.dark, [x, 0.62, z], [0, -a, 0]);
      b.box(0.02, 0.05, 0.22, AU.glow, [Math.cos(a) * 0.905, 0.48, Math.sin(a) * 0.905], [0, -a, 0], true);
    }
    for (var k = 0; k < 8; k++) { var aa = k / 8 * Math.PI * 2; b.box(0.05, 0.03, 0.05, k % 2 ? AU.glow : AU.warm, [Math.cos(aa) * 1.02, 0.235, Math.sin(aa) * 1.02], null, true); }
    b.cyl(0.07, 0.09, 0.3, AU.armor2, [0, 0.72, 0], null, 10);
    var r = new Part();
    r.cyl(0.015, 0.015, 0.5, AU.dark, [0, 0.25, 0], null, 6);
    r.cyl(0.18, 0.04, 0.05, AU.armor2, [0.08, 0.48, 0], [0, 0, 0.9], 12);
    r.sph(0.03, AU.red, [0, 0.52, 0], null, true, 6);
    M.aur_hq = { main: done(b), parts: { radar: { geo: done(r), pivot: [0, 0.85, 0], spin: 0.9 } } };
  })();

  // ======================= ENXAME NYX =======================
  // ---- humanoides Nyx: pernas de articulação invertida, carapaça de obsidiana, pele cinza-azulada e bioluz ----
  function nyxLeg(sc, armor) {
    var l = new Part(), k = sc;
    l.cap(0.042 * k, 0.11 * k, NY.skin, [0.025 * k, -0.08 * k, 0], [0, 0, -0.4]);         // coxa para a frente
    l.box(0.05 * k, 0.1 * k, 0.07 * k, armor, [0.05 * k, -0.07 * k, 0], [0, 0, -0.4]);   // placa da coxa
    l.cap(0.032 * k, 0.11 * k, NY.shell, [0.01 * k, -0.21 * k, 0], [0, 0, 0.5]);          // canela para trás
    l.cap(0.022 * k, 0.06 * k, NY.skin, [0.0, -0.3 * k, 0], [0, 0, -0.25]);
    l.cone(0.024 * k, 0.1 * k, NY.bone, [0.06 * k, -0.345 * k, 0], [0, 0, -H], 5);       // garra do pé
    l.sph(0.012 * k, NY.glow, [0.045 * k, -0.2 * k, 0.03 * k], null, true, 6);
    return done(l);
  }
  // Glândula Balística: bolsa orgânica pulsante sobre raízes, com boca voltada para o céu
  (function () {
    var b = new Part();
    b.cyl(0.46, 0.5, 0.08, NY.shell, [0, 0.04, 0], null, 18);
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.cap(0.04, 0.3, NY.shell2, [Math.cos(a) * 0.36, 0.1, Math.sin(a) * 0.36], [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2]); }
    b.sph(0.3, NY.shell2, [0, 0.38, 0], [1, 1.15, 1], false, 20);
    b.cone(0.16, 0.3, NY.shell, [0, 0.74, 0], null, 14);
    b.torus(0.1, 0.03, NY.bone, [0, 0.86, 0], [H, 0, 0]);
    for (var j = 0; j < 5; j++) { var a2 = j / 5 * Math.PI * 2; b.cone(0.03, 0.16, NY.bone, [Math.cos(a2) * 0.26, 0.5, Math.sin(a2) * 0.26], [Math.sin(a2) * 0.8, 0, -Math.cos(a2) * 0.8], 6); }
    var c = new Part(); c.sph(0.12, NY.glow2, [0, 0, 0], null, true, 12); for (var k = 0; k < 3; k++) c.box(0.02, 0.36, 0.02, NY.glow, [Math.cos(k * 2.1) * 0.29, -0.05, Math.sin(k * 2.1) * 0.29], null, true);
    M.nyx_silo = { main: done(b), parts: { core: { geo: done(c), pivot: [0, 0.42, 0], pulse: 1 } } };
  })();
  // Leviatã (monstro gigante da relíquia): corpo musculoso couraçado, chifres, garras e boca de plasma
  (function () {
    var b = new Part();
    b.cap(0.09, 0.08, NY.shell, [0, 0.38, 0], [H, 0, 0]);
    b.cap(0.12, 0.17, NY.skin, [0.03, 0.56, 0], [0, 0, -0.35], [1, 1, 0.95]);
    b.box(0.12, 0.24, 0.24, NY.shell2, [0.11, 0.57, 0], [0, 0, -0.35]);
    b.box(0.015, 0.2, 0.03, NY.glow, [0.17, 0.57, 0], [0, 0, -0.35], true);
    b.box(0.13, 0.2, 0.2, NY.shell, [-0.07, 0.62, 0], [0, 0, -0.35]);
    for (var i = 0; i < 5; i++) b.cone(0.03, 0.14, NY.bone, [-0.13 + i * 0.03, 0.56 + i * 0.05, 0], [0, 0, 1.0], 6);
    for (var j = 0; j < 4; j++) b.sph(0.022, NY.glow2, [-0.12 + j * 0.035, 0.6 + j * 0.05, 0.06], null, true, 6);
    b.sph(0.08, NY.shell2, [0.17, 0.72, 0], [1.3, 0.85, 1.05]);
    [-1, 1].forEach(function (z) {
      b.cone(0.03, 0.2, NY.bone, [0.12, 0.82, z * 0.07], [z * 0.6, 0, 0.5], 6);
      b.sph(0.02, NY.glow, [0.25, 0.75, z * 0.04], [1.4, 0.7, 1], true, 6);
      b.cone(0.016, 0.09, NY.bone, [0.26, 0.66, z * 0.035], [0, 0, -H - 0.4], 5);
      b.sph(0.09, NY.shell2, [0.04, 0.72, z * 0.17], [1.2, 0.85, 1]);
      b.cone(0.025, 0.16, NY.bone, [0.02, 0.81, z * 0.21], [z * 0.6, 0, 0.3], 6);
      b.cap(0.045, 0.13, NY.skin, [0.1, 0.6, z * 0.2], [z * 0.1, 0, -0.7]);
      b.cap(0.055, 0.12, NY.shell2, [0.2, 0.49, z * 0.21], [0, 0, -0.3]);
      for (var c = -1; c <= 1; c++) b.cone(0.014, 0.11, NY.bone, [0.26, 0.42, z * 0.21 + c * 0.025], [0, 0, -H - 0.6], 5);
    });
    b.sph(0.03, NY.glow2, [0.26, 0.7, 0], null, true, 8);
    b.cone(0.05, 0.3, NY.shell, [-0.2, 0.36, 0], [0, 0, H + 0.8], 6);
    M.nyx_titan = { scale: 1.85, main: done(b), parts: { legL: { geo: nyxLeg(1.25, NY.shell2), pivot: [0, 0.38, 0.1] }, legR: { geo: nyxLeg(1.25, NY.shell2), pivot: [0, 0.38, -0.1] } } };
  })();
  // Caçador (soldado humanoide)
  (function () {
    var b = new Part();
    b.cap(0.065, 0.06, NY.shell, [0, 0.38, 0], [H, 0, 0]);                                // quadril
    b.cap(0.072, 0.15, NY.skin, [0.015, 0.53, 0], [0, 0, -0.18], [1, 1, 0.82]);           // tronco esguio, inclinado
    b.box(0.08, 0.2, 0.15, NY.shell2, [0.06, 0.55, 0], [0, 0, -0.18]);                    // couraça do peito
    b.box(0.012, 0.15, 0.022, NY.glow, [0.103, 0.55, 0], [0, 0, -0.18], true);            // veia brilhante
    b.box(0.07, 0.17, 0.12, NY.shell, [-0.06, 0.56, 0], [0, 0, -0.18]);                   // dorso
    for (var i = 0; i < 3; i++) b.cone(0.02, 0.09, NY.bone, [-0.11 + i * 0.015, 0.5 + i * 0.07, 0], [0, 0, 1.2], 5); // espinhos das costas
    [-1, 1].forEach(function (z) {
      b.sph(0.06, NY.shell2, [0.03, 0.66, z * 0.11], [1.25, 0.8, 1]);                     // ombreira
      b.cone(0.022, 0.15, NY.bone, [0.0, 0.74, z * 0.15], [z * 0.55, 0, 0.55], 6);        // espinho do ombro
      b.sph(0.012, NY.glow2, [0.08, 0.66, z * 0.12], null, true, 6);
    });
    b.cap(0.028, 0.05, NY.skin, [0.08, 0.71, 0], [0, 0, -0.5]);                          // pescoço
    b.cap(0.055, 0.13, NY.skin, [0.07, 0.8, 0], [0, 0, 0.95], [1, 1, 0.85]);              // crânio alongado para trás
    b.sph(0.05, NY.shell, [0.0, 0.86, 0], [1.6, 0.7, 0.9]);                              // crista
    b.cone(0.02, 0.12, NY.shell2, [-0.07, 0.9, 0], [0, 0, 1.0], 5);
    [-1, 1].forEach(function (z) {
      b.sph(0.019, NY.glow, [0.125, 0.8, z * 0.028], [1.4, 0.65, 1], true, 6);            // olhos
      b.cone(0.01, 0.06, NY.bone, [0.13, 0.745, z * 0.022], [0, 0, -H - 0.5], 5);         // mandíbulas
    });
    // braço direito: canhão de espinhos de plasma; esquerdo: garra
    b.cap(0.026, 0.1, NY.skin, [0.07, 0.58, 0.15], [0.15, 0, -1.0]);
    b.cap(0.046, 0.15, NY.shell2, [0.2, 0.52, 0.15], [0, 0, -H]);
    b.torus(0.046, 0.01, NY.glow, [0.25, 0.52, 0.15], [0, H, 0], true);
    b.sph(0.03, NY.glow2, [0.31, 0.52, 0.15], null, true, 8);
    b.cap(0.022, 0.11, NY.skin, [0.08, 0.55, -0.14], [-0.15, 0, -0.85]);
    for (var c = -1; c <= 1; c++) b.cone(0.01, 0.08, NY.bone, [0.18, 0.5 + c * 0.012, -0.15 + c * 0.015], [0, 0, -H], 5);
    b.cone(0.03, 0.2, NY.shell, [-0.14, 0.37, 0], [0, 0, H + 0.7], 6);                  // cauda
    b.box(0.13, 0.012, 0.016, NY.glow, [-0.01, 0.885, 0], [0, 0, 0.35], true);            // crista que brilha (vista de cima)
    b.box(0.012, 0.012, 0.16, NY.glow2, [-0.05, 0.69, 0], null, true);                   // espinha luminosa
    M.nyx_rast = { scale: 1.2, main: done(b), parts: { legL: { geo: nyxLeg(1, NY.shell2), pivot: [0, 0.37, 0.07] }, legR: { geo: nyxLeg(1, NY.shell2), pivot: [0, 0.37, -0.07] } } };
  })();

  // Behemoth: tanque vivo. Casco de placas de obsidiana sobre seis patas grossas e um canhão de plasma orgânico nas costas
  (function () {
    var b = new Part();
    b.sph(0.42, NY.dark, [0, 0.3, 0], [1.25, 0.42, 0.95], false, 20);                       // ventre
    b.sph(0.4, NY.shell, [-0.02, 0.4, 0], [1.3, 0.5, 1.0], false, 20);                      // casco principal
    for (var i = 0; i < 4; i++) {                                                           // placas segmentadas
      var x = 0.3 - i * 0.2;
      b.box(0.16, 0.06, 0.66 - Math.abs(i - 1.5) * 0.06, NY.shell2, [x, 0.6 - Math.abs(i - 1.5) * 0.03, 0], [0, 0, -0.12]);
      b.box(0.02, 0.025, 0.6 - Math.abs(i - 1.5) * 0.06, NY.glow, [x + 0.08, 0.6 - Math.abs(i - 1.5) * 0.03, 0], [0, 0, -0.12], true);
    }
    [-1, 1].forEach(function (z) {
      b.box(0.86, 0.12, 0.05, NY.shell2, [0, 0.36, z * 0.4], [z * 0.25, 0, 0]);             // saias blindadas
      b.box(0.8, 0.02, 0.02, NY.glow2, [0, 0.3, z * 0.425], null, true);
      for (var k = 0; k < 3; k++) b.cone(0.035, 0.18, NY.bone, [0.25 - k * 0.25, 0.48, z * 0.42], [z * 1.1, 0, 0], 6); // espinhos laterais
    });
    b.sph(0.17, NY.shell2, [0.52, 0.34, 0], [1.1, 0.75, 1.15], false, 16);                 // cabeça blindada
    b.box(0.12, 0.08, 0.26, NY.shell, [0.6, 0.42, 0], [0, 0, -0.3]);
    [-1, 1].forEach(function (z) {
      b.cone(0.05, 0.34, NY.bone, [0.72, 0.28, z * 0.12], [z * 0.25, 0, -H - 0.15], 6);   // presas
      b.sph(0.024, NY.glow, [0.64, 0.38, z * 0.07], null, true, 6); b.sph(0.018, NY.glow, [0.62, 0.42, z * 0.11], null, true, 6);
    });
    b.sph(0.12, NY.glow2, [-0.48, 0.36, 0], [0.6, 0.8, 1.2], true, 12);                    // bolsa de energia na traseira
    var l = new Part();                                                                     // seis patas grossas
    [0.3, 0, -0.3].forEach(function (x) { [-1, 1].forEach(function (s) {
      l.cap(0.055, 0.2, NY.shell2, [x, -0.02, s * 0.46], [s * 1.0, 0, 0]);
      l.cap(0.045, 0.16, NY.dark, [x + 0.02, -0.17, s * 0.6]);
      l.cone(0.04, 0.08, NY.bone, [x + 0.02, -0.29, s * 0.6], [Math.PI, 0, 0], 6);
    }); });
    var t = new Part();                                                                     // torreta: canhão de plasma
    t.sph(0.16, NY.shell2, [0, 0.04, 0], [1.2, 0.6, 1.1], false, 14);
    t.cap(0.06, 0.42, NY.shell, [0.32, 0.08, 0], [0, 0, -H]);
    for (var r = 0; r < 3; r++) t.torus(0.07, 0.014, NY.glow, [0.2 + r * 0.12, 0.08, 0], [0, H, 0], true);
    t.sph(0.05, NY.glow2, [0.58, 0.08, 0], null, true, 10);
    t.cone(0.03, 0.14, NY.bone, [-0.1, 0.16, 0.08], [0.4, 0, 0.6], 5); t.cone(0.03, 0.14, NY.bone, [-0.1, 0.16, -0.08], [-0.4, 0, 0.6], 5);
    M.nyx_behe = { scale: 1.12, main: done(b), parts: { legs: { geo: done(l), pivot: [0, 0.3, 0], skitter: true }, turret: { geo: done(t), pivot: [0.02, 0.66, 0], aim: true } } };
  })();

  // Esporo Alado
  (function () {
    var b = new Part();
    b.sph(0.12, NY.shell, [0, 0, 0], [1.7, 0.6, 0.8]);
    b.cone(0.06, 0.26, NY.shell2, [-0.3, 0, 0], [0, 0, H], 6);
    b.sph(0.06, NY.dark, [0.2, 0.01, 0], [1.1, 0.9, 1]);
    b.sph(0.03, NY.glow, [0.25, 0.03, 0], null, true, 6);
    b.cone(0.02, 0.1, NY.bone, [0.04, -0.1, 0], [0, 0, Math.PI], 5);
    function wing(s) { var w = new Part(); w.box(0.34, 0.012, 0.44, NY.mem, [0, 0, s * 0.22]); w.box(0.3, 0.016, 0.02, NY.glow, [0, 0.008, s * 0.22], null, true); w.box(0.02, 0.016, 0.4, NY.dark, [0.12, 0.006, s * 0.2]); return done(w); }
    M.nyx_esp = { main: done(b), parts: { wingL: { geo: wing(1), pivot: [0, 0.04, 0.06], flap: 1 }, wingR: { geo: wing(-1), pivot: [0, 0.04, -0.06], flap: -1 } }, air: true };
  })();

  // Cuspidor (humanoide com bolsa de ácido nas costas e tubo de disparo)
  (function () {
    var b = new Part();
    b.cap(0.075, 0.06, NY.shell, [0, 0.42, 0], [H, 0, 0]);
    b.cap(0.085, 0.16, NY.skin, [0.02, 0.58, 0], [0, 0, -0.1], [1, 1, 0.9]);
    b.box(0.08, 0.2, 0.17, NY.shell2, [0.07, 0.6, 0], [0, 0, -0.1]);
    b.box(0.012, 0.16, 0.022, NY.glow2, [0.113, 0.6, 0], [0, 0, -0.1], true);
    [-1, 1].forEach(function (z) { b.sph(0.065, NY.shell, [0.03, 0.72, z * 0.13], [1.2, 0.8, 1]); b.sph(0.014, NY.glow, [0.135, 0.85, z * 0.03], [1.3, 0.7, 1], true, 6); });
    b.cap(0.05, 0.11, NY.skin, [0.07, 0.86, 0], [0, 0, 1.1], [1, 1, 0.9]);              // cabeça
    b.sph(0.045, NY.shell2, [0.01, 0.9, 0], [1.5, 0.7, 1]);
    b.cap(0.05, 0.36, NY.shell, [0.14, 0.78, 0.13], [0, 0, -1.0]);                     // tubo de cuspe no ombro
    b.torus(0.05, 0.012, NY.glow2, [0.3, 0.88, 0.13], [0, H, 0.6], true);
    b.cap(0.026, 0.12, NY.skin, [0.1, 0.63, -0.15], [-0.2, 0, -0.9]);
    b.cap(0.02, 0.3, NY.flesh, [-0.08, 0.78, 0.1], [0, 0, -0.6]);                       // mangueira da bolsa
    var s = new Part(); s.sph(0.16, NY.mem, [0, 0, 0], [1, 1.15, 1], false, 14); s.sph(0.1, NY.glow2, [0, 0.05, 0], [1, 1.1, 1], true, 12); s.sph(0.17, NY.shell, [0, -0.08, 0], [1.1, 0.55, 1.1]); for (var i = 0; i < 4; i++) s.torus(0.165, 0.014, NY.shell, [0, -0.06 + i * 0.07, 0], [H, 0, 0]); s.box(0.012, 0.3, 0.012, NY.glow, [0, 0.0, 0.16], null, true); s.box(0.012, 0.3, 0.012, NY.glow, [0, 0.0, -0.16], null, true);
    M.nyx_cusp = { scale: 1.12, main: done(b), parts: { sac: { geo: done(s), pivot: [-0.16, 0.8, 0], pulse: 1 }, legL: { geo: nyxLeg(1.15, NY.shell2), pivot: [0, 0.42, 0.08] }, legR: { geo: nyxLeg(1.15, NY.shell2), pivot: [0, 0.42, -0.08] } } };
  })();

  function nyxLarva(b, tip) {
    for (var i = 0; i < 4; i++) b.sph(0.13 - i * 0.018, i % 2 ? NY.shell2 : NY.shell, [0.2 - i * 0.15, 0.13 - i * 0.01, 0], [1.1, 0.85, 1]);
    b.sph(0.04, tip, [0.31, 0.15, 0], null, true, 8);
  }
  (function () { var b = new Part(); nyxLarva(b, NY.warm); b.cone(0.03, 0.12, NY.bone, [0.33, 0.1, 0], [0, 0, -H], 5); M.nyx_sif = { main: done(b), parts: {}, bob: 1 }; })();
  (function () { var b = new Part(); nyxLarva(b, NY.glow); for (var i = 0; i < 4; i++) b.cone(0.03, 0.14, NY.bone, [0.15 - i * 0.14, 0.24, 0], [0, 0, 0.3], 5); M.nyx_espin = { main: done(b), parts: {}, bob: 1 }; })();

  // Sifão enraizado
  (function () {
    var b = new Part();
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.cone(0.06, 0.55, NY.dark, [Math.cos(a) * 0.35, 0.05, Math.sin(a) * 0.35], [Math.sin(a) * 1.35, 0, -Math.cos(a) * 1.35], 6); }
    b.sph(0.32, NY.flesh, [0, 0.22, 0], [1, 0.75, 1], false, 14);
    b.sph(0.22, NY.shell, [0, 0.38, 0], [1, 0.7, 1]);
    for (var k = 0; k < 5; k++) { var aa = k / 5 * Math.PI * 2; b.sph(0.035, NY.glow, [Math.cos(aa) * 0.27, 0.3, Math.sin(aa) * 0.27], null, true, 6); }
    var c = new Part(); c.sph(0.12, NY.warm, [0, 0, 0], null, true, 10);
    M.nyx_extB = { main: done(b), parts: { core: { geo: done(c), pivot: [0, 0.52, 0], pulse: 1 } } };
  })();

  // Torre Espinheira
  (function () {
    var b = new Part();
    b.sph(0.45, NY.dark, [0, 0.05, 0], [1, 0.4, 1], false, 14);
    for (var i = 0; i < 9; i++) { var a = i / 9 * Math.PI * 2; b.cone(0.06, 0.45, NY.shell2, [Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3], [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], 6); }
    var t = new Part();
    t.sph(0.2, NY.shell, [0, 0, 0], [1.2, 0.9, 1], false, 12);
    t.cone(0.07, 0.36, NY.bone, [0.26, 0.02, 0], [0, 0, -H], 6);
    t.sph(0.08, NY.glow, [0.12, 0.1, 0], null, true, 8);
    M.nyx_towerB = { main: done(b), parts: { turret: { geo: done(t), pivot: [0, 0.42, 0], aim: true } } };
  })();

  // Ninho-Mãe
  (function () {
    var b = new Part();
    b.sph(1.05, NY.dark, [0, 0.0, 0], [1, 0.3, 1], false, 18);
    var domes = [[0.45, 0.25, 0.42, NY.shell], [-0.5, 0.2, 0.35, NY.shell2], [0.1, -0.55, 0.38, NY.shell], [-0.2, 0.55, 0.32, NY.shell2], [0.55, -0.35, 0.28, NY.shell2]];
    domes.forEach(function (d) { b.sph(d[2], d[3], [d[0], d[2] * 0.55, d[1]], [1, 0.85, 1], false, 14); b.sph(0.05, NY.glow, [d[0] + d[2] * 0.6, d[2] * 0.8, d[1]], null, true, 6); });
    b.sph(0.5, NY.flesh, [0, 0.42, 0], [1, 0.95, 1], false, 18);
    for (var i = 0; i < 7; i++) { var a = i / 7 * Math.PI * 2; b.cone(0.07, 0.6, NY.bone, [Math.cos(a) * 0.72, 0.3, Math.sin(a) * 0.72], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], 6); }
    var c = new Part(); c.sph(0.26, NY.glow, [0, 0, 0], null, true, 16);
    M.nyx_hq = { main: done(b), parts: { core: { geo: done(c), pivot: [0, 0.86, 0], pulse: 1 } } };
  })();

  // ======================= MÓDULOS E UNIDADES NOVAS =======================
  // plataforma de concreto onde os módulos humanos se encaixam
  function auPad(b, r) {
    b.box(r * 2.1, 0.06, r * 2.1, '#454d59', [0, 0.03, 0]);
    b.box(r * 1.7, 0.012, r * 1.7, '#2c323b', [0, 0.066, 0]);
    b.box(r * 2.16, 0.03, 0.06, AU.warm, [0, 0.065, r * 1.05], null, true);
    b.box(r * 2.16, 0.03, 0.06, AU.warm, [0, 0.065, -r * 1.05], null, true);
    for (var i = -1; i <= 1; i += 2) for (var j = -1; j <= 1; j += 2) b.box(0.08, 0.05, 0.08, AU.dark, [i * r * 0.95, 0.07, j * r * 0.95]);
  }
  // Silo de Mísseis: plataforma blindada com dois tubos de lançamento e míssil com ponta acesa
  (function () {
    var b = new Part(); auPad(b, 0.5);
    b.box(0.62, 0.22, 0.56, AU.armor2, [0, 0.16, 0]);
    b.box(0.66, 0.04, 0.6, AU.dark, [0, 0.28, 0]);
    [-1, 1].forEach(function (z) {
      b.cyl(0.13, 0.14, 0.5, AU.armor, [-0.06, 0.52, z * 0.15], null, 16);
      b.cyl(0.14, 0.14, 0.04, AU.dark, [-0.06, 0.78, z * 0.15], null, 16);
      b.cone(0.09, 0.2, AU.white, [-0.06, 0.88, z * 0.15], null, 14);
      b.cone(0.05, 0.08, AU.red, [-0.06, 0.98, z * 0.15], null, 10, true);
      b.torus(0.14, 0.012, AU.glow, [-0.06, 0.6, z * 0.15], [H, 0, 0], true);
    });
    b.box(0.16, 0.18, 0.16, AU.dark, [0.24, 0.38, 0]);
    b.box(0.02, 0.06, 0.12, AU.warm, [0.325, 0.4, 0], null, true);
    for (var i = 0; i < 4; i++) b.box(0.6, 0.02, 0.02, AU.haz, [0, 0.29, -0.27 + i * 0.18]);
    M.aur_silo = { main: done(b), parts: {} };
  })();
  // Usina de Energia
  (function () {
    var b = new Part(); auPad(b, 0.5);
    b.cyl(0.26, 0.3, 0.5, AU.armor, [-0.12, 0.31, 0], null, 14);
    b.cyl(0.28, 0.28, 0.05, AU.dark, [-0.12, 0.58, 0], null, 14);
    b.torus(0.29, 0.02, AU.glow, [-0.12, 0.4, 0], [H, 0, 0], true);
    b.torus(0.29, 0.02, AU.glow, [-0.12, 0.25, 0], [H, 0, 0], true);
    b.box(0.26, 0.24, 0.5, AU.armor2, [0.27, 0.18, 0]);
    b.box(0.2, 0.04, 0.44, AU.dark, [0.27, 0.32, 0]);
    for (var k = 0; k < 3; k++) b.cyl(0.035, 0.035, 0.3, AU.mid, [0.27, 0.48, -0.15 + k * 0.15], null, 8);
    b.box(0.02, 0.06, 0.3, AU.warm, [0.405, 0.2, 0], null, true);
    var c = new Part(); c.sph(0.13, AU.glow, [0, 0, 0], null, true, 12); c.torus(0.18, 0.012, AU.white, [0, 0, 0], [H, 0, 0], true);
    M.aur_power = { main: done(b), parts: { core: { geo: done(c), pivot: [-0.12, 0.72, 0], pulse: 1 } } };
  })();
  // Quartel
  (function () {
    var b = new Part(); auPad(b, 0.6);
    b.box(0.9, 0.34, 0.7, AU.armor2, [-0.05, 0.25, 0]);
    b.cyl(0.35, 0.35, 0.7, AU.armor, [-0.05, 0.42, 0], [H, 0, 0], 16);
    b.box(0.92, 0.04, 0.72, AU.dark, [-0.05, 0.08, 0]);
    b.box(0.04, 0.24, 0.3, AU.black, [0.42, 0.2, 0]);                  // porta
    b.box(0.03, 0.03, 0.32, AU.glow, [0.44, 0.34, 0], null, true);
    for (var i = 0; i < 4; i++) b.box(0.08, 0.04, 0.02, AU.glow, [-0.35 + i * 0.2, 0.55, 0.36], null, true);
    b.box(0.3, 0.12, 0.2, AU.armor, [-0.3, 0.7, 0.12]);
    b.cyl(0.015, 0.015, 0.35, AU.dark, [-0.3, 0.92, 0.12], null, 6);
    b.box(0.16, 0.1, 0.01, AU.red, [-0.22, 1.02, 0.12]);
    var up = new Part();                                                // torre extra ao melhorar
    up.cyl(0.12, 0.15, 0.45, AU.armor, [0, 0.22, 0], null, 10); up.cyl(0.17, 0.17, 0.05, AU.dark, [0, 0.47, 0], null, 10);
    up.sph(0.05, AU.glow, [0, 0.52, 0], null, true, 8);
    M.aur_barr = { main: done(b), parts: { lv2: { geo: done(up), pivot: [0.25, 0.42, -0.25], lv2: true } } };
  })();
  // Fábrica de Robôs
  (function () {
    var b = new Part(); auPad(b, 0.66);
    b.box(1.1, 0.5, 0.86, AU.armor2, [-0.05, 0.31, 0]);
    b.box(1.12, 0.06, 0.88, AU.dark, [-0.05, 0.58, 0]);
    b.box(0.04, 0.38, 0.5, '#2a3138', [0.52, 0.26, 0]);                 // portão
    for (var i = 0; i < 5; i++) b.box(0.045, 0.02, 0.48, AU.mid, [0.54, 0.1 + i * 0.08, 0]);
    b.box(0.03, 0.04, 0.52, AU.warm, [0.545, 0.48, 0], null, true);
    b.cyl(0.08, 0.1, 0.5, AU.armor, [-0.4, 0.85, 0.25], null, 10); b.cyl(0.08, 0.1, 0.4, AU.armor, [-0.4, 0.8, -0.05], null, 10);
    b.cyl(0.03, 0.03, 0.05, AU.warm, [-0.4, 1.12, 0.25], null, 8, true);
    b.box(0.5, 0.05, 0.05, AU.dark, [0.0, 0.72, 0.3]); b.box(0.05, 0.2, 0.05, AU.dark, [0.22, 0.62, 0.3]);
    var arm = new Part(); arm.box(0.42, 0.05, 0.05, AU.warm, [0.2, 0, 0]); arm.box(0.06, 0.12, 0.06, AU.dark, [0.4, -0.05, 0]);
    var up = new Part(); up.box(0.35, 0.22, 0.35, AU.armor, [0, 0.11, 0]); up.cyl(0.06, 0.06, 0.25, AU.dark, [0, 0.34, 0], null, 8); up.sph(0.05, AU.glow, [0, 0.5, 0], null, true, 8);
    M.aur_fact = { main: done(b), parts: { arm: { geo: done(arm), pivot: [-0.1, 0.65, -0.2], spin: 0.6 }, lv2: { geo: done(up), pivot: [0.15, 0.61, -0.2], lv2: true } } };
  })();
  // Colosso Titã (robô gigante da relíquia): couraça branca, núcleo de éter no peito, canhões nos ombros e metralhadoras nos braços
  (function () {
    var b = new Part();
    b.box(0.26, 0.12, 0.3, AU.dark, [0, 0.5, 0]);
    b.box(0.3, 0.3, 0.42, AU.armor, [0.01, 0.72, 0]);
    b.box(0.08, 0.22, 0.3, AU.armor2, [-0.14, 0.74, 0]);
    for (var i = 0; i < 3; i++) b.box(0.02, 0.03, 0.26, AU.glow, [-0.185, 0.66 + i * 0.07, 0], null, true);
    b.sph(0.065, AU.glow, [0.16, 0.74, 0], [0.6, 1, 1], true, 12);
    b.torus(0.075, 0.012, AU.warm, [0.165, 0.74, 0], [0, H, 0], true);
    b.box(0.12, 0.1, 0.12, AU.armor, [0.04, 0.93, 0]);
    b.box(0.03, 0.025, 0.1, AU.red, [0.105, 0.94, 0], null, true);
    b.box(0.06, 0.02, 0.02, AU.mid, [0.0, 1.0, 0.05]);
    [-1, 1].forEach(function (s) {
      b.sph(0.1, AU.armor2, [0.0, 0.86, s * 0.27], [1.1, 0.8, 1]);
      b.box(0.2, 0.09, 0.09, AU.dark, [-0.02, 0.95, s * 0.28]);
      b.cyl(0.03, 0.03, 0.2, AU.black, [0.17, 0.95, s * 0.28], [0, 0, -H], 10);
      b.box(0.02, 0.04, 0.04, AU.warm, [0.27, 0.95, s * 0.28], null, true);
      b.box(0.12, 0.26, 0.11, AU.armor, [0.04, 0.66, s * 0.3]);
      b.box(0.1, 0.06, 0.12, AU.haz, [0.04, 0.78, s * 0.3]);
      for (var g = 0; g < 3; g++) b.cyl(0.014, 0.014, 0.22, AU.black, [0.2, 0.55 + (g - 1) * 0.025, s * 0.3 + (g - 1) * 0.02], [0, 0, -H], 6);
      b.box(0.02, 0.05, 0.08, AU.glow, [0.31, 0.55, s * 0.3], null, true);
    });
    function leg() { var l = new Part(); l.box(0.13, 0.2, 0.13, AU.armor2, [0, -0.1, 0]); l.sph(0.07, AU.mid, [0.01, -0.22, 0]); l.box(0.12, 0.2, 0.12, AU.armor, [0.03, -0.33, 0]); l.box(0.03, 0.12, 0.08, AU.glow, [0.1, -0.32, 0], null, true); l.box(0.26, 0.06, 0.18, AU.black, [0.05, -0.45, 0]); return done(l); }
    M.aur_titan = { scale: 1.75, main: done(b), parts: { legL: { geo: leg(), pivot: [0, 0.46, 0.13] }, legR: { geo: leg(), pivot: [0, 0.46, -0.13] } } };
  })();
  // Robô Sentinela (andador de duas pernas com canhões nos braços)
  (function () {
    var b = new Part();
    b.box(0.3, 0.22, 0.34, AU.armor, [0, 0.62, 0]);
    b.box(0.2, 0.12, 0.3, AU.armor2, [-0.12, 0.72, 0]);
    b.box(0.08, 0.06, 0.18, AU.glow, [0.155, 0.66, 0], null, true);
    [-1, 1].forEach(function (s) {
      b.box(0.14, 0.14, 0.12, AU.dark, [0.02, 0.6, s * 0.24]);
      b.cyl(0.035, 0.04, 0.34, AU.black, [0.2, 0.58, s * 0.26], [0, 0, -H], 8);
      b.box(0.04, 0.03, 0.03, AU.warm, [0.37, 0.58, s * 0.26], null, true);
    });
    b.box(0.03, 0.12, 0.03, AU.mid, [-0.1, 0.82, 0.1]);
    function leg() { var l = new Part(); l.cap(0.06, 0.15, AU.armor2, [0, -0.12, 0]); l.sph(0.065, AU.mid, [0.01, -0.22, 0]); l.cap(0.062, 0.12, AU.dark, [0.03, -0.32, 0]); l.box(0.22, 0.05, 0.16, AU.black, [0.05, -0.43, 0]); return done(l); }
    M.aur_robo = { main: done(b), parts: { legL: { geo: leg(), pivot: [0, 0.48, 0.11] }, legR: { geo: leg(), pivot: [0, 0.48, -0.11] } } };
  })();
  // Medidrone (flutuante, cruz de luz)
  (function () {
    var b = new Part();
    b.sph(0.15, AU.armor, [0, 0.5, 0], [1.2, 0.6, 1.2], false, 14);
    b.cyl(0.2, 0.2, 0.03, AU.dark, [0, 0.46, 0], null, 14);
    b.box(0.16, 0.02, 0.05, AU.red, [0, 0.58, 0], null, true); b.box(0.05, 0.02, 0.16, AU.red, [0, 0.58, 0], null, true);
    b.cone(0.07, 0.12, AU.glow, [0, 0.37, 0], [Math.PI, 0, 0], 10, true);
    var ring = new Part(); for (var i = 0; i < 4; i++) { var a = i / 4 * Math.PI * 2; ring.box(0.12, 0.02, 0.06, AU.armor2, [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24], [0, -a, 0]); ring.box(0.02, 0.02, 0.02, AU.glow, [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], null, true); }
    M.aur_med = { main: done(b), parts: { ring: { geo: done(ring), pivot: [0, 0.47, 0], spin: 2.5 } }, hover: 1 };
  })();
  // Mina Rastejante (andando) e enterrada
  (function () {
    var b = new Part();
    b.cyl(0.13, 0.15, 0.12, AU.mid, [0, 0.2, 0], null, 10);
    b.sph(0.12, AU.armor2, [0, 0.26, 0], [1, 0.5, 1], false, 10);
    b.box(0.04, 0.03, 0.04, AU.red, [0, 0.33, 0], null, true);
    var l = new Part(); for (var i = 0; i < 4; i++) { var a = i / 4 * Math.PI * 2 + 0.78; l.cap(0.016, 0.16, AU.dark, [Math.cos(a) * 0.15, -0.04, Math.sin(a) * 0.15], [0, -a, -0.6 - H]); }
    M.aur_mina = { main: done(b), parts: { legs: { geo: done(l), pivot: [0, 0.18, 0], skitter: true } } };
    var m = new Part(); m.cyl(0.14, 0.16, 0.03, AU.mid, [0, 0.015, 0], null, 10); m.box(0.035, 0.02, 0.035, AU.red, [0, 0.04, 0], null, true);
    M.aur_mineB = { main: done(m), parts: {} };
  })();

  // Muralha (bloco de concreto blindado, encaixa com os vizinhos)
  (function () {
    var b = new Part();
    b.box(1.0, 0.16, 0.9, AU.dark, [0, 0.08, 0]);                    // sapata
    b.box(0.96, 0.42, 0.62, AU.armor2, [0, 0.36, 0]);                // corpo
    b.box(0.98, 0.1, 0.7, AU.mid, [0, 0.6, 0]);                      // coroamento
    for (var s = -1; s <= 1; s += 2) {
      b.box(0.3, 0.3, 0.05, AU.armor, [-0.25, 0.36, s * 0.33]); b.box(0.3, 0.3, 0.05, AU.armor, [0.25, 0.36, s * 0.33]); // placas
      for (var k = -2; k <= 2; k++) b.box(0.07, 0.05, 0.02, k % 2 ? AU.black : AU.haz, [k * 0.09, 0.19, s * 0.355]);      // faixa de alerta
    }
    b.box(0.12, 0.2, 0.12, AU.dark, [0, 0.74, 0]);                   // poste central
    b.box(0.9, 0.025, 0.04, AU.glow, [0, 0.655, 0], null, true);     // luz no topo
    b.box(0.05, 0.05, 0.05, AU.warm, [0, 0.86, 0], null, true);
    M.aur_wall = { main: done(b), parts: {} };
  })();

  // ---------- Enxame Nyx ----------
  function nyBed(b, r) { b.sph(r, NY.dark, [0, 0, 0], [1, 0.16, 1], false, 16); for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.sph(r * 0.18, NY.flesh, [Math.cos(a) * r * 0.85, 0.02, Math.sin(a) * r * 0.85], [1.6, 0.4, 1], false, 8); } }
  // Glândula de Éter
  (function () {
    var b = new Part(); nyBed(b, 0.55);
    b.sph(0.3, NY.shell, [0, 0.3, 0], [1, 1.2, 1], false, 14);
    for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2; b.cyl(0.03, 0.06, 0.5, NY.flesh, [Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5], 6); }
    var c = new Part(); c.sph(0.16, NY.glow2, [0, 0, 0], null, true, 12);
    M.nyx_power = { main: done(b), parts: { core: { geo: done(c), pivot: [0, 0.62, 0], pulse: 1 } } };
  })();
  // Muralha de Quitina (crista de carapaça com espinhos)
  (function () {
    var b = new Part();
    b.sph(0.52, NY.dark, [0, 0.05, 0], [1, 0.22, 0.85], false, 16);          // base de carne
    b.cap(0.26, 0.5, NY.shell, [0, 0.32, 0], [0, 0, H], [1, 1.25, 1.1]);       // crista
    b.sph(0.22, NY.shell2, [-0.3, 0.3, 0], [1, 1.1, 1.2]); b.sph(0.22, NY.shell2, [0.3, 0.3, 0], [1, 1.1, 1.2]);
    for (var i = -1; i <= 1; i++) {
      b.cone(0.06, 0.32, NY.bone, [i * 0.3, 0.68, 0], [0, 0, i * 0.25]);       // espinhos
      b.cone(0.04, 0.22, NY.bone, [i * 0.3 + 0.12, 0.5, 0.2], [0.6, 0, 0]);
      b.cone(0.04, 0.22, NY.bone, [i * 0.3 - 0.12, 0.5, -0.2], [-0.6, 0, 0]);
    }
    b.cap(0.025, 0.7, NY.glow, [0, 0.42, 0.29], [0, 0, H], null, true);        // veias que brilham
    b.cap(0.025, 0.7, NY.glow, [0, 0.42, -0.29], [0, 0, H], null, true);
    M.nyx_wall = { main: done(b), parts: {} };
  })();
  // Câmara de Eclosão
  (function () {
    var b = new Part(); nyBed(b, 0.65);
    b.sph(0.42, NY.shell2, [0, 0.3, 0], [1.2, 0.85, 1], false, 16);
    b.sph(0.2, NY.dark, [0.42, 0.18, 0], [0.5, 1, 1], false, 10);       // boca
    b.sph(0.08, NY.glow, [0.46, 0.18, 0], null, true, 8);
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.sph(0.11, NY.mem, [Math.cos(a) * 0.36 - 0.05, 0.55, Math.sin(a) * 0.3], null, false, 8); b.sph(0.03, NY.glow, [Math.cos(a) * 0.36 + 0.03, 0.6, Math.sin(a) * 0.3], null, true, 6); }
    var up = new Part(); up.cone(0.09, 0.6, NY.bone, [0, 0.3, 0], null, 6); up.cone(0.07, 0.45, NY.bone, [0.12, 0.2, 0.1], [0.3, 0, -0.3], 6); up.sph(0.05, NY.glow2, [0, 0.62, 0], null, true, 6);
    M.nyx_barr = { main: done(b), parts: { lv2: { geo: done(up), pivot: [-0.2, 0.55, -0.15], lv2: true } } };
  })();
  // Casulo de Mutação
  (function () {
    var b = new Part(); nyBed(b, 0.72);
    b.sph(0.36, NY.shell, [-0.15, 0.4, 0.1], [1, 1.5, 1], false, 14);
    b.sph(0.3, NY.shell2, [0.25, 0.3, -0.15], [1, 1.2, 1], false, 14);
    for (var i = 0; i < 8; i++) { var y = 0.15 + i * 0.09; b.torus(0.33 - Math.abs(i - 3.5) * 0.04, 0.02, NY.bone, [-0.15, y, 0.1], [H, 0, 0]); }
    b.sph(0.07, NY.glow, [0.48, 0.35, -0.15], null, true, 8);
    var c = new Part(); c.sph(0.14, NY.flesh, [0, 0, 0], null, false, 10); c.sph(0.06, NY.glow2, [0.1, 0.05, 0], null, true, 6);
    var up = new Part(); for (var k = 0; k < 4; k++) { var a = k / 4 * Math.PI * 2; up.cone(0.06, 0.4, NY.bone, [Math.cos(a) * 0.1, 0.2, Math.sin(a) * 0.1], [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], 6); }
    M.nyx_fact = { main: done(b), parts: { core: { geo: done(c), pivot: [0.25, 0.7, -0.15], pulse: 1 }, lv2: { geo: done(up), pivot: [-0.15, 0.95, 0.1], lv2: true } } };
  })();
  // Carapaça (besouro blindado)
  (function () {
    var b = new Part();
    b.sph(0.27, NY.shell, [-0.03, 0.28, 0], [1.25, 0.7, 1], false, 14);
    b.sph(0.2, NY.shell2, [-0.06, 0.36, 0], [1.1, 0.5, 0.75], false, 12);
    b.box(0.5, 0.015, 0.02, NY.glow, [-0.06, 0.475, 0], null, true);
    b.box(0.36, 0.012, 0.015, NY.glow2, [-0.08, 0.44, 0.12], [0.5, 0, 0], true); b.box(0.36, 0.012, 0.015, NY.glow2, [-0.08, 0.44, -0.12], [-0.5, 0, 0], true);
    b.sph(0.12, NY.dark, [0.3, 0.24, 0], [1, 0.8, 1], false, 10);
    b.cone(0.03, 0.18, NY.bone, [0.42, 0.24, 0.07], [0, 0.4, -H], 6); b.cone(0.03, 0.18, NY.bone, [0.42, 0.24, -0.07], [0, -0.4, -H], 6);
    b.sph(0.035, NY.glow, [0.37, 0.3, 0.06], null, true, 6); b.sph(0.035, NY.glow, [0.37, 0.3, -0.06], null, true, 6);
    var l = new Part(); for (var i = 0; i < 3; i++) for (var s = -1; s <= 1; s += 2) l.cap(0.02, 0.25, NY.dark, [-0.15 + i * 0.15, -0.08, s * 0.2], [s * 0.5 + H, 0, 0]);
    M.nyx_cara = { main: done(b), parts: { legs: { geo: done(l), pivot: [0, 0.22, 0], skitter: true } } };
  })();
  // Simbionte (água-viva flutuante)
  (function () {
    var b = new Part();
    b.sph(0.18, NY.mem, [0, 0.58, 0], [1, 0.7, 1], false, 14);
    b.sph(0.1, NY.glow, [0, 0.56, 0], null, true, 10);
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.cyl(0.012, 0.02, 0.3, NY.flesh, [Math.cos(a) * 0.1, 0.36, Math.sin(a) * 0.1], null, 5); b.sph(0.02, NY.glow2, [Math.cos(a) * 0.1, 0.21, Math.sin(a) * 0.1], null, true, 5); }
    M.nyx_med = { main: done(b), parts: {}, hover: 1 };
  })();
  // Bolsa Ácida (larva) e enterrada
  (function () {
    var b = new Part();
    b.sph(0.14, NY.flesh, [0, 0.16, 0], [1.3, 0.8, 1], false, 10);
    b.sph(0.1, NY.glow2, [-0.04, 0.22, 0], [1, 0.6, 1], true, 8);
    b.sph(0.07, NY.dark, [0.17, 0.13, 0], null, false, 8);
    M.nyx_mina = { main: done(b), parts: {}, bob: 1 };
    var m = new Part(); m.sph(0.15, NY.dark, [0, 0, 0], [1, 0.25, 1], false, 10); m.sph(0.05, NY.glow2, [0, 0.03, 0], null, true, 6);
    M.nyx_mineB = { main: done(m), parts: {} };
  })();

  // relíquia antiga (artefato do mapa)
  (function () {
    var b = new Part();
    b.cyl(0.3, 0.36, 0.12, '#4a4036', [0, 0.06, 0], null, 6);
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.box(0.06, 0.3, 0.06, '#6a5a48', [Math.cos(a) * 0.26, 0.25, Math.sin(a) * 0.26]); }
    var c = new Part(); c.add(new THREE.OctahedronGeometry(0.16, 0), '#ffffff', [0, 0, 0], null, [1, 1.6, 1], true);
    M.relic = { main: done(b), parts: { core: { geo: done(c), pivot: [0, 0.62, 0], spin: 1.5 } } };
  })();

  return M;
};
