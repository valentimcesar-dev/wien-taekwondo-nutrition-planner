'use strict';

(function () {
  // ---- Languages: the 24 official EU languages. Texts live in i18n/<code>.json (loaded on demand) ----
  var LANGS = [
    ['bg', 'bg', 'Български'], ['cs', 'cz', 'Čeština'], ['da', 'dk', 'Dansk'], ['de', 'at', 'Deutsch'],
    ['el', 'gr', 'Ελληνικά'], ['en', 'gb', 'English'], ['es', 'es', 'Español'], ['et', 'ee', 'Eesti'],
    ['fi', 'fi', 'Suomi'], ['fr', 'fr', 'Français'], ['ga', 'ie', 'Gaeilge'], ['hr', 'hr', 'Hrvatski'],
    ['hu', 'hu', 'Magyar'], ['it', 'it', 'Italiano'], ['lt', 'lt', 'Lietuvių'], ['lv', 'lv', 'Latviešu'],
    ['mt', 'mt', 'Malti'], ['nl', 'nl', 'Nederlands'], ['pl', 'pl', 'Polski'], ['pt', 'pt', 'Português'],
    ['ro', 'ro', 'Română'], ['sk', 'sk', 'Slovenčina'], ['sl', 'si', 'Slovenščina'], ['sv', 'se', 'Svenska'],
  ];
  var LANG_CODES = LANGS.map(function (l) { return l[0]; });
  var TEXTS = {};
  var STR = {};
  var ALLERGEN_IDS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'];
  var plurals = {};
  function tpl(str, params) { return String(str).replace(/\{(\w+)\}/g, function (m, k) { return params && params[k] !== undefined ? params[k] : m; }); }
  function plural(forms, n) {
    if (!plurals[lang]) plurals[lang] = new Intl.PluralRules(lang);
    var f = forms[plurals[lang].select(n)];
    return f !== undefined ? f : forms.other;
  }
  function num(n) { return String(n).replace('.', (TEXTS[lang] && TEXTS[lang].meta.decimal) || '.'); }
  // Wraps the loaded language file with the formatting helpers the rest of the code uses
  function buildStr(t) {
    var u = t.ui;
    var s = Object.create(u);
    s.weekdays = t.weekdays;
    s.trainingTotal = function (h) { return tpl(u.trainingTotal, { h: num(h) }); };
    s.rateText = function (w, tr) {
      var extra = tr && tr.extraWeeklyPct > 0;
      return extra ? tpl(u.rateExtra, { max: num(w.maxKg), base: num(w.baseKg) }) : tpl(u.rate, { max: num(w.maxKg) });
    };
    s.weekLabel = function (k, n, from, to) { return tpl(u.weekLabel, { k: k, n: n, from: from, to: to }); };
    s.dUnitFor = function (n) { return plural(u.dUnit, n); };
    s.allergenName = function (id) { return t.food.allergens[id]; };
    return s;
  }
  function loadLang(code) {
    if (TEXTS[code]) return Promise.resolve(TEXTS[code]);
    return fetch('i18n/' + code + '.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('lang');
      return r.json();
    }).then(function (t) { TEXTS[code] = t; STR[code] = buildStr(t); return t; });
  }

  var CATS = [['taekwondo', 'high'], ['cardio', 'mid'], ['strength', 'mid'], ['other', 'low']];
  var trainingState = {};
  CATS.forEach(function (c) { trainingState[c[0]] = { hours: 0, rpe: 5 }; });
  var trainingDays = 4;

  // ---- Native app (Capacitor) ----
  var CAP = window.Capacitor;
  var NATIVE = !!(CAP && typeof CAP.isNativePlatform === 'function' && CAP.isNativePlatform());
  var API_BASE = NATIVE ? 'https://food.wientaekwondo.com' : '';
  var PLUGINS = (CAP && CAP.Plugins) || {};
  var HISTORY_KEY = 'wt-planner-history-v1';
  var MAX_SAVED = 30;

  function storeGet(key) {
    if (PLUGINS.Preferences) return PLUGINS.Preferences.get({ key: key }).then(function (r) { return r.value; });
    try { return Promise.resolve(window.localStorage.getItem(key)); } catch (e) { return Promise.resolve(null); }
  }
  function storeSet(key, value) {
    if (PLUGINS.Preferences) return PLUGINS.Preferences.set({ key: key, value: value });
    try { window.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
    return Promise.resolve();
  }
  function storeRemove(key) {
    if (PLUGINS.Preferences) return PLUGINS.Preferences.remove({ key: key });
    try { window.localStorage.removeItem(key); } catch (e) { /* storage unavailable */ }
    return Promise.resolve();
  }
  function loadHistory() {
    return storeGet(HISTORY_KEY).then(function (v) {
      try { var a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    });
  }
  function saveHistory(list) { return storeSet(HISTORY_KEY, JSON.stringify(list)); }

  function detectLang() {
    var list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    for (var i = 0; i < list.length; i++) {
      var c = String(list[i] || '').toLowerCase().slice(0, 2);
      if (LANG_CODES.indexOf(c) !== -1) return c;
    }
    return 'en';
  }
  var lang = detectLang();
  var $ = function (id) { return document.getElementById(id); };
  var lastBody = null;

  function setText(id, txt) { var el = $(id); if (el) el.textContent = txt; }

  function applyLang() {
    var s = STR[lang];
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = lang;
    document.title = 'Wien Taekwondo – ' + s.title;
    setText('t-title', s.title); setText('t-intro', s.intro); setText('t-privacy', NATIVE ? s.privacyApp : s.privacy);
    setText('t-h-history', s.hHistory); setText('t-hint-history', s.hintHistory); setText('t-history-clear', s.clearAll);
    if (NATIVE) renderHistory();
    setText('t-h-basics', s.hBasics); setText('t-l-age', s.age);
    setText('opt-age-empty', s.ageEmpty); setText('opt-teen', s.teen); setText('opt-adult', s.adult);
    setText('t-l-sex', s.sex); setText('opt-sex-none', s.sexNone); setText('opt-male', s.male); setText('opt-female', s.female);
    setText('t-h-cycle', s.hCycle); setText('t-hint-cycle', s.hintCycle); setText('t-l-lastperiod', s.lastPeriod); setText('t-l-cyclelen', s.cycleLen);
    setText('t-l-date', s.date); setText('t-l-current', s.current); setText('t-l-target', s.target);
    setText('t-h-food', s.hFood); setText('t-l-diet', s.diet); setText('t-l-allergens', s.allergens); setText('t-hint-allergens', s.hintAllergens);
    setText('t-l-lactose', s.lactose); setText('t-l-other', s.other); setText('t-l-dislikes', s.dislikes);
    setText('t-submit', s.submit); setText('t-foot', s.foot);
    setText('t-h-training', s.hTraining); setText('t-hint-training', s.hintTraining);
    buildTraining();
    setText('t-l-weighin', s.weighIn); setText('opt-wi-before', s.wiBefore); setText('opt-wi-same', s.wiSame);
    setText('t-h-progress', s.hProgress); setText('t-hint-progress', s.hintProgress);
    setText('t-l-startkg', s.startKg); setText('t-l-startdate', s.startDate); setText('t-progress-btn', s.progressBtn);
    $('progress-result').textContent = '';

    var diet = $('diet'); var keep = diet.value || 'omnivore';
    diet.textContent = '';
    Object.keys(s.diets).forEach(function (k) {
      var o = document.createElement('option'); o.value = k; o.textContent = s.diets[k]; diet.appendChild(o);
    });
    diet.value = keep;

    var box = $('allergens');
    var checked = {};
    Array.prototype.forEach.call(box.querySelectorAll('input'), function (i) { checked[i.value] = i.checked; });
    box.textContent = '';
    ALLERGEN_IDS.forEach(function (a) {
      var l = document.createElement('label');
      var i = document.createElement('input'); i.type = 'checkbox'; i.value = a; i.checked = !!checked[a];
      l.appendChild(i); l.appendChild(document.createTextNode(' ' + s.allergenName(a)));
      box.appendChild(l);
    });

    renderLangPicker();
    $('result').textContent = '';
  }

  function buildTraining() {
    var s = STR[lang]; var box = $('training'); box.textContent = '';
    CATS.forEach(function (c) {
      var key = c[0]; var st = trainingState[key];
      var row = document.createElement('div'); row.className = 'trow';
      var head = document.createElement('div'); head.className = 'trow-head';
      var nm = document.createElement('span'); nm.className = 'trow-name'; nm.textContent = s.cats[key];
      var bd = document.createElement('span'); bd.className = 'badge ' + c[1]; bd.textContent = s.classes[c[1]];
      head.appendChild(nm); head.appendChild(bd); row.appendChild(head);

      function slider(label, id, min, max, step, value, fmt) {
        var w = document.createElement('div'); w.className = 'slider';
        var l = document.createElement('span'); l.className = 'lbl'; l.textContent = label;
        var inp = document.createElement('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value; inp.id = id;
        inp.setAttribute('aria-label', s.cats[key] + ' – ' + label);
        var out = document.createElement('output'); out.textContent = fmt(value);
        w.appendChild(l); w.appendChild(inp); w.appendChild(out);
        return { wrap: w, input: inp, out: out };
      }
      var h = slider(s.hours, 'h-' + key, 0, 20, 0.5, st.hours, function (v) { return num(v) + s.hUnit; });
      var e = slider(s.effort, 'e-' + key, 1, 10, 1, st.rpe, function (v) { return v + ' – ' + s.efforts[v]; });
      function sync() { e.wrap.classList.toggle('off', Number(st.hours) === 0); updateTotal(); }
      h.input.addEventListener('input', function () { st.hours = parseFloat(h.input.value); h.out.textContent = num(st.hours) + s.hUnit; sync(); });
      e.input.addEventListener('input', function () { st.rpe = parseInt(e.input.value, 10); e.out.textContent = st.rpe + ' – ' + s.efforts[st.rpe]; });
      row.appendChild(h.wrap); row.appendChild(e.wrap); box.appendChild(row);
      e.wrap.classList.toggle('off', Number(st.hours) === 0);
    });
    var dr = document.createElement('div'); dr.className = 'trow';
    var dw = document.createElement('div'); dw.className = 'slider';
    var dl2 = document.createElement('span'); dl2.className = 'lbl'; dl2.textContent = s.trainingDays;
    var di = document.createElement('input'); di.type = 'range'; di.min = 1; di.max = 7; di.step = 1; di.value = trainingDays; di.id = 'trainingDays';
    di.setAttribute('aria-label', s.trainingDays);
    var dout = document.createElement('output'); dout.textContent = trainingDays + s.dUnitFor(trainingDays);
    di.addEventListener('input', function () { trainingDays = parseInt(di.value, 10); dout.textContent = trainingDays + s.dUnitFor(trainingDays); });
    dw.appendChild(dl2); dw.appendChild(di); dw.appendChild(dout); dr.appendChild(dw); box.appendChild(dr);
    updateTotal();
  }

  function updateTotal() {
    var t = 0; CATS.forEach(function (c) { t += Number(trainingState[c[0]].hours); });
    setText('t-training-total', STR[lang].trainingTotal(Math.round(t * 10) / 10));
  }

  function notice(cls, msg) {
    var d = document.createElement('div'); d.className = 'notice ' + cls; d.textContent = msg; return d;
  }

  function stat(label, value) {
    var d = document.createElement('div'); var b = document.createElement('b'); b.textContent = value;
    d.appendChild(b); d.appendChild(document.createTextNode(label)); return d;
  }

  function collect() {
    var allergens = Array.prototype.filter.call($('allergens').querySelectorAll('input'), function (i) { return i.checked; })
      .map(function (i) { return i.value; });
    return {
      lang: lang,
      ageGroup: $('ageGroup').value,
      date: $('date').value,
      currentKg: parseFloat($('currentKg').value.replace(',', '.')),
      targetKg: parseFloat($('targetKg').value.replace(',', '.')),
      diet: $('diet').value,
      allergens: allergens,
      lactose: $('lactose').checked,
      otherAllergy: $('otherAllergy').value,
      dislikes: $('dislikes').value,
      training: JSON.parse(JSON.stringify(trainingState)),
      trainingDays: trainingDays,
      weighIn: $('weighIn').value,
      sex: $('sex').value,
      lastPeriodStart: $('sex').value === 'female' ? $('lastPeriodStart').value : '',
      cycleLength: $('sex').value === 'female' ? parseInt($('cycleLength').value, 10) : undefined,
    };
  }

  function pat(pattern, p) { return pattern.replace('YYYY', p[0]).replace('MM', p[1]).replace('DD', p[2]); }
  function fmtShort(iso) { return pat(TEXTS[lang].meta.short, iso.split('-')); }
  function fmtFull(iso) { return pat(TEXTS[lang].meta.date, iso.split('-')); }
  function dayOfWeek(iso) { var p = iso.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); }
  function plusDays(iso, n) { var p = iso.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }

  function buildWeekMenu(plan) {
    var s = STR[lang];
    var box = document.createElement('div'); box.className = 'weekmenu';
    var h = document.createElement('h3'); h.textContent = s.weekMenuTitle; box.appendChild(h);
    var hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = s.weekMenuHint; box.appendChild(hint);
    var sel = document.createElement('select'); sel.setAttribute('aria-label', s.weekMenuTitle);
    plan.weeks.forEach(function (w, i) {
      var o = document.createElement('option'); o.value = String(i);
      o.textContent = s.weekLabel(i + 1, plan.weeks.length, fmtFull(w.start), fmtFull(w.end)); sel.appendChild(o);
    });
    var list = document.createElement('div');
    function show(i) {
      list.textContent = '';
      var w = plan.weeks[i];
      w.days.forEach(function (d, di) {
        var date = plusDays(w.start, di);
        var row = document.createElement('div'); row.className = 'wkday';
        var dh = document.createElement('div'); dh.className = 'dh';
        dh.textContent = s.weekdays[dayOfWeek(date)] + ' ' + fmtShort(date);
        if (w.trainingDays) { var sm = document.createElement('small'); sm.textContent = w.trainingDays[di] ? s.trainDay : s.restDay; dh.appendChild(sm); }
        var cd = w.cycleDays ? w.cycleDays[di] : null;
        if (cd && cd.period) { var tp = document.createElement('span'); tp.className = 'tag period'; tp.textContent = s.tagPeriod; dh.appendChild(tp); }
        if (cd && cd.water) { var tw = document.createElement('span'); tw.className = 'tag water'; tw.textContent = s.tagWater; dh.appendChild(tw); }
        row.appendChild(dh);
        var ul = document.createElement('ul');
        plan.slots.forEach(function (slot) {
          var dish = d[slot.key];
          var li = document.createElement('li');
          var lab = document.createElement('span'); lab.textContent = slot.label + ': '; li.appendChild(lab);
          li.appendChild(document.createTextNode(dish ? dish.name : (slot.key === 'training' ? s.restSnack : '–')));
          if (dish && dish.iron && cd && cd.period) { var ir = document.createElement('span'); ir.className = 'iron'; ir.textContent = s.ironTag; li.appendChild(ir); }
          ul.appendChild(li);
        });
        row.appendChild(ul); list.appendChild(row);
      });
    }
    sel.addEventListener('change', function () { show(Number(sel.value)); });
    box.appendChild(sel); box.appendChild(list); show(0);
    return box;
  }

  function renderResult(r) {
    var s = STR[lang]; var out = $('result'); out.textContent = '';
    if (!r.ok) { out.appendChild(notice(r.status === 'blocked' ? 'bad' : 'warn', r.message)); return; }

    var n = notice(r.status === 'maintain' ? 'ok' : 'ok', r.message);
    var st = document.createElement('div'); st.className = 'stats';
    st.appendChild(stat(s.daysLeft, String(r.assessment.daysLeft)));
    st.appendChild(stat(s.toGo, (r.assessment.lossKg > 0 ? r.assessment.lossKg : 0) + ' ' + s.kgUnit));
    n.appendChild(st);
    var a = r.assessment;
    if (a.lossKg > 0) {
      var rate = document.createElement('div'); rate.className = 'rate';
      var rb = document.createElement('b'); rb.textContent = s.rateLabel + ': ';
      rate.appendChild(rb); rate.appendChild(document.createTextNode(s.rateText(a.weekly, a.training)));
      n.appendChild(rate);
    }
    var tl = document.createElement('div'); tl.className = 'rate';
    var tb = document.createElement('b'); tb.textContent = s.tierLabel + ': ';
    tl.appendChild(tb); tl.appendChild(document.createTextNode(s.tiers[a.training.tier]));
    n.appendChild(tl);
    out.appendChild(n);
    (r.warnings || []).forEach(function (w) { out.appendChild(notice('warn', w.text)); });

    var pv = document.createElement('div'); pv.className = 'preview';
    var h = document.createElement('h3'); h.textContent = s.previewTitle; pv.appendChild(h);
    r.plan.slots.forEach(function (slot) {
      var dish = r.plan.days[0][slot.key];
      var m = document.createElement('div'); m.className = 'meal';
      var sl = document.createElement('div'); sl.className = 'slot'; sl.textContent = slot.label; m.appendChild(sl);
      var nm = document.createElement('div'); nm.className = 'name'; nm.textContent = dish ? dish.name : s.noOption; m.appendChild(nm);
      if (dish) {
        var ul = document.createElement('ul');
        dish.items.forEach(function (it) { var li = document.createElement('li'); li.textContent = it.amount + '  ' + it.name; ul.appendChild(li); });
        m.appendChild(ul);
        if (dish.allergens.length) { var al = document.createElement('div'); al.className = 'allergens'; al.textContent = s.contains + ' ' + dish.allergens.join(', '); m.appendChild(al); }
      }
      pv.appendChild(m);
    });
    out.appendChild(pv);

    if (r.plan.weeks && r.plan.weeks.length) out.appendChild(buildWeekMenu(r.plan));

    var dl = document.createElement('div'); dl.className = 'dl';
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'primary'; btn.textContent = s.pdf;
    btn.addEventListener('click', downloadPdf);
    dl.appendChild(btn);
    if (NATIVE) {
      var sv = document.createElement('button'); sv.type = 'button'; sv.className = 'secondary'; sv.textContent = s.save;
      sv.addEventListener('click', function () {
        saveCurrentPlan(r).then(function () { sv.disabled = true; sv.textContent = s.saved; });
      });
      dl.appendChild(sv);
    }
    out.appendChild(dl);
  }

  function post(url, body) {
    return fetch(API_BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', credentials: 'omit' });
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(',')[1]); };
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  // Native: write the PDF to the app's cache folder and open the system share sheet (save, send, print ...).
  function pdfName() { return lang === 'de' ? 'Ernaehrungsplan.pdf' : 'Nutrition-Plan.pdf'; }

  function shareNativePdf(blob) {
    var name = pdfName();
    return blobToBase64(blob).then(function (b64) {
      return PLUGINS.Filesystem.writeFile({ path: name, data: b64, directory: 'CACHE' });
    }).then(function (f) {
      return PLUGINS.Share.share({ title: name, url: f.uri, dialogTitle: name });
    }).catch(function (err) {
      // The user closing the share sheet is not an error
      if (err && /cancel/i.test(String(err.message || err))) return;
      $('result').insertBefore(notice('warn', STR[lang].errNet), $('result').firstChild);
    });
  }

  function downloadPdf() {
    var s = STR[lang];
    post('/api/pdf', lastBody).then(function (res) {
      if (!res.ok) return res.json().then(function (j) { $('result').insertBefore(notice('warn', j.message || s.errNet), $('result').firstChild); });
      return res.blob().then(function (blob) {
        if (NATIVE && PLUGINS.Filesystem && PLUGINS.Share) return shareNativePdf(blob);
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a'); a.href = url; a.download = pdfName();
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      });
    }).catch(function () { $('result').insertBefore(notice('warn', s.errNet), $('result').firstChild); });
  }

  function planTitle(b) {
    var f = num;
    return fmtFull(b.date) + ' · ' + f(b.currentKg) + ' → ' + f(b.targetKg) + ' kg';
  }

  function saveCurrentPlan(r) {
    if (!lastBody) return Promise.resolve();
    var item = { id: String(Date.now()), savedAt: new Date().toISOString().slice(0, 10), body: JSON.parse(JSON.stringify(lastBody)) };
    return loadHistory().then(function (list) {
      list.unshift(item);
      return saveHistory(list.slice(0, MAX_SAVED));
    }).then(renderHistory);
  }

  // Put a saved input back into the form (training state lives in closures, so it is restored first)
  function applyBody(b) {
    var code = LANG_CODES.indexOf(b.lang) !== -1 ? b.lang : 'de';
    return loadLang(code).then(function () { lang = code; applyBodyNow(b); });
  }
  function applyBodyNow(b) {
    CATS.forEach(function (c) {
      var t = (b.training && b.training[c[0]]) || {};
      trainingState[c[0]] = { hours: Number(t.hours) || 0, rpe: Number(t.rpe) || 5 };
    });
    trainingDays = Number(b.trainingDays) || 4;
    $('sex').value = b.sex || '';
    $('ageGroup').value = b.ageGroup || '';
    $('diet').value = b.diet || 'omnivore';
    applyLang();
    $('diet').value = b.diet || 'omnivore';
    Array.prototype.forEach.call($('allergens').querySelectorAll('input'), function (i) { i.checked = (b.allergens || []).indexOf(i.value) !== -1; });
    $('date').value = b.date || '';
    $('currentKg').value = b.currentKg || '';
    $('targetKg').value = b.targetKg || '';
    $('weighIn').value = b.weighIn || 'dayBefore';
    $('lactose').checked = !!b.lactose;
    $('otherAllergy').value = b.otherAllergy || '';
    $('dislikes').value = b.dislikes || '';
    $('lastPeriodStart').value = b.lastPeriodStart || '';
    $('cycleLength').value = b.cycleLength || 28;
    updateCycleVisibility();
  }

  function renderHistory() {
    var card = $('history-card'); var list = $('history-list'); var s = STR[lang];
    card.hidden = false;
    loadHistory().then(function (items) {
      list.textContent = '';
      $('t-history-clear').hidden = !items.length;
      if (!items.length) { var p = document.createElement('p'); p.className = 'hint'; p.textContent = s.noPlans; list.appendChild(p); return; }
      items.forEach(function (it) {
        var row = document.createElement('div'); row.className = 'hitem';
        var ti = document.createElement('div'); ti.className = 'ht'; ti.textContent = planTitle(it.body); row.appendChild(ti);
        var su = document.createElement('div'); su.className = 'hs'; su.textContent = s.savedOn + ' ' + fmtFull(it.savedAt); row.appendChild(su);
        var bar = document.createElement('div'); bar.className = 'hb';
        var ob = document.createElement('button'); ob.type = 'button'; ob.className = 'primary'; ob.textContent = s.open;
        ob.addEventListener('click', function () { applyBody(it.body).then(submitPlan); window.scrollTo({ top: 0, behavior: 'smooth' }); });
        var db = document.createElement('button'); db.type = 'button'; db.className = 'secondary'; db.textContent = s.del;
        db.addEventListener('click', function () {
          if (!window.confirm(s.confirmDel)) return;
          loadHistory().then(function (all) { return saveHistory(all.filter(function (x) { return x.id !== it.id; })); }).then(renderHistory);
        });
        bar.appendChild(ob); bar.appendChild(db); row.appendChild(bar); list.appendChild(row);
      });
    });
  }

  if (NATIVE) {
    $('t-history-clear').addEventListener('click', function () {
      if (!window.confirm(STR[lang].confirmClear)) return;
      storeRemove(HISTORY_KEY).then(renderHistory);
    });
  }

  $('form').addEventListener('submit', function (e) { e.preventDefault(); submitPlan(); });

  function submitPlan() {
    var s = STR[lang]; var out = $('result'); out.textContent = '';
    var body = collect();
    if (!body.ageGroup) { out.appendChild(notice('warn', s.errAge)); return; }
    if (!isFinite(body.currentKg) || !isFinite(body.targetKg) || body.currentKg < 30 || body.currentKg > 200 || body.targetKg < 30 || body.targetKg > 200) { out.appendChild(notice('warn', s.errNum)); return; }
    if (!body.date) { out.appendChild(notice('warn', s.errDate)); return; }
    if (body.sex === 'female' && body.lastPeriodStart) {
      var ps = Date.parse(body.lastPeriodStart + 'T00:00:00Z'); var nowD = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
      var back = Math.round((nowD - ps) / 86400000);
      if (!isFinite(back) || back < 0 || back > 120 || !(body.cycleLength >= 21 && body.cycleLength <= 40)) { out.appendChild(notice('warn', s.errCycle)); return; }
    }
    var totalH = 0; CATS.forEach(function (c) { totalH += Number(body.training[c[0]].hours); });
    if (totalH > 40) { out.appendChild(notice('warn', s.errTraining)); return; }
    var btn = $('t-submit'); btn.disabled = true; btn.textContent = s.working;
    lastBody = body;
    post('/api/plan', body).then(function (r) { return r.json(); }).then(renderResult)
      .catch(function () { out.appendChild(notice('warn', s.errNet)); })
      .then(function () { btn.disabled = false; btn.textContent = s.submit; });
  }

  $('t-progress-btn').addEventListener('click', function () {
    var s = STR[lang]; var out = $('progress-result'); out.textContent = '';
    var body = collect();
    body.startKg = parseFloat($('startKg').value.replace(',', '.'));
    body.startDate = $('startDate').value;
    if (!isFinite(body.startKg) || !body.startDate) { out.appendChild(notice('warn', s.errProgress)); return; }
    post('/api/progress', body).then(function (r) { return r.json(); }).then(function (r) {
      if (!r.ok) { out.appendChild(notice('warn', r.message)); return; }
      var cls = (r.status === 'onTrack' || r.status === 'reached') ? 'ok' : (r.status === 'notReachable' || r.status === 'tooFast') ? 'bad' : 'warn';
      var n = notice(cls, r.message);
      var st = document.createElement('div'); st.className = 'stats';
      var f = num;
      st.appendChild(stat(s.progLost, f(r.lostKg) + ' ' + s.kgUnit));
      if (r.actualKgPerWeek !== undefined) st.appendChild(stat(s.progRate, f(r.actualKgPerWeek) + ' ' + s.kgUnit));
      st.appendChild(stat(s.progMax, f(r.maxKgPerWeek) + ' ' + s.kgUnit));
      if (r.plannedLostKg !== undefined) st.appendChild(stat(s.progPlanned, f(r.plannedLostKg) + ' ' + s.kgUnit));
      n.appendChild(st); out.appendChild(n);
      if (r.cycleNote) out.appendChild(notice('warn', r.cycleNote));
    }).catch(function () { out.appendChild(notice('warn', s.errNet)); });
  });

  function updateCycleVisibility() { $('cycle-card').hidden = $('sex').value !== 'female'; }
  $('sex').addEventListener('change', updateCycleVisibility);
  updateCycleVisibility();

  // ---- Language picker: dropdown with small flags ----
  var pickerBuilt = false;
  function flagImg(flag) {
    var im = document.createElement('img'); im.src = 'flags/' + flag + '.svg'; im.alt = ''; im.className = 'flag'; im.width = 20; im.height = 15;
    im.setAttribute('aria-hidden', 'true'); return im;
  }
  function langInfo(code) { return LANGS.filter(function (l) { return l[0] === code; })[0]; }
  function closeMenu(focusBtn) {
    $('lang-menu').hidden = true; $('lang-btn').setAttribute('aria-expanded', 'false');
    if (focusBtn) $('lang-btn').focus();
  }
  function openMenu() {
    var menu = $('lang-menu'); menu.hidden = false; $('lang-btn').setAttribute('aria-expanded', 'true');
    var cur = menu.querySelector('[aria-selected="true"]'); if (cur) { cur.focus(); cur.scrollIntoView({ block: 'nearest' }); }
  }
  function renderLangPicker() {
    var info = langInfo(lang);
    var btn = $('lang-btn'); btn.textContent = '';
    btn.appendChild(flagImg(info[1]));
    var code = document.createElement('span'); code.className = 'code'; code.textContent = lang.toUpperCase(); btn.appendChild(code);
    var caret = document.createElement('span'); caret.className = 'caret'; caret.setAttribute('aria-hidden', 'true'); caret.textContent = '▾'; btn.appendChild(caret);
    btn.setAttribute('aria-label', info[2]);
    var menu = $('lang-menu');
    if (!pickerBuilt) {
      pickerBuilt = true;
      LANGS.forEach(function (l) {
        var li = document.createElement('li'); li.setAttribute('role', 'option'); li.tabIndex = -1; li.dataset.code = l[0]; li.lang = l[0];
        li.appendChild(flagImg(l[1]));
        var nm = document.createElement('span'); nm.textContent = l[2]; li.appendChild(nm);
        li.addEventListener('click', function () { closeMenu(true); setLang(l[0]); });
        menu.appendChild(li);
      });
      menu.addEventListener('keydown', function (e) {
        var items = Array.prototype.slice.call(menu.children); var idx = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(items.length - 1, idx + 1)].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(0, idx - 1)].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (idx >= 0) items[idx].click(); }
        else if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
        else if (e.key === 'Tab') closeMenu(false);
      });
      btn.addEventListener('click', function () { if (menu.hidden) openMenu(); else closeMenu(false); });
      btn.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); openMenu(); } });
      document.addEventListener('click', function (e) { if (!menu.hidden && !$('lang-picker').contains(e.target)) closeMenu(false); });
    }
    Array.prototype.forEach.call(menu.children, function (li) { li.setAttribute('aria-selected', li.dataset.code === lang ? 'true' : 'false'); });
  }

  function setLang(code) {
    if (code === lang) return;
    loadLang(code).then(function () { lang = code; applyLang(); }).catch(function () { /* keep the current language */ });
  }

  var today = new Date().toISOString().slice(0, 10);
  $('date').min = today;
  $('startDate').max = today;
  $('lastPeriodStart').max = today;
  // Start: German/English fall back so the page is never empty if a language file cannot be loaded
  loadLang(lang).catch(function () { lang = 'en'; return loadLang('en'); }).then(applyLang);
})();
