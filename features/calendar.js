/* 달력으로 보기 — 날짜별 지출 색 진하기 달력 (features/calendar.js) */
(function () {
  'use strict';

  if (!window.Ledger) return;
  const L = window.Ledger;
  const card = document.getElementById('calendarCard');
  if (!card) return;

  // 135600 → "13.6만", 1335000 → "134만", 48000 → "4.8만", 9500 → "9,500"
  function compact(n) {
    if (n >= 10000) {
      const man = n / 10000;
      const v = man >= 100 ? Math.round(man) : Math.round(man * 10) / 10;
      return String(v).replace(/\.0$/, '') + '만';
    }
    return Math.round(n).toLocaleString('ko-KR');
  }

  // 0 = 기록 없음(색 없음), 1~4 = 연할수록 적게, 진할수록 많이 (그달 가장 큰 날 기준)
  function levelOf(v, max) {
    if (!(v > 0) || !(max > 0)) return 0;
    const r = v / max;
    if (r > 0.75) return 4;
    if (r > 0.5) return 3;
    if (r > 0.25) return 2;
    return 1;
  }

  function draw(data) {
    const y = data.y;
    const m = data.m;
    const rows = data.rows || [];
    const prefix = `${y}-${L.pad(m)}-`;

    // 날짜별 지출 합계 / 수입 합계
    const expMap = {};
    const incMap = {};
    rows.forEach((r) => {
      if (!r.date || !r.date.startsWith(prefix)) return;
      const bucket = r.kind === '수입' ? incMap : expMap;
      bucket[r.date] = (bucket[r.date] || 0) + Number(r.amount);
    });
    const expVals = Object.keys(expMap).map((k) => expMap[k]);
    const max = expVals.length ? Math.max(...expVals) : 0;

    const now = new Date();
    const isThisMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
    const todayStr = isThisMonth ? `${prefix}${L.pad(now.getDate())}` : null;
    const selected = L.state.filterDay;
    const firstDow = new Date(y, m - 1, 1).getDay();
    const lastDay = new Date(y, m, 0).getDate();

    let html = '<div class="card-head"><h3>달력으로 보기</h3>' +
      '<span class="muted small">날짜를 누르면 그날만 볼 수 있어요</span></div>';

    html += '<div class="cal-grid">';
    L.DAYS.forEach((d, i) => {
      const cls = i === 0 ? ' cal-sun' : i === 6 ? ' cal-sat' : '';
      html += `<span class="cal-dow${cls}" aria-hidden="true">${d}</span>`;
    });
    for (let i = 0; i < firstDow; i++) html += '<span class="cal-blank" aria-hidden="true"></span>';

    for (let d = 1; d <= lastDay; d++) {
      const date = `${prefix}${L.pad(d)}`;
      const dow = new Date(y, m - 1, d).getDay();
      const e = expMap[date] || 0;
      const n = incMap[date] || 0;
      const lvl = levelOf(e, max);
      const isSel = date === selected;

      const classes = ['cal-day'];
      if (lvl) classes.push(`cal-l${lvl}`);
      if (dow === 0) classes.push('cal-sun');
      else if (dow === 6) classes.push('cal-sat');
      if (date === todayStr) classes.push('is-today');
      if (isSel) classes.push('is-selected');

      const parts = [];
      if (e) parts.push(`지출 ${L.won(e)}`);
      if (n) parts.push(`수입 ${L.won(n)}`);
      const label = `${m}월 ${d}일, ${parts.length ? parts.join(', ') : '기록 없음'}`;

      html += `<button type="button" class="${classes.join(' ')}" data-date="${date}" ` +
        `aria-pressed="${isSel ? 'true' : 'false'}" aria-label="${label}" title="${label}">` +
        `<span class="cal-num">${d}</span>` +
        (e ? `<span class="cal-amt">${compact(e)}</span>` : '') +
        (n ? '<i class="cal-dot" aria-hidden="true"></i>' : '') +
        '</button>';
    }
    html += '</div>';

    html += '<div class="cal-legend">' +
      '<span>적게</span>' +
      '<span class="cal-swatches" aria-hidden="true"><i class="cal-l1"></i><i class="cal-l2"></i><i class="cal-l3"></i><i class="cal-l4"></i></span>' +
      '<span>많이</span>' +
      '<span class="cal-legend-item"><i class="cal-dot" aria-hidden="true"></i>수입</span>' +
      '</div>';

    card.innerHTML = html;
    card.hidden = false;
  }

  // 클릭은 카드에 한 번만 달아 둔다 (다시 그릴 때마다 붙지 않도록)
  card.addEventListener('click', (e) => {
    const btn = e.target.closest('button.cal-day');
    if (btn && card.contains(btn)) L.setDay(btn.dataset.date);
  });

  L.on('render', draw);
})();
