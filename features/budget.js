// 이번 달 예산 — features/budget.js
(function () {
  'use strict';
  var L = window.Ledger;
  var root = document.getElementById('budgetCard');
  if (!L || !root) return;

  var last = null;      // 가장 최근 render 내용
  var editing = false;  // 입력 중이면 다시 그리지 않는다
  var saving = false;

  /* ---------- 읽기 도우미 ---------- */
  function num(v) { v = Number(v); return isFinite(v) && v > 0 ? Math.floor(v) : 0; }

  function readBudget() {
    var b = L.settings.get('budget', null);
    var out = { total: 0, cats: {} };
    if (!b || typeof b !== 'object') return out;
    out.total = num(b.total);
    if (b.cats && typeof b.cats === 'object') {
      Object.keys(b.cats).forEach(function (k) {
        var n = num(b.cats[k]);
        if (n > 0) out.cats[k] = n;
      });
    }
    return out;
  }

  function stateOf(ratio) { return ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok'; }
  function pct(spent, budget) { return Math.round((spent / budget) * 100); }
  function width(spent, budget) { return Math.min(100, (spent / budget) * 100).toFixed(1); }

  function spentMap(rows) {
    var map = {};
    L.byCategory(rows).forEach(function (p) { map[p[0]] = p[1]; });
    return map;
  }

  function koSort(list) {
    return list.slice().sort(function (a, b) { return a.localeCompare(b, 'ko'); });
  }

  /* ---------- 보기 화면 ---------- */
  function head(label) {
    return '<div class="card-head"><h3>이번 달 예산</h3>' +
      '<button class="btn ghost small" type="button" data-bud="edit">' + label + '</button></div>';
  }

  function remainDays(y, m) {
    var t = new Date();
    if (t.getFullYear() !== y || t.getMonth() + 1 !== m) return 0;
    var last = new Date(y, m, 0).getDate();
    return last - t.getDate() + 1;
  }

  function renderView() {
    if (!last) return;
    var b = readBudget();
    var catNames = Object.keys(b.cats);
    var html;

    if (!b.total && !catNames.length) {
      html = head('예산 정하기') +
        '<p class="bud-empty">한 달 예산을 정해 두면 얼마나 남았는지 한눈에 볼 수 있어요.</p>';
    } else {
      var spent = L.sum(last.rows, '지출');
      var spentBy = spentMap(last.rows);
      html = head('예산 설정');

      if (b.total) {
        var ratio = spent / b.total;
        var st = stateOf(ratio);
        var diff = b.total - spent;
        var remain = diff >= 0 ? L.won(diff) + ' 남았어요' : L.won(-diff) + ' 넘었어요';
        var days = remainDays(last.y, last.m);
        if (diff > 0 && days > 0) {
          remain += ' · 남은 ' + days + '일 동안 하루 약 ' + L.won(Math.floor(diff / days));
        }
        html += '<div class="bud-main bud-' + st + '">' +
          '<div class="bud-line"><strong class="bud-nums">' + L.won(spent) + ' / ' + L.won(b.total) +
          ' (' + pct(spent, b.total) + '%)</strong></div>' +
          '<div class="bud-track bud-big" role="progressbar" aria-label="이번 달 전체 예산" aria-valuemin="0" aria-valuemax="' +
          b.total + '" aria-valuenow="' + spent + '"><div class="bud-fill" style="width:' + width(spent, b.total) + '%"></div></div>' +
          '<p class="bud-remain">' + L.esc(remain) + '</p></div>';
      }

      if (catNames.length) {
        html += '<div class="bud-cats">';
        koSort(catNames).forEach(function (c) {
          var bud = b.cats[c];
          var sp = spentBy[c] || 0;
          var s2 = stateOf(sp / bud);
          var color = (last.colors && last.colors.get && last.colors.get(c)) || 'var(--gold)';
          html += '<div class="bud-cat bud-' + s2 + '" data-cat="' + L.esc(c) + '" tabindex="0" role="button" title="이 카테고리만 보기">' +
            '<div class="bud-cat-top"><span class="bud-dot" style="background:' + L.esc(color) + '"></span>' +
            '<span class="bud-cat-name">' + L.esc(c) + '</span>' +
            '<span class="bud-cat-nums bud-nums">' + L.won(sp) + ' / ' + L.won(bud) + '</span></div>' +
            '<div class="bud-track bud-thin" role="progressbar" aria-label="' + L.esc(c) + ' 예산" aria-valuemin="0" aria-valuemax="' +
            bud + '" aria-valuenow="' + sp + '"><div class="bud-fill" style="width:' + width(sp, bud) + '%"></div></div></div>';
        });
        html += '</div>';
      }
    }
    root.innerHTML = html;
    root.hidden = false;
  }

  /* ---------- 편집 화면 ---------- */
  function fmt(n) { return n ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''; }

  function renderEdit() {
    var b = readBudget();
    var spentBy = spentMap(last ? last.rows : []);
    var set = {};
    Object.keys(spentBy).forEach(function (c) { set[c] = 1; });
    Object.keys(b.cats).forEach(function (c) { set[c] = 1; });
    var cats = koSort(Object.keys(set));

    var html = '<div class="card-head"><h3>이번 달 예산</h3></div>' +
      '<form class="bud-form" autocomplete="off" novalidate>' +
      '<label class="bud-total-field">한 달 전체 예산' +
      '<input type="text" inputmode="numeric" placeholder="0" data-bud-total value="' + fmt(b.total) + '"></label>';
    if (cats.length) {
      html += '<p class="bud-sub">카테고리별 예산 (비워 두면 정하지 않아요)</p><div class="bud-grid">';
      cats.forEach(function (c) {
        html += '<label>' + L.esc(c) + '<input type="text" inputmode="numeric" placeholder="0" data-bud-cat="' +
          L.esc(c) + '" value="' + fmt(b.cats[c]) + '"></label>';
      });
      html += '</div>';
    }
    html += '<p class="bud-hint" data-bud-hint aria-live="polite" hidden></p>' +
      '<div class="bud-actions"><button class="btn gold small" type="submit" data-bud="save">저장</button>' +
      '<button class="btn ghost small" type="button" data-bud="cancel">취소</button></div></form>';
    root.innerHTML = html;
    root.hidden = false;
    updateHint();
  }

  function parse(input) { return num(String(input.value).replace(/[^\d]/g, '')); }

  function updateHint() {
    var hint = root.querySelector('[data-bud-hint]');
    var totalEl = root.querySelector('[data-bud-total]');
    if (!hint || !totalEl) return;
    var total = parse(totalEl);
    var sum = 0;
    root.querySelectorAll('[data-bud-cat]').forEach(function (i) { sum += parse(i); });
    if (total > 0 && sum > total) {
      hint.textContent = '카테고리 예산 합계가 전체 예산보다 ' + L.won(sum - total) + ' 많아요';
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
  }

  function collect() {
    var out = { total: 0, cats: {} };
    var t = root.querySelector('[data-bud-total]');
    if (t) out.total = parse(t);
    root.querySelectorAll('[data-bud-cat]').forEach(function (i) {
      var n = parse(i);
      if (n > 0) out.cats[i.getAttribute('data-bud-cat')] = n;
    });
    return out;
  }

  function show() { if (editing) renderEdit(); else renderView(); }

  async function save() {
    if (saving) return;
    var btn = root.querySelector('[data-bud="save"]');
    saving = true;
    if (btn) btn.disabled = true;
    try {
      editing = false; // 저장 중 발생하는 render 가 보기 화면을 그리도록
      await L.settings.set('budget', collect());
      L.toast('예산을 저장했어요');
      renderView();
    } catch (e) {
      editing = true;
      L.toast('예산을 저장하지 못했어요: ' + (e && e.message ? e.message : e));
      if (btn && root.contains(btn)) btn.disabled = false;
    } finally {
      saving = false;
    }
  }

  /* ---------- 이벤트 (한 번만 연결) ---------- */
  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-bud]');
    if (t) {
      var act = t.getAttribute('data-bud');
      if (act === 'edit') { editing = true; renderEdit(); var f = root.querySelector('input'); if (f) f.focus(); }
      else if (act === 'cancel' && !saving) { editing = false; renderView(); }
      return;
    }
    var c = e.target.closest('[data-cat]');
    if (c && !editing) L.setCategory(c.getAttribute('data-cat'));
  });

  root.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && !editing) {
      var c = e.target.closest && e.target.closest('[data-cat]');
      if (c) { e.preventDefault(); L.setCategory(c.getAttribute('data-cat')); }
    }
  });

  root.addEventListener('input', function (e) {
    var el = e.target;
    if (!el.matches || !el.matches('input[data-bud-total], input[data-bud-cat]')) return;
    var pos = el.selectionStart || 0;
    var digitsBefore = el.value.slice(0, pos).replace(/\D/g, '').length;
    var digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    var text = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    el.value = text;
    var p = 0, seen = 0;
    while (p < text.length && seen < digitsBefore) { if (/\d/.test(text[p])) seen++; p++; }
    try { el.setSelectionRange(p, p); } catch (err) { /* 무시 */ }
    updateHint();
  });

  root.addEventListener('submit', function (e) { e.preventDefault(); save(); });

  L.on('render', function (payload) {
    last = payload;
    if (editing) return;
    renderView();
  });
})();
