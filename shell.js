/* Halib Compta — coque commune des 3 applications (Distribution, Usine, Bureau).
   Chaque onglet affiche une page de l'application (les mêmes écrans que les liens Apps Script).
   Les lectures sont gardées sur le téléphone ; les saisies sont mises en file d'attente
   et envoyées au Google Sheet dès qu'internet est là. */
(function () {
  var API = 'https://script.google.com/macros/s/AKfycbxvNyFAt-V9lImP3qAyIxPH-OBnoNr-AsniGS6N33ZDqCbfX4o7O3NFWm70kCCdovepFA/exec';
  var LS = window.localStorage, CFG = window.HG_CONFIG, KIND = CFG.bureau ? 'b' : 'n';
  var KEYNAME = CFG.bureau ? 'hb_key' : 'hc_key', QK = 'hg_q_' + KIND, EK = 'hg_err_' + KIND;
  function jget(k, d) { try { var v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function jset(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) { pruneCache(); try { LS.setItem(k, JSON.stringify(v)); } catch (e2) {} } }
  function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2); }
  function $(id) { return document.getElementById(id); }

  var mk = location.hash.match(/k=([^&]+)/);
  if (mk) { LS.setItem(KEYNAME, decodeURIComponent(mk[1])); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  function key() { return LS.getItem(KEYNAME) || ''; }

  var ONLINE = navigator.onLine !== false;
  function call(a, x, ms) {
    return new Promise(function (res, rej) {
      if (navigator.onLine === false) { ONLINE = false; return rej(new Error('Pas de connexion · لا يوجد اتصال')); }
      var ctl = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); ONLINE = false; rej(new Error('Pas de connexion · لا يوجد اتصال')); }, ms || 20000);
      fetch(API, { method: 'POST', body: JSON.stringify({ key: key(), a: a, x: x }), signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r.json(); })
        .then(function (j) { clearTimeout(t); ONLINE = true; if (j.ok) res(j.r); else { var e = new Error(j.error || 'Erreur'); e.server = true; rej(e); } })
        .catch(function () { clearTimeout(t); ONLINE = false; rej(new Error('Pas de connexion · لا يوجد اتصال')); });
    });
  }
  function badKey(e) { return e && e.server && /accès|رمز|Réservé/i.test(e.message); }

  // ---------- mémoire des lectures ----------
  function ck(fn, args) { return 'hg_c_' + fn + '|' + JSON.stringify(args || []); }
  function cget(fn, args) { return jget(ck(fn, args), undefined); }
  function cset(fn, args, v) { if (v !== undefined) jset(ck(fn, args), v); }
  function pruneCache() {
    var ks = []; for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k && k.indexOf('hg_c_') === 0 && /\d{4}-\d{2}-\d{2}/.test(k)) ks.push(k); }
    var lim = new Date(); lim.setDate(lim.getDate() - 10); var ls = lim.toISOString().slice(0, 10);
    ks.forEach(function (k) { var d = k.match(/\d{4}-\d{2}-\d{2}/)[0]; if (d < ls) LS.removeItem(k); });
  }
  // Ce que renvoie chaque saisie (la liste du jour) quand le téléphone est hors ligne
  var WRITES = {
    saveEntry: function (a) { return ['listEntries', [a[0].date]]; }, deleteEntry: function (a) { return ['listEntries', [a[1]]]; },
    saveSortie: function (a) { return ['listSorties', [a[0].date]]; }, deleteSortie: function (a) { return ['listSorties', [a[1]]]; },
    saveSecteurJour: function (a) { return ['listSecteurJour', [a[0].date]]; }, deleteSecteurJour: function (a) { return ['listSecteurJour', [a[0]]]; },
    saveProduction: function (a) { return ['listProductions', [a[0].date]]; }, deleteProduction: function (a) { return ['listProductions', [a[1]]]; },
    saveAlbane: function (a) { return ['listAlbane', [a[0].date]]; }, deleteAlbane: function (a) { return ['listAlbane', [a[1]]]; },
    saveFacture: function () { return ['listFactures', []]; }, deleteFacture: function () { return ['listFactures', []]; },
    saveCharge: function () { return ['listCharges', []]; }, deleteCharge: function () { return ['listCharges', []]; },
    saveInventaire: function () { return null; }
  };
  var READS = { getInit: 1, listEntries: 1, getArticles: 1, listSorties: 1, getSecteurJourInit: 1, listSecteurJour: 1, getProductionInit: 1,
    listProductions: 1, getAlbaneInit: 1, listAlbane: 1, getAchatInit: 1, getChargeInit: 1, getInventaire: 1 };
  var LABEL = { saveEntry: '🥛 Réception lait', deleteEntry: '🥛 Suppression réception', saveSortie: '📦 Sortie magasin', deleteSortie: '📦 Suppression sortie',
    saveSecteurJour: '💰 Secteur', deleteSecteurJour: '💰 Suppression secteur', saveProduction: '🏭 Production', deleteProduction: '🏭 Suppression production',
    saveAlbane: '🚚 Livraison Albane', deleteAlbane: '🚚 Suppression Albane', saveFacture: '🧾 Facture', deleteFacture: '🧾 Suppression facture',
    saveCharge: '💸 Charge', deleteCharge: '💸 Suppression charge', saveInventaire: '📋 Inventaire' };
  function alias(fn, args, r) {
    if (!r) return;
    if (fn === 'getSecteurJourInit') cset('listSecteurJour', [args[0]], r.jour);
    if (fn === 'getAlbaneInit') cset('listAlbane', [args[0]], r.liste);
    if (fn === 'getAchatInit') { cset('listFactures', [], r.factures); cset('getArticles', [], r.articles); }
    if (fn === 'getChargeInit') cset('listCharges', [], r.liste);
  }
  function anyCached(fn) {
    var best = null;
    for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k && k.indexOf('hg_c_' + fn + '|') === 0) best = k; }
    return best ? jget(best, undefined) : undefined;
  }
  function offlineRead(fn, args) {
    var c = cget(fn, args); if (c !== undefined) return c;
    if (fn === 'getSecteurJourInit' || fn === 'getAlbaneInit') {
      var o = anyCached(fn); if (o === undefined) return undefined;
      o = JSON.parse(JSON.stringify(o));
      if (fn === 'getSecteurJourInit') o.jour = cget('listSecteurJour', [args[0]]) || [];
      else o.liste = cget('listAlbane', [args[0]]) || [];
      return o;
    }
    if (/^list/.test(fn)) return [];
    if (fn === 'getInventaire') return {};
    return undefined;
  }
  function read(fn, args) {
    return call('run', { fn: fn, args: args }, 12000).then(function (r) { cset(fn, args, r); alias(fn, args, r); status(); return r; }, function (e) {
      status();
      if (e.server) { if (badKey(e)) askKey(e.message); throw e; }
      var c = offlineRead(fn, args);
      if (c === undefined) throw new Error('Il faut internet la première fois · يلزم الإنترنت أول مرة');
      return c;
    });
  }

  // ---------- saisies en attente ----------
  function queue() { return jget(QK, []); }
  var RESULTS = {}, WAIT = {}, syncing = null;
  function write(fn, args) {
    var op = { op: uid(), fn: fn, args: args, t: Date.now() };
    var q = queue(); q.push(op); jset(QK, q); WAIT[op.op] = 1; status();
    return trySync(8000).then(function () {
      delete WAIT[op.op];
      var d = RESULTS[op.op];
      if (d) { delete RESULTS[op.op]; if (!d.ok) throw new Error(d.error); if (d.r !== undefined && d.r !== null) { var m = WRITES[fn](args); if (m) cset(m[0], m[1], d.r); return d.r; } }
      else toast('📱 Enregistré sur le téléphone · محفوظ في الهاتف — envoi dès que internet revient');
      var m2 = WRITES[fn](args);
      if (!m2) return (args[0] && args[0].lignes) ? args[0].lignes.length : 0;
      var c = cget(m2[0], m2[1]); return c === undefined ? [] : c;
    });
  }
  function sync() {
    if (syncing) return syncing;
    var q = queue(); if (!q.length || !key()) { status(); return Promise.resolve(); }
    var batch = q.slice(0, 15);
    syncing = call('sync', { ops: batch, dates: [] }, 90000).then(function (r) {
      var done = {}, errs = jget(EK, []);
      (r.done || []).forEach(function (d) {
        done[d.op] = 1;
        if (WAIT[d.op]) RESULTS[d.op] = d;
        else if (!d.ok) { var o = batch.filter(function (b) { return b.op === d.op; })[0] || {}; errs.push({ fn: o.fn, error: d.error, t: o.t }); }
      });
      jset(EK, errs.slice(-10));
      jset(QK, queue().filter(function (o) { return !done[o.op]; }));
      syncing = null; status();
      if (queue().length) return sync();
    }, function (e) { syncing = null; status(); if (badKey(e)) askKey(e.message); throw e; });
    return syncing;
  }
  function trySync(ms) {
    return new Promise(function (res) {
      var t = setTimeout(res, ms);
      sync().then(function () { clearTimeout(t); res(); }, function () { clearTimeout(t); res(); });
    });
  }

  // ---------- google.script.run pour chaque page ----------
  function runner(win) {
    function R(s, f) {
      return new Proxy({}, { get: function (_, name) {
        if (name === 'withSuccessHandler') return function (fn) { return R(fn, f); };
        if (name === 'withFailureHandler') return function (fn) { return R(s, fn); };
        if (name === 'withUserObject') return function () { return R(s, f); };
        return function () {
          var args = JSON.parse(JSON.stringify([].slice.call(arguments)));
          var p = READS[name] ? read(name, args) : WRITES[name] ? write(name, args) : Promise.reject(new Error('Action inconnue : ' + String(name)));
          p.then(function (r) { if (s) s(r === undefined ? r : win.JSON.parse(JSON.stringify(r))); },
            function (e) { if (f) f(new win.Error(e && e.message || String(e))); else console.error(e); });
        };
      } });
    }
    return R(null, null);
  }

  // ---------- pages ----------
  function inject(h) {
    h = String(h).replace(/<base[^>]*>/i, '');
    var inj = '<meta name="viewport" content="width=device-width,initial-scale=1"><script>window.google={script:{run:parent.HG.runner(window)},host:{close:function(){}}};<\/script>';
    return /<head[^>]*>/i.test(h) ? h.replace(/<head[^>]*>/i, function (m) { return m + inj; }) : inj + h;
  }
  function pageKey(t) { return 'hg_page_' + t.page + '_' + (t.mode || ''); }
  function loadPage(t, fr) {
    var cached = LS.getItem(pageKey(t));
    var net = call('page', { name: t.page, mode: t.mode || '' }, 45000).then(function (h) { try { LS.setItem(pageKey(t), h); } catch (e) {} return h; });
    if (cached) { fr.srcdoc = inject(cached); net.catch(function (e) { if (badKey(e)) askKey(e.message); }); }
    else net.then(function (h) { fr._retry = null; fr.srcdoc = inject(h); }, function (e) {
      if (badKey(e)) return askKey(e.message);
      fr._retry = function () { fr._retry = null; loadPage(t, fr); };
      fr.srcdoc = '<body style="font:18px system-ui;padding:24px;color:#0f172a">📴 Il faut internet la première fois pour ouvrir cette page.<br><br>يلزم الإنترنت أول مرة.<br><br>La page s\'ouvrira toute seule dès que la connexion revient.<br><br><button onclick="parent.HG.retry()" style="font-size:18px;padding:12px 18px">Réessayer</button></body>';
    });
  }

  // ---------- coque ----------
  var FR = {}, CUR = null;
  function show(id) {
    var t = CFG.tabs.filter(function (x) { return x.id === id; })[0] || CFG.tabs[0];
    if (t.href) { window.open(t.href, '_blank'); return; }
    CUR = t.id; LS.setItem('hg_tab_' + CFG.app, t.id);
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button[data-t]'), function (b) { b.classList.toggle('on', b.getAttribute('data-t') === t.id); });
    Object.keys(FR).forEach(function (k) { FR[k].style.display = k === t.id ? 'block' : 'none'; });
    if (!FR[t.id]) make(t, true);
  }
  function make(t, visible) {
    var fr = document.createElement('iframe'); fr.className = 'pg'; fr.style.display = visible ? 'block' : 'none';
    FR[t.id] = fr; $('frames').appendChild(fr);
    if (t.src) fr.src = t.src; else loadPage(t, fr);
  }
  // Ouvre aussi les autres onglets en arrière-plan : chaque page et ses données sont gardées sur le téléphone dès la première ouverture
  function preload() {
    var rest = CFG.tabs.filter(function (t) { return !t.href && !FR[t.id]; });
    (function next(i) { if (i >= rest.length) return; if (!FR[rest[i].id]) make(rest[i], false); setTimeout(function () { next(i + 1); }, 2500); })(0);
  }
  function retryAll() { Object.keys(FR).forEach(function (k) { if (FR[k]._retry) FR[k]._retry(); }); }
  function status() {
    var el = $('pill'); if (!el) return;
    var n = queue().length + (CFG.app === 'distribution' ? jget('hc_q', []).length : 0);
    el.className = 'pill ' + (syncing ? 'busy' : !ONLINE ? 'off' : n ? 'wait' : 'ok');
    el.innerHTML = '<b>' + (syncing ? '⏳' : !ONLINE ? '📴' : n ? '⏳' : '✓') + '</b><span>' + (n ? n + ' à envoyer' : (!ONLINE ? 'Hors ligne' : 'Envoyé')) + '</span>';
    var errs = jget(EK, []), box = $('errs');
    box.style.display = errs.length ? 'block' : 'none'; box.innerHTML = '';
    if (errs.length) {
      var h = document.createElement('b'); h.textContent = '⚠ Refusé par le serveur · لم يُقبل'; box.appendChild(h);
      errs.forEach(function (x) { var d = document.createElement('div'); d.textContent = (LABEL[x.fn] || x.fn) + ' : ' + x.error; box.appendChild(d); });
      var b = document.createElement('button'); b.textContent = 'OK'; b.onclick = function () { jset(EK, []); status(); }; box.appendChild(b);
    }
  }
  function summary(o) {
    var a = o.args && o.args[0], s = [];
    if (a && typeof a === 'object') { if (a.date) s.push(a.date.split('-').reverse().join('/')); ['fournisseur', 'article', 'secteur', 'produit', 'categorie', 'libelle'].forEach(function (k) { if (a[k]) s.push(a[k]); }); if (a.qte) s.push(a.qte); if (a.montant) s.push(a.montant + ' DH'); }
    return s.join(' · ');
  }
  function panel() {
    var q = queue(), p = $('panel');
    if (p.style.display === 'block') { p.style.display = 'none'; return; }
    p.innerHTML = '<div class="ph"><b>En attente d\'envoi · في انتظار الإرسال</b><button id="pcl">✕</button></div>';
    if (!q.length) { var e = document.createElement('div'); e.className = 'pe'; e.textContent = 'Rien en attente · لا شيء'; p.appendChild(e); }
    q.forEach(function (o) {
      var d = document.createElement('div'); d.className = 'pe';
      var l = document.createElement('div'); l.innerHTML = '<b></b><small></small>'; l.querySelector('b').textContent = LABEL[o.fn] || o.fn; l.querySelector('small').textContent = summary(o);
      var x = document.createElement('button'); x.textContent = 'Annuler'; x.onclick = function () {
        if (syncing) return toast('Envoi en cours, réessayez · جار الإرسال');
        if (!confirm('Annuler cette saisie ? Elle ne sera pas envoyée.')) return;
        jset(QK, queue().filter(function (z) { return z.op !== o.op; })); status(); p.style.display = 'none'; panel();
      };
      d.appendChild(l); d.appendChild(x); p.appendChild(d);
    });
    var s = document.createElement('button'); s.className = 'send'; s.textContent = '⤴ Envoyer maintenant · أرسل الآن';
    s.onclick = function () { sync().then(function () { toast(queue().length ? 'Pas encore envoyé' : '✓ Envoyé · تم الإرسال'); }, function () { toast('📴 Pas de connexion · لا يوجد اتصال'); }); if (window.frames) Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (f) { try { f.contentWindow.HC && f.contentWindow.HC.sync(); } catch (e) {} }); p.style.display = 'none'; };
    p.appendChild(s); p.style.display = 'block';
    $('pcl').onclick = function () { p.style.display = 'none'; };
  }
  var TT = null;
  function toast(t) { var e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(TT); TT = setTimeout(function () { e.style.display = 'none'; }, 3500); }
  function askKey(msg) {
    LS.removeItem(KEYNAME);
    var k = $('key'); k.style.display = 'flex';
    $('kerr').textContent = msg || '';
    $('ksv').onclick = function () { var v = $('kk').value.trim(); if (!v) return; LS.setItem(KEYNAME, v); location.reload(); };
  }

  window.HG = { runner: runner, sync: sync, status: status, reload: function () { location.reload(); }, retry: function () { retryAll(); } };
  document.addEventListener('DOMContentLoaded', function () {
    var tabs = $('tabs');
    CFG.tabs.forEach(function (t) {
      var b = document.createElement('button'); b.setAttribute('data-t', t.id);
      b.innerHTML = '<span class="i"></span><span class="l"></span>'; b.querySelector('.i').textContent = t.icon; b.querySelector('.l').textContent = t.label;
      b.onclick = function () { show(t.id); }; tabs.appendChild(b);
    });
    var pill = document.createElement('button'); pill.id = 'pill'; pill.className = 'pill'; pill.onclick = panel; tabs.appendChild(pill);
    if (!key()) askKey(); else { show(LS.getItem('hg_tab_' + CFG.app) || CFG.tabs[0].id); setTimeout(preload, 1500); }
    status();
  });
  window.addEventListener('online', function () { ONLINE = true; sync().catch(function () {}); retryAll(); status(); });
  window.addEventListener('offline', function () { ONLINE = false; status(); });
  setInterval(function () { if (queue().length && !syncing) sync().catch(function () {}); else status(); retryAll(); }, 20000);
  setTimeout(function () { sync().catch(function () {}); }, 3000);
  if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register(CFG.sw || 'sw.js', { scope: CFG.swScope || './' }).catch(function () {}); });
})();
