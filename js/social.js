// Contas, amigos e convites (Firebase: login com Google + Firestore).
// Sem configuração em js/firebase-config.js o jogo funciona como antes, só sem contas.
var G = window.G || (window.G = {});

(function () {
  var cfg = G.FB_CONFIG;
  var $ = function (id) { return document.getElementById(id); };
  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var ONLINE_MS = 150000; // visto há menos de 2,5 min = online
  var So = G.Social = { user: null, prof: null, friends: {}, admin: false, ready: false };
  var db = null, auth = null, unsub = [], fUnsub = {}, beat = null, pendingFriend = null, seenInv = {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load(src) { return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
  function now() { return Date.now(); }
  function isOn(p) { return p && p.lastSeen && now() - p.lastSeen < ONLINE_MS; }
  function inviteLink() { return location.origin + location.pathname + '#amigo-' + So.user.uid; }
  function toast(t) { if (G.App && G.App.toast) G.App.toast(t); }
  function panel(id, on) { $(id).classList.toggle('on', !!on); }

  // convite de amizade pelo link (#amigo-UID): guarda para depois do login
  function readFriendHash() {
    var m = /^#amigo-([A-Za-z0-9]{10,64})$/.exec(location.hash);
    if (!m) return;
    pendingFriend = m[1];
    history.replaceState(null, '', location.pathname + location.search);
  }
  readFriendHash();
  addEventListener('hashchange', function () { readFriendHash(); if (pendingFriend) handlePendingFriend(); });

  if (!cfg || !cfg.apiKey) { // contas desligadas
    var b = $('acctBtn'); if (b) b.hidden = true;
    return;
  }

  load(SDK + 'firebase-app-compat.js')
    .then(function () { return Promise.all([load(SDK + 'firebase-auth-compat.js'), load(SDK + 'firebase-firestore-compat.js')]); })
    .then(start)
    .catch(function () { $('acctName').textContent = 'Contas indisponíveis'; });

  function start() {
    firebase.initializeApp(cfg);
    auth = firebase.auth(); db = firebase.firestore();
    So.ready = true;
    auth.getRedirectResult().catch(loginError);
    auth.onAuthStateChanged(function (u) { u ? onLogin(u) : onLogout(); });
  }

  // ---------------- login ----------------
  function inApp() { return /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(navigator.userAgent); }
  So.login = function () {
    if (!auth) return;
    if (inApp()) { showAcctMsg('O Google não deixa entrar por dentro do WhatsApp/Instagram. Toque nos ⋮ e escolha "Abrir no navegador" (Chrome ou Safari).'); return; }
    var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    auth.signInWithPopup(p).catch(function (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return auth.signInWithRedirect(p);
      loginError(e);
    });
  };
  So.logout = function () { if (auth) auth.signOut(); };
  function loginError(e) {
    if (!e || e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    var t = 'Não deu para entrar (' + (e.code || e.message) + ').';
    if (e.code === 'auth/unauthorized-domain') t = 'Este endereço ainda não foi liberado no Firebase (Authentication → Settings → Authorized domains).';
    if (e.code === 'auth/network-request-failed') t = 'Sem internet para entrar. Tente de novo.';
    showAcctMsg(t);
  }
  function showAcctMsg(t) { var s = $('acctMsg'); s.hidden = !t; s.textContent = t || ''; panel('pAcct', 1); }

  function onLogin(u) {
    So.user = u;
    var ref = db.collection('users').doc(u.uid);
    db.collection('bans').doc(u.uid).get().then(function (b) {
      if (b.exists) { showAcctMsg('Esta conta foi bloqueada pelo administrador.'); So.logout(); return; }
      var prof = { name: u.displayName || 'Jogador', photo: u.photoURL || '', lastSeen: now(), status: 'menu' };
      return ref.set(prof, { merge: true }).then(function () {
        ref.collection('private').doc('info').set({ email: u.email || '', since: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
        So.prof = prof; paintAcct();
        listenFriends(); listenInvites(); startBeat(); checkAdmin();
        handlePendingFriend();
      });
    }).catch(function (e) { showAcctMsg('Erro ao carregar sua conta (' + (e.code || e.message) + ').'); });
  }

  function onLogout() {
    unsub.forEach(function (f) { f(); }); unsub = [];
    for (var k in fUnsub) fUnsub[k](); fUnsub = {}; So.friends = {};
    clearInterval(beat); So.user = So.prof = null; So.admin = false;
    paintAcct(); paintFriends();
  }

  // presença: a cada 60 s diz "estou aqui" e se está jogando
  function startBeat() {
    clearInterval(beat);
    function tick() {
      if (!So.user || document.hidden) return;
      var st = G.App && G.App.S ? 'jogando' : 'menu';
      db.collection('users').doc(So.user.uid).set({ lastSeen: now(), status: st }, { merge: true }).catch(function () { });
    }
    beat = setInterval(tick, 60000); tick();
    if (!So._vis) { So._vis = 1; document.addEventListener('visibilitychange', function () { if (So.user) tick(); }); }
  }
  setInterval(function () { if (So.user) paintFriends(); }, 30000); // atualiza o "online"
  addEventListener('pagehide', function () { if (So.user && db) db.collection('users').doc(So.user.uid).set({ lastSeen: now() - ONLINE_MS }, { merge: true }).catch(function () { }); });

  // ---------------- amigos ----------------
  function handlePendingFriend() {
    if (!pendingFriend) return;
    if (!So.user) { showAcctMsg('Entre com sua conta Google para aceitar o convite de amizade.'); return; }
    var fid = pendingFriend; pendingFriend = null;
    if (fid === So.user.uid) { openFriends(); toast('Esse é o seu próprio link de convite. Mande para um amigo!'); return; }
    db.collection('users').doc(fid).get().then(function (d) {
      if (!d.exists) { toast('Convite inválido: jogador não encontrado.'); return; }
      var p = d.data();
      confirmBox('Adicionar <b>' + esc(p.name) + '</b> como amigo?', 'Adicionar', function () { addFriend(fid, p.name); });
    });
  }
  function addFriend(fid, name) {
    var me = So.user.uid, t = now(), batch = db.batch();
    batch.set(db.collection('users').doc(me).collection('friends').doc(fid), { since: t });
    batch.set(db.collection('users').doc(fid).collection('friends').doc(me), { since: t });
    batch.commit().then(function () { toast(name + ' agora é seu amigo!'); openFriends(); }).catch(function (e) { toast('Não deu para adicionar (' + (e.code || '') + ').'); });
  }
  So.removeFriend = function (fid) {
    var f = So.friends[fid]; if (!f) return;
    confirmBox('Remover <b>' + esc(f.name) + '</b> dos seus amigos?', 'Remover', function () {
      var me = So.user.uid, batch = db.batch();
      batch.delete(db.collection('users').doc(me).collection('friends').doc(fid));
      batch.delete(db.collection('users').doc(fid).collection('friends').doc(me));
      batch.commit().catch(function () { });
    });
  };

  function listenFriends() {
    unsub.push(db.collection('users').doc(So.user.uid).collection('friends').onSnapshot(function (qs) {
      var ids = {};
      qs.forEach(function (d) {
        ids[d.id] = 1;
        if (fUnsub[d.id]) return;
        So.friends[d.id] = { uid: d.id, name: '…' };
        fUnsub[d.id] = db.collection('users').doc(d.id).onSnapshot(function (p) {
          if (!p.exists) return;
          So.friends[d.id] = Object.assign({ uid: d.id }, p.data()); paintFriends();
        }, function () { });
      });
      for (var k in fUnsub) if (!ids[k]) { fUnsub[k](); delete fUnsub[k]; delete So.friends[k]; }
      paintFriends();
    }));
  }

  // ---------------- convites para jogar ----------------
  So.call = function (fid) {
    var f = So.friends[fid]; if (!f || !So.user) return;
    panel('pFriends', 0);
    G.App.hostFor(function (room) {
      db.collection('invites').add({ from: So.user.uid, fromName: So.prof.name, to: fid, room: room, t: now() }).then(function (ref) {
        G.App.onlineStatus('Chamando ' + f.name + '… Quando ele aceitar, a partida começa. Deixe esta tela aberta.');
        setTimeout(function () { ref.delete().catch(function () { }); }, 180000);
      }).catch(function () { G.App.onlineStatus('Não deu para enviar o convite. Mande o link acima para ' + f.name + '.'); });
    });
  };

  function listenInvites() {
    unsub.push(db.collection('invites').where('to', '==', So.user.uid).onSnapshot(function (qs) {
      qs.docChanges().forEach(function (ch) {
        if (ch.type !== 'added') return;
        var d = ch.doc.data(), id = ch.doc.id;
        if (seenInv[id]) return; seenInv[id] = 1;
        if (!d.t || now() - d.t > 120000) { ch.doc.ref.delete().catch(function () { }); return; }
        if (G.App && G.App.S) { ch.doc.ref.delete().catch(function () { }); return; } // já está jogando
        G.Snd && G.Snd.init && G.Snd.init(); G.Snd && G.Snd.play && G.Snd.play('alert');
        confirmBox('<b>' + esc(d.fromName) + '</b> está te chamando para jogar!', 'Aceitar e jogar', function () {
          ch.doc.ref.delete().catch(function () { });
          ['pFriends', 'pAcct', 'pFac', 'pHelp'].forEach(function (p) { panel(p, 0); });
          location.hash = '#sala-' + d.room;
        }, function () { ch.doc.ref.delete().catch(function () { }); });
      });
    }, function () { }));
  }

  // ---------------- administrador ----------------
  function checkAdmin() {
    db.collection('admin').doc('cfg').get().then(function () { So.admin = true; paintAcct(); }).catch(function () { So.admin = false; });
  }
  So.openAdmin = function () {
    if (!So.admin) return;
    panel('pAdmin', 1);
    var box = $('admList'); box.textContent = 'Carregando…';
    Promise.all([db.collection('users').get(), db.collection('bans').get()]).then(function (r) {
      var bans = {}; r[1].forEach(function (d) { bans[d.id] = 1; });
      var rows = [];
      r[0].forEach(function (d) { rows.push(Object.assign({ uid: d.id }, d.data())); });
      rows.sort(function (a, b) { return (b.lastSeen || 0) - (a.lastSeen || 0); });
      $('admCount').textContent = rows.length + (rows.length === 1 ? ' jogador' : ' jogadores') + ' · ' + rows.filter(isOn).length + ' online agora';
      box.innerHTML = '';
      rows.forEach(function (p) {
        var el = document.createElement('div'); el.className = 'fr';
        el.innerHTML = avatar(p) + '<div class="fi"><b>' + esc(p.name) + (p.uid === So.user.uid ? ' (você)' : '') + '</b><small class="em">…</small><small>' + seenText(p) + '</small></div>';
        if (p.uid !== So.user.uid) {
          var bt = document.createElement('button'); bt.className = 'fbtn' + (bans[p.uid] ? '' : ' warn');
          bt.textContent = bans[p.uid] ? 'Desbloquear' : 'Bloquear';
          bt.onclick = function () {
            var ref = db.collection('bans').doc(p.uid);
            (bans[p.uid] ? ref.delete() : ref.set({ t: now(), by: So.user.uid })).then(So.openAdmin).catch(function (e) { toast('Erro: ' + e.code); });
          };
          el.appendChild(bt);
        }
        box.appendChild(el);
        db.collection('users').doc(p.uid).collection('private').doc('info').get().then(function (i) { el.querySelector('.em').textContent = (i.exists && i.data().email) || ''; }).catch(function () { });
      });
    }).catch(function (e) { box.textContent = 'Erro: ' + (e.code || e.message); });
  };

  // ---------------- interface ----------------
  function avatar(p) {
    return p.photo ? '<img class="av" src="' + esc(p.photo) + '" alt="" referrerpolicy="no-referrer">' : '<span class="av">' + esc((p.name || '?')[0]) + '</span>';
  }
  function seenText(p) {
    if (isOn(p)) return '<span class="on">● ' + (p.status === 'jogando' ? 'jogando agora' : 'online') + '</span>';
    if (!p.lastSeen) return 'nunca visto';
    var m = Math.round((now() - p.lastSeen) / 60000);
    return 'visto há ' + (m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' dias');
  }
  function paintAcct() {
    var u = So.user;
    $('acctBtn').hidden = false;
    $('acctName').textContent = u ? (So.prof ? So.prof.name : '') : 'Entrar com Google';
    $('acctPic').innerHTML = u && So.prof ? avatar(So.prof) : '<span class="av g">G</span>';
    $('friendsBtn').hidden = !u;
    $('acctAdmin').hidden = !So.admin;
    $('acctOut').hidden = !u; $('acctIn').hidden = !!u;
    $('acctWho').innerHTML = u && So.prof ? avatar(So.prof) + '<div class="fi"><b>' + esc(So.prof.name) + '</b><small>' + esc(u.email || '') + (So.admin ? ' · administrador' : '') + '</small></div>' : '';
  }
  function paintFriends() {
    var box = $('frList'); if (!box) return;
    var list = Object.keys(So.friends).map(function (k) { return So.friends[k]; });
    list.sort(function (a, b) { return (isOn(b) - isOn(a)) || String(a.name).localeCompare(b.name); });
    var n = list.filter(isOn).length;
    $('friendsBtn').querySelector('span:not(.bi)').textContent = list.length ? n + ' de ' + list.length + ' online' : 'Convide pelo link';
    box.innerHTML = list.length ? '' : '<p class="mut">Você ainda não tem amigos aqui. Mande o seu link de convite acima.</p>';
    list.forEach(function (f) {
      var el = document.createElement('div'); el.className = 'fr';
      el.innerHTML = avatar(f) + '<div class="fi"><b>' + esc(f.name) + '</b><small>' + seenText(f) + '</small></div>';
      var call = document.createElement('button'); call.className = 'fbtn'; call.textContent = 'Chamar';
      call.disabled = !isOn(f) || f.status === 'jogando'; call.title = call.disabled ? 'Só dá para chamar quem está online e fora de partida' : '';
      call.onclick = function () { So.call(f.uid); };
      var rm = document.createElement('button'); rm.className = 'fbtn x'; rm.textContent = '✕'; rm.setAttribute('aria-label', 'Remover amigo');
      rm.onclick = function () { So.removeFriend(f.uid); };
      el.appendChild(call); el.appendChild(rm); box.appendChild(el);
    });
  }
  function openFriends() {
    if (!So.user) return So.login();
    $('frLink').value = inviteLink();
    $('frWa').href = 'https://wa.me/?text=' + encodeURIComponent('Me adiciona no Fronteira Rubra pra gente jogar: ' + inviteLink());
    paintFriends(); panel('pFriends', 1);
  }
  var cbYes = null, cbNo = null;
  function confirmBox(html, yes, onYes, onNo) {
    $('askT').innerHTML = html; $('askYes').textContent = yes; cbYes = onYes; cbNo = onNo || null; panel('pAsk', 1);
  }
  $('askYes').onclick = function () { panel('pAsk', 0); var f = cbYes; cbYes = cbNo = null; f && f(); };
  $('askNo').onclick = function () { panel('pAsk', 0); var f = cbNo; cbYes = cbNo = null; f && f(); };

  $('acctBtn').onclick = function () { if (!So.user) So.login(); else { $('acctMsg').hidden = true; panel('pAcct', 1); } };
  $('acctIn').onclick = function () { panel('pAcct', 0); So.login(); };
  $('acctOut').onclick = function () { panel('pAcct', 0); So.logout(); };
  $('acctAdmin').onclick = function () { panel('pAcct', 0); So.openAdmin(); };
  $('friendsBtn').onclick = openFriends;
  $('frCopy').onclick = function () {
    var v = $('frLink').value;
    try { navigator.clipboard.writeText(v).then(function () { $('frCopy').textContent = 'Copiado!'; setTimeout(function () { $('frCopy').textContent = 'Copiar'; }, 1500); }, function () { $('frLink').select(); }); } catch (e) { $('frLink').select(); }
  };
  document.querySelectorAll('[data-closep]').forEach(function (b) { b.onclick = function () { panel(b.dataset.closep, 0); }; });
  paintAcct();
})();
