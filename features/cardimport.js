// 카드 내역 가져오기 (카드 명세서 파일·승인 문자 → 기록) — features/cardimport.js
(function () {
  'use strict';
  var card = document.getElementById('cardCard');
  if (!window.Ledger || !card) return;

  var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  var MAX_BYTES = 10 * 1024 * 1024;
  var MAX_ROWS = 1000;
  var MAX_LEARNED = 500;
  var SAMPLE = '[Web발신]\n신한카드(1234) 승인 홍길동 12,500원 일시불 12/08 12:30 스타벅스';

  function L() { return window.Ledger; }
  function esc(s) { return L().esc(String(s == null ? '' : s)); }
  function P() { return window.LedgerCardParse; }

  var mode = 'idle';      // 'idle' | 'preview'
  var pasteOpen = false;
  var pasteText = '';
  var message = '';       // 카드 안에 보여 주는 안내·오류 문장
  var busy = false;
  var pv = null;          // 미리보기 상태

  /* ---------- 순수 도우미 (테스트용으로만 아래 _test 에 담는다) ---------- */
  function dupKey(r, keyFn) { return [r.date, r.kind, Number(r.amount), keyFn(r.item)].join('|'); }

  // 같은 날짜·구분·금액·가게가 가계부에 있으면 그 개수만큼만 "이미 있음" 으로 표시한다.
  // 돌려주는 값: 이미 있는 줄의 번호(index) 집합
  function findDuplicates(ledgerRows, fileRows, keyFn) {
    var have = {};
    (ledgerRows || []).forEach(function (r) {
      var k = dupKey(r, keyFn);
      have[k] = (have[k] || 0) + 1;
    });
    var dups = new Set();
    fileRows.forEach(function (r, i) {
      var k = dupKey(r, keyFn);
      if (have[k] > 0) { have[k]--; dups.add(i); }
    });
    return dups;
  }

  // 가게 → 카테고리 기억표. 최근에 쓴 것이 뒤로 가고, 500개를 넘으면 오래된 것부터 지운다.
  function updateLearned(learned, entries, max) {
    var out = {};
    Object.keys(learned || {}).forEach(function (k) { out[k] = learned[k]; });
    entries.forEach(function (e) {
      if (!e[0]) return;
      delete out[e[0]];
      out[e[0]] = e[1];
    });
    var keys = Object.keys(out);
    for (var i = 0; i < keys.length - max; i++) delete out[keys[i]];
    return out;
  }

  function groupReasons(skipped) {
    var counts = {}, order = [];
    (skipped || []).forEach(function (s) {
      var r = (s && s.reason) || '읽을 수 없는 줄';
      if (!(r in counts)) { counts[r] = 0; order.push(r); }
      counts[r]++;
    });
    return order.map(function (r) { return { reason: r, n: counts[r] }; });
  }

  function mostCommon(list) {
    var c = {}, best = '', n = 0;
    list.forEach(function (v) {
      if (!v) return;
      c[v] = (c[v] || 0) + 1;
      if (c[v] > n) { n = c[v]; best = v; }
    });
    return best;
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + L().pad(d.getMonth() + 1) + '-' + L().pad(d.getDate());
  }

  function mkey(item) {
    try { var k = P().merchantKey(item); return typeof k === 'string' ? k : ''; } catch (e) { return ''; }
  }

  /* ---------- 가계부 설정·기록 읽기 ---------- */
  function learnedMap() {
    var m = L().settings.get('merchantCats', {});
    return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  }
  function ledgerRows() { return (L().state && L().state.rows) || []; }
  function distinctCats() {
    var seen = {}, out = [];
    ledgerRows().forEach(function (r) {
      if (r.category && !seen[r.category]) { seen[r.category] = 1; out.push(r.category); }
    });
    return out;
  }

  function guess(item, kind) {
    try {
      var g = P().guessCategory(item, { learned: pv ? pv.learned : learnedMap(), history: ledgerRows(), categories: pv ? pv.cats : distinctCats(), kind: kind });
      if (g && typeof g === 'object') return { category: String(g.category || ''), source: g.source || 'none' };
    } catch (e) { /* 추측 실패는 빈 칸으로 */ }
    return { category: '', source: 'none' };
  }

  /* ---------- 첫 화면 ---------- */
  function renderIdle() {
    var ready = !!P();
    card.innerHTML =
      '<div class="card-head"><h3>카드 내역 가져오기</h3></div>' +
      '<p class="ci-help">카드사 앱·홈페이지에서 받은 이용내역 파일을 올리거나, 카드 승인 문자를 붙여넣으면 한 번에 기록해요.</p>' +
      (ready ? '' : '<p class="ci-msg">준비 중이에요. 잠시 뒤에 다시 열어 주세요.</p>') +
      (message && ready ? '<p class="ci-msg" role="status">' + esc(message) + '</p>' : '') +
      '<div class="ci-actions">' +
        '<label class="btn gold small ci-file" data-ci-busy>명세서 파일 고르기' +
          '<input type="file" id="ciFile" accept=".xlsx,.xls,.csv,.txt,.htm,.html" aria-label="명세서 파일 고르기"' + (ready ? '' : ' disabled') + '></label>' +
        '<button class="btn ghost small" type="button" id="ciPasteToggle" aria-expanded="' + pasteOpen + '"' + (ready ? '' : ' disabled') + '>문자·알림 붙여넣기</button>' +
      '</div>' +
      (pasteOpen && ready ?
        '<div class="ci-paste">' +
          '<textarea id="ciPaste" rows="5" aria-label="카드 승인 문자 붙여넣기" placeholder="' + esc(SAMPLE) + '">' + esc(pasteText) + '</textarea>' +
          '<div class="ci-actions">' +
            '<button class="btn gold small" type="button" id="ciRead">읽기</button>' +
            '<button class="btn ghost small" type="button" id="ciPasteClose">닫기</button>' +
          '</div>' +
        '</div>' : '') +
      '<details class="ci-where"><summary>어디서 받나요?</summary><ul>' +
        '<li>카드사 앱이나 홈페이지에서 이용내역 조회 후 엑셀로 저장해요.</li>' +
        '<li>통장 거래내역 파일도 읽을 수 있어요.</li>' +
        '<li>비밀번호가 걸린 명세서 메일 파일은 읽지 못해요.</li>' +
      '</ul></details>';
    applyBusy();
  }

  function applyBusy() {
    card.classList.toggle('ci-busy', busy);
    var els = card.querySelectorAll('button, input, select, textarea');
    for (var i = 0; i < els.length; i++) {
      if (busy) { els[i].setAttribute('data-ci-was', els[i].disabled ? '1' : '0'); els[i].disabled = true; }
      else if (els[i].hasAttribute('data-ci-was')) {
        els[i].disabled = els[i].getAttribute('data-ci-was') === '1';
        els[i].removeAttribute('data-ci-was');
      }
    }
  }

  function setBusy(on) {
    if (on === busy) return;
    if (on) { busy = true; applyBusy(); }
    else { busy = false; applyBusy(); }
  }

  /* ---------- 파일 읽기 ---------- */
  var xlsxPromise = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (xlsxPromise) return xlsxPromise;
    xlsxPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = XLSX_URL;
      s.onload = function () { window.XLSX ? resolve() : reject(new Error('no xlsx')); };
      s.onerror = function () { reject(new Error('load')); };
      document.head.appendChild(s);
    }).catch(function (e) { xlsxPromise = null; throw e; });
    return xlsxPromise;
  }

  function decodeText(bytes) {
    var text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) { text = new TextDecoder('euc-kr').decode(bytes); }
    return text.replace(/^﻿/, '');
  }

  function readBuffer(buf) {
    var b = new Uint8Array(buf);
    var isXlsx = b[0] === 0x50 && b[1] === 0x4B;
    var isXls = b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0;
    if (isXlsx || isXls) return window.XLSX.read(buf, { type: 'array', cellDates: true });
    return window.XLSX.read(decodeText(b), { type: 'string', raw: true });
  }

  async function handleFile(file) {
    if (!file || busy) return;
    message = '';
    if (!P()) { message = '준비 중이에요. 잠시 뒤에 다시 열어 주세요.'; renderIdle(); return; }
    if (file.size > MAX_BYTES) { message = '파일이 너무 커요. 10MB 이하 파일만 읽을 수 있어요.'; renderIdle(); return; }
    setBusy(true);
    try {
      try { await loadXlsx(); }
      catch (e) { message = '파일을 읽는 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'; L().toast(message); return; }
      var buf = await file.arrayBuffer();
      var wb = readBuffer(buf);
      var best = null, firstReason = '';
      var today = todayStr();
      (wb.SheetNames || []).forEach(function (name) {
        try {
          var aoa = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
          var res = P().parseTable(aoa, { today: today, fileName: file.name });
          if (res && res.ok && res.rows && res.rows.length) {
            if (!best || res.rows.length > best.rows.length) best = res;
          } else if (res && !firstReason && res.reason) firstReason = res.reason;
        } catch (e) { /* 이 시트는 건너뜀 */ }
      });
      if (!best) {
        message = firstReason || '이 파일에서 이용내역을 찾지 못했어요. 카드사에서 받은 엑셀(.xlsx·.csv) 파일인지 확인해 주세요.';
        return;
      }
      startPreview(best, 'file');
    } catch (e) {
      message = '파일을 읽지 못했어요. 비밀번호가 걸려 있거나 깨진 파일일 수 있어요.';
    } finally {
      setBusy(false);
      if (mode === 'idle') renderIdle();
    }
  }

  function handleMessages() {
    var ta = card.querySelector('#ciPaste');
    var text = ta ? ta.value : pasteText;
    pasteText = text;
    message = '';
    if (!P()) { message = '준비 중이에요. 잠시 뒤에 다시 열어 주세요.'; renderIdle(); return; }
    var res;
    try { res = P().parseMessages(text, { today: todayStr() }); }
    catch (e) { res = null; }
    if (!res || !res.rows || !res.rows.length) {
      message = '읽을 수 있는 카드 문자를 찾지 못했어요. 이런 모양의 문자를 그대로 붙여넣어 주세요: ' + SAMPLE.replace(/\n/g, ' ');
      renderIdle();
      return;
    }
    startPreview({ rows: res.rows, skipped: res.skipped || [], issuer: mostCommon(res.rows.map(function (r) { return r.issuer; })), type: 'msg' }, 'msg');
  }

  /* ---------- 미리보기 ---------- */
  function startPreview(res, source) {
    var rows = (res.rows || []).slice();
    var capped = rows.length > MAX_ROWS;
    if (capped) rows = rows.slice(0, MAX_ROWS);
    var learned = learnedMap();
    pv = { learned: learned, cats: distinctCats(), rows: [], skipped: res.skipped || [], capped: capped, total: (res.rows || []).length, issuer: res.issuer || '', source: source };
    var dups = findDuplicates(ledgerRows(), rows, mkey);
    var items = rows.map(function (r, i) {
      var g = guess(r.item, r.kind);
      return {
        date: r.date, time: r.time || '', kind: r.kind === '수입' ? '수입' : '지출',
        item: String(r.item || '').slice(0, 60), amount: Math.round(Number(r.amount)),
        category: g.category, source: g.source, edited: false,
        dup: dups.has(i), checked: !dups.has(i), key: mkey(r.item), order: i, issuer: String(r.issuer || '').slice(0, 20),
      };
    });
    items.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.time !== b.time) return a.time < b.time ? 1 : -1;
      return a.order - b.order;
    });
    pv.rows = items;
    var def;
    if (res.type === 'bank') def = '계좌이체';
    else if (source === 'msg') {
      // 문자마다 카드사가 다르면 칸을 비워 두고, 저장할 때 문자에 적힌 카드사 이름을 줄마다 넣는다
      var seen = {};
      rows.forEach(function (r) { if (r.issuer) seen[r.issuer] = 1; });
      pv.mixed = Object.keys(seen).length > 1;
      def = pv.mixed ? '' : (Object.keys(seen)[0] || '신용카드');
    }
    else def = res.issuer || '신용카드';
    pv.payment = def.slice(0, 20);
    mode = 'preview';
    message = '';
    renderPreview();
  }

  function tagFor(r) {
    if (r.dup) return '<span class="ci-tag ci-tag-dup">이미 있음</span>';
    if (r.source === 'learned') return '<span class="ci-tag ci-tag-mem">기억</span>';
    if (r.source === 'none' || r.edited) return '<span class="ci-tag ci-tag-own">직접 입력</span>';
    return '<span class="ci-tag ci-tag-guess">추측</span>';
  }

  function rowHtml(r, i) {
    return '<tr data-i="' + i + '" class="' + (r.dup ? 'ci-dup' : '') + '">' +
      '<td class="ci-c-chk"><input type="checkbox" class="ci-chk" aria-label="' + esc(r.date + ' ' + r.item + ' 넣기') + '"' + (r.checked ? ' checked' : '') + '></td>' +
      '<td class="ci-c-date">' + esc(r.date) + '</td>' +
      '<td class="ci-c-item"><input type="text" class="ci-item" maxlength="60" aria-label="항목" value="' + esc(r.item) + '"></td>' +
      '<td class="ci-c-amt ' + (r.kind === '수입' ? 'ci-inc' : 'ci-exp') + '">' + esc(L().won(r.amount)) + '</td>' +
      '<td class="ci-c-kind"><select class="ci-kind" aria-label="구분">' +
        '<option value="지출"' + (r.kind === '지출' ? ' selected' : '') + '>지출</option>' +
        '<option value="수입"' + (r.kind === '수입' ? ' selected' : '') + '>수입</option></select></td>' +
      '<td class="ci-c-cat"><input type="text" class="ci-cat" maxlength="20" list="catList" aria-label="카테고리" placeholder="기타" value="' + esc(r.category) + '"></td>' +
      '<td class="ci-c-tag">' + tagFor(r) + '</td>' +
      '</tr>';
  }

  function renderPreview() {
    var dupN = pv.rows.filter(function (r) { return r.dup; }).length;
    var skipN = pv.skipped.length;
    var parts = [];
    if (pv.source === 'file' && pv.issuer) parts.push(esc(pv.issuer));
    else if (pv.source === 'msg' && pv.mixed) parts.push('카드 문자');
    else if (pv.source === 'msg' && pv.issuer) parts.push(esc(pv.issuer));
    parts.push(pv.total + '건 읽음');
    if (skipN) parts.push('건너뜀 ' + skipN + '건');
    if (dupN) parts.push('이미 있는 기록 ' + dupN + '건');
    var groups = groupReasons(pv.skipped);
    card.innerHTML =
      '<div class="card-head"><h3>카드 내역 가져오기</h3></div>' +
      '<p class="ci-summary" role="status">' + parts.join(' · ') + '</p>' +
      (groups.length ? '<details class="ci-skipped"><summary>건너뛴 줄 보기</summary><p>' +
        groups.map(function (g) { return esc(g.reason) + ' ' + g.n + '건'; }).join(', ') + '</p></details>' : '') +
      (pv.capped ? '<p class="ci-msg">줄이 너무 많아서 앞의 ' + MAX_ROWS.toLocaleString('ko-KR') + '건만 보여 드려요. 보이는 건만 넣어요.</p>' : '') +
      '<div class="ci-pay"><label>결제수단 <input type="text" id="ciPay" maxlength="20" list="payList"' + (pv.mixed ? ' placeholder="문자에 적힌 카드사 이름"' : '') + ' value="' + esc(pv.payment) + '"></label></div>' +
      '<div class="ci-tools">' +
        '<button class="btn ghost small" type="button" id="ciAll">전체 선택</button>' +
        '<button class="btn ghost small" type="button" id="ciNone">전체 해제</button>' +
      '</div>' +
      '<div class="ci-table-wrap table-wrap"><table class="ci-table"><thead><tr>' +
        '<th class="ci-c-chk"><span class="ci-sr">선택</span></th><th>날짜</th><th>항목</th><th class="ci-c-amt">금액</th><th>구분</th><th>카테고리</th><th></th>' +
      '</tr></thead><tbody>' + pv.rows.map(rowHtml).join('') + '</tbody></table></div>' +
      '<div class="ci-actions ci-foot">' +
        '<button class="btn gold" type="button" id="ciSave"></button>' +
        '<button class="btn ghost" type="button" id="ciCancel">취소</button>' +
      '</div>';
    updateSaveLabel();
    applyBusy();
  }

  function updateSaveLabel() {
    var btn = card.querySelector('#ciSave');
    if (!btn || !pv) return;
    var n = 0, exp = 0, inc = 0;
    pv.rows.forEach(function (r) {
      if (!r.checked) return;
      n++;
      if (r.kind === '수입') inc += r.amount; else exp += r.amount;
    });
    var extra = [];
    if (exp || !inc) extra.push('지출 ' + L().won(exp));
    if (inc) extra.push('수입 ' + L().won(inc));
    btn.textContent = '선택한 ' + n + '건 넣기 (' + extra.join(' · ') + ')';
    if (!busy) btn.disabled = n === 0;
    else btn.setAttribute('data-ci-was', n === 0 ? '1' : '0');
  }

  function rowEl(i) { return card.querySelector('tr[data-i="' + i + '"]'); }
  function refreshTag(i) {
    var tr = rowEl(i);
    if (!tr) return;
    tr.querySelector('.ci-c-tag').innerHTML = tagFor(pv.rows[i]);
  }

  function onRowInput(e) {
    var tr = e.target.closest('tr[data-i]');
    if (!tr || !pv) return;
    var i = Number(tr.getAttribute('data-i'));
    var r = pv.rows[i];
    if (!r) return;
    var t = e.target;
    if (t.classList.contains('ci-item')) {
      r.item = t.value;
    } else if (t.classList.contains('ci-cat')) {
      r.category = t.value;
      r.edited = true;
      r.source = 'none';
      refreshTag(i);
      if (r.key) {
        pv.rows.forEach(function (o, j) {
          if (j === i || o.edited || o.key !== r.key) return;
          o.category = t.value;
          var el = rowEl(j);
          if (el) el.querySelector('.ci-cat').value = t.value;
        });
      }
    }
  }

  function onRowChange(e) {
    var t = e.target;
    var tr = t.closest ? t.closest('tr[data-i]') : null;
    if (!tr || !pv) return;
    var i = Number(tr.getAttribute('data-i'));
    var r = pv.rows[i];
    if (!r) return;
    if (t.classList.contains('ci-chk')) {
      r.checked = t.checked;
      updateSaveLabel();
    } else if (t.classList.contains('ci-kind')) {
      r.kind = t.value === '수입' ? '수입' : '지출';
      var amt = tr.querySelector('.ci-c-amt');
      amt.classList.toggle('ci-inc', r.kind === '수입');
      amt.classList.toggle('ci-exp', r.kind !== '수입');
      if (!r.edited) {
        var g = guess(r.item, r.kind);
        r.category = g.category;
        r.source = g.source;
        tr.querySelector('.ci-cat').value = g.category;
        refreshTag(i);
      }
      updateSaveLabel();
    }
  }

  function setAll(on) {
    if (!pv) return;
    pv.rows.forEach(function (r, i) {
      r.checked = on;
      var el = rowEl(i);
      if (el) el.querySelector('.ci-chk').checked = on;
    });
    updateSaveLabel();
  }

  function cancelPreview() {
    pv = null;
    mode = 'idle';
    message = '';
    renderIdle();
  }

  /* ---------- 저장 ---------- */
  async function save() {
    if (busy || !pv) return;
    var payEl = card.querySelector('#ciPay');
    var payment = (payEl ? payEl.value : pv.payment).trim().slice(0, 20);
    var list = [], picked = [];
    var bad = 0;
    pv.rows.forEach(function (r) {
      if (!r.checked) return;
      var item = String(r.item || '').trim().slice(0, 60);
      if (!item || !(r.amount > 0)) { bad++; return; }
      var cat = String(r.category || '').trim().slice(0, 20);
      list.push({ date: r.date, kind: r.kind, item: item, amount: r.amount, category: cat || '기타', payment: (pv.mixed && !payment) ? (r.issuer || '신용카드') : payment });
      picked.push(r);
    });
    if (!list.length) {
      L().toast(bad ? '항목이 비어 있는 줄이 있어요. 항목을 채워 주세요.' : '넣을 줄을 먼저 골라 주세요.');
      return;
    }
    setBusy(true);
    var added = 0, saved = false, memoryFailed = false;
    try {
      added = await L().addRows(list, { dedupe: false });
      saved = true;
      try {
        var entries = [];
        list.forEach(function (x) {
          if (x.category === '기타') return;
          var k = mkey(x.item);
          if (k) entries.push([k, x.category]);
        });
        if (entries.length) await L().settings.set('merchantCats', updateLearned(learnedMap(), entries, MAX_LEARNED));
      } catch (e) { memoryFailed = true; }
    } catch (e) {
      L().toast('저장하지 못했어요. 잠시 뒤에 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
    if (!saved) return;
    L().toast(added + '건을 넣었어요' + (memoryFailed ? ' (카테고리 기억은 저장하지 못했어요)' : ''));
    var byMonth = {}, topM = '', topN = 0;
    list.forEach(function (x) {
      var m = x.date.slice(0, 7);
      byMonth[m] = (byMonth[m] || 0) + 1;
      if (byMonth[m] > topN) { topN = byMonth[m]; topM = m; }
    });
    pv = null;
    mode = 'idle';
    message = '';
    pasteOpen = false;
    pasteText = '';
    renderIdle();
    if (topM) { try { L().goMonth(Number(topM.slice(0, 4)), Number(topM.slice(5, 7))); } catch (e) { /* 이동 실패는 무시 */ } }
  }

  /* ---------- 이벤트 (한 번만 연결) ---------- */
  card.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || busy) return;
    var id = b.id;
    if (id === 'ciPasteToggle') {
      var ta = card.querySelector('#ciPaste');
      if (ta) pasteText = ta.value;
      pasteOpen = !pasteOpen;
      message = '';
      renderIdle();
      var t2 = card.querySelector('#ciPaste');
      if (t2) t2.focus();
    } else if (id === 'ciPasteClose') {
      pasteOpen = false;
      renderIdle();
    } else if (id === 'ciRead') handleMessages();
    else if (id === 'ciAll') setAll(true);
    else if (id === 'ciNone') setAll(false);
    else if (id === 'ciSave') save();
    else if (id === 'ciCancel') cancelPreview();
  });
  card.addEventListener('change', function (e) {
    if (e.target.id === 'ciFile') {
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      handleFile(f);
    } else if (mode === 'preview') {
      if (e.target.id === 'ciPay') pv.payment = e.target.value.slice(0, 20);
      else onRowChange(e);
    }
  });
  card.addEventListener('input', function (e) {
    if (e.target.id === 'ciPaste') pasteText = e.target.value;
    else if (mode === 'preview') onRowInput(e);
  });
  card.addEventListener('dragover', function (e) {
    if (mode !== 'idle' || busy) return;
    e.preventDefault();
    card.classList.add('ci-drag');
  });
  card.addEventListener('dragleave', function (e) {
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    card.classList.remove('ci-drag');
  });
  card.addEventListener('drop', function (e) {
    card.classList.remove('ci-drag');
    if (mode !== 'idle' || busy) return;
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });

  // 데이터가 바뀔 때: 미리보기는 건드리지 않고, 첫 화면만 가볍게 다시 그린다 (입력 중이면 그대로 둔다)
  L().on('render', function () {
    if (mode !== 'idle' || busy) return;
    var ta = card.querySelector('#ciPaste');
    if (ta && document.activeElement === ta) return;
    if (ta) pasteText = ta.value;
    renderIdle();
  });

  card.hidden = false;
  renderIdle();

  // 테스트용 (window 에는 내보내지 않는다)
  card._ciTest = { findDuplicates: findDuplicates, updateLearned: updateLearned, groupReasons: groupReasons };
})();
