/* 자주 쓰는 항목: 자주 넣는 항목을 칩으로 보여 주고, 항목 칸에 자동완성 목록을 붙인다 (AI·네트워크 없음) */
(function () {
  'use strict';

  const SLOT_ID = 'quickSlot';
  const FORM_ID = 'entryForm';
  const LIST_ID = 'itemList';
  const MAX_CHIPS = 6;     // 칩은 최대 6개
  const MAX_LIST = 50;     // 자동완성 목록은 최대 50개
  const MIN_REPEAT = 2;    // 두 번 이상 쓴 항목만 칩으로

  let slot = null;
  let datalist = null;
  let lastChipSig = null;
  let lastListSig = null;
  let chips = [];          // 지금 화면에 있는 칩 목록 (클릭하면 인덱스로 찾음)
  let initialized = false;

  const clean = (s) => String(s ?? '').trim();
  const dateOf = (r) => String(r.date ?? '');

  // 날짜가 가장 최근인 기록 (날짜가 같으면 목록에서 뒤에 있는 기록)
  function latestOf(list) {
    let best = null;
    list.forEach((r) => {
      if (!best || dateOf(r) >= dateOf(best)) best = r;
    });
    return best;
  }

  // 구분 + 항목 이름으로 묶어서 2번 이상 쓴 것만, 많이 쓴 순 (같으면 최근 날짜 순) 상위 6개
  function buildChips(rows) {
    const groups = new Map();
    rows.forEach((r) => {
      if (!r) return;
      const item = clean(r.item);
      if (!item) return;
      const kind = r.kind === '수입' ? '수입' : '지출';
      const key = kind + '\u0001' + item;
      let g = groups.get(key);
      if (!g) {
        g = { kind, item, count: 0, lastDate: '', recent: null };
        groups.set(key, g);
      }
      g.count += 1;
      if (!g.recent || dateOf(r) >= dateOf(g.recent)) g.recent = r;
      if (dateOf(r) > g.lastDate) g.lastDate = dateOf(r);
    });
    return [...groups.values()]
      .filter((g) => g.count >= MIN_REPEAT)
      .sort((a, b) => (b.count - a.count) || (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0))
      .slice(0, MAX_CHIPS)
      .map((g) => ({
        kind: g.kind,
        item: g.item,
        amount: Math.round(Number(g.recent.amount)) || 0,
        category: clean(g.recent.category),
        payment: clean(g.recent.payment),
      }));
  }

  // 항목 이름 목록 (많이 쓴 순, 최대 50개)
  function itemNames(rows) {
    const count = new Map();
    rows.forEach((r) => {
      const it = clean(r && r.item);
      if (it) count.set(it, (count.get(it) || 0) + 1);
    });
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_LIST).map(([name]) => name);
  }

  function syncDatalist(rows) {
    if (!datalist) return;
    const names = itemNames(rows);
    const sig = JSON.stringify(names);
    if (sig === lastListSig) return;
    lastListSig = sig;
    const L = window.Ledger;
    datalist.innerHTML = names.map((n) => `<option value="${L.esc(n)}"></option>`).join('');
  }

  function renderChips(next) {
    const L = window.Ledger;
    const body = next.map((c, i) => {
      const dot = c.kind === '수입' ? '<span class="quick-dot" aria-hidden="true"></span>' : '';
      const amt = c.amount > 0 ? `<span class="quick-amt">${L.esc(L.won(c.amount))}</span>` : '';
      const title = `눌러서 입력 칸 채우기 · ${c.category || '-'} · ${c.payment || '-'}`;
      return `<button type="button" class="quick-chip" data-i="${i}" title="${L.esc(title)}">${dot}<span class="quick-name">${L.esc(c.item)}</span>${amt}</button>`;
    }).join('');
    slot.innerHTML = `<p class="quick-label muted">자주 쓰는 항목</p><div class="quick-row">${body}</div>`;
  }

  function render() {
    const L = window.Ledger;
    if (!L || !slot || !L.state) return;
    const rows = Array.isArray(L.state.rows) ? L.state.rows : [];

    syncDatalist(rows);

    const next = buildChips(rows);
    const sig = JSON.stringify(next);
    if (sig === lastChipSig) return; // 바뀐 게 없으면 다시 그리지 않음 (입력 칸 포커스 유지)
    lastChipSig = sig;
    chips = next;

    if (!next.length) {
      slot.innerHTML = '';
      slot.hidden = true;
      return;
    }
    renderChips(next);
    slot.hidden = false;
  }

  // 칩 클릭: 입력 칸을 채운다
  function onSlotClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest('.quick-chip') : null;
    if (!btn || !slot.contains(btn)) return;
    const c = chips[Number(btn.dataset.i)];
    const L = window.Ledger;
    if (!c || !L) return;
    const ok = L.fillForm({ kind: c.kind, item: c.item, amount: c.amount, category: c.category, payment: c.payment });
    if (ok === false) L.toast('수정 중에는 빠른 입력을 쓸 수 없어요');
  }

  // 항목 칸에서 빠져나올 때: 같은 이름의 과거 기록이 있으면 비어 있는 카테고리·결제수단만 채운다
  function onItemChange(e) {
    const L = window.Ledger;
    const form = document.getElementById(FORM_ID);
    if (!L || !form || L.state.editingId) return;
    const name = clean(e.target.value);
    if (!name) return;

    const same = (L.state.rows || []).filter((r) => r && clean(r.item) === name);
    if (!same.length) return;

    const kindEl = form.elements.namedItem('kind');
    const kind = kindEl ? kindEl.value : '';
    const match = latestOf(same.filter((r) => r.kind === kind)) || latestOf(same);

    const catEl = form.elements.namedItem('category');
    const payEl = form.elements.namedItem('payment');
    if (catEl && !clean(catEl.value) && clean(match.category)) catEl.value = clean(match.category).slice(0, 20);
    if (payEl && !clean(payEl.value) && clean(match.payment)) payEl.value = clean(match.payment).slice(0, 20);
  }

  function init() {
    if (initialized) return;
    initialized = true;
    const L = window.Ledger;
    if (!L || typeof L.on !== 'function') return;
    slot = document.getElementById(SLOT_ID);
    const form = document.getElementById(FORM_ID);
    if (!slot || !form) return;

    // 자동완성 목록은 한 번만 만든다
    datalist = document.getElementById(LIST_ID);
    if (!datalist) {
      datalist = document.createElement('datalist');
      datalist.id = LIST_ID;
      (slot.parentNode || document.body).appendChild(datalist);
    }

    const itemInput = form.elements.namedItem('item');
    if (itemInput) {
      itemInput.setAttribute('list', LIST_ID);
      itemInput.addEventListener('change', onItemChange);
    }

    slot.addEventListener('click', onSlotClick);
    L.on('render', render);
    render();
  }

  init();
})();
