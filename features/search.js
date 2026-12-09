// 통합 검색 — 모든 달의 기록에서 찾기
(function () {
  'use strict';
  var L = window.Ledger;
  var card = document.getElementById('searchCard');
  if (!L || !card) return;

  var PAGE = 100;
  var shown = PAGE;
  var built = false;
  var lastMatches = [];
  var els = {};

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function allRows() { return (L.state && L.state.rows) || []; }

  // ---- 순수 필터 함수 (from > to 이면 결과 없음, min > max 이면 결과 없음) ----
  function filterRows(rows, c) {
    var q = (c.q || '').trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (c.from && r.date < c.from) return false;
      if (c.to && r.date > c.to) return false;
      if (c.kind && r.kind !== c.kind) return false;
      if (c.category && (r.category || '') !== c.category) return false;
      if (c.payment && (r.payment || '') !== (c.payment === '__none__' ? '' : c.payment)) return false;
      if (c.min != null && Number(r.amount) < c.min) return false;
      if (c.max != null && Number(r.amount) > c.max) return false;
      if (q) {
        var hay = [r.item, r.category, r.payment].join('\n').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var sort = c.sort || 'dateDesc';
    out.sort(function (a, b) {
      if (sort === 'dateAsc') return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      if (sort === 'amtDesc') return b.amount - a.amount;
      if (sort === 'amtAsc') return a.amount - b.amount;
      return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
    });
    return out;
  }

  function parseAmt(s) {
    var d = String(s || '').replace(/[^0-9]/g, '');
    return d === '' ? null : Number(d);
  }

  function criteria() {
    return {
      q: els.q.value,
      from: els.from.value,
      to: els.to.value,
      kind: els.kind.value,
      category: els.cat.value,
      payment: els.pay.value,
      min: parseAmt(els.min.value),
      max: parseAmt(els.max.value),
      sort: els.sort.value,
    };
  }

  // ---- 기간 프리셋 ----
  function presets() {
    var t = new Date();
    var y = t.getFullYear(), m = t.getMonth();
    var back = new Date(y, m - 3, t.getDate());
    return {
      month: [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))],
      m3: [ymd(back), ymd(t)],
      year: [y + '-01-01', y + '-12-31'],
      all: ['', ''],
    };
  }

  function markPresets() {
    var p = presets();
    var f = els.from.value, t = els.to.value;
    card.querySelectorAll('[data-preset]').forEach(function (b) {
      var v = p[b.getAttribute('data-preset')];
      b.classList.toggle('on', !!v && v[0] === f && v[1] === t);
    });
  }

  // ---- 화면 만들기 (한 번만) ----
  function build() {
    card.innerHTML =
      '<div class="card-head"><h3>통합 검색</h3><span class="muted small">모든 달의 기록에서 찾아요</span></div>' +
      '<form class="srch-form" autocomplete="off">' +
      '<label class="srch-wide">검색어<input type="search" data-f="q" placeholder="항목·카테고리·결제수단"></label>' +
      '<label>시작일<input type="date" data-f="from"></label>' +
      '<label>끝일<input type="date" data-f="to"></label>' +
      '<label>구분<select data-f="kind"><option value="">전체</option><option value="지출">지출</option><option value="수입">수입</option></select></label>' +
      '<label>카테고리<select data-f="cat"><option value="">전체</option></select></label>' +
      '<label>결제수단<select data-f="pay"><option value="">전체</option></select></label>' +
      '<label>최소 금액<input type="text" inputmode="numeric" data-f="min" placeholder="제한 없음"></label>' +
      '<label>최대 금액<input type="text" inputmode="numeric" data-f="max" placeholder="제한 없음"></label>' +
      '<label>정렬<select data-f="sort"><option value="dateDesc">날짜 최신순</option><option value="dateAsc">날짜 오래된순</option><option value="amtDesc">금액 큰순</option><option value="amtAsc">금액 작은순</option></select></label>' +
      '<div class="srch-presets srch-wide">' +
      '<button type="button" class="chip" data-preset="month">이번 달</button>' +
      '<button type="button" class="chip" data-preset="m3">최근 3개월</button>' +
      '<button type="button" class="chip" data-preset="year">올해</button>' +
      '<button type="button" class="chip" data-preset="all">전체</button>' +
      '<button type="button" class="link-btn" data-act="reset">조건 지우기</button>' +
      '</div>' +
      '</form>' +
      '<div class="srch-results"></div>';
    var g = function (k) { return card.querySelector('[data-f="' + k + '"]'); };
    els = { q: g('q'), from: g('from'), to: g('to'), kind: g('kind'), cat: g('cat'), pay: g('pay'), min: g('min'), max: g('max'), sort: g('sort') };
    els.form = card.querySelector('.srch-form');
    els.results = card.querySelector('.srch-results');
    built = true;
  }

  function fmtInput(el) {
    var digits = el.value.replace(/[^0-9]/g, '');
    var out = digits === '' ? '' : Number(digits).toLocaleString('ko-KR');
    if (out !== el.value) el.value = out;
  }

  function setOptions(sel, values, labelFor) {
    var cur = sel.value;
    var sig = values.join('\u0001');
    if (sel.getAttribute('data-sig') !== sig) {
      var html = '<option value="">전체</option>';
      values.forEach(function (v) {
        html += '<option value="' + L.esc(v) + '">' + L.esc(labelFor ? labelFor(v) : v) + '</option>';
      });
      sel.innerHTML = html;
      sel.setAttribute('data-sig', sig);
    }
    sel.value = values.indexOf(cur) >= 0 ? cur : '';
  }

  function refreshOptions(rows) {
    var cats = {}, pays = {}, hasNone = false;
    rows.forEach(function (r) {
      if (r.category) cats[r.category] = 1;
      if (r.payment) pays[r.payment] = 1; else hasNone = true;
    });
    var cl = Object.keys(cats).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    var pl = Object.keys(pays).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    if (hasNone) pl.push('__none__');
    setOptions(els.cat, cl);
    setOptions(els.pay, pl, function (v) { return v === '__none__' ? '미입력' : v; });
  }

  // ---- 결과 그리기 ----
  function renderResults() {
    var rows = allRows();
    if (!rows.length) {
      lastMatches = [];
      els.results.innerHTML = '<p class="srch-empty">아직 기록이 없어요. \'입력\' 메뉴에서 기록을 남겨 보세요.</p>';
      markPresets();
      return;
    }
    var matches = filterRows(rows, criteria());
    lastMatches = matches;
    var exp = 0, inc = 0;
    matches.forEach(function (r) { if (r.kind === '수입') inc += r.amount; else exp += r.amount; });
    var html = '<div class="srch-summary"><span class="srch-sum-text">' + matches.length.toLocaleString('ko-KR') + '건 · 지출 ' + L.won(exp) + ' · 수입 ' + L.won(inc) + '</span>' +
      (matches.length ? '<button type="button" class="btn ghost small" data-act="csv">이 결과 CSV로 저장</button>' : '') + '</div>';
    if (!matches.length) {
      html += '<p class="srch-empty">조건에 맞는 기록이 없어요.</p>';
    } else {
      var vis = matches.slice(0, shown);
      html += '<div class="srch-table-wrap"><table class="srch-table"><thead><tr>' +
        '<th>날짜</th><th>구분</th><th>항목</th><th class="r">금액(원)</th><th>카테고리</th><th>결제수단</th><th></th></tr></thead><tbody>';
      vis.forEach(function (r) {
        html += '<tr><td class="d">' + L.esc(r.date) + '</td><td>' + L.esc(r.kind) + '</td><td>' + L.esc(r.item) + '</td>' +
          '<td class="r' + (r.kind === '수입' ? ' inc' : '') + '">' + Math.round(r.amount).toLocaleString('ko-KR') + '</td>' +
          '<td>' + L.esc(r.category) + '</td><td>' + L.esc(r.payment) + '</td>' +
          '<td><button type="button" class="btn ghost small" data-act="go" data-date="' + L.esc(r.date) + '">보기</button></td></tr>';
      });
      html += '</tbody></table></div>';
      if (matches.length > shown) {
        html += '<div class="srch-more"><button type="button" class="btn ghost small" data-act="more">더 보기 (남은 ' +
          (matches.length - shown).toLocaleString('ko-KR') + '건)</button></div>';
      }
    }
    els.results.innerHTML = html;
    markPresets();
  }

  // ---- CSV ----
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function downloadCsv() {
    if (!lastMatches.length) return;
    var lines = ['날짜,구분,항목,금액,카테고리,결제수단'];
    lastMatches.forEach(function (r) {
      lines.push([r.date, r.kind, r.item, r.amount, r.category, r.payment].map(csvCell).join(','));
    });
    var blob = new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = '가계부_검색결과.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    if (L.toast) L.toast('CSV로 저장했어요 (' + lastMatches.length + '건)');
  }

  function resetAll() {
    els.q.value = ''; els.from.value = ''; els.to.value = '';
    els.kind.value = ''; els.cat.value = ''; els.pay.value = '';
    els.min.value = ''; els.max.value = ''; els.sort.value = 'dateDesc';
    shown = PAGE;
    renderResults();
  }

  // ---- 이벤트 (한 번만 연결) ----
  function bind() {
    els.form.addEventListener('submit', function (e) { e.preventDefault(); });
    var onChange = function (e) {
      if (e.target === els.min || e.target === els.max) fmtInput(e.target);
      shown = PAGE;
      renderResults();
    };
    els.form.addEventListener('input', onChange);
    els.form.addEventListener('change', onChange);
    card.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || !card.contains(b)) return;
      var preset = b.getAttribute('data-preset');
      if (preset) {
        var v = presets()[preset];
        els.from.value = v[0]; els.to.value = v[1];
        shown = PAGE;
        renderResults();
        return;
      }
      var act = b.getAttribute('data-act');
      if (act === 'reset') resetAll();
      else if (act === 'csv') downloadCsv();
      else if (act === 'more') { shown += PAGE; renderResults(); }
      else if (act === 'go') {
        var date = b.getAttribute('data-date') || '';
        var p = date.split('-');
        if (p.length === 3) {
          window.Ledger.goMonth(Number(p[0]), Number(p[1]));
          window.Ledger.setDay(date);
        }
      }
    });
  }

  function onRender() {
    if (!built) { build(); bind(); }
    card.hidden = false;
    refreshOptions(allRows());
    renderResults();
  }

  window.Ledger.on('render', onRender);
  window.Ledger.searchFilterRows = filterRows;
})();
