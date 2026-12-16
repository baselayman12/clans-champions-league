(function () {
  'use strict';

  /* ------------------------------------------------------------------
     الإعدادات
  ------------------------------------------------------------------ */
  var CFG = window.CCL_CONFIG || {};
  var API_KEY = String(CFG.firebaseApiKey || '');
  var PROJECT_ID = String(CFG.firebaseProjectId || '');
  var ADMIN_EMAIL = String(CFG.adminEmail || '');
  var LIVE = !!(API_KEY && PROJECT_ID);
  var DEMO_KEY = 'ccl_demo_results_v1';
  var SESSION_KEY = 'ccl_session_v1';

  /* ------------------------------------------------------------------
     البيانات الثابتة: الكلانات وجدول المباريات
  ------------------------------------------------------------------ */
  var CLANS = ['FEY', 'PYR', 'SOW', 'TNT', 'SCR', 'JR', 'TRG', 'GOAT', 'PLP', 'PHX', 'GMS', 'TG', 'DOR', 'VIK', 'V.1', 'OBY'];

  var FIXTURES = [
    [['FEY', 'PYR'], ['SOW', 'TNT'], ['SCR', 'JR'], ['TRG', 'GOAT'], ['PLP', 'PHX'], ['GMS', 'TG'], ['DOR', 'VIK'], ['V.1', 'OBY']],
    [['FEY', 'TNT'], ['PYR', 'JR'], ['SOW', 'GOAT'], ['SCR', 'PHX'], ['TRG', 'TG'], ['PLP', 'VIK'], ['GMS', 'OBY'], ['DOR', 'V.1']],
    [['FEY', 'JR'], ['TNT', 'GOAT'], ['PYR', 'PHX'], ['SOW', 'TG'], ['SCR', 'VIK'], ['TRG', 'OBY'], ['PLP', 'V.1'], ['GMS', 'DOR']],
    [['FEY', 'GOAT'], ['JR', 'PHX'], ['TNT', 'TG'], ['PYR', 'VIK'], ['SOW', 'OBY'], ['SCR', 'V.1'], ['TRG', 'DOR'], ['PLP', 'GMS']],
    [['FEY', 'PHX'], ['GOAT', 'TG'], ['JR', 'VIK'], ['TNT', 'OBY'], ['PYR', 'V.1'], ['SOW', 'DOR'], ['SCR', 'GMS'], ['TRG', 'PLP']]
  ];

  var CLAN_ORDER = {};
  CLANS.forEach(function (t, i) { CLAN_ORDER[t] = i; });

  var MATCHES = [];
  var MATCH_BY_ID = {};
  FIXTURES.forEach(function (round, ri) {
    round.forEach(function (pair, mi) {
      var m = { id: 'R' + (ri + 1) + 'M' + (mi + 1), round: ri + 1, index: mi, home: pair[0], away: pair[1] };
      MATCHES.push(m);
      MATCH_BY_ID[m.id] = m;
    });
  });
  var TOTAL = MATCHES.length; // 40

  /* بيانات تجريبية للوضع اللي بدون قاعدة بيانات */
  var DEMO_SEED = {
    R1M1: [2, 1], R1M2: [0, 0], R1M3: [3, 1], R1M4: [1, 2], R1M5: [4, 0], R1M6: [1, 1], R1M7: [2, 3], R1M8: [0, 2],
    R2M1: [3, 2], R2M2: [1, 0], R2M3: [2, 2], R2M4: [0, 3], R2M5: [1, 4], R2M6: [2, 0], R2M7: [1, 1], R2M8: [3, 0],
    R3M1: [2, 0], R3M2: [1, 1], R3M3: [0, 2], R3M4: [3, 1], R3M5: [2, 2]
  };

  /* ------------------------------------------------------------------
     الحالة
  ------------------------------------------------------------------ */
  var state = {
    results: {},       // id -> [homeScore, awayScore]
    names: {},         // tag -> display name (فاضي = نستخدم التاج)
    session: null,     // {email, token}
    activeRound: 1,
    busy: {}
  };

  /* ------------------------------------------------------------------
     أدوات صغيرة
  ------------------------------------------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function displayName(tag) {
    var n = state.names[tag];
    return (typeof n === 'string' && n.trim()) ? n.trim() : tag;
  }
  function crestText(tag) {
    var name = displayName(tag);
    var latin = name.replace(/[^A-Za-z0-9]/g, '');
    if (latin) return latin.slice(0, 2).toUpperCase();
    return name.replace(/\s+/g, '').slice(0, 2);
  }
  function crestAlt(tag) {
    var n = 0;
    for (var i = 0; i < tag.length; i++) n += tag.charCodeAt(i);
    return n % 3 === 0;
  }
  function crestNode(tag, small) {
    var c = el('span', 'crest' + (crestAlt(tag) ? ' alt' : ''), crestText(tag));
    if (small) c.style.width = small + 'px', c.style.height = small + 'px';
    return c;
  }
  function teamNode(tag) {
    var wrap = el('span', 'team');
    wrap.appendChild(crestNode(tag));
    wrap.appendChild(el('span', 'team-name', displayName(tag)));
    return wrap;
  }
  function gdText(gd) { return gd > 0 ? '+' + gd : String(gd); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    requestAnimationFrame(function () { t.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.hidden = true; }, 260);
    }, 2600);
  }

  /* ------------------------------------------------------------------
     طبقة البيانات — Firebase (Firestore + Auth) عبر REST
  ------------------------------------------------------------------ */
  var FS = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents';
  var IDT = 'https://identitytoolkit.googleapis.com/v1/accounts:';

  function demoResults() {
    try {
      var raw = localStorage.getItem(DEMO_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) { /* التخزين مش متاح */ }
    return JSON.parse(JSON.stringify(DEMO_SEED));
  }
  function saveDemoResults() {
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(state.results)); } catch (e) { /* ignore */ }
  }

  function apiFetch(url, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    return fetch(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var raw = (data && data.error && (data.error.message || data.error.status)) || data && data.message || ('HTTP ' + res.status);
          var err = new Error(String(raw));
          err.status = res.status;
          err.code = String(raw);
          throw err;
        }
        return data;
      });
    });
  }

  function docToResult(doc) {
    var f = doc.fields || {};
    function num(field) {
      if (!field) return 0;
      if (field.integerValue !== undefined) return Number(field.integerValue);
      if (field.doubleValue !== undefined) return Number(field.doubleValue);
      return Number(field.stringValue || 0);
    }
    var parts = String(doc.name || '').split('/');
    return { id: parts[parts.length - 1], home_score: num(f.home_score), away_score: num(f.away_score) };
  }

  function loadResults() {
    if (!LIVE) {
      state.results = demoResults();
      return Promise.resolve();
    }
    return apiFetch(FS + '/results?key=' + encodeURIComponent(API_KEY) + '&pageSize=200').then(function (data) {
      var map = {};
      ((data && data.documents) || []).forEach(function (doc) {
        var r = docToResult(doc);
        if (r && r.id) map[r.id] = [r.home_score, r.away_score];
      });
      state.results = map;
    });
  }

  var NAMES_DOC = 'config/names';
  function nameKey(tag) { return tag.replace(/[^A-Za-z0-9]/g, '_'); }

  function parseNames(doc) {
    var out = {};
    try {
      var map = doc && doc.fields && doc.fields.names && doc.fields.names.mapValue && doc.fields.names.mapValue.fields;
      if (!map) return out;
      CLANS.forEach(function (t) {
        var f = map[nameKey(t)];
        if (f && typeof f.stringValue === 'string' && f.stringValue.trim()) out[t] = f.stringValue.trim();
      });
    } catch (e) { /* نرجع للتاجات */ }
    return out;
  }

  function demoNames() {
    try {
      var raw = localStorage.getItem('ccl_demo_names_v1');
      if (raw) { var p = JSON.parse(raw); if (p && typeof p === 'object') return p; }
    } catch (e) { /* ignore */ }
    return {};
  }
  function saveDemoNames() {
    try { localStorage.setItem('ccl_demo_names_v1', JSON.stringify(state.names)); } catch (e) { /* ignore */ }
  }

  function loadNames() {
    if (!LIVE) { state.names = demoNames(); return Promise.resolve(); }
    return apiFetch(FS + '/' + NAMES_DOC + '?key=' + encodeURIComponent(API_KEY)).then(function (doc) {
      state.names = parseNames(doc);
    }).catch(function () {
      // مفيش قراءة (قواعد لسه ما اتظبطتش) → نكمل بالتاجات
      state.names = {};
    });
  }

  function saveNames(map) {
    if (!LIVE) {
      state.names = map;
      saveDemoNames();
      return Promise.resolve();
    }
    var fields = {};
    CLANS.forEach(function (t) {
      var v = map[t];
      if (typeof v === 'string' && v.trim()) fields[nameKey(t)] = { stringValue: v.trim() };
    });
    return apiFetch(FS + '/' + NAMES_DOC + '?key=' + encodeURIComponent(API_KEY), {
      method: 'PATCH',
      token: state.session && state.session.token,
      body: { fields: { names: { mapValue: { fields: fields } } } }
    });
  }

  function saveResult(match, homeScore, awayScore) {
    if (!LIVE) {
      state.results[match.id] = [homeScore, awayScore];
      saveDemoResults();
      return Promise.resolve();
    }
    var body = {
      fields: {
        round: { integerValue: String(match.round) },
        home: { stringValue: match.home },
        away: { stringValue: match.away },
        home_score: { integerValue: String(homeScore) },
        away_score: { integerValue: String(awayScore) },
        updated_at: { timestampValue: new Date().toISOString() }
      }
    };
    return apiFetch(FS + '/results/' + encodeURIComponent(match.id) + '?key=' + encodeURIComponent(API_KEY), {
      method: 'PATCH',
      token: state.session && state.session.token,
      body: body
    });
  }

  function clearResult(match) {
    if (!LIVE) {
      delete state.results[match.id];
      saveDemoResults();
      return Promise.resolve();
    }
    return apiFetch(FS + '/results/' + encodeURIComponent(match.id) + '?key=' + encodeURIComponent(API_KEY), {
      method: 'DELETE',
      token: state.session && state.session.token
    });
  }

  function signIn(email, password) {
    if (!LIVE) {
      return new Promise(function (resolve) {
        setTimeout(function () { resolve({ email: email, token: 'demo' }); }, 300);
      });
    }
    return apiFetch(IDT + 'signInWithPassword?key=' + encodeURIComponent(API_KEY), {
      method: 'POST',
      body: { email: email, password: password, returnSecureToken: true }
    }).then(function (data) {
      if (!data || !data.idToken) throw new Error('تعذر تسجيل الدخول');
      return {
        email: data.email || email,
        token: data.idToken,
        expires_at: Date.now() + (Number(data.expiresIn) || 3600) * 1000
      };
    });
  }

  function requestPasswordReset(email) {
    if (!LIVE) return Promise.resolve();
    return apiFetch(IDT + 'sendOobCode?key=' + encodeURIComponent(API_KEY), {
      method: 'POST',
      body: { requestType: 'PASSWORD_RESET', email: email }
    });
  }

  function signOut() {
    state.session = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    renderAdmin();
  }

  function restoreSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (!s || !s.token) return;
      if (s.expires_at && Date.now() > s.expires_at - 60000) return;
      state.session = s;
    } catch (e) { /* ignore */ }
  }
  function persistSession() {
    try {
      if (state.session && LIVE) localStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------
     حساب الترتيب
  ------------------------------------------------------------------ */
  function computeStandings() {
    var rows = {};
    CLANS.forEach(function (t) {
      rows[t] = { team: t, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0 };
    });
    var played = [];
    MATCHES.forEach(function (m) {
      var r = state.results[m.id];
      if (!r) return;
      var hs = r[0], as = r[1];
      played.push({ m: m, hs: hs, as: as });
      var H = rows[m.home], A = rows[m.away];
      if (!H || !A) return;
      H.p++; A.p++;
      H.gf += hs; H.ga += as; A.gf += as; A.ga += hs;
      if (hs > as) { H.w++; A.l++; H.pts += 3; }
      else if (hs < as) { A.w++; H.l++; A.pts += 3; }
      else { H.d++; A.d++; H.pts += 1; A.pts += 1; }
    });
    var list = Object.keys(rows).map(function (k) { return rows[k]; });
    list.forEach(function (r) { r.gd = r.gf - r.ga; });
    list.sort(function (x, y) {
      return (y.pts - x.pts) || (y.gd - x.gd) || (y.gf - x.gf) || (CLAN_ORDER[x.team] - CLAN_ORDER[y.team]);
    });

    // المواجهة المباشرة بين الكلانات المتساوية في النقاط وفارق الأهداف والأهداف المسجلة
    var out = [], i = 0;
    while (i < list.length) {
      var j = i + 1;
      while (j < list.length && list[j].pts === list[i].pts && list[j].gd === list[i].gd && list[j].gf === list[i].gf) j++;
      var group = list.slice(i, j);
      if (group.length > 1) sortHeadToHead(group, played);
      out = out.concat(group);
      i = j;
    }
    out.forEach(function (r, idx) { r.rank = idx + 1; });
    return out;
  }

  function sortHeadToHead(group, played) {
    var tags = {};
    var mini = {};
    group.forEach(function (g) { tags[g.team] = true; mini[g.team] = { pts: 0, gd: 0, gf: 0 }; });
    played.forEach(function (p) {
      if (!tags[p.m.home] || !tags[p.m.away]) return;
      var H = mini[p.m.home], A = mini[p.m.away];
      H.gf += p.hs; H.gd += p.hs - p.as;
      A.gf += p.as; A.gd += p.as - p.hs;
      if (p.hs > p.as) H.pts += 3;
      else if (p.as > p.hs) A.pts += 3;
      else { H.pts += 1; A.pts += 1; }
    });
    group.sort(function (x, y) {
      var mx = mini[x.team], my = mini[y.team];
      return (my.pts - mx.pts) || (my.gd - mx.gd) || (my.gf - mx.gf) || (CLAN_ORDER[x.team] - CLAN_ORDER[y.team]);
    });
  }

  /* ------------------------------------------------------------------
     الرسم: الترتيب
  ------------------------------------------------------------------ */
  function renderStandings() {
    var tbody = $('#standingsTable tbody');
    tbody.innerHTML = '';
    var rows = computeStandings();
    rows.forEach(function (r) {
      var tr = el('tr', r.rank <= 8 ? 'q' : 'out');
      var tdPos = el('td', 'col-pos', String(r.rank));
      tr.appendChild(tdPos);
      var tdTeam = el('td', 'col-team');
      tdTeam.appendChild(teamNode(r.team));
      tr.appendChild(tdTeam);
      [r.p, r.w, r.d, r.l, r.gf, r.ga].forEach(function (v) { tr.appendChild(el('td', null, String(v))); });
      tr.appendChild(el('td', null, gdText(r.gd)));
      tr.appendChild(el('td', 'col-pts', String(r.pts)));
      tbody.appendChild(tr);
      if (r.rank === 8) {
        var cut = el('tr', 'cut');
        var td = el('td');
        td.colSpan = 10;
        var line = el('div', 'cut-line', 'خط التأهل');
        td.appendChild(line);
        cut.appendChild(td);
        tbody.appendChild(cut);
      }
    });
    var playedCount = Object.keys(state.results).length;
    $('#standingsMeta').textContent = playedCount + ' من ' + TOTAL + ' مباراة مسجّلة';
    return rows;
  }

  /* ------------------------------------------------------------------
     الرسم: المباريات
  ------------------------------------------------------------------ */
  function scoreNode(match) {
    var r = state.results[match.id];
    if (!r) return el('div', 'score pending', 'لم تُلعب');
    return el('div', 'score played', r[0] + ' - ' + r[1]);
  }

  function renderFixtures() {
    var host = $('#rounds');
    host.innerHTML = '';
    FIXTURES.forEach(function (round, ri) {
      var card = el('div', 'round-card');
      var head = el('div', 'round-head');
      head.appendChild(el('h3', null, roundName(ri + 1)));
      var done = round.filter(function (p, mi) { return state.results['R' + (ri + 1) + 'M' + (mi + 1)]; }).length;
      head.appendChild(el('span', null, done + ' من ' + round.length + ' نتائج'));
      card.appendChild(head);
      round.forEach(function (pair, mi) {
        var m = MATCH_BY_ID['R' + (ri + 1) + 'M' + (mi + 1)];
        var row = el('div', 'match');
        var home = el('div', 'side home');
        home.appendChild(teamNode(m.home));
        var score = scoreNode(m);
        var away = el('div', 'side away');
        away.appendChild(teamNode(m.away));
        row.appendChild(home);
        row.appendChild(score);
        row.appendChild(away);
        card.appendChild(row);
      });
      host.appendChild(card);
    });
    $('#fixturesMeta').textContent = '16 كلان · 8 مباريات كل جولة';
  }

  function roundName(n) {
    return ['الجولة الأولى', 'الجولة التانية', 'الجولة التالتة', 'الجولة الرابعة', 'الجولة الخامسة'][n - 1] || ('الجولة ' + n);
  }

  /* ------------------------------------------------------------------
     الرسم: النتائج
  ------------------------------------------------------------------ */
  function renderResults() {
    var host = $('#resultsList');
    host.innerHTML = '';
    var played = MATCHES.filter(function (m) { return state.results[m.id]; });
    if (!played.length) {
      var empty = el('div', 'card');
      empty.appendChild(el('div', 'empty', 'لسه مفيش نتائج مسجّلة. أول ما النتائج تتدخل هتظهر هنا.'));
      host.appendChild(empty);
    } else {
      for (var ri = 1; ri <= 5; ri++) {
        var inRound = played.filter(function (m) { return m.round === ri; });
        if (!inRound.length) continue;
        var card = el('div', 'round-card');
        var head = el('div', 'round-head');
        head.appendChild(el('h3', null, roundName(ri)));
        head.appendChild(el('span', null, inRound.length + ' مباراة'));
        card.appendChild(head);
        inRound.forEach(function (m) {
          var r = state.results[m.id];
          var row = el('div', 'match');
          var home = el('div', 'side home' + (r[0] > r[1] ? ' winner' : r[0] < r[1] ? ' loser' : ''));
          home.appendChild(teamNode(m.home));
          var score = el('div', 'score played', r[0] + ' - ' + r[1]);
          var away = el('div', 'side away' + (r[1] > r[0] ? ' winner' : r[1] < r[0] ? ' loser' : ''));
          away.appendChild(teamNode(m.away));
          row.appendChild(home);
          row.appendChild(score);
          row.appendChild(away);
          card.appendChild(row);
        });
        host.appendChild(card);
      }
    }
    $('#resultsMeta').textContent = played.length + ' من ' + TOTAL + ' مباراة';
  }

  /* ------------------------------------------------------------------
     الرسم: الأدوار الإقصائية
  ------------------------------------------------------------------ */
  function renderBracket() {
    var host = $('#bracketSlots');
    host.innerHTML = '';
    var rows = computeStandings();
    for (var i = 0; i < 8; i++) {
      var r = rows[i];
      var slot = el('div', 'slot');
      slot.appendChild(el('small', null, 'مركز ' + (i + 1)));
      var t = el('span', 'team');
      if (r && r.p > 0) {
        t.appendChild(crestNode(r.team));
        t.appendChild(el('span', 'team-name', r.team));
      } else {
        t.appendChild(el('span', 'team-name', 'لسه بيتحدد'));
        slot.className = 'slot empty-slot';
      }
      slot.appendChild(t);
      host.appendChild(slot);
    }
  }

  /* ------------------------------------------------------------------
     الرسم: لوحة المسؤول
  ------------------------------------------------------------------ */
  function namesCard() {
    var box = el('div', 'names-card');
    var head = el('div', 'names-head');
    head.appendChild(el('h3', null, 'أسماء الكلانات'));
    head.appendChild(el('p', null, 'لو كلان انسحب وجا واحد مكانه، غيّر اسمه من هنا. كل مبارياته ونتايجه بتمشى مع الاسم الجديد لوحده. سيب الخانة فاضية عشان ترجع للتاج الأصلى.'));
    box.appendChild(head);

    var grid = el('div', 'names-grid');
    var inputs = {};
    CLANS.forEach(function (tag) {
      var row = el('div', 'name-row');
      row.appendChild(crestNode(tag));
      row.appendChild(el('span', 'name-tag', tag));
      var inp = el('input');
      inp.type = 'text';
      inp.value = state.names[tag] || '';
      inp.placeholder = 'الاسم المعروض';
      inp.maxLength = 28;
      inp.setAttribute('aria-label', 'اسم كلان ' + tag);
      inputs[tag] = inp;
      row.appendChild(inp);
      grid.appendChild(row);
    });
    box.appendChild(grid);

    var foot = el('div', 'names-foot');
    var status = el('span', 'saved-flag', '');
    var reset = el('button', 'icon-btn', 'رجوع للتاجات');
    reset.type = 'button';
    reset.addEventListener('click', function () {
      CLANS.forEach(function (tag) { inputs[tag].value = ''; });
      status.textContent = '';
    });
    var save = el('button', 'icon-btn primary', 'حفظ الأسماء');
    save.type = 'button';
    save.addEventListener('click', function () {
      var map = {};
      CLANS.forEach(function (tag) {
        var v = inputs[tag].value.trim();
        if (v && v !== tag) map[tag] = v;
      });
      save.disabled = true;
      status.textContent = 'بيتحفظ...';
      saveNames(map).then(function () {
        state.names = map;
        save.disabled = false;
        toast('أسماء الكلانات اتحدثت');
        renderAll();
        renderAdmin();
      }).catch(function (err) {
        save.disabled = false;
        status.textContent = '';
        toast(/PERMISSION_DENIED|Missing or insufficient|403/i.test(err.message)
          ? 'مش مسموح بالحفظ لسه — محتاج قواعد فايربيز تتحدث مرة واحدة'
          : ('مشكلة في الحفظ: ' + err.message));
      });
    });
    foot.appendChild(status);
    foot.appendChild(reset);
    foot.appendChild(save);
    box.appendChild(foot);
    return box;
  }

  function renderAdmin() {
    var root = $('#adminRoot');
    root.innerHTML = '';
    if (!state.session) return renderLogin(root);

    var card = el('div', 'admin-card');

    var top = el('div', 'admin-top');
    var who = el('div', 'who');
    who.innerHTML = '';
    who.appendChild(document.createTextNode('مسجّل الدخول: '));
    var b = el('b', null, state.session.email || '');
    who.appendChild(b);
    top.appendChild(who);
    var out = el('button', 'icon-btn', 'تسجيل الخروج');
    out.type = 'button';
    out.addEventListener('click', signOut);
    top.appendChild(out);
    card.appendChild(top);

    var played = Object.keys(state.results).length;
    var prog = el('div', 'progress');
    var bar = el('div', 'progress-bar');
    var fill = el('i');
    fill.style.width = Math.round((played / TOTAL) * 100) + '%';
    bar.appendChild(fill);
    prog.appendChild(bar);
    prog.appendChild(el('span', null, played + ' من ' + TOTAL + ' مباراة'));
    card.appendChild(prog);
    card.appendChild(namesCard());

    var tabs = el('div', 'round-tabs');
    for (var ri = 1; ri <= 5; ri++) {
      (function (n) {
        var btn = el('button', 'round-tab' + (state.activeRound === n ? ' active' : ''), roundName(n));
        btn.type = 'button';
        btn.addEventListener('click', function () {
          state.activeRound = n;
          renderAdmin();
        });
        tabs.appendChild(btn);
      })(ri);
    }
    card.appendChild(tabs);

    var list = el('div', 'admin-list');
    FIXTURES[state.activeRound - 1].forEach(function (pair, mi) {
      var m = MATCH_BY_ID['R' + state.activeRound + 'M' + (mi + 1)];
      list.appendChild(adminMatchRow(m));
    });
    card.appendChild(list);
    root.appendChild(card);
  }

  function adminMatchRow(m) {
    var existing = state.results[m.id];
    var row = el('div', 'admin-match' + (existing ? ' saved' : ''));

    var home = el('div', 'side home');
    home.appendChild(teamNode(m.home));
    var away = el('div', 'side away');
    away.appendChild(teamNode(m.away));

    var hIn = el('input');
    hIn.type = 'number'; hIn.min = '0'; hIn.max = '99'; hIn.inputMode = 'numeric';
    hIn.setAttribute('aria-label', 'أهداف ' + m.home);
    hIn.value = existing ? existing[0] : '';

    var aIn = el('input');
    aIn.type = 'number'; aIn.min = '0'; aIn.max = '99'; aIn.inputMode = 'numeric';
    aIn.setAttribute('aria-label', 'أهداف ' + m.away);
    aIn.value = existing ? existing[1] : '';

    var actions = el('div', 'match-actions');
    var save = el('button', 'icon-btn primary', existing ? 'تعديل' : 'حفظ');
    save.type = 'button';
    var flag = el('span', 'saved-flag', existing ? '✓ محفوظة' : '');

    function commit() {
      var hv = hIn.value.trim(), av = aIn.value.trim();
      if (hv === '' || av === '') { toast('اكتب نتيجتين صحيحتين الأول'); return; }
      var h = Number(hv), a = Number(av);
      if (!isFinite(h) || !isFinite(a) || h < 0 || a < 0 || h > 99 || a > 99 || Math.floor(h) !== h || Math.floor(a) !== a) {
        toast('النتيجة لازم تكون رقم صحيح من 0 لـ 99');
        return;
      }
      save.disabled = true;
      save.textContent = 'بيتحفظ...';
      saveResult(m, h, a).then(function () {
        state.results[m.id] = [h, a];
        flag.textContent = '✓ محفوظة';
        row.classList.add('saved');
        save.disabled = false;
        save.textContent = 'تعديل';
        toast('تم حفظ نتيجة ' + m.home + ' × ' + m.away);
        renderStandings();
        renderFixtures();
        renderResults();
        renderBracket();
        renderAdmin();
      }).catch(function (err) {
        save.disabled = false;
        save.textContent = existing ? 'تعديل' : 'حفظ';
        toast('مشكلة في الحفظ: ' + err.message);
      });
    }
    save.addEventListener('click', commit);
    [hIn, aIn].forEach(function (inp) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
    });

    actions.appendChild(flag);
    actions.appendChild(save);

    if (existing) {
      var clr = el('button', 'icon-btn ghost-danger', 'مسح');
      clr.type = 'button';
      clr.addEventListener('click', function () {
        clr.disabled = true;
        clearResult(m).then(function () {
          delete state.results[m.id];
          toast('تم مسح نتيجة ' + m.home + ' × ' + m.away);
          renderStandings(); renderFixtures(); renderResults(); renderBracket(); renderAdmin();
        }).catch(function (err) {
          clr.disabled = false;
          toast('مشكلة في المسح: ' + err.message);
        });
      });
      actions.appendChild(clr);
    }

    var scorePair = el('div', 'am-score');
    scorePair.appendChild(hIn);
    scorePair.appendChild(aIn);

    row.appendChild(home);
    row.appendChild(scorePair);
    row.appendChild(away);
    row.appendChild(actions);
    return row;
  }

  function renderAdminProgress() {
    var played = Object.keys(state.results).length;
    var bar = $('.progress .progress-bar i');
    var label = $('.progress span');
    if (bar) bar.style.width = Math.round((played / TOTAL) * 100) + '%';
    if (label) label.textContent = played + ' من ' + TOTAL + ' مباراة';
    var activeTab = $('.round-tab.active');
    if (activeTab) { /* keep */ }
    // تحديث أزرار الحفظ من غير ما نعيد رسم كل حاجة
    var rows = document.querySelectorAll('.admin-match');
    rows.forEach(function (row, i) {
      var m = MATCH_BY_ID['R' + state.activeRound + 'M' + (i + 1)];
      if (!m) return;
      var flag = row.querySelector('.saved-flag');
      if (state.results[m.id] && flag) { flag.textContent = '✓ محفوظة'; row.classList.add('saved'); }
      if (!state.results[m.id] && flag) { flag.textContent = ''; row.classList.remove('saved'); }
    });
  }

  function renderLogin(root) {
    var card = el('div', 'admin-card login-card');
    card.appendChild(el('h3', null, 'دخول المنظّم'));
    card.appendChild(el('p', null, 'بريدك وكلمة المرور بس. مفيش أكواد ولا إعدادات.'));

    var form = el('form');
    form.noValidate = true;

    var f1 = el('div', 'field');
    var l1 = el('label', null, 'البريد الإلكتروني');
    l1.setAttribute('for', 'adminEmail');
    var email = el('input');
    email.id = 'adminEmail'; email.type = 'email'; email.autocomplete = 'username';
    email.placeholder = 'name@example.com';
    email.dir = 'ltr';
    if (ADMIN_EMAIL) email.value = ADMIN_EMAIL;
    f1.appendChild(l1); f1.appendChild(email);

    var f2 = el('div', 'field');
    var l2 = el('label', null, 'كلمة المرور');
    l2.setAttribute('for', 'adminPass');
    var pass = el('input');
    pass.id = 'adminPass'; pass.type = 'password'; pass.autocomplete = 'current-password';
    pass.placeholder = '••••••••';
    pass.dir = 'ltr';
    f2.appendChild(l2); f2.appendChild(pass);

    var btn = el('button', 'btn btn-gold', 'دخول');
    btn.type = 'submit';

    var err = el('div', 'form-error');
    err.hidden = true;

    var ok = el('div', 'form-error form-ok');
    ok.hidden = true;

    var forgot = el('button', 'link-btn', 'نسيت كلمة المرور؟');
    forgot.type = 'button';
    forgot.addEventListener('click', function () {
      var target = (email.value || ADMIN_EMAIL || '').trim();
      if (!target) { err.textContent = 'اكتب بريدك الأول'; err.hidden = false; return; }
      forgot.disabled = true;
      ok.hidden = true;
      requestPasswordReset(target).then(function () {
        ok.textContent = 'بعتنالك لينك تغيير كلمة المرور على بريدك. افتحه واختار كلمة مرور جديدة.';
        ok.hidden = false;
        forgot.disabled = false;
      }).catch(function (e2) {
        err.textContent = /EMAIL_NOT_FOUND/.test(e2.code)
          ? 'البريد ده مش مسجّل عندنا. كلّم باسل يتأكد من الإيميل.'
          : ('مشكلة في الإرسال: ' + e2.message);
        err.hidden = false;
        forgot.disabled = false;
      });
    });

    form.appendChild(f1);
    form.appendChild(f2);
    form.appendChild(btn);
    form.appendChild(forgot);
    form.appendChild(err);
    form.appendChild(ok);

    if (!LIVE) {
      var hint = el('p', null, 'وضع المعاينة: أي بريد وكلمة مرور (4 حروف على الأقل) هتشتغل.');
      hint.style.marginTop = '14px';
      hint.style.color = '#7d8db3';
      form.appendChild(hint);
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      err.hidden = true; ok.hidden = true;
      var em = email.value.trim(), pw = pass.value;
      if (!em || em.indexOf('@') < 1) { err.textContent = 'اكتب بريد إلكتروني صحيح'; err.hidden = false; return; }
      if (!pw || pw.length < 4) { err.textContent = 'كلمة المرور قصيرة'; err.hidden = false; return; }
      btn.disabled = true; btn.textContent = 'بيدخل...';
      signIn(em, pw).then(function (s) {
        state.session = s;
        persistSession();
        renderAdmin();
        toast('أهلاً بيك');
        if (LIVE) loadResults().then(renderAll).catch(function () {});
      }).catch(function (e2) {
        btn.disabled = false; btn.textContent = 'دخول';
        var c = e2.code || '';
        err.textContent = /INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_EMAIL/.test(c)
          ? 'البريد أو كلمة المرور غلط'
          : /TOO_MANY_ATTEMPTS/.test(c)
            ? 'محاولات دخول كتير. استنى دقيقة وجرب تاني.'
            : /USER_DISABLED/.test(c)
              ? 'الحساب ده متوقف.'
              : ('تعذر الدخول: ' + e2.message);
        err.hidden = false;
      });
    });

    card.appendChild(form);
    root.appendChild(card);
  }

  /* ------------------------------------------------------------------
     الرسم العام
  ------------------------------------------------------------------ */
  function renderAll() {
    renderStandings();
    renderFixtures();
    renderResults();
    renderBracket();
  }

  function applyRoute() {
    var isAdmin = location.hash.indexOf('admin') !== -1;
    document.body.classList.toggle('admin-mode', isAdmin);
    $('#admin').hidden = !isAdmin;
    if (isAdmin) {
      renderAdmin();
      window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    }
  }

  function showModeNotice() {
    var n = $('#modeNotice');
    if (LIVE) { n.hidden = true; return; }
    n.hidden = false;
    n.innerHTML = '';
    n.appendChild(el('b', null, 'وضع المعاينة: '));
    n.appendChild(document.createTextNode('النتائج هنا تجريبية ومحفوظة على الجهاز ده بس. أول ما تربط قاعدة البيانات (خطوات في ملف README) النتائج بتظهر لكل الناس على طول.'));
  }

  /* ------------------------------------------------------------------
     التشغيل
  ------------------------------------------------------------------ */
  function boot() {
    showModeNotice();
    restoreSession();
    Promise.all([loadResults().catch(function (e) { throw e; }), loadNames()]).then(function () {
      renderAll();
      applyRoute();
      if (!LIVE && location.search.indexOf('demo=admin') !== -1 && !state.session) {
        state.session = { email: 'preview@clansleague.app', token: 'demo' };
        renderAdmin();
      }
    }).catch(function (err) {
      renderAll();
      applyRoute();
      toast('مشكلة في تحميل النتائج: ' + err.message);
    });
    window.addEventListener('hashchange', applyRoute);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
