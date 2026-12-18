/*
 * Site search for drnorfaizal.com. No library, no server.
 *
 * The search page reads ?q=, loads this language's /search-index.json, expands
 * the query with the BM/EN synonym groups in data/search_synonyms.yaml, scores
 * each page and lists the best matches. A misspelt word ("migrane") is matched
 * to the closest word on the site. When nothing matches, the visitor is offered
 * a WhatsApp message that already carries their search words.
 *
 * Search terms go to the dataLayer as "site_search" (and clicks on a result as
 * "search_result_click"), only on the live domain, like the contact events in
 * main.js. GA4's own site-search measurement also reads the ?q= in the URL.
 */
(function () {
  var cfgEl = document.getElementById('search-config');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  var input = document.getElementById('search-q');
  var statusEl = document.getElementById('search-status');
  var listEl = document.getElementById('search-results');
  var emptyEl = document.getElementById('search-empty');
  var popularEl = document.getElementById('search-popular');
  var waEl = document.getElementById('search-wa');
  var live = /(^|\.)drnorfaizal\.com$/.test(location.hostname);

  var STOP = ' a an and are as at be by can do does for from how i in is it me my of on or the to what when where which who why will with you your ' +
    'ada adakah apa apakah bagaimana bila boleh dan dari dengan di ini itu ke kenapa mengapa pada saya untuk yang ';

  // Field weights: a word in the title counts most, a word deep in the body least.
  var W = { t: 10, k: 6, h: 4, d: 3, b: 1 };

  function norm(s) {
    return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Synonym phrases, normalised. Longest first so "sakit kepala" wins over "sakit".
  var phrases = [];
  (cfg.synonyms || []).forEach(function (g, gi) {
    g.forEach(function (p) { phrases.push({ p: norm(String(p)), g: gi }); });
  });
  phrases.sort(function (a, b) { return b.p.length - a.p.length; });
  var groups = (cfg.synonyms || []).map(function (g) { return g.map(function (p) { return norm(String(p)); }); });

  // Break the query into concepts: a synonym phrase, or a single word.
  function concepts(q) {
    var text = ' ' + norm(q) + ' ';
    var out = [];
    phrases.forEach(function (ph) {
      var needle = ' ' + ph.p + ' ';
      var i = text.indexOf(needle);
      if (i !== -1) {
        out.push({ label: ph.p, terms: groups[ph.g] });
        text = text.slice(0, i) + ' ' + text.slice(i + needle.length - 1);
      }
    });
    text.split(' ').forEach(function (w) {
      if (w && STOP.indexOf(' ' + w + ' ') === -1) out.push({ label: w, terms: [w] });
    });
    return out;
  }

  function prepare(pages) {
    return pages.map(function (p) {
      return { p: p, t: ' ' + norm(p.t) + ' ', k: ' ' + norm(p.k) + ' ', h: ' ' + norm(p.h) + ' ',
               d: ' ' + norm(p.d) + ' ', b: ' ' + norm(p.b) + ' ' };
    });
  }

  function count(hay, term) {
    // Whole word or word start: "tumour" finds "tumours", "migrain" finds "migraine".
    var n = 0, from = 0, needle = ' ' + term;
    while (n < 5) {
      var i = hay.indexOf(needle, from);
      if (i === -1) break;
      n++; from = i + needle.length;
    }
    return n;
  }

  function scoreConcept(doc, c) {
    var best = 0;
    c.terms.forEach(function (term) {
      if (!term) return;
      var f = term === c.label ? 1 : 0.8;
      var s = 0;
      for (var key in W) {
        var n = count(doc[key], term);
        if (n) s += W[key] * (key === 'b' ? Math.min(n, 5) : 1);
      }
      if (s * f > best) best = s * f;
    });
    return best;
  }

  function search(docs, cs) {
    var res = [];
    docs.forEach(function (doc) {
      var total = 0, hit = 0;
      cs.forEach(function (c) {
        var s = scoreConcept(doc, c);
        if (s) { total += s; hit++; }
      });
      if (hit) res.push({ doc: doc, score: total, hit: hit });
    });
    // Pages that match every word come first, then by score.
    res.sort(function (a, b) { return (b.hit - a.hit) || (b.score - a.score); });
    if (cs.length > 1 && res.length && res[0].hit === cs.length) {
      res = res.filter(function (r) { return r.hit === cs.length || r.score >= 20; });
    }
    return res.slice(0, 20);
  }

  // Spelling help: the closest word on the site within one or two letters.
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  function vocabulary(docs) {
    var v = {};
    docs.forEach(function (d) {
      (d.t + d.k + d.h).split(' ').forEach(function (w) { if (w.length >= 4) v[w] = (v[w] || 0) + 1; });
    });
    phrases.forEach(function (ph) { if (ph.p.indexOf(' ') === -1 && ph.p.length >= 4) v[ph.p] = (v[ph.p] || 0) + 1; });
    return v;
  }
  function correct(q, docs) {
    var v = vocabulary(docs), changed = false;
    var words = norm(q).split(' ').map(function (w) {
      if (w.length < 4 || v[w] || STOP.indexOf(' ' + w + ' ') !== -1) return w;
      var best = null, bd = w.length > 6 ? 3 : 2;
      for (var cand in v) {
        var d = lev(w, cand);
        if (d < bd || (d === bd && best && v[cand] > v[best])) { if (d < bd) bd = d; best = cand; }
      }
      if (best && bd <= (w.length > 6 ? 2 : 1)) { changed = true; return best; }
      return w;
    });
    return changed ? words.join(' ') : null;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fill(tpl, q, n) { return tpl.replace('%q', esc(q)).replace('%n', n); }

  function track(evt, data) {
    if (!live) return;
    window.dataLayer = window.dataLayer || [];
    data.event = evt;
    data.page_lang = cfg.lang;
    window.dataLayer.push(data);
  }

  function render(q, shownQ, results, nConcepts) {
    listEl.innerHTML = results.map(function (r, i) {
      var p = r.doc.p;
      return '<li class="search-result"><a href="' + esc(p.u) + '" data-pos="' + (i + 1) + '">' +
        (p.s ? '<span class="search-result-section">' + esc(p.s) + '</span>' : '') +
        '<span class="search-result-title">' + esc(p.t) + '</span>' +
        (p.d ? '<span class="search-result-desc">' + esc(p.d) + '</span>' : '') +
        '</a></li>';
    }).join('');
    var t = cfg.text;
    var msg = results.length === 0 ? fill(t.none, q) : results.length === 1 ? fill(t.one, shownQ) : fill(t.results, shownQ, results.length);
    if (shownQ !== q && results.length) msg = fill(t.didyoumean, shownQ) + ' · ' + msg;
    statusEl.innerHTML = msg;
    // Offer WhatsApp when nothing matches, or when no page matches every word.
    var partial = results.length > 0 && results[0].hit < nConcepts;
    emptyEl.hidden = results.length !== 0 && !partial;
    emptyEl.querySelector('p').textContent = partial ? t.partial : t.nomatch;
    if (!emptyEl.hidden) waEl.href = waEl.getAttribute('data-base') + encodeURIComponent(waEl.getAttribute('data-prefix') + q);
    popularEl.hidden = results.length > 0;
  }

  var q = (new URLSearchParams(location.search).get('q') || '').trim().slice(0, 100);
  if (!q) return;
  input.value = q;

  fetch(cfg.index).then(function (r) { return r.json(); }).then(function (pages) {
    var docs = prepare(pages);
    var cs = concepts(q);
    var results = cs.length ? search(docs, cs) : [];
    var shownQ = q, nConcepts = cs.length;
    if (!results.length || results[0].hit < cs.length) {
      var fixed = correct(q, docs);
      if (fixed) {
        var r2 = search(docs, concepts(fixed));
        var cs2 = concepts(fixed);
        if (r2.length && (!results.length || r2[0].hit > results[0].hit)) { results = r2; shownQ = fixed; nConcepts = cs2.length; }
      }
    }
    render(q, shownQ, results, nConcepts);
    track('site_search', { search_term: q.toLowerCase(), search_results: results.length,
      search_full_match: results.length > 0 && results[0].hit >= nConcepts });

    listEl.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-pos]');
      if (a) track('search_result_click', { search_term: q.toLowerCase(), result_url: a.getAttribute('href'), result_position: +a.getAttribute('data-pos') });
    });
  }).catch(function () {
    statusEl.textContent = cfg.text.error;
  });
})();
