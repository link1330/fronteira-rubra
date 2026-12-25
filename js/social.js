// Contas, amigos e convites (Firebase: login com Google + Firestore).
// Sem configuração em js/firebase-config.js o jogo funciona como antes, só sem contas.
var G = window.G || (window.G = {});

(function () {
  var cfg = G.FB_CONFIG;
  var $ = function (id) { return document.getElementById(id); };
  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var ONLINE_MS = 150000; // visto há menos de 2,5 min = online
  var So = G.Social = { user: null, prof: null, friends: {}, admin: false, ready: false, access: null, why: 'loading' };
  var db = null, auth = null, unsub = [], fUnsub = {}, beat = null, pendingFriend = null, pendingCode = null, seenInv = {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load(src) { return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
  function now() { return Date.now(); }
  function isOn(p) { return p && p.lastSeen && now() - p.lastSeen < ONLINE_MS; }
  function inviteLink() { return location.origin + location.pathname + '#amigo-' + So.user.uid; }
  function toast(t) { if (G.App && G.App.toast) G.App.toast(t); }
  function panel(id, on) { $(id).classList.toggle('on', !!on); }

  // convite de amizade pelo link (#amigo-UID): guarda para depois do login
  function readFriendHash() {
    var c = /^#convite-([a-z0-9]{6,16})\.([A-Za-z0-9]{10,64})$/.exec(location.hash);
    if (c) { pendingCode = { code: c[1], by: c[2] }; try { sessionStorage.setItem('fr-code', JSON.stringify(pendingCode)); } catch (e) { } history.replaceState(null, '', location.pathname + location.search); return; }
    var m = /^#amigo-([A-Za-z0-9]{10,64})$/.exec(location.hash);
    if (!m) return;
    pendingFriend = m[1]; try { sessionStorage.setItem('fr-friend', m[1]); } catch (e) { }
    history.replaceState(null, '', location.pathname + location.search);
  }
  try { if (!pendingCode) pendingCode = JSON.parse(sessionStorage.getItem('fr-code') || 'null'); if (!pendingFriend) pendingFriend = sessionStorage.getItem('fr-friend') || null; } catch (e) { }
  function clearPendingFriend() { pendingFriend = null; try { sessionStorage.removeItem('fr-friend'); } catch (e) { } }
  readFriendHash();
  addEventListener('hashchange', function () { readFriendHash(); if (pendingFriend && So.access) handlePendingFriend(); if (pendingCode && So.user && !So.access) resolveAccess(); });

  if (!cfg || !cfg.apiKey) { // contas desligadas (desenvolvimento): joga livre
    var b = $('acctBtn'); if (b) b.hidden = true;
    So.access = true; So.why = '';
    setTimeout(function () { if (G.App && G.App.onAccess) G.App.onAccess(); }, 0);
    return;
  }
  So.canPlay = function () { return So.access === true; };

  // ---------------- portão: só joga quem entrou com Google e tem convite ----------------
  function setAccess(v, why) {
    So.access = v; So.why = why || '';
    paintGate(); paintAcct();
    if (v && G.App && G.App.onAccess) G.App.onAccess();
  }
  function paintGate() {
    var g = $('gate'), why = So.access ? '' : So.why, menu = $('menu');
    menu.classList.toggle('locked', !So.access); g.hidden = !!So.access;
    if (So.access) return;
    var T = {
      loading: ['Verificando seu acesso…', ''],
      login: pendingCode || pendingFriend ? ['Você recebeu um convite!', 'Entre com sua conta Google. Seu amigo vai receber um aviso para te aceitar.'] : ['Jogo só para convidados', 'Entre com sua conta Google. Se você recebeu um link de convite, abra o link primeiro.'],
      requested: ['Pedido enviado!', 'Pedimos para ' + (So.reqTo || 'seu amigo') + ' te aceitar. Assim que aceitar, o jogo libera sozinho. Pode deixar esta tela aberta.'],
      noinvite: ['Sua conta ainda não foi liberada', 'Peça ao administrador um link de convite e abra o link neste aparelho. Conta: ' + ((So.user && So.user.email) || '')],
      badcode: ['Esse convite não vale mais', 'O link foi desativado. Peça um novo link de convite ao administrador.'],
      banned: ['Conta bloqueada', 'Esta conta foi bloqueada pelo administrador.'],
      error: ['Não deu para verificar o acesso', 'Verifique a internet e tente de novo.']
    }[why] || ['Verificando seu acesso…', ''];
    $('gateT').textContent = T[0]; $('gateS').textContent = T[1];
    $('gateIn').hidden = why !== 'login'; $('gateRetry').hidden = why !== 'error';
    $('gateOut').hidden = ['noinvite', 'badcode', 'banned', 'requested'].indexOf(why) < 0;
  }
  $('gateIn').onclick = function () { So.login(); };
  $('gateOut').onclick = function () { So.logout(); setTimeout(So.login, 300); };
  $('gateRetry').onclick = function () { location.reload(); };
  paintGate();

  load(SDK + 'firebase-app-compat.js')
    .then(function () { return Promise.all([load(SDK + 'firebase-auth-compat.js'), load(SDK + 'firebase-firestore-compat.js')]); })
    .then(start)
    .catch(function () { $('acctName').textContent = 'Contas indisponíveis'; setAccess(false, 'error'); });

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
    So.user = u; setAccess(false, 'loading');
    var ref = db.collection('users').doc(u.uid);
    db.collection('bans').doc(u.uid).get().then(function (b) {
      if (b.exists) { So.prof = { name: u.displayName || 'Jogador', photo: u.photoURL || '' }; setAccess(false, 'banned'); return; }
      var prof = { name: u.displayName || 'Jogador', photo: u.photoURL || '', lastSeen: now(), status: 'menu' };
      return ref.set(prof, { merge: true }).then(function () {
        ref.collection('private').doc('info').set({ email: u.email || '', since: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
        So.prof = prof; paintAcct(); startBeat();
        return resolveAccess();
      });
    }).catch(function (e) { setAccess(false, 'error'); showAcctMsg('Erro ao carregar sua conta (' + (e.code || e.message) + ').'); });
  }
  // administrador entra sempre; os outros precisam do documento allowed/{uid}, criado ao abrir um convite válido
  function resolveAccess() {
    var uid = So.user.uid;
    return db.collection('admin').doc('cfg').get().then(function () { return true; }, function () { return false; }).then(function (adm) {
      So.admin = adm;
      if (adm) return granted();
      return db.collection('allowed').doc(uid).get().then(function (d) {
        if (d.exists) return granted();
        if (pendingCode) return redeem();
        watchAllowed();
        if (pendingFriend && pendingFriend !== uid) { var to = pendingFriend; clearPendingFriend(); return sendRequest(to).then(function () { setAccess(false, 'requested'); }, function () { setAccess(false, 'noinvite'); }); }
        return db.collection('requests').doc(uid).get().then(function (r) {
          if (r.exists) { So.reqTo = r.data().toName || ''; setAccess(false, 'requested'); } else setAccess(false, 'noinvite');
        }, function () { setAccess(false, 'noinvite'); });
      });
    }).catch(function () { setAccess(false, 'error'); });
  }
  function redeem() {
    var pc = pendingCode; pendingCode = null; try { sessionStorage.removeItem('fr-code'); } catch (e) { }
    return db.collection('allowed').doc(So.user.uid).set({ code: pc.code, by: pc.by, t: now(), name: So.prof.name }).then(function () {
      toast('Convite aceito! Bem-vindo ao Fronteira Raso da Catarina.');
      granted(pc.by);
    }, function () { setAccess(false, 'badcode'); });
  }
  // quem está esperando: entra sozinho quando for aceito
  var allowUnsub = null;
  function watchAllowed() {
    if (allowUnsub) return;
    allowUnsub = db.collection('allowed').doc(So.user.uid).onSnapshot(function (d) {
      if (d.exists && !So.access) { toast('Você foi aceito! Bem-vindo ao jogo.'); G.Snd && G.Snd.init && G.Snd.init(); G.Snd && G.Snd.play && G.Snd.play('alert'); granted(); }
    }, function () { });
    unsub.push(function () { if (allowUnsub) allowUnsub(); allowUnsub = null; });
  }
  // pedido de amizade: fica guardado até o dono do link aceitar ou recusar
  function sendRequest(to) {
    return db.collection('users').doc(to).get().then(function (d) {
      if (!d.exists) throw new Error('nouser');
      So.reqTo = d.data().name || '';
      return db.collection('requests').doc(So.user.uid).set({ to: to, toName: So.reqTo, name: So.prof.name, photo: So.prof.photo || '', t: now(), has: So.access === true });
    });
  }
  So.reqs = {};
  function listenRequests() {
    unsub.push(db.collection('requests').where('to', '==', So.user.uid).onSnapshot(function (qs) {
      var fresh = [];
      qs.docChanges().forEach(function (ch) {
        var id = ch.doc.id;
        if (ch.type === 'removed') { delete So.reqs[id]; return; }
        So.reqs[id] = Object.assign({ uid: id }, ch.doc.data());
        if (ch.type === 'added') fresh.push(So.reqs[id]);
      });
      paintFriends();
      if (fresh.length) {
        G.Snd && G.Snd.init && G.Snd.init(); G.Snd && G.Snd.play && G.Snd.play('alert');
        var r = fresh[0];
        if (!(G.App && G.App.S)) confirmBox('<b>' + esc(r.name) + '</b> abriu seu link e quer ser seu amigo.' + (r.has ? '' : (So.admin ? '<br><small>Ao aceitar, ele também ganha acesso ao jogo.</small>' : '')), 'Aceitar', function () { acceptReq(r); }, function () { });
        else toast(r.name + ' quer ser seu amigo. Veja em Amigos depois da partida.');
      }
    }, function () { }));
  }
  function acceptReq(r) {
    var steps = Promise.resolve();
    if (!r.has && So.admin) steps = db.collection('allowed').doc(r.uid).set({ code: 'amigo', by: So.user.uid, t: now(), name: r.name });
    steps.then(function () {
      addFriend(r.uid, r.name, true);
      return db.collection('requests').doc(r.uid).delete();
    }).then(function () {
      toast(r.name + ' agora é seu amigo!' + (!r.has && !So.admin ? ' Ele ainda precisa ser liberado pelo administrador para jogar.' : ''));
    }).catch(function (e) { toast('Não deu para aceitar (' + (e.code || e.message) + ').'); });
  }
  function declineReq(r) { db.collection('requests').doc(r.uid).delete().catch(function () { }); }
  var listening = false;
  function granted(friendWith) {
    if (pendingCode && !friendWith) { friendWith = pendingCode.by; pendingCode = null; try { sessionStorage.removeItem('fr-code'); } catch (e) { } }
    setAccess(true);
    if (!listening) { listening = true; listenFriends(); listenInvites(); listenRequests(); }
    if (friendWith && friendWith !== So.user.uid && !So.friends[friendWith]) addFriend(friendWith, 'O administrador', true);
    handlePendingFriend(); loadMyStats();
  }

  function onLogout() {
    listening = false; So.reqs = {}; setAccess(false, 'login');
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
    if (!pendingFriend || (So.user && !So.access)) return;
    if (!So.user) { showAcctMsg('Entre com sua conta Google para aceitar o convite de amizade.'); return; }
    var fid = pendingFriend; clearPendingFriend();
    if (fid === So.user.uid) { openFriends(); toast('Esse é o seu próprio link de convite. Mande para um amigo!'); return; }
    if (So.friends[fid]) { toast('Vocês já são amigos.'); return; }
    if (So.reqs[fid]) { acceptReq(So.reqs[fid]); return; } // ele já tinha pedido: aceita
    sendRequest(fid).then(function () { toast('Pedido de amizade enviado para ' + So.reqTo + '. Quando aceitar, aparece na sua lista.'); }, function () { toast('Convite inválido: jogador não encontrado.'); });
  }
  function addFriend(fid, name, quiet) {
    var me = So.user.uid, t = now(), batch = db.batch();
    batch.set(db.collection('users').doc(me).collection('friends').doc(fid), { since: t });
    batch.set(db.collection('users').doc(fid).collection('friends').doc(me), { since: t });
    batch.commit().then(function () { if (!quiet) { toast(name + ' agora é seu amigo!'); openFriends(); } }).catch(function (e) { if (!quiet) toast('Não deu para adicionar (' + (e.code || '') + ').'); });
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

  // quem joga online junto vira amigo automaticamente
  So.befriend = function (uids) {
    if (!So.user || !So.access || !uids) return;
    var added = 0;
    uids.forEach(function (id) {
      if (typeof id !== 'string' || !/^[A-Za-z0-9]{10,64}$/.test(id) || id === So.user.uid || So.friends[id]) return;
      addFriend(id, '', true); added++;
    });
    if (added) toast(added === 1 ? 'Vocês agora são amigos! Veja na lista de amigos.' : 'Os jogadores da sala agora são seus amigos.');
  };
  So.uid = function () { return So.user ? So.user.uid : ''; };

  // ---------------- convites para jogar ----------------
  So.call = function (fid) {
    var f = So.friends[fid]; if (!f || !So.user) return;
    panel('pFriends', 0);
    G.App.hostFor(function (room) {
      db.collection('invites').add({ from: So.user.uid, fromName: So.prof.name, to: fid, room: room, t: now() }).then(function (ref) {
        G.App.onlineStatus('Chamando ' + f.name + '… Quando aceitar, entra na sala. Deixe esta tela aberta.');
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
        if (!So.access) { ch.doc.ref.delete().catch(function () { }); return; }
        G.Snd && G.Snd.init && G.Snd.init(); G.Snd && G.Snd.play && G.Snd.play('alert');
        confirmBox('<b>' + esc(d.fromName) + '</b> está te chamando para jogar!', 'Aceitar e jogar', function () {
          ch.doc.ref.delete().catch(function () { });
          ['pFriends', 'pAcct', 'pFac', 'pHelp'].forEach(function (p) { panel(p, 0); });
          location.hash = '#sala-' + d.room;
        }, function () { ch.doc.ref.delete().catch(function () { }); });
      });
    }, function () { }));
  }

  // ---------------- resumo das partidas ----------------
  // chamado pelo jogo no fim de cada partida: guarda a partida e soma no resumo do jogador
  So.record = function (g) {
    if (!So.user || !So.access || !db) return;
    var uid = So.user.uid, inc = firebase.firestore.FieldValue.increment;
    var res = g.won === true ? 'win' : g.won === false ? 'loss' : 'left';
    var game = { t: now(), res: res, mode: g.mode, online: !!g.online, players: g.players || 2, teams: !!g.teams, fac: g.fac || '', min: g.min || 0, kills: g.kills || 0, lost: g.lost || 0, vs: (g.vs || []).slice(0, 3).join(', ').slice(0, 120) };
    db.collection('users').doc(uid).collection('games').add(game).catch(function () { });
    var up = { name: So.prof.name, photo: So.prof.photo || '', games: inc(1), minutes: inc(game.min), kills: inc(game.kills), lost: inc(game.lost), last: game.t, lastRes: res };
    if (res === 'win') up.wins = inc(1); else if (res === 'loss') up.losses = inc(1); else up.left = inc(1);
    if (game.online) { up.online = inc(1); if (res === 'win') up.onWins = inc(1); }
    db.collection('stats').doc(uid).set(up, { merge: true }).then(loadMyStats).catch(function () { });
  };
  function statLine(st) {
    if (!st || !st.games) return 'Nenhuma partida ainda';
    var h = Math.floor((st.minutes || 0) / 60), m = (st.minutes || 0) % 60;
    return st.games + (st.games === 1 ? ' partida' : ' partidas') + ' · ' + (st.wins || 0) + ' vitórias · ' + (st.losses || 0) + ' derrotas · ' + (h ? h + ' h ' : '') + m + ' min jogados';
  }
  function loadMyStats() {
    if (!So.user) return;
    db.collection('stats').doc(So.user.uid).get().then(function (d) {
      var st = d.exists ? d.data() : {}, box = $('myStats');
      var pct = st.games ? Math.round((st.wins || 0) / st.games * 100) : 0;
      box.innerHTML = '<div><b>' + (st.games || 0) + '</b><small>partidas</small></div><div><b>' + (st.wins || 0) + '</b><small>vitórias</small></div><div><b>' + pct + '%</b><small>aproveit.</small></div><div><b>' + (st.kills || 0) + '</b><small>abates</small></div>';
    }).catch(function () { });
  }

  // ---------------- administrador (aba no perfil) ----------------
  var admFilter = 'all', admRows = [];
  function newCode() { var a = 'abcdefghjkmnpqrstuvwxyz23456789', c = ''; for (var i = 0; i < 10; i++) c += a[Math.floor(Math.random() * a.length)]; return c; }
  function codeLink(c) { return location.origin + location.pathname + '#convite-' + c + '.' + So.user.uid; }
  function showCode(c) {
    $('admCodeBox').hidden = false; $('admCode').value = codeLink(c);
    $('admCodeWa').href = 'https://wa.me/?text=' + encodeURIComponent('Te convidei para o Fronteira Raso da Catarina! Abra este link e entre com sua conta Google: ' + codeLink(c));
  }
  $('admNewCode').onclick = function () {
    var c = newCode();
    db.collection('codes').doc(c).set({ on: true, by: So.user.uid, t: now() }).then(function () { showCode(c); loadCodes(); }).catch(function (e) { toast('Erro: ' + e.code); });
  };
  $('admCodeCopy').onclick = function () { var v = $('admCode').value; try { navigator.clipboard.writeText(v).then(function () { $('admCodeCopy').textContent = 'Copiado!'; setTimeout(function () { $('admCodeCopy').textContent = 'Copiar'; }, 1500); }); } catch (e) { $('admCode').select(); } };
  function loadCodes() {
    Promise.all([db.collection('codes').get(), db.collection('allowed').get()]).then(function (r) {
      var used = {}; r[1].forEach(function (d) { var c = d.data().code; if (c) used[c] = (used[c] || 0) + 1; });
      var list = []; r[0].forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
      list.sort(function (a, b) { return b.t - a.t; });
      var box = $('admCodes'); box.innerHTML = '';
      list.slice(0, 6).forEach(function (c) {
        var el = document.createElement('div'); el.className = 'fr';
        el.innerHTML = '<div class="fi"><b>Convite ' + esc(c.id) + '</b><small>' + (c.on ? 'ativo' : 'desativado') + ' · usado por ' + (used[c.id] || 0) + ' · ' + new Date(c.t).toLocaleDateString('pt-BR') + '</small></div>';
        if (c.on) { var cp = document.createElement('button'); cp.className = 'fbtn'; cp.textContent = 'Link'; cp.onclick = function () { showCode(c.id); }; el.appendChild(cp); }
        var tg = document.createElement('button'); tg.className = 'fbtn' + (c.on ? ' warn' : ''); tg.textContent = c.on ? 'Desativar' : 'Ativar';
        tg.onclick = function () { db.collection('codes').doc(c.id).set({ on: !c.on }, { merge: true }).then(loadCodes); };
        el.appendChild(tg); box.appendChild(el);
      });
    }).catch(function () { });
  }
  document.querySelectorAll('[data-af]').forEach(function (b) { b.onclick = function () { admFilter = b.dataset.af; document.querySelectorAll('[data-af]').forEach(function (x) { x.classList.toggle('on', x === b); }); paintAdm(); }; });
  So.openAdmin = function () {
    if (!So.admin) return;
    var box = $('admList'); box.textContent = 'Carregando…'; loadCodes();
    Promise.all([db.collection('users').get(), db.collection('bans').get(), db.collection('allowed').get(), db.collection('stats').get()]).then(function (r) {
      var bans = {}, ok = {}, st = {};
      r[1].forEach(function (d) { bans[d.id] = 1; }); r[2].forEach(function (d) { ok[d.id] = d.data(); }); r[3].forEach(function (d) { st[d.id] = d.data(); });
      admRows = [];
      r[0].forEach(function (d) {
        var p = Object.assign({ uid: d.id }, d.data()); p.st = st[d.id]; p.ban = !!bans[d.id]; p.ok = !!ok[d.id] || d.id === So.user.uid;
        p.state = p.ban ? 'ban' : p.ok ? 'ok' : 'wait'; admRows.push(p);
      });
      admRows.sort(function (a, b) { return (b.lastSeen || 0) - (a.lastSeen || 0); });
      var tot = admRows.reduce(function (n, p) { return n + ((p.st && p.st.games) || 0); }, 0);
      $('admCount').textContent = admRows.length + (admRows.length === 1 ? ' jogador' : ' jogadores') + ' · ' + admRows.filter(isOn).length + ' online agora · ' + admRows.filter(function (p) { return p.state === 'wait'; }).length + ' aguardando liberação · ' + tot + ' partidas no total';
      paintAdm();
    }).catch(function (e) { box.textContent = 'Erro: ' + (e.code || e.message); });
  };
  function paintAdm() {
    var box = $('admList'); box.innerHTML = '';
    var CH = { ok: ['ok', 'Liberado'], wait: ['wait', 'Aguardando'], ban: ['ban', 'Bloqueado'] };
    admRows.filter(function (p) { return admFilter === 'all' || p.state === admFilter; }).forEach(function (p) {
      var me = p.uid === So.user.uid, el = document.createElement('div'); el.className = 'fr col';
      var last = p.st && p.st.last ? ' · última: ' + ({ win: 'vitória', loss: 'derrota', left: 'saiu' }[p.st.lastRes] || '') + ' ' + new Date(p.st.last).toLocaleDateString('pt-BR') : '';
      el.innerHTML = avatar(p) + '<div class="fi"><b>' + esc(p.name) + (me ? ' (você)' : '') + ' <span class="chip2 ' + CH[p.state][0] + '">' + (me ? 'Administrador' : CH[p.state][1]) + '</span></b><small class="em">…</small><small>' + seenText(p) + '</small><small class="sum">' + esc(statLine(p.st)) + last + '</small></div>';
      var acts = document.createElement('div'); acts.className = 'acts';
      function btn(t, cls, fn) { var b = document.createElement('button'); b.className = 'fbtn' + (cls ? ' ' + cls : ''); b.textContent = t; b.onclick = fn; acts.appendChild(b); }
      btn('Partidas', '', function () { showGames(p, el); });
      if (!me && !So.friends[p.uid]) btn('Amigo +', 'go2', function () { addFriend(p.uid, p.name); this.remove(); });
      if (!me) {
        if (p.state !== 'ban') btn(p.ok ? 'Tirar acesso' : 'Liberar', p.ok ? '' : 'go2', function () {
          var ref = db.collection('allowed').doc(p.uid);
          (p.ok ? ref.delete() : ref.set({ code: 'manual', by: So.user.uid, t: now(), name: p.name })).then(So.openAdmin).catch(function (e) { toast('Erro: ' + e.code); });
        });
        btn(p.ban ? 'Desbloquear' : 'Bloquear', p.ban ? '' : 'warn', function () {
          var ref = db.collection('bans').doc(p.uid);
          (p.ban ? ref.delete() : ref.set({ t: now(), by: So.user.uid })).then(So.openAdmin).catch(function (e) { toast('Erro: ' + e.code); });
        });
      }
      el.appendChild(acts); box.appendChild(el);
      db.collection('users').doc(p.uid).collection('private').doc('info').get().then(function (i) { el.querySelector('.em').textContent = (i.exists && i.data().email) || ''; }).catch(function () { });
    });
    if (!box.children.length) box.innerHTML = '<p class="mut">Ninguém aqui.</p>';
  }
  var MODE = { camp: 'Campanha', skir: 'Contra o computador', online: 'Online' };
  function showGames(p, el) {
    var g = el.querySelector('.games'); if (g) { g.remove(); return; }
    g = document.createElement('div'); g.className = 'games'; g.textContent = 'Carregando…'; el.appendChild(g);
    db.collection('users').doc(p.uid).collection('games').orderBy('t', 'desc').limit(12).get().then(function (qs) {
      g.innerHTML = qs.empty ? 'Nenhuma partida registrada.' : '';
      qs.forEach(function (d) {
        var x = d.data(), r = document.createElement('div');
        r.textContent = ({ win: '✔ Vitória', loss: '✖ Derrota', left: '— Saiu' }[x.res] || x.res) + ' · ' + (MODE[x.mode] || x.mode) + (x.online ? ' ' + (x.teams ? '2 contra 2' : x.players + ' jogadores') : '') +
          ' · ' + (x.fac === 'nyx' ? 'Nyx' : 'Aurora') + ' · ' + x.min + ' min · ' + x.kills + ' abates' + (x.vs ? ' · com ' + x.vs : '') + ' · ' + new Date(x.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        g.appendChild(r);
      });
    }).catch(function (e) { g.textContent = 'Erro: ' + (e.code || e.message); });
  }
  document.querySelectorAll('[data-at]').forEach(function (b) { b.onclick = function () {
    document.querySelectorAll('[data-at]').forEach(function (x) { x.classList.toggle('on', x === b); });
    $('atMe').hidden = b.dataset.at !== 'me'; $('atAdm').hidden = b.dataset.at !== 'adm';
    if (b.dataset.at === 'adm') So.openAdmin();
  }; });

  // ---------------- ranking entre amigos ----------------
  var rankKind = 'on';
  document.querySelectorAll('[data-rk]').forEach(function (b) { b.onclick = function () { rankKind = b.dataset.rk; document.querySelectorAll('[data-rk]').forEach(function (x) { x.classList.toggle('on', x === b); }); openRank(); }; });
  function openRank() {
    if (!So.user) return So.login();
    panel('pRank', 1);
    var ids = [So.user.uid].concat(Object.keys(So.friends)), box = $('rankList'); box.textContent = 'Carregando…';
    Promise.all(ids.map(function (id) { return db.collection('stats').doc(id).get().then(function (d) { return { id: id, st: d.exists ? d.data() : {} }; }, function () { return { id: id, st: {} }; }); })).then(function (rows) {
      rows.forEach(function (r) {
        var p = r.id === So.user.uid ? So.prof : So.friends[r.id] || {};
        r.name = p.name || r.st.name || '?'; r.photo = p.photo || r.st.photo || '';
        r.w = rankKind === 'on' ? (r.st.onWins || 0) : (r.st.wins || 0); r.g = rankKind === 'on' ? (r.st.online || 0) : (r.st.games || 0);
        r.pct = r.g ? r.w / r.g : 0;
      });
      rows.sort(function (a, b) { return (b.w - a.w) || (b.pct - a.pct) || (b.g - a.g) || String(a.name).localeCompare(b.name); });
      box.innerHTML = '';
      rows.forEach(function (r, i) {
        var el = document.createElement('div'); el.className = 'fr' + (r.id === So.user.uid ? ' me' : '');
        el.innerHTML = '<span class="pos p' + (i + 1) + '">' + (i + 1) + '</span>' + avatar(r) + '<div class="fi"><b>' + esc(r.name) + (r.id === So.user.uid ? ' (você)' : '') + '</b><small>' + r.g + (r.g === 1 ? ' partida' : ' partidas') + ' · ' + Math.round(r.pct * 100) + '% de vitórias</small></div><div class="sc"><b>' + r.w + '</b><small>vitórias</small></div>';
        box.appendChild(el);
      });
      if (rows.length < 2) { var p = document.createElement('p'); p.className = 'mut'; p.textContent = 'Adicione amigos para comparar. Quem joga mais partidas online sobe no ranking.'; box.appendChild(p); }
    });
  }
  $('rankBtn').onclick = openRank;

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
    $('friendsBtn').hidden = !u || !So.access; $('menuFriends').hidden = !u || !So.access; $('rankBtn').hidden = !u || !So.access;
    $('acctTabs').hidden = !So.admin;
    if (!So.admin) { $('atMe').hidden = false; $('atAdm').hidden = true; document.querySelectorAll('[data-at]').forEach(function (x) { x.classList.toggle('on', x.dataset.at === 'me'); }); }
    $('acctOut').hidden = !u; $('acctIn').hidden = !!u;
    $('acctWho').innerHTML = u && So.prof ? avatar(So.prof) + '<div class="fi"><b>' + esc(So.prof.name) + '</b><small>' + esc(u.email || '') + (So.admin ? ' · administrador' : '') + '</small></div>' : '';
  }
  function paintFriends() {
    var box = $('frList'); if (!box) return;
    var list = Object.keys(So.friends).map(function (k) { return So.friends[k]; });
    list.sort(function (a, b) { return (isOn(b) - isOn(a)) || ((b.lastSeen || 0) - (a.lastSeen || 0)); });
    var n = list.filter(isOn).length;
    $('friendsBtn').querySelector('span:not(.bi)').textContent = list.length ? n + ' de ' + list.length + ' online' : 'Convide pelo link';
    var rq = Object.keys(So.reqs).map(function (k) { return So.reqs[k]; }), rbox = $('frReqs'); rbox.innerHTML = '';
    if (rq.length) {
      var h3 = document.createElement('h3'); h3.textContent = 'Pedidos de amizade (' + rq.length + ')'; rbox.appendChild(h3);
      rq.forEach(function (r) {
        var el = document.createElement('div'); el.className = 'fr';
        el.innerHTML = avatar(r) + '<div class="fi"><b>' + esc(r.name) + '</b><small>' + (r.has ? 'quer ser seu amigo' : So.admin ? 'quer ser seu amigo e entrar no jogo' : 'quer ser seu amigo (o administrador libera o acesso)') + '</small></div>';
        var y = document.createElement('button'); y.className = 'fbtn go2'; y.textContent = 'Aceitar'; y.onclick = function () { acceptReq(r); };
        var n2 = document.createElement('button'); n2.className = 'fbtn x'; n2.textContent = '✕'; n2.setAttribute('aria-label', 'Recusar'); n2.onclick = function () { declineReq(r); };
        el.appendChild(y); el.appendChild(n2); rbox.appendChild(el);
      });
    }
    $('frHead').textContent = list.length ? 'Seus amigos · ' + list.length + (n ? ' · ' + n + ' online agora' : '') : 'Seus amigos';
    // faixa de amigos no menu principal
    var mf = $('mfList'); mf.innerHTML = ''; $('mfCount').textContent = list.length ? (n ? '● ' + n + ' online' : 'ninguém online') : '';
    var old = document.querySelector('.mfh .rq'); if (old) old.remove();
    if (rq.length) { var bq = document.createElement('button'); bq.type = 'button'; bq.className = 'rq'; bq.textContent = rq.length + (rq.length === 1 ? ' pedido' : ' pedidos'); bq.onclick = openFriends; $('mfAll').before(bq); }
    if (!list.length) mf.innerHTML = '<p class="mfe">Você ainda não tem amigos. Toque em <b>Ver todos</b> para mandar seu link de convite. Quem jogar online com você também vira amigo.</p>';
    list.slice(0, 12).forEach(function (f) {
      var on = isOn(f), play = on && f.status === 'jogando', c = document.createElement('button');
      c.type = 'button'; c.className = 'mfc' + (play ? ' play' : on ? ' on' : ''); c.title = f.name;
      c.innerHTML = '<span class="avw">' + avatar(f) + '<i class="dot"></i></span><small>' + esc(String(f.name || '?').split(' ')[0]) + '</small><em>' + (play ? 'jogando' : on ? 'online' : 'offline') + '</em>';
      c.onclick = openFriends; mf.appendChild(c);
    });
    box.innerHTML = list.length ? '' : '<p class="mut">Você ainda não tem amigos aqui. Mande o seu link de convite abaixo.</p>';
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
    $('frWa').href = 'https://wa.me/?text=' + encodeURIComponent('Me adiciona no Fronteira Raso da Catarina pra gente jogar: ' + inviteLink());
    paintFriends(); panel('pFriends', 1);
  }
  var cbYes = null, cbNo = null;
  function confirmBox(html, yes, onYes, onNo) {
    $('askT').innerHTML = html; $('askYes').textContent = yes; cbYes = onYes; cbNo = onNo || null; panel('pAsk', 1);
  }
  $('askYes').onclick = function () { panel('pAsk', 0); var f = cbYes; cbYes = cbNo = null; f && f(); };
  $('askNo').onclick = function () { panel('pAsk', 0); var f = cbNo; cbYes = cbNo = null; f && f(); };

  $('acctBtn').onclick = function () { if (!So.user) So.login(); else { $('acctMsg').hidden = true; loadMyStats(); panel('pAcct', 1); } };
  $('acctIn').onclick = function () { panel('pAcct', 0); So.login(); };
  $('acctOut').onclick = function () { panel('pAcct', 0); So.logout(); };
  $('friendsBtn').onclick = openFriends;
  $('mfAll').onclick = openFriends;
  setInterval(function () { if (So.access && Object.keys(So.friends).length) paintFriends(); }, 30000); // atualiza o "visto há"
  $('frCopy').onclick = function () {
    var v = $('frLink').value;
    try { navigator.clipboard.writeText(v).then(function () { $('frCopy').textContent = 'Copiado!'; setTimeout(function () { $('frCopy').textContent = 'Copiar'; }, 1500); }, function () { $('frLink').select(); }); } catch (e) { $('frLink').select(); }
  };
  document.querySelectorAll('[data-closep]').forEach(function (b) { b.onclick = function () { panel(b.dataset.closep, 0); }; });
  paintAcct();
})();
