/* Halib Compta — couche hors ligne.
   Remplace google.script.run : tout est enregistré d'abord sur le téléphone,
   puis envoyé au Google Sheet dès qu'internet est là. */
(function () {
  var API = 'https://script.google.com/macros/s/AKfycbxvNyFAt-V9lImP3qAyIxPH-OBnoNr-AsniGS6N33ZDqCbfX4o7O3NFWm70kCCdovepFA/exec';
  var LS = window.localStorage;
  function jget(k, d) { try { var v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function jset(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2); }

  // Code d'accès : lien d'installation …#k=CODE
  var mk = location.hash.match(/k=([^&]+)/);
  if (mk) { LS.setItem('hc_key', decodeURIComponent(mk[1])); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  function key() { return LS.getItem('hc_key') || ''; }

  var ONLINE = navigator.onLine !== false;

  function call(a, x, ms) {
    return new Promise(function (res, rej) {
      var ctl = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); rej(new Error('Pas de connexion · لا يوجد اتصال')); }, ms || 25000);
      fetch(API, { method: 'POST', body: JSON.stringify({ key: key(), a: a, x: x }), signal: ctl ? ctl.signal : undefined, redirect: 'follow' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          clearTimeout(t);
          if (j.ok) { ONLINE = true; res(j.r); }
          else { var e = new Error(j.error || 'Erreur'); e.server = true; ONLINE = true; rej(e); }
        })
        .catch(function (e) { clearTimeout(t); ONLINE = false; rej(new Error('Pas de connexion · لا يوجد اتصال')); });
    });
  }
  function badKey(e) { return e && e.server && /accès|رمز/i.test(e.message); }

  // ---------- file d'attente ----------
  function queue() { return jget('hc_q', []); }
  function push(op) { var q = queue(); q.push(op); jset('hc_q', q); status(); }
  function idmap() { return jget('hc_map', {}); }
  function real(id) { var m = idmap(); return m[id] || id; }

  // ---------- reproduction locale des calculs du serveur ----------
  function catalog() { var c = {}; ((jget('hc_init', {}) || {}).produits || []).forEach(function (p) { c[p.nom] = p; }); return c; }
  function big(n) { return /beurre|زبدة/i.test(String(n)); }
  function tot(b) {
    var p = 0, g = 0; b.t = 0; b.rt = 0; b.pt = 0;
    b.lignes.forEach(function (l) {
      b.t += l.t; b.rt += l.rt; b.pt += l.pt;
      var n = l.upc > 0 ? Math.ceil(l.t / l.upc) : Math.ceil(l.c || 0);
      if (big(l.produit)) g += n; else p += n;
    });
    b.psOut = p; b.gsOut = g;
  }
  function findB(L, id) { id = real(id); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function lignesDe(b) {
    var cat = catalog();
    return (b.lignes || []).filter(function (x) { return cat[x.produit] && (Number(x.caisses) || 0) + (Number(x.unites) || 0) > 0; })
      .map(function (x) {
        var p = cat[x.produit], c = Number(x.caisses) || 0, u = Number(x.unites) || 0, t = c * p.upc + u;
        return { produit: p.nom, origine: p.origine, upc: p.upc, c: c, u: u, t: t, rc: '', ru: '', rt: 0, pc: '', pu: '', pt: 0, vendu: t };
      });
  }
  var SANS_COM = ['Mostafa', 'Rachid', 'Laayoune', 'Jawad-Oujda', 'Mohamadin'];
  function commission(v, s) { if (SANS_COM.indexOf(String(s)) >= 0) return 0; return v > 4000 ? Math.round(v * 1.5) / 100 : 0; }
  var APPLY = {
    saveChargement: function (L, b, o) {
      var arg = null; L.forEach(function (x) { if (x.secteur === b.secteur && x.argent) arg = x.argent; });
      var nb = { id: real(o.tmp), secteur: b.secteur, vendeur: String(b.vendeur || '').trim(), chauffeur: '', camion: '', par: b.par || '',
        retour: false, retourPar: '', lignes: lignesDe(b), argent: arg, psIn: '', gsIn: '', pending: true };
      tot(nb); L.push(nb);
    },
    modifierChargement: function (L, b) {
      var o = findB(L, b.id); if (!o) return;
      var old = {}; o.lignes.forEach(function (l) { old[l.produit] = l; });
      var extra = o.lignes.filter(function (l) { return !(l.t > 0); });
      o.lignes = lignesDe(b).map(function (l) {
        var a = old[l.produit];
        if (o.retour && a && (a.rc !== '' || a.ru !== '' || a.rt || a.pt)) {
          ['rc', 'ru', 'rt', 'pc', 'pu', 'pt'].forEach(function (k) { l[k] = a[k]; });
          l.vendu = l.t - (a.rt || 0) - (a.pt || 0);
        }
        return l;
      });
      extra.forEach(function (l) { if (!o.lignes.some(function (z) { return z.produit === l.produit; })) o.lignes.push(l); });
      o.secteur = b.secteur; o.vendeur = String(b.vendeur || '').trim(); o.pending = true; tot(o);
    },
    saveRetour: function (L, r) {
      var o = findB(L, r.id); if (!o) return;
      var m = {}, cat = catalog(); (r.lignes || []).forEach(function (x) { m[x.produit] = x; });
      // produits pas chargés le matin mais périmés échangés : lignes à 0 chargé
      o.lignes = o.lignes.filter(function (l) { return l.t > 0; });
      o.lignes.forEach(function (l) {
        var e = m[l.produit] || {}, rc = Number(e.rc) || 0, ru = Number(e.ru) || 0, pc = Number(e.pc) || 0, pu = Number(e.pu) || 0;
        l.rc = rc; l.ru = ru; l.rt = rc * l.upc + ru; l.pc = pc; l.pu = pu; l.pt = pc * l.upc + pu; l.vendu = l.t - l.rt - l.pt;
      });
      (r.extra || []).forEach(function (x) { var p = cat[x.produit], pu = Number(x.pu) || 0; if (!p || pu <= 0) return;
        o.lignes.push({ produit: p.nom, origine: p.origine, upc: p.upc, c: 0, u: 0, t: 0, rc: 0, ru: 0, rt: 0, pc: 0, pu: pu, pt: pu, vendu: 0 }); });
      o.retour = true; o.retourPar = r.par || ''; o.pending = true;
      if (r.petites !== '' && r.petites != null) o.psIn = Number(r.petites) || 0;
      if (r.grandes !== '' && r.grandes != null) o.gsIn = Number(r.grandes) || 0;
      tot(o);
    },
    saveArgentChargement: function (L, f) {
      var e = Number(f.especes) || 0, b = Number(f.banque) || 0, dep = {}, dt = 0;
      Object.keys(f.dep || {}).forEach(function (k) { var v = Number(f.dep[k]) || 0; if (v > 0) { dep[k] = v; dt += v; } });
      var a = { secteur: f.secteur, vendeur: e + b > 0 ? String(f.vendeur || '').trim() : '', especes: e, banque: b, ventes: e + b,
        dep: dep, depTot: dt, note: f.note || '', par: f.par || '', commission: commission(e + b, f.secteur) };
      L.forEach(function (x) { if (x.secteur === f.secteur) { x.argent = a; x.pending = true; } });
    },
    deleteChargement: function (L, d) {
      var id = real(d.id); for (var i = L.length - 1; i >= 0; i--) if (L[i].id === id) L.splice(i, 1);
    },
    // Madariss : commande d'une école (produits Raouaa)
    saveEcole: function (L, a) {
      var cat = catalog(), o = { type: 'ecole', id: a.id, ecole: String(a.ecole || '').trim(), note: a.note || '', par: a.par || '', lignes: [], t: 0, pending: true };
      (a.lignes || []).forEach(function (x) { var p = cat[x.produit]; if (!p || p.origine !== 'Raouaa') return;
        var c = Number(x.caisses) || 0, u = Number(x.unites) || 0, t = c * p.upc + u; if (t > 0) { o.lignes.push({ produit: p.nom, upc: p.upc, c: c, u: u, t: t }); o.t += t; } });
      for (var i = L.length - 1; i >= 0; i--) if (L[i].id === a.id) { L.splice(i, 1, o); return; }
      L.push(o);
    },
    deleteEcole: function (L, d) { for (var i = L.length - 1; i >= 0; i--) if (L[i].id === d.id) L.splice(i, 1); }
  };
  function view(date) {
    var L = clone(jget('hc_srv_' + date, []));
    queue().forEach(function (o) { if (o.date === date && APPLY[o.fn]) { try { APPLY[o.fn](L, o.arg, o); } catch (e) {} } });
    return L;
  }

  // ---------- envoi au Google Sheet ----------
  var syncing = null;
  function sync() {
    if (syncing) return syncing;
    var q = queue(); if (!q.length || !key()) { status(); return Promise.resolve(); }
    var batch = q.slice(0, 20), dates = {};
    batch.forEach(function (o) { dates[o.date] = 1; });
    var cur = window.DATE; if (cur) dates[cur] = 1;
    status('⏳');
    syncing = call('sync', { ops: batch, dates: Object.keys(dates) }, 60000).then(function (r) {
      var map = idmap(); Object.keys(r.map || {}).forEach(function (k) { map[k] = r.map[k]; });
      var ks = Object.keys(map); if (ks.length > 300) ks.slice(0, ks.length - 300).forEach(function (k) { delete map[k]; });
      jset('hc_map', map);
      var done = {}, errs = jget('hc_err', []);
      (r.done || []).forEach(function (d) {
        done[d.op] = 1;
        if (!d.ok) { var o = batch.filter(function (b) { return b.op === d.op; })[0] || {}; errs.push({ fn: o.fn, sec: (o.arg || {}).secteur || '', date: o.date, error: d.error }); }
      });
      jset('hc_err', errs.slice(-10));
      var nq = queue().filter(function (o) { return !done[o.op]; });
      nq.forEach(function (o) { if (o.arg && o.arg.id && map[o.arg.id]) o.arg.id = map[o.arg.id]; });
      jset('hc_q', nq);
      Object.keys(r.lists || {}).forEach(function (d) { jset('hc_srv_' + d, r.lists[d]); });
      syncing = null; status();
      Object.keys(r.lists || {}).forEach(notify);
      if (nq.length) return sync();
    }, function (e) {
      syncing = null; status();
      if (badKey(e)) askKey(e.message);
      throw e;
    });
    return syncing;
  }
  function trySync(ms) {
    return new Promise(function (res) {
      var t = setTimeout(res, ms || 8000);
      sync().then(function () { clearTimeout(t); res(); }, function () { clearTimeout(t); res(); });
    });
  }
  function bg() { setTimeout(function () { sync().catch(function () {}); }, 0); }
  function notify(date) { if (typeof window.onBonsUpdate === 'function') { try { window.onBonsUpdate(date, view(date)); } catch (e) {} } }
  function refreshList(date) {
    if (queue().length) return sync().catch(function () {});
    return call('list', { date: date }, 20000).then(function (r) { jset('hc_srv_' + date, r); status(); notify(date); }, function (e) { status(); if (badKey(e)) askKey(e.message); });
  }
  function prune() {
    var lim = new Date(); lim.setDate(lim.getDate() - 14);
    var ls = lim.toISOString().slice(0, 10);
    for (var i = LS.length - 1; i >= 0; i--) { var k = LS.key(i); if (k && k.indexOf('hc_srv_') === 0 && k.slice(7) < ls) LS.removeItem(k); }
  }

  // ---------- état affiché dans l'en-tête ----------
  function status(force) {
    var el = document.getElementById('sync'); if (!el) return;
    var n = queue().length;
    if (force === '⏳' || syncing) { el.className = 'sync busy'; el.textContent = '⏳ Envoi…' + (n ? ' ' + n : ''); }
    else if (!ONLINE) { el.className = 'sync off'; el.textContent = '📴 Hors ligne' + (n ? ' · ' + n + ' à envoyer' : ''); }
    else if (n) { el.className = 'sync wait'; el.textContent = '⏳ ' + n + ' à envoyer'; }
    else { el.className = 'sync ok'; el.textContent = '✓ Envoyé'; }
    var errs = jget('hc_err', []), box = document.getElementById('syncerr');
    if (box) {
      if (!errs.length) { box.style.display = 'none'; box.innerHTML = ''; }
      else {
        box.style.display = 'block';
        box.innerHTML = '';
        var h = document.createElement('div'); h.style.fontWeight = '800'; h.textContent = '⚠ Refusé par le serveur · لم يُقبل'; box.appendChild(h);
        errs.forEach(function (x) { var d = document.createElement('div'); d.textContent = (x.date || '') + ' · ' + (x.sec || '') + ' · ' + x.error; box.appendChild(d); });
        var b = document.createElement('button'); b.textContent = 'OK'; b.onclick = function () { jset('hc_err', []); status(); }; box.appendChild(b);
      }
    }
  }

  // ---------- premier réglage : code d'accès ----------
  function askKey(msg) {
    LS.removeItem('hc_key');
    var app = document.getElementById('app'); if (!app) return;
    app.innerHTML = '<div class="card"><label>Code d\'accès · رمز الدخول</label><input class="f" id="kk" autocomplete="off" autocapitalize="off">' +
      '<div class="muted" id="kerr" style="color:#dc2626;margin-top:6px"></div>' +
      '<button class="big" id="ksv" style="margin-top:12px">OK</button></div>';
    if (msg) document.getElementById('kerr').textContent = msg;
    document.getElementById('ksv').onclick = function () {
      var v = document.getElementById('kk').value.trim(); if (!v) return;
      LS.setItem('hc_key', v); location.reload();
    };
    var bar = document.getElementById('bar'); if (bar) bar.style.display = 'none';
  }

  // ---------- remplaçant de google.script.run ----------
  function check(cond, msg) { if (!cond) throw new Error(msg); }
  var H = {
    getChargementInit: function (date) {
      if (!key()) { askKey(); return new Promise(function () {}); }
      prune();
      var cached = jget('hc_init', null);
      var net = call('init', { date: date }, cached ? 20000 : 40000).then(function (r) {
        jset('hc_init', { produits: r.produits, secteurs: r.secteurs, secteursAr: r.secteursAr, vendeurs: r.vendeurs, types: r.types, ecoles: r.ecoles || [] });
        jset('hc_srv_' + date, r.bons);
        status(); sync().catch(function () {});
        var o = clone(r); o.bons = view(date); return o;
      });
      if (cached) {
        net.then(function () { notify(date); }, function (e) { status(); if (badKey(e)) askKey(e.message); });
        var o = clone(cached); o.bons = view(date); setTimeout(status, 0); return o;
      }
      return net.catch(function (e) {
        if (badKey(e)) { askKey(e.message); return new Promise(function () {}); }
        throw new Error('Première ouverture : il faut internet une seule fois · يلزم الإنترنت أول مرة');
      });
    },
    listChargements: function (date) { refreshList(date); return view(date); },
    saveChargement: function (b) {
      check(b.secteur, 'Secteur manquant'); check(lignesDe(b).length, 'Aucune quantité');
      var tmp = 'TMP-' + Date.now().toString(36).toUpperCase().slice(-5);
      push({ op: uid(), fn: 'saveChargement', arg: clone(b), date: b.date, tmp: tmp });
      bg(); return { id: real(tmp), bons: view(b.date) };
    },
    modifierChargement: function (b) {
      check(b.id, 'Bon manquant'); check(b.secteur, 'Secteur manquant'); check(lignesDe(b).length, 'Aucune quantité');
      var o = findB(view(b.date), b.id);
      if (o && o.retour) {
        var old = {}; o.lignes.forEach(function (l) { old[l.produit] = l; });
        lignesDe(b).forEach(function (l) { var a = old[l.produit]; if (a && (a.rt || 0) + (a.pt || 0) > l.t) throw new Error('Le retour déjà saisi est plus grand que le nouveau chargement : ' + l.produit); });
      }
      push({ op: uid(), fn: 'modifierChargement', arg: clone(b), date: b.date });
      bg(); return { id: real(b.id), bons: view(b.date) };
    },
    saveRetour: function (r) {
      push({ op: uid(), fn: 'saveRetour', arg: clone(r), date: r.date });
      bg(); return view(r.date);
    },
    saveArgentChargement: function (f) {
      var e = Number(f.especes) || 0, b = Number(f.banque) || 0;
      check(f.secteur, 'Secteur manquant');
      if (e + b > 0) check(String(f.vendeur || '').trim(), 'Vendeur manquant');
      push({ op: uid(), fn: 'saveArgentChargement', arg: clone(f), date: f.date });
      bg(); return view(f.date);
    },
    deleteChargement: function (id, date) {
      push({ op: uid(), fn: 'deleteChargement', arg: { id: id, date: date }, date: date });
      bg(); return view(date);
    },
    saveEcole: function (a) {
      check(String(a.ecole || '').trim(), 'École manquante · اسم المدرسة');
      var cat = catalog(), n = 0;
      (a.lignes || []).forEach(function (x) { var p = cat[x.produit]; if (p && (Number(x.caisses) || 0) * p.upc + (Number(x.unites) || 0) > 0) n++; });
      check(n, 'Aucune quantité · اكتب الكمية');
      a = clone(a); if (!/^EC-[0-9a-f]{8}$/.test(String(a.id || ''))) a.id = 'EC-' + uid().replace(/[^0-9a-f]/g, '').slice(0, 8);
      var ini = jget('hc_init', {}); if (ini && ini.ecoles && ini.ecoles.indexOf(a.ecole.trim()) < 0) { ini.ecoles.push(a.ecole.trim()); ini.ecoles.sort(); jset('hc_init', ini); }
      push({ op: uid(), fn: 'saveEcole', arg: a, date: a.date });
      bg(); return view(a.date);
    },
    deleteEcole: function (id, date) {
      push({ op: uid(), fn: 'deleteEcole', arg: { id: id, date: date }, date: date });
      bg(); return view(date);
    }
  };
  function Runner(s, f) { this._s = s; this._f = f; }
  Runner.prototype.withSuccessHandler = function (fn) { return new Runner(fn, this._f); };
  Runner.prototype.withFailureHandler = function (fn) { return new Runner(this._s, fn); };
  Object.keys(H).forEach(function (n) {
    Runner.prototype[n] = function () {
      var s = this._s || function () {}, f = this._f || function (e) { console.error(e); }, args = arguments;
      Promise.resolve().then(function () { return H[n].apply(null, args); }).then(function (r) { s(r); status(); }, function (e) { f(e); status(); });
    };
  });
  window.google = { script: { run: new Runner() } };

  // ---------- envoi automatique ----------
  window.HC = { sync: sync, status: status, real: real, wait: trySync, online: function () { return ONLINE && navigator.onLine !== false; }, isTmp: function (id) { return String(id).indexOf('TMP-') === 0; } };
  window.addEventListener('online', function () { ONLINE = true; sync().catch(function () {}); status(); });
  window.addEventListener('offline', function () { ONLINE = false; status(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && window.DATE) refreshList(window.DATE); });
  setInterval(function () { if (queue().length && !syncing) sync().catch(function () {}); }, 20000);
  if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
})();
