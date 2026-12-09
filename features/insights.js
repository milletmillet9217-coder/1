/* 이번 달 한눈에: 규칙으로 만든 지출 분석 (AI·네트워크 없음) */
(function () {
  'use strict';

  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

  // ---------- 작은 도우미 (순수 함수 안에서 쓰므로 Ledger에 기대지 않음) ----------
  const won = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const b = (text) => `<b>${text}</b>`;
  const pct = (a, base) => (base > 0 ? Math.round((a / base) * 100) : 0);

  // 받침이 있으면 true (한글이 아니면 false)
  function hasBatchim(word) {
    const s = String(word ?? '').trim();
    const code = s.charCodeAt(s.length - 1);
    if (!(code >= 0xAC00 && code <= 0xD7A3)) return false;
    return (code - 0xAC00) % 28 !== 0;
  }
  // 주격 조사만 돌려줌 (이름 자체는 붙이지 않음: 버튼 안의 이름 뒤에 붙이기 위함)
  const particleGa = (w) => (hasBatchim(w) ? '이' : '가');

  const catLabel = (c) => c || '미분류';
  // 카테고리 이름을 누르면 아래 목록이 그 카테고리로 걸러짐 (app.js의 Ledger.setCategory)
  const catBtn = (c) => (c
    ? `<button type="button" class="ins-cat" data-cat="${esc(c)}">${esc(c)}</button>`
    : esc(catLabel(c)));

  // 'YYYY-MM-DD' -> 월, 일, 요일(0=일요일). 시간대 문제를 피하려고 직접 계산
  function parseYMD(s) {
    const [yy, mm, dd] = String(s).split('-').map(Number);
    return { y: yy, m: mm, d: dd, dow: new Date(yy, mm - 1, dd).getDay() };
  }

  const expenseRows = (rows) => (rows || []).filter((r) => r && r.kind === '지출');
  const sumAmt = (list) => list.reduce((a, r) => a + (Number(r.amount) || 0), 0);

  // 카테고리별 지출 합계 (원래 카테고리 이름을 키로 사용)
  function catTotals(list) {
    const map = new Map();
    list.forEach((r) => {
      const k = r.category || '';
      map.set(k, (map.get(k) || 0) + (Number(r.amount) || 0));
    });
    return map;
  }

  // ---------- 1) 한눈에 보기 문장들 ----------
  // rows: 이번 달 기록, prevRows: 지난달 기록, y/m: 보고 있는 달, today: 오늘(Date)
  // 반환: [{ icon, html }] 최대 5개. 지출이 없으면 빈 배열.
  function buildInsights(rows, prevRows, y, m, today) {
    const now = today instanceof Date ? today : new Date();
    const exp = expenseRows(rows);
    const total = sumAmt(exp);
    if (!exp.length || total <= 0) return [];

    const out = [];

    // 1) 가장 많이 쓴 곳
    const cats = [...catTotals(exp).entries()].sort((a, b2) => b2[1] - a[1]);
    const [topKey, topVal] = cats[0];
    out.push({
      icon: '🏆',
      html: `가장 많이 쓴 곳은 ${catBtn(topKey)}${hasBatchim(catLabel(topKey)) ? '이에요' : '예요'}. ${b(won(topVal))}으로 전체의 ${b(pct(topVal, total) + '%')}를 차지해요.`,
    });

    // 2) 지난달과 비교해서 가장 크게 바뀐 카테고리 (10,000원 미만 변화는 무시)
    const prev = expenseRows(prevRows);
    if (sumAmt(prev) > 0) {
      const cur = catTotals(exp);
      const pv = catTotals(prev);
      const keys = new Set([...cur.keys(), ...pv.keys()]);
      let best = null;
      keys.forEach((k) => {
        const c = cur.get(k) || 0;
        const p = pv.get(k) || 0;
        const d = c - p;
        if (Math.abs(d) < 10000) return;
        if (!best || Math.abs(d) > Math.abs(best.d)) best = { k, c, p, d };
      });
      if (best) {
        const name = catLabel(best.k);
        if (best.p === 0) {
          out.push({ icon: '🆕', html: `지난달엔 없던 ${catBtn(best.k)} 지출이 생겼어요 (${b(won(best.c))}).` });
        } else if (best.d > 0) {
          out.push({ icon: '📈', html: `${catBtn(best.k)}${particleGa(name)} 지난달보다 ${b(won(best.d))}(${pct(best.d, best.p)}%) 늘었어요.` });
        } else {
          out.push({ icon: '📉', html: `${catBtn(best.k)}${particleGa(name)} 지난달보다 ${b(won(-best.d))}(${pct(-best.d, best.p)}%) 줄었어요.` });
        }
      }
    }

    // 3) 가장 큰 지출 한 건
    const big = exp.reduce((a, r) => (Number(r.amount) > Number(a.amount) ? r : a), exp[0]);
    const bd = parseYMD(big.date);
    out.push({
      icon: '💸',
      html: `가장 큰 지출은 ${bd.m}월 ${bd.d}일 '${esc(big.item || catLabel(big.category))}' ${b(won(big.amount))}이에요.`,
    });

    // 4) 요일별 패턴 (지출 기록이 5건 이상일 때만)
    if (exp.length >= 5) {
      const byDow = [0, 0, 0, 0, 0, 0, 0];
      exp.forEach((r) => { byDow[parseYMD(r.date).dow] += Number(r.amount) || 0; });
      let top = 0;
      byDow.forEach((v, i) => { if (v > byDow[top]) top = i; });
      out.push({ icon: '📅', html: `${DAYS[top]}요일에 가장 많이 썼어요 (${b(won(byDow[top]))}).` });
    }

    // 5) 지출이 없던 날 (실제 이번 달은 오늘까지, 지난 달은 한 달 전체, 미래 달은 생략)
    const ymNow = now.getFullYear() * 12 + now.getMonth();
    const ymView = y * 12 + (m - 1);
    let days = -1;
    if (ymView === ymNow) days = now.getDate();
    else if (ymView < ymNow) days = new Date(y, m, 0).getDate();
    if (days > 0) {
      const spent = new Set(exp.map((r) => parseYMD(r.date).d));
      let zero = 0;
      for (let d = 1; d <= days; d++) if (!spent.has(d)) zero++;
      if (zero > 0) out.push({ icon: '🌿', html: `지출이 없던 날이 ${b(zero + '일')} 있었어요.` });
    }

    // 6) 돈을 쓴 날의 하루 평균
    const spendDays = new Set(exp.map((r) => r.date)).size;
    if (spendDays > 0) {
      out.push({ icon: '🧾', html: `돈을 쓴 날은 하루 평균 ${b(won(Math.round(total / spendDays)))}을 썼어요.` });
    }

    return out.slice(0, 5);
  }

  // ---------- 2) 결제수단별 지출 ----------
  // 반환: [{ name, amount, pct, width }] (width: 가장 큰 항목 대비 막대 길이 %)
  function buildPayments(rows) {
    const exp = expenseRows(rows);
    const total = sumAmt(exp);
    const map = new Map();
    exp.forEach((r) => {
      const k = String(r.payment || '').trim() || '미입력';
      map.set(k, (map.get(k) || 0) + (Number(r.amount) || 0));
    });
    const list = [...map.entries()].sort((a, b2) => b2[1] - a[1]);
    const max = list.length ? list[0][1] : 0;
    return list.map(([name, v]) => ({
      name,
      amount: v,
      pct: pct(v, total),
      width: max > 0 ? Math.round((v / max) * 1000) / 10 : 0,
    }));
  }

  // 테스트용으로 순수 함수 노출 (화면 동작과는 무관)
  window.LedgerInsights = { buildInsights, buildPayments };

  if (!window.Ledger) return;

  // ---------- 화면 그리기 ----------
  function render(ev) {
    const card = document.getElementById('insightCard');
    if (!card || !ev) return;
    const { y, m, rows } = ev;
    const prevY = m === 1 ? y - 1 : y;
    const prevM = m === 1 ? 12 : m - 1;
    const prevRows = window.Ledger.monthRows(prevY, prevM) || [];

    const hasExp = sumAmt(expenseRows(rows)) > 0;
    let html = '<div class="card-head"><h3>이번 달 한눈에</h3></div>';

    if (!hasExp) {
      html += '<p class="ins-empty muted">이번 달 지출 기록이 쌓이면 여기에 분석이 나타나요.</p>';
    } else {
      const insights = buildInsights(rows, prevRows, y, m, new Date());
      const pays = buildPayments(rows);
      html += '<ul class="ins-list">' + insights.map((i) => `
        <li class="ins-item"><span class="ins-icon" aria-hidden="true">${i.icon}</span><span class="ins-text">${i.html}</span></li>`).join('') + '</ul>';
      html += '<div class="ins-sub">결제수단별</div>';
      html += '<ul class="ins-pays">' + pays.map((p) => `
        <li class="ins-pay">
          <div class="ins-pay-top"><span class="ins-pay-name">${esc(p.name)}</span><span class="ins-pay-amt">${won(p.amount)} · ${p.pct}%</span></div>
          <div class="ins-bar"><span style="width:${p.width}%"></span></div>
        </li>`).join('') + '</ul>';
    }

    card.innerHTML = html;
    card.hidden = false;
  }

  const card = document.getElementById('insightCard');
  // 카테고리 이름을 누르면 목록이 그 카테고리로 걸러짐 (카드 자체에 한 번만 연결)
  if (card) {
    card.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('[data-cat]');
      if (btn && btn.dataset.cat) window.Ledger.setCategory(btn.dataset.cat);
    });
  }
  window.Ledger.on('render', render);
})();
