// 고정 지출·수입 — features/recurring.js
(function () {
  'use strict';
  var L = window.Ledger;
  var root = document.getElementById('recurringCard');
  if (!L || !root) return;

  var last = null;       // 가장 최근 render 내용
  var formOpen = false;  // 입력 중이면 다시 그리지 않는다
  var editId = null;     // 수정 중인 항목 id (새로 추가면 null)
  var busy = false;      // 저장·넣기 진행 중

  /* ---------- 도우미 ---------- */
  function newId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* 무시 */ }
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function msg(e) { return e && e.message ? e.message : String(e); }
  function fmt(n) { return n ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''; }
  function str(v, max) { return (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max); }

  // 저장된 값을 안전하게 읽는다 (깨진 값은 건너뜀)
  function readList() {
    var raw = L.settings.get('recurring', []);
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (t, i) {
      if (!t || typeof t !== 'object') return;
      var amount = Math.floor(Number(t.amount));
      var day = Math.floor(Number(t.day));
      var item = str(t.item, 60);
      var category = str(t.category, 40);
      if (!item || !category || !isFinite(amount) || amount <= 0) return;
      if (!isFinite(day)) return;
      out.push({
        id: typeof t.id === 'string' && t.id ? t.id : 'legacy-' + i,
        kind: t.kind === '수입' ? '수입' : '지출',
        item: item,
        amount: amount,
        category: category,
        payment: str(t.payment, 40),
        day: Math.min(31, Math.max(1, day))
      });
    });
    return out;
  }

  function key(t) { return [t.kind, t.item, t.amount, t.category].join('\u0001'); }

  function registeredSet(rows) {
    var set = {};
    (rows || []).forEach(function (r) { set[key(r)] = true; });
    return set;
  }

  function recordFor(t, y, m) {
    var lastDay = new Date(y, m, 0).getDate();
    var d = Math.min(t.day, lastDay);
    return {
      date: y + '-' + L.pad(m) + '-' + L.pad(d),
      kind: t.kind, item: t.item, amount: t.amount,
      category: t.category, payment: t.payment
    };
  }

  async function saveList(list) {
    await L.settings.set('recurring', list);
  }

  /* ---------- 추천 ---------- */
  function suggestions(templates) {
    var have = {};
    templates.forEach(function (t) { have[key(t)] = true; });
    var groups = {};
    (L.state.rows || []).forEach(function (r) {
      if (!r || !r.date || !r.item || !(r.amount > 0)) return;
      var k = key(r);
      if (have[k]) return;
      var g = groups[k] || (groups[k] = { kind: r.kind === '수입' ? '수입' : '지출', item: r.item, amount: r.amount, category: r.category, months: {}, days: {}, payment: '', latest: '' });
      g.months[String(r.date).slice(0, 7)] = true;
      var dd = parseInt(String(r.date).slice(8, 10), 10);
      if (dd >= 1 && dd <= 31) g.days[dd] = (g.days[dd] || 0) + 1;
      if (String(r.date) >= g.latest) { g.latest = String(r.date); g.payment = r.payment || ''; }
    });
    var list = Object.keys(groups).map(function (k) {
      var g = groups[k];
      g.count = Object.keys(g.months).length;
      var best = 0, bestN = -1;
      Object.keys(g.days).forEach(function (d) {
        var n = g.days[d];
        if (n > bestN || (n === bestN && Number(d) < best)) { best = Number(d); bestN = n; }
      });
      g.day = best || 1;
      return g;
    }).filter(function (g) { return g.count >= 3; });
    list.sort(function (a, b) { return b.count - a.count || b.amount - a.amount; });
    return list.slice(0, 5);
  }

  /* ---------- 화면 ---------- */
  var HELP = '<p class="rec-help">월세·통신비·급여처럼 매달 같은 항목을 등록해 두면 버튼 한 번으로 이번 달 기록에 넣을 수 있어요.</p>';
  var HEAD = '<div class="card-head"><h3>고정 지출·수입</h3>' +
    '<button class="btn ghost small" type="button" data-rec="add">항목 추가</button></div>';

  function renderView() {
    if (!last) return;
    var list = readList();
    var done = registeredSet(last.rows);
    var pending = list.filter(function (t) { return !done[key(t)]; });
    var html = HEAD + HELP;

    if (pending.length) {
      var ex = 0, inc = 0;
      pending.forEach(function (t) { if (t.kind === '수입') inc += t.amount; else ex += t.amount; });
      html += '<div class="rec-banner"><span class="rec-banner-text">' + last.m + '월에 아직 넣지 않은 고정 항목 ' + pending.length +
        '건 (지출 ' + L.esc(L.won(ex)) + ' · 수입 ' + L.esc(L.won(inc)) + ')</span>' +
        '<button class="btn gold small" type="button" data-rec="all"' + (busy ? ' disabled' : '') + '>한 번에 넣기</button></div>';
    }

    if (list.length) {
      html += '<ul class="rec-list">';
      list.forEach(function (t) {
        var reg = !!done[key(t)];
        html += '<li class="rec-row" data-id="' + L.esc(t.id) + '">' +
          '<span class="rec-day">매월 ' + t.day + '일</span>' +
          '<span class="rec-item" title="' + L.esc(t.item) + '">' + L.esc(t.item) + '</span>' +
          '<span class="rec-meta">' + L.esc(t.category) + (t.payment ? ' · ' + L.esc(t.payment) : '') + '</span>' +
          '<span class="rec-amount ' + (t.kind === '수입' ? 'rec-in' : 'rec-out') + '">' +
          (t.kind === '수입' ? '+' : '-') + L.esc(L.won(t.amount)) + '</span>' +
          '<span class="rec-status ' + (reg ? 'rec-done' : 'rec-todo') + '">' + (reg ? '등록됨 ✓' : '미등록') + '</span>' +
          '<span class="rec-actions">' +
          (reg ? '' : '<button class="btn ghost small rec-one" type="button" data-rec="one"' + (busy ? ' disabled' : '') + '>넣기</button>') +
          '<button class="link-btn" type="button" data-rec="edit">수정</button>' +
          '<button class="link-btn" type="button" data-rec="del">삭제</button></span></li>';
      });
      html += '</ul>';
    }

    var sug = suggestions(list);
    if (sug.length) {
      html += '<div class="rec-sug"><p class="rec-sug-title">추천 · 3개월 이상 반복된 항목</p><div class="rec-chips">';
      sug.forEach(function (g, i) {
        html += '<button class="chip rec-chip" type="button" data-rec="sug" data-i="' + i + '" title="' + L.esc(g.category) + ' · 매월 ' + g.day + '일경">＋ ' +
          L.esc(g.item) + ' ' + L.esc(L.won(g.amount)) + '</button>';
      });
      html += '</div></div>';
    }

    root.innerHTML = html;
    root._sug = sug;
    root.hidden = false;
  }

  function renderForm(t) {
    var isIn = t && t.kind === '수입';
    var html = '<div class="card-head"><h3>고정 지출·수입</h3></div>' +
      '<form class="rec-form" autocomplete="off" novalidate>' +
      '<div class="rec-kind" role="radiogroup" aria-label="구분">' +
      '<label class="rec-radio"><input type="radio" name="kind" value="지출"' + (isIn ? '' : ' checked') + '> 지출</label>' +
      '<label class="rec-radio"><input type="radio" name="kind" value="수입"' + (isIn ? ' checked' : '') + '> 수입</label></div>' +
      '<div class="rec-grid">' +
      '<label>매월 며칠<input type="number" name="day" min="1" max="31" step="1" inputmode="numeric" value="' + (t ? t.day : 1) + '"></label>' +
      '<label class="rec-wide">항목<input type="text" name="item" maxlength="60" placeholder="예: 월세" value="' + L.esc(t ? t.item : '') + '"></label>' +
      '<label>금액<input type="text" name="amount" inputmode="numeric" placeholder="0" value="' + (t ? fmt(t.amount) : '') + '"></label>' +
      '<label>카테고리<input type="text" name="category" list="catList" maxlength="40" value="' + L.esc(t ? t.category : '') + '"></label>' +
      '<label>결제수단<input type="text" name="payment" list="payList" maxlength="40" value="' + L.esc(t ? t.payment : '') + '"></label>' +
      '</div>' +
      '<div class="rec-form-actions"><button class="btn gold small" type="submit" data-rec="save"' + (busy ? ' disabled' : '') + '>저장</button>' +
      '<button class="btn ghost small" type="button" data-rec="cancel">취소</button></div></form>';
    root.innerHTML = html;
    root.hidden = false;
    var f = root.querySelector('input[name="item"]');
    if (f) f.focus();
  }

  function openForm(id) {
    var t = null;
    if (id) {
      t = readList().filter(function (x) { return x.id === id; })[0] || null;
      if (!t) return;
    }
    formOpen = true;
    editId = t ? t.id : null;
    renderForm(t);
  }

  function closeForm() {
    formOpen = false;
    editId = null;
    renderView();
  }

  /* ---------- 동작 ---------- */
  async function submitForm() {
    if (busy) return;
    var f = root.querySelector('.rec-form');
    if (!f) return;
    var kindEl = f.querySelector('input[name="kind"]:checked');
    var day = Number(f.day.value);
    var item = f.item.value.trim().slice(0, 60);
    var amount = Number(String(f.amount.value).replace(/\D/g, ''));
    var category = f.category.value.trim().slice(0, 40);
    var payment = f.payment.value.trim().slice(0, 40);
    if (!item) { L.toast('항목을 입력해 주세요'); return; }
    if (!category) { L.toast('카테고리를 입력해 주세요'); return; }
    if (!(amount > 0)) { L.toast('금액은 0보다 커야 해요'); return; }
    if (!(day >= 1 && day <= 31) || Math.floor(day) !== day) { L.toast('매월 며칠은 1~31 사이 숫자로 적어 주세요'); return; }

    var rec = { id: editId || newId(), kind: kindEl && kindEl.value === '수입' ? '수입' : '지출', item: item, amount: amount, category: category, payment: payment, day: day };
    var list = readList();
    var idx = -1;
    list.forEach(function (x, i) { if (x.id === rec.id) idx = i; });
    if (idx >= 0) list[idx] = rec; else list.push(rec);

    busy = true;
    var btn = f.querySelector('[data-rec="save"]');
    if (btn) btn.disabled = true;
    try {
      formOpen = false; // 저장 중 발생하는 render 가 목록을 그리도록
      editId = null;
      await saveList(list);
      L.toast(idx >= 0 ? '고정 항목을 고쳤어요' : '고정 항목을 추가했어요');
    } catch (e) {
      formOpen = true;
      editId = idx >= 0 ? rec.id : null;
      L.toast('저장하지 못했어요: ' + msg(e));
      if (btn && root.contains(btn)) btn.disabled = false;
      busy = false;
      return;
    }
    busy = false;
    renderView();
  }

  async function addRecords(items, btn) {
    if (busy || !last || !items.length) return;
    busy = true;
    if (btn) btn.disabled = true;
    var y = last.y, m = last.m;
    try {
      var n = await L.addRows(items.map(function (t) { return recordFor(t, y, m); }));
      L.toast(n + '건을 넣었어요');
    } catch (e) {
      L.toast('저장하지 못했어요: ' + msg(e));
    }
    busy = false;
    if (!formOpen) renderView();
  }

  async function deleteTemplate(id) {
    var t = readList().filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    if (!confirm('"' + t.item + '" 고정 항목을 삭제할까요?\n이미 가계부에 넣은 기록은 지워지지 않아요.')) return;
    if (busy) return;
    busy = true;
    try {
      await saveList(readList().filter(function (x) { return x.id !== id; }));
      L.toast('고정 항목을 삭제했어요');
    } catch (e) {
      L.toast('저장하지 못했어요: ' + msg(e));
    }
    busy = false;
    if (!formOpen) renderView();
  }

  async function addSuggestion(i) {
    var g = root._sug && root._sug[i];
    if (!g || busy) return;
    var list = readList();
    list.push({ id: newId(), kind: g.kind, item: str(g.item, 60), amount: g.amount, category: str(g.category, 40), payment: str(g.payment, 40), day: g.day });
    busy = true;
    try {
      await saveList(list);
      L.toast('고정 항목에 추가했어요');
    } catch (e) {
      L.toast('저장하지 못했어요: ' + msg(e));
    }
    busy = false;
    if (!formOpen) renderView();
  }

  /* ---------- 이벤트 (한 번만 연결) ---------- */
  root.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-rec]');
    if (!b || !root.contains(b)) return;
    var act = b.getAttribute('data-rec');
    var row = b.closest('.rec-row');
    var id = row ? row.getAttribute('data-id') : null;
    if (act === 'add') { if (!busy) openForm(null); }
    else if (act === 'edit') { if (!busy && id) openForm(id); }
    else if (act === 'cancel') { if (!busy) closeForm(); }
    else if (act === 'del') { if (id) deleteTemplate(id); }
    else if (act === 'sug') { addSuggestion(Number(b.getAttribute('data-i'))); }
    else if (act === 'all') {
      var done = registeredSet(last && last.rows);
      addRecords(readList().filter(function (t) { return !done[key(t)]; }), b);
    } else if (act === 'one') {
      var d2 = registeredSet(last && last.rows);
      var t = readList().filter(function (x) { return x.id === id; })[0];
      if (t && !d2[key(t)]) addRecords([t], b);
    }
  });

  root.addEventListener('submit', function (e) { e.preventDefault(); submitForm(); });

  root.addEventListener('input', function (e) {
    var el = e.target;
    if (!el.matches || !el.matches('input[name="amount"]')) return;
    var pos = el.selectionStart || 0;
    var digitsBefore = el.value.slice(0, pos).replace(/\D/g, '').length;
    var digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    var text = fmt(digits);
    el.value = text;
    var p = 0, seen = 0;
    while (p < text.length && seen < digitsBefore) { if (/\d/.test(text[p])) seen++; p++; }
    try { el.setSelectionRange(p, p); } catch (err) { /* 무시 */ }
  });

  L.on('render', function (payload) {
    last = payload;
    if (formOpen) return;
    renderView();
  });
})();
