/* 월별 추세: 보고 있는 해의 달별 지출 막대 + 카테고리별 월 비교표 (AI·네트워크 없음) */
(function () {
  'use strict';

  const CHART_H = 200;          // 막대 최대 높이(px)
  const TOP_N = 5;              // 개별로 보여 줄 카테고리 수 (나머지는 기타)
  const OTHER_COLOR = 'rgba(255, 255, 255, 0.25)';
  const FALLBACK_COLOR = '#8a94a8';

  const card = document.getElementById('trendsCard');
  if (!window.Ledger || !card) return;

  // ---------- 작은 도우미 ----------
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR');
  const won = (n) => window.Ledger.won(n);
  const esc = (s) => window.Ledger.esc(s);
  const label = (key) => key || '미분류';   // 카테고리가 비어 있으면 '미분류'로 표시
  // 막대 위 짧은 표시: 4,200,000 -> "420만", 9,500 -> "9,500"
  const compact = (n) => {
    const v = Math.round(n);
    return v >= 10000 ? fmt(Math.round(v / 10000)) + '만' : fmt(v);
  };

  // 지난달 대비 칸. 어느 한쪽이 0(기록 없음)이거나 같으면 "—"
  function cmpCell(cur, prev) {
    if (!(cur > 0 && prev > 0) || cur === prev) return '<span class="trend-flat">—</span>';
    const d = cur - prev;
    const p = Math.round((Math.abs(d) / prev) * 100);
    return d > 0
      ? `<span class="trend-up">▲ ${fmt(d)} (${p}%)</span>`
      : `<span class="trend-down">▼ ${fmt(-d)} (${p}%)</span>`;
  }

  // 해당 연도의 지출만 모아서 달별 합계와 카테고리별 달 배열(인덱스 1~12)을 만든다
  function buildData(rows, y) {
    const monthTot = Array(13).fill(0);
    const catMonth = new Map();
    (rows || []).forEach((r) => {
      if (!r || r.kind !== '지출') return;
      const ds = String(r.date || '');
      if (Number(ds.slice(0, 4)) !== y) return;
      const mo = Number(ds.slice(5, 7));
      if (!(mo >= 1 && mo <= 12)) return;
      const amt = Number(r.amount) || 0;
      const key = String(r.category ?? '');
      if (!catMonth.has(key)) catMonth.set(key, Array(13).fill(0));
      catMonth.get(key)[mo] += amt;
      monthTot[mo] += amt;
    });
    // 연간 합계가 큰 순서 (같으면 이름순)
    const cats = [...catMonth.entries()]
      .map(([key, vals]) => ({ key, vals, total: vals.reduce((a, b) => a + b, 0) }))
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key, 'ko'));
    return { monthTot, cats };
  }

  function buildChart(y, m, monthTot, segs, colors) {
    const maxTot = Math.max(...monthTot);
    const scale = (v) => (maxTot > 0 ? Math.round((v / maxTot) * CHART_H * 10) / 10 : 0);
    let cols = '';
    for (let mo = 1; mo <= 12; mo++) {
      const tot = monthTot[mo];
      const cls = ['trend-col'];
      if (mo === m) cls.push('trend-cur');
      if (tot <= 0) cls.push('trend-col-none');
      const tip = tot > 0 ? `${mo}월 지출 ${won(tot)}` : `${mo}월 지출 없음`;

      let inner;
      if (tot > 0) {
        const h = scale(tot);
        // segs 순서 = 큰 카테고리부터. column-reverse 라서 첫 번째가 맨 아래에 놓인다.
        const parts = segs
          .filter((s) => s.vals[mo] > 0)
          .map((s) => `<i class="trend-seg" data-h="${scale(s.vals[mo])}" style="height:0;background:${esc(s.color)}" title="${esc(s.name)} ${esc(won(s.vals[mo]))}"></i>`)
          .join('');
        inner = `<span class="trend-track">`
          + `<span class="trend-stack" data-h="${h}" style="height:0">${parts}</span>`
          + `<span class="trend-val" style="bottom:${h + 4}px">${compact(tot)}</span>`
          + `</span>`;
      } else {
        inner = '<span class="trend-track"><span class="trend-none"></span></span>';
      }
      cols += `<button type="button" class="${cls.join(' ')}" data-y="${y}" data-month="${mo}" aria-label="${esc(tip)}" title="${esc(tip)}">`
        + `${inner}<span class="trend-mlabel">${mo}월</span></button>`;
    }
    const legend = segs.map((s) =>
      `<li class="trend-key"><i class="trend-dot" style="background:${esc(s.color)}"></i>${esc(s.name)}</li>`).join('');
    return `<div class="trend-chart">${cols}</div><ul class="trend-legend">${legend}</ul>`;
  }

  function buildTable(m, monthTot, cats) {
    const months = [];
    for (let mo = 1; mo <= 12; mo++) if (monthTot[mo] > 0) months.push(mo);
    const prevM = m > 1 ? m - 1 : 0;   // 0이면 지난달 없음 (1월)

    const cellFor = (v, isCur) => {
      const cls = isCur ? ' class="trend-cur"' : '';
      return `<td${cls}>${v > 0 ? fmt(v) : '<span class="trend-blank">·</span>'}</td>`;
    };
    const head = months
      .map((mo) => `<th scope="col"${mo === m ? ' class="trend-cur"' : ''}>${mo}월</th>`)
      .join('');
    const body = cats.map((c) =>
      `<tr><th scope="row" class="trend-name">${esc(label(c.key))}</th>`
      + months.map((mo) => cellFor(c.vals[mo], mo === m)).join('')
      + `<td class="trend-chg">${cmpCell(c.vals[m], c.vals[prevM])}</td></tr>`).join('');
    const total = `<tr class="trend-total"><th scope="row" class="trend-name">합계</th>`
      + months.map((mo) => cellFor(monthTot[mo], mo === m)).join('')
      + `<td class="trend-chg">${cmpCell(monthTot[m], monthTot[prevM])}</td></tr>`;

    return `<div class="trend-table-wrap"><table class="trend-table">`
      + `<thead><tr><th scope="col" class="trend-name">카테고리</th>${head}<th scope="col">지난달 대비</th></tr></thead>`
      + `<tbody>${body}${total}</tbody></table></div>`;
  }

  // 막대가 0에서 목표 높이로 자라도록: 그린 뒤 두 프레임 후 높이를 준다 (CSS transition이 적용됨)
  function grow() {
    const els = card.querySelectorAll('[data-h]');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      els.forEach((el) => { el.style.height = el.dataset.h + 'px'; });
    }));
  }

  // ---------- 화면 그리기 ----------
  function render(ev) {
    if (!ev) return;
    const y = Number(ev.y);
    const m = Number(ev.m);
    const colors = ev.colors instanceof Map ? ev.colors : new Map();
    const all = (window.Ledger.state && window.Ledger.state.rows) || [];
    const { monthTot, cats } = buildData(all, y);
    const yearTotal = monthTot.reduce((a, b) => a + b, 0);

    let html = `<div class="card-head"><h3>${y}년 월별 추세</h3><span class="muted small">달을 누르면 그 달로 이동해요</span></div>`;
    if (yearTotal <= 0) {
      html += `<p class="trend-empty muted">${y}년 지출 기록이 쌓이면 여기에 추세가 나타나요.</p>`;
    } else {
      // 상위 5개는 따로, 나머지는 '기타'로 묶는다 (카테고리가 5개 이하면 기타 없음)
      const segs = cats.slice(0, TOP_N).map((c) => ({
        name: label(c.key),
        color: colors.get(c.key) || FALLBACK_COLOR,
        vals: c.vals,
      }));
      const rest = cats.slice(TOP_N);
      if (rest.length) {
        const vals = Array(13).fill(0);
        rest.forEach((c) => c.vals.forEach((v, i) => { vals[i] += v; }));
        segs.push({ name: '기타', color: OTHER_COLOR, vals });
      }
      html += buildChart(y, m, monthTot, segs, colors);
      html += buildTable(m, monthTot, cats);
    }

    card.innerHTML = html;
    card.hidden = false;
    grow();
  }

  // 달 칸을 누르면 그 달로 이동 (카드에 한 번만 연결)
  card.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-month]');
    if (!btn || !window.Ledger) return;
    window.Ledger.goMonth(Number(btn.dataset.y), Number(btn.dataset.month));
  });
  window.Ledger.on('render', render);
})();
