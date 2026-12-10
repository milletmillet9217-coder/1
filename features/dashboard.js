// 월별 대시보드 — features/dashboard.js
// 위쪽 메뉴(대시보드·입력·내역 조회·예산·달력·분석·연말 결산)를 전환하고,
// 대시보드 메뉴에서는 선택한 달의 요약·카테고리 막대·거래 표를 그린다.
(function () {
  'use strict';
  var L = window.Ledger;
  var root = document.getElementById('dashboardView');
  var tabs = document.querySelector('.view-tabs');
  var main = document.getElementById('appView');
  if (!L || !root || !tabs || !main) return;

  var KEY = 'ledger.view';
  var last = null;   // 가장 최근 render 내용
  var cat = null;    // 표에서 골라 보는 카테고리

  /* ---------- 메뉴 전환 ---------- */
  // 메뉴마다 보여 줄 화면 조각 (main 바로 아래 요소들)
  var VIEWS = {
    dashboard: ['#dashboardView'],
    entry: ['.summary', '.grid:not(.even)', '#cardCard', '#recurringCard'],
    list: ['.summary', '.list-card'],
    search: ['#searchCard'],
    budget: ['#budgetCard', '#goalsCard'],
    calendar: ['.grid.even', '#trendsCard'],
    year: ['.year-card', '.wrap'],
    settings: ['#dataCard'],
  };
  var view = 'dashboard';
  function currentView() { return view; }

  function setView(next, remember) {
    if (!VIEWS[next]) next = 'dashboard';
    view = next;
    var show = VIEWS[next];
    Array.prototype.forEach.call(main.children, function (el) {
      if (el.matches('.month-nav, .view-tabs')) return;
      el.classList.toggle('view-off', !show.some(function (sel) { return el.matches(sel); }));
    });
    tabs.querySelectorAll('.view-tab').forEach(function (b) {
      var on = b.getAttribute('data-view') === next;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    if (remember) {
      try { localStorage.setItem(KEY, next); } catch (e) { /* 무시 */ }
      try { history.replaceState(null, '', '#' + next); } catch (e) { /* 무시 */ }
    }
    if (next === 'dashboard') draw();
  }

  /* ---------- 그리기 ---------- */
  function num(n) { return Math.round(n).toLocaleString('ko-KR'); }

  function draw() {
    if (!last || currentView() !== 'dashboard') return;
    var y = last.y, m = last.m;
    var rows = last.rows;
    var exps = rows.filter(function (r) { return r.kind === '지출'; });
    var total = L.sum(rows, '지출');
    var income = L.sum(rows, '수입');
    var count = exps.length;
    var avg = count ? total / count : 0;
    var cats = L.byCategory(rows);
    var max = cats.length ? cats[0][1] : 0;
    if (cat && !rows.some(function (r) { return r.category === cat; })) cat = null;

    // 달 고르기 (기록이 있는 달은 진하게)
    var totals = L.yearTotals(y);
    var has = {};
    L.state.rows.forEach(function (r) { if (r.date.slice(0, 4) === String(y)) has[Number(r.date.slice(5, 7))] = 1; });
    var chips = '';
    for (var i = 1; i <= 12; i++) {
      chips += '<button type="button" class="dash-month' + (i === m ? ' on' : '') + (has[i] ? '' : ' none') +
        '" data-m="' + i + '" title="' + i + '월 지출 ' + L.won(totals[i - 1]) + '">' + i + '월</button>';
    }

    var html = '<p class="dash-kicker">월별 대시보드 · ' + y + '년</p>' +
      '<h3 class="dash-title">' + m + '월 가계 지출</h3>' +
      '<div class="dash-months" aria-label="달 고르기">' + chips + '</div>' +
      '<div class="dash-tiles">' +
      tile('총지출', L.won(total)) + tile('지출 건수', count + '건') + tile('건당 평균', L.won(avg)) +
      '</div>';

    if (!rows.length) {
      html += '<p class="dash-empty">' + m + '월에는 기록이 없어요. 위에서 다른 달을 고르거나, "입력" 메뉴에서 기록을 남겨 보세요.</p>';
      root.innerHTML = html;
      return;
    }

    // 카테고리별 지출 막대
    html += '<div class="dash-body"><div class="dash-cats"><h4>카테고리별 지출 <small>원</small></h4>';
    if (cats.length) {
      html += '<ul class="dash-bars">';
      cats.forEach(function (c, idx) {
        html += '<li><button type="button" class="dash-bar' + (idx === 0 ? ' top' : '') + (cat === c[0] ? ' picked' : '') +
          '" data-cat="' + L.esc(c[0]) + '" title="눌러서 이 카테고리 거래만 보기">' +
          '<span class="dash-bar-name">' + L.esc(c[0]) + '</span>' +
          '<span class="dash-bar-track"><span class="dash-bar-fill" style="width:' + Math.max((c[1] / max) * 100, 2).toFixed(1) + '%"></span></span>' +
          '<span class="dash-bar-amt">' + num(c[1]) + '</span></button></li>';
      });
      html += '</ul>';
    } else {
      html += '<p class="dash-muted">이 달에는 지출이 없어요.</p>';
    }
    html += '</div>';

    // 거래 내역 표
    var shown = rows.filter(function (r) { return !cat || r.category === cat; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    html += '<div class="dash-tx"><h4>거래 내역 <small>' + (cat ? L.esc(cat) + ' ' : '전체 ') + shown.length + '건</small>' +
      (cat ? '<button type="button" class="dash-clear" data-clear>전체 보기</button>' : '') + '</h4>' +
      '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' +
      '<th>날짜</th><th>구분</th><th>항목</th><th class="r">금액(원)</th><th>카테고리</th><th>결제수단</th>' +
      '</tr></thead><tbody>';
    shown.forEach(function (r) {
      html += '<tr><td class="d">' + r.date.slice(5) + '</td><td>' + L.esc(r.kind) + '</td><td>' + L.esc(r.item) +
        '</td><td class="r' + (r.kind === '수입' ? ' inc' : '') + '">' + num(r.amount) + '</td><td>' + L.esc(r.category) +
        '</td><td>' + L.esc(r.payment || '') + '</td></tr>';
    });
    html += '</tbody></table></div></div></div>';

    html += '<p class="dash-foot">' + y + '년 ' + m + '월 · 기록 ' + rows.length + '건' +
      (income > 0 ? ' · 수입 ' + L.won(income) + ' · 남은 돈 ' + L.won(income - total) : '') + '</p>';
    root.innerHTML = html;
  }

  function tile(label, value) {
    return '<div class="dash-tile"><p class="dash-tile-k">' + label + '</p><p class="dash-tile-v">' + value + '</p></div>';
  }

  /* ---------- 이벤트 (한 번만 연결) ---------- */
  tabs.addEventListener('click', function (e) {
    var b = e.target.closest('.view-tab');
    if (b) setView(b.getAttribute('data-view'), true);
  });

  root.addEventListener('click', function (e) {
    var mBtn = e.target.closest('.dash-month');
    if (mBtn) { cat = null; L.goMonth(L.state.y, Number(mBtn.getAttribute('data-m'))); return; }
    if (e.target.closest('[data-clear]')) { cat = null; draw(); return; }
    var bar = e.target.closest('.dash-bar');
    if (bar) {
      var c = bar.getAttribute('data-cat');
      cat = cat === c ? null : c;
      draw();
    }
  });

  var prevYm = '';
  L.on('render', function (payload) {
    var ym = payload.y + '-' + payload.m;
    if (ym !== prevYm) { cat = null; prevYm = ym; }
    last = payload;
    draw();
  });

  // 다른 기능이 메뉴를 바꿀 수 있게 창구에 올려 둔다
  L.setView = function (name) { setView(name, true); };

  // 다른 메뉴에서 날짜·카테고리를 골라 "그것만 보기"를 하면 내역 조회 메뉴로 넘어간다
  var origSetDay = L.setDay, origSetCategory = L.setCategory;
  L.setDay = function (date) {
    origSetDay(date);
    if (L.state.filterDay) setView('list', true);
  };
  L.setCategory = function (c) {
    origSetCategory(c);
    if (L.state.filterCat) setView('list', true);
  };

  // 내역에서 "수정"을 누르면 입력 메뉴로 넘어가 그 기록을 고칠 수 있게 한다
  main.addEventListener('click', function (e) {
    if (!e.target.closest('#list button[data-act="edit"]')) return;
    setView('entry', true);
    var form = document.getElementById('entryForm');
    if (form) {
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (form.item) form.item.focus({ preventScroll: true });
    }
  });

  // 처음 열 때: 주소 끝의 #메뉴이름 → 지난번에 보던 메뉴 → 대시보드 순으로 정한다
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* 무시 */ }
  var fromHash = location.hash.replace('#', '');
  setView(VIEWS[fromHash] ? fromHash : (VIEWS[saved] ? saved : 'dashboard'), false);
})();
