/* GrindPash i18n: язык интерфейса. Русский — исходный текст; украинский и английский переводятся по словарю i18n/<lang>.js.
   Ключ словаря — русская строка без крайних пробелов, где все числа заменены на {#}. */
(function () {
  'use strict';
  var LANGS = ['ru', 'uk', 'en'];
  var RU_LIKE = ['ru', 'be', 'kk', 'uz', 'ky', 'tg', 'az', 'hy', 'ka', 'tk'];
  var L = '';
  try { L = localStorage.getItem('gp-lang') || ''; } catch (e) {}
  if (LANGS.indexOf(L) < 0) {
    var tg = window.Telegram && window.Telegram.WebApp, u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    var lc = String((u && u.language_code) || navigator.language || 'ru').toLowerCase().slice(0, 2);
    L = lc === 'uk' ? 'uk' : RU_LIKE.indexOf(lc) >= 0 ? 'ru' : 'en';
  }
  document.documentElement.lang = L;
  var D = null, MISS = {}, CYR = /[А-Яа-яЁёІіЇїЄєҐґ]/, NUM = /\d+(?:[  ]\d{3})*(?:[.,]\d+)?/g, SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1 };

  function look(k) {
    if (Object.prototype.hasOwnProperty.call(D, k)) return D[k];
    var nums = [], kk = k.replace(NUM, function (m) { nums.push(m); return '{#}'; });
    if (nums.length && Object.prototype.hasOwnProperty.call(D, kk)) {
      var i = 0;
      return D[kk].replace(/\{#\}/g, function () { var n = nums[i++] || ''; return L === 'en' ? n.replace(/[  ]/g, ',').replace(/(\d),(\d{1,2})$/, '$1.$2') : n; });
    }
    return null;
  }
  /* перевод одной строки; если целиком нет — пробуем по частям через « · » и « — » */
  function tr(s) {
    if (L === 'ru' || !D || s == null) return s;
    s = String(s);
    var t = s.trim();
    if (!t || !CYR.test(t)) return s;
    var r = look(t);
    if (r == null) {
      /* крайние разделители (« · », «—», «:») не мешают поиску */
      var m = t.match(/^([·—:•\s]*)([\s\S]*?)([·—:•\s]*)$/);
      if (m && (m[1] || m[3]) && m[2]) { var x0 = look(m[2]); if (x0 != null) r = m[1] + x0 + m[3]; }
    }
    if (r == null) {
      var seps = [' · ', ' — ', ' / ', ': ', ', '];
      for (var j = 0; j < seps.length && r == null; j++) {
        if (t.indexOf(seps[j]) < 0) continue;
        var parts = t.split(seps[j]), hit = false, out = [], i = 0;
        /* сначала самые длинные куски: «Пн · Всё тело · А» → «Пн» + «Всё тело · А» */
        while (i < parts.length) {
          var got = false;
          for (var k = parts.length; k > i + 1 && !got; k--) { var jn = parts.slice(i, k).join(seps[j]); if (!CYR.test(jn)) continue; var xj = look(jn.trim()); if (xj != null) { out.push(xj); hit = true; i = k; got = true; } }
          if (got) continue;
          var p = parts[i]; if (!CYR.test(p)) out.push(p); else { var x = look(p.trim()); if (x == null) x = tr(p); if (x !== p) hit = true; out.push(x); }
          i++;
        }
        if (hit) r = out.join(seps[j]);
      }
    }
    if (r == null) { MISS[t] = 1; return s; }
    return s.match(/^\s*/)[0] + r + s.match(/\s*$/)[0];
  }
  /* шаблон с подстановкой: T('Привет, %s', name) — %s подставляется после перевода */
  function T(s) { var a = arguments, i = 1, r = tr(s); return String(r).replace(/%s/g, function () { return i < a.length ? a[i++] : ''; }); }

  var done = typeof WeakMap === 'function' ? new WeakMap() : null;
  function walk(n) {
    if (!n) return;
    if (n.nodeType === 3) {
      if (done && done.get(n) === n.nodeValue) return;
      var p = n.parentNode; if (p && (SKIP[p.nodeName] || (p.closest && p.closest('[translate="no"]')))) return;
      var v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; if (done) done.set(n, n.nodeValue);
      return;
    }
    if (n.nodeType !== 1 || n.nodeName === 'SCRIPT' || n.nodeName === 'STYLE' || n.getAttribute('translate') === 'no') return;
    ['placeholder', 'aria-label', 'title', 'alt'].forEach(function (a) { var v = n.getAttribute(a); if (v && CYR.test(v)) { var x = tr(v); if (x !== v) n.setAttribute(a, x); } });
    if (SKIP[n.nodeName]) return;
    for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
  }
  function start() {
    if (L === 'ru' || !D) return;
    walk(document.body); document.title = tr(document.title);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === 'characterData') walk(m.target);
        else if (m.type === 'attributes') walk(m.target);
        else for (var i = 0; i < m.addedNodes.length; i++) walk(m.addedNodes[i]);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title', 'alt'] });
  }
  window.I18N = {
    lang: L, langs: LANGS, t: tr, T: T, miss: MISS,
    locale: L === 'en' ? 'en-US' : L === 'uk' ? 'uk-UA' : 'ru-RU',
    set: function (l) { if (LANGS.indexOf(l) < 0) return; try { localStorage.setItem('gp-lang', l); } catch (e) {} location.reload(); },
    load: function (dict) { D = dict || {}; },
    start: start
  };
  if (L !== 'ru') document.write('<script src="i18n/' + L + '.js?v=' + (document.currentScript && document.currentScript.dataset.v || '1') + '"><\/script>');
})();
