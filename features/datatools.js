// 데이터 관리 (백업·복원·카테고리 정리·기록 지우기) — features/datatools.js
(function () {
  'use strict';
  var root = document.getElementById('dataCard');
  if (!window.Ledger || !root) return;

  function L() { return window.Ledger; }
  var MAX_BYTES = 5 * 1024 * 1024;
  var MAX_ROWS = 20000;
  var KEY_RE = /^[a-z][a-zA-Z0-9_]{0,39}$/;

  var view = { y: 0, m: 0, rows: [] };
  var busy = false;

  /* ---------- 화면 뼈대 (한 번만 만든다) ---------- */
  root.innerHTML =
    '<div class="card-head"><h3>데이터 관리</h3></div>' +
    '<p class="dt-stats" data-dt="stats"></p>' +

    '<div class="dt-sec">' +
      '<h4>백업</h4>' +
      '<p class="dt-note">기록과 설정을 파일 하나로 내려받아 보관해요.</p>' +
      '<div class="dt-row"><button class="btn gold small" type="button" data-dt="backup">백업 파일 저장</button></div>' +
    '</div>' +

    '<div class="dt-sec">' +
      '<h4>복원</h4>' +
      '<p class="dt-note">백업 파일을 고르면 새로운 기록만 추가해요. 이미 있는 기록은 건너뛰어요.</p>' +
      '<div class="dt-row">' +
        '<label class="btn ghost small dt-file" data-dt="filelabel">백업 파일 고르기' +
          '<input type="file" accept=".json,application/json" data-dt="file"></label>' +
      '</div>' +
      '<label class="dt-check"><input type="checkbox" data-dt="withSettings"> ' +
        '<span>설정(예산·목표·고정 항목)도 함께 복원 — 지금 설정을 덮어써요</span></label>' +
    '</div>' +

    '<div class="dt-sec">' +
      '<h4>카테고리 정리</h4>' +
      '<p class="dt-note">카테고리 이름을 바꾸거나, 이미 있는 이름을 쓰면 하나로 합쳐요. 예산과 고정 항목도 함께 바뀌어요.</p>' +
      '<div class="dt-row">' +
        '<select data-dt="oldCat" aria-label="바꿀 카테고리"></select>' +
        '<input type="text" maxlength="20" list="catList" placeholder="새 이름" data-dt="newCat" aria-label="새 카테고리 이름">' +
        '<button class="btn ghost small" type="button" data-dt="rename">이름 바꾸기 · 합치기</button>' +
      '</div>' +
    '</div>' +

    '<div class="dt-sec dt-danger-zone">' +
      '<h4>기록 지우기</h4>' +
      '<p class="dt-warn">지운 기록은 되돌릴 수 없어요. 먼저 백업 파일을 저장해 두세요.</p>' +
      '<div class="dt-row"><button class="btn small dt-danger" type="button" data-dt="delMonth"></button></div>' +
      '<div class="dt-row">' +
        '<input type="text" placeholder="지우기" autocomplete="off" data-dt="confirmWord" aria-label="모든 기록 지우기 확인 단어">' +
        '<button class="btn small dt-danger" type="button" data-dt="delAll"></button>' +
      '</div>' +
      '<p class="dt-note">모든 기록을 지우려면 칸에 <strong>지우기</strong>를 입력하세요. 기록만 지우고, 예산·목표 같은 설정은 그대로 남아요.</p>' +
    '</div>';
  root.hidden = false;

  function q(name) { return root.querySelector('[data-dt="' + name + '"]'); }
  var el = {
    stats: q('stats'), backup: q('backup'), file: q('file'), withSettings: q('withSettings'),
    oldCat: q('oldCat'), newCat: q('newCat'), rename: q('rename'),
    delMonth: q('delMonth'), confirmWord: q('confirmWord'), delAll: q('delAll'),
  };

  /* ---------- 도우미 ---------- */
  function allRows() { return L().state.rows || []; }
  function fail(what, e) { L().toast(what + ' 못했어요: ' + (e && e.message ? e.message : e)); }

  // 핵심 코드와 같은 방식으로 다듬는다 (날짜 형식, 금액 반올림, 글자 수 제한)
  function normalize(r) {
    if (!r || typeof r !== 'object') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) return null;
    var amount = Math.round(Number(r.amount));
    var item = String(r.item == null ? '' : r.item).trim().slice(0, 60);
    if (!item || !(amount > 0)) return null;
    return {
      date: String(r.date),
      kind: r.kind === '수입' ? '수입' : '지출',
      item: item,
      amount: amount,
      category: (String(r.category == null ? '' : r.category).trim() || '기타').slice(0, 20),
      payment: String(r.payment == null ? '' : r.payment).trim().slice(0, 20),
    };
  }

  function categoryCounts() {
    var map = {};
    allRows().forEach(function (r) { map[r.category] = (map[r.category] || 0) + 1; });
    return Object.keys(map).sort(function (a, b) { return a.localeCompare(b, 'ko'); })
      .map(function (k) { return [k, map[k]]; });
  }

  function setBusy(on) {
    busy = on;
    root.classList.toggle('dt-busy', on);
    refreshState();
  }

  /* ---------- 동적 부분만 갱신 ---------- */
  function monthIds() {
    var prefix = view.y + '-' + L().pad(view.m) + '-';
    return allRows().filter(function (r) { return String(r.date).indexOf(prefix) === 0; })
      .map(function (r) { return r.id; });
  }

  function refreshState() {
    var rows = allRows();
    var n = rows.length;
    if (n) {
      var dates = rows.map(function (r) { return r.date; }).sort();
      el.stats.textContent = '기록 ' + n + '건 · ' + dates[0] + ' ~ ' + dates[dates.length - 1];
    } else {
      el.stats.textContent = '아직 기록이 없어요';
    }

    var cats = categoryCounts();
    var sig = JSON.stringify(cats);
    if (el.oldCat.getAttribute('data-sig') !== sig) {
      var prev = el.oldCat.value;
      if (!cats.length) {
        el.oldCat.innerHTML = '<option value="">카테고리가 없어요</option>';
      } else {
        el.oldCat.innerHTML = cats.map(function (c) {
          return '<option value="' + L().esc(c[0]) + '">' + L().esc(c[0]) + ' (' + c[1] + '건)</option>';
        }).join('');
        if (prev && cats.some(function (c) { return c[0] === prev; })) el.oldCat.value = prev;
      }
      el.oldCat.setAttribute('data-sig', sig);
    }

    var mCount = monthIds().length;
    el.delMonth.textContent = view.y + '년 ' + view.m + '월 기록 지우기 (' + mCount + '건)';
    el.delAll.textContent = '모든 기록 지우기 (' + n + '건)';

    el.backup.disabled = busy;
    el.file.disabled = busy;
    el.oldCat.disabled = busy || !cats.length;
    el.newCat.disabled = busy || !cats.length;
    el.rename.disabled = busy || !cats.length;
    el.delMonth.disabled = busy || mCount === 0;
    el.confirmWord.disabled = busy || n === 0;
    el.delAll.disabled = busy || n === 0 || el.confirmWord.value !== '지우기';
  }

  L().on('render', function (info) {
    if (info) { view.y = info.y; view.m = info.m; view.rows = info.rows || []; }
    refreshState();
  });

  /* ---------- 1. 백업 ---------- */
  function doBackup() {
    try {
      var data = {
        app: 'ledger',
        version: 1,
        exportedAt: new Date().toISOString(),
        rows: allRows().map(function (r) {
          return { date: r.date, kind: r.kind, item: r.item, amount: r.amount, category: r.category, payment: r.payment || '' };
        }),
        settings: L().allSettings(),
      };
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var t = new Date();
      var name = '가계부_백업_' + t.getFullYear() + '-' + L().pad(t.getMonth() + 1) + '-' + L().pad(t.getDate()) + '.json';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      L().toast('백업 파일을 저장했어요');
    } catch (e) { fail('백업 파일을 저장하지', e); }
  }

  /* ---------- 2. 복원 ---------- */
  function isPlain(v) { return v !== null && typeof v === 'object'; }

  function onFile() {
    var file = el.file.files && el.file.files[0];
    if (!file) return;
    if (file.size > MAX_BYTES) {
      el.file.value = '';
      L().toast('파일이 너무 커요 (5MB 이하만 가능해요)');
      return;
    }
    setBusy(true);
    var reader = new FileReader();
    reader.onerror = function () {
      el.file.value = '';
      setBusy(false);
      L().toast('파일을 읽지 못했어요');
    };
    reader.onload = function () { restore(String(reader.result)); };
    reader.readAsText(file);
  }

  async function restore(text) {
    try {
      var data;
      try { data = JSON.parse(text); } catch (e) { L().toast('백업 파일이 아니에요 (읽을 수 없는 파일이에요)'); return; }
      if (!isPlain(data) || Array.isArray(data) || data.app !== 'ledger' || !Array.isArray(data.rows)) {
        L().toast('가계부 백업 파일이 아니에요');
        return;
      }
      if (data.rows.length > MAX_ROWS) {
        L().toast('기록이 너무 많아요 (' + MAX_ROWS.toLocaleString('ko-KR') + '건 이하만 가능해요)');
        return;
      }
      var rows = data.rows.map(normalize).filter(Boolean);
      var have = new Set(allRows().map(function (r) { return L().rowSig(r); }));
      var seen = new Set();
      var fresh = 0;
      rows.forEach(function (r) {
        var s = L().rowSig(r);
        if (!have.has(s)) fresh++;
        seen.add(s);
      });

      var withSet = el.withSettings.checked;
      var setKeys = [];
      if (withSet && isPlain(data.settings) && !Array.isArray(data.settings)) {
        Object.keys(data.settings).forEach(function (k) {
          if (KEY_RE.test(k) && isPlain(data.settings[k])) setKeys.push(k);
        });
      }

      var msg = '기록 ' + rows.length + '건 중 새로운 ' + fresh + '건을 추가할까요?';
      if (withSet) {
        msg += setKeys.length
          ? '\n\n설정 ' + setKeys.length + '개(' + setKeys.join(', ') + ')를 지금 설정 위에 덮어써요.'
          : '\n\n파일에 복원할 설정이 없어요.';
      }
      if (!rows.length && !setKeys.length) { L().toast('복원할 내용이 없어요'); return; }
      if (!window.confirm(msg)) return;

      var added = 0, restored = 0;
      if (rows.length) added = await L().addRows(rows);
      for (var i = 0; i < setKeys.length; i++) {
        await L().settings.set(setKeys[i], data.settings[setKeys[i]]);
        restored++;
      }
      L().toast('기록 ' + added + '건을 추가했어요' + (withSet ? ' · 설정 ' + restored + '개를 복원했어요' : ''));
    } catch (e) {
      fail('복원하지', e);
    } finally {
      el.file.value = '';
      setBusy(false);
    }
  }

  /* ---------- 3. 카테고리 정리 ---------- */
  async function doRename() {
    var oldName = el.oldCat.value;
    var newName = el.newCat.value.trim().slice(0, 20);
    if (!oldName) { L().toast('바꿀 카테고리를 먼저 골라 주세요'); return; }
    if (!newName) { L().toast('새 이름을 입력해 주세요'); el.newCat.focus(); return; }
    if (newName === oldName) { L().toast('지금 이름과 달라야 해요'); el.newCat.focus(); return; }

    var ids = allRows().filter(function (r) { return r.category === oldName; }).map(function (r) { return r.id; });
    var exists = allRows().some(function (r) { return r.category === newName; });
    var msg = exists
      ? "'" + oldName + "' " + ids.length + "건을 이미 있는 '" + newName + "'과(와) 합칠까요?\n두 카테고리가 하나로 합쳐져요."
      : "'" + oldName + "' " + ids.length + "건의 이름을 '" + newName + "'(으)로 바꿀까요?";
    if (!window.confirm(msg)) return;

    setBusy(true);
    try {
      var n = await L().updateRows(ids, { category: newName });

      var budget = L().settings.get('budget', null);
      if (budget && typeof budget === 'object' && budget.cats && typeof budget.cats === 'object' &&
          Object.prototype.hasOwnProperty.call(budget.cats, oldName)) {
        var nb = JSON.parse(JSON.stringify(budget));
        if (!Object.prototype.hasOwnProperty.call(nb.cats, newName)) nb.cats[newName] = nb.cats[oldName];
        delete nb.cats[oldName];
        await L().settings.set('budget', nb);
      }

      var rec = L().settings.get('recurring', null);
      if (Array.isArray(rec) && rec.some(function (t) { return t && t.category === oldName; })) {
        var nr = rec.map(function (t) {
          if (t && t.category === oldName) { var c = Object.assign({}, t); c.category = newName; return c; }
          return t;
        });
        await L().settings.set('recurring', nr);
      }

      // 카드 내역 가져오기가 기억해 둔 "가맹점 → 카테고리"도 새 이름으로 바꾼다
      var mc = L().settings.get('merchantCats', null);
      if (mc && typeof mc === 'object' && Object.keys(mc).some(function (k) { return mc[k] === oldName; })) {
        var nm = {};
        Object.keys(mc).forEach(function (k) { nm[k] = mc[k] === oldName ? newName : mc[k]; });
        await L().settings.set('merchantCats', nm);
      }

      el.newCat.value = '';
      L().toast(n + "건을 '" + newName + "'(으)로 바꿨어요");
    } catch (e) {
      fail('카테고리를 바꾸지', e);
    } finally {
      setBusy(false);
    }
  }

  /* ---------- 4. 기록 지우기 ---------- */
  async function removeIds(ids) {
    setBusy(true);
    try {
      var n = await L().removeRows(ids);
      L().toast(n + '건을 지웠어요');
    } catch (e) {
      fail('기록을 지우지', e);
    } finally {
      el.confirmWord.value = '';
      setBusy(false);
    }
  }

  function doDelMonth() {
    var ids = monthIds();
    if (!ids.length) return;
    if (!window.confirm(view.y + '년 ' + view.m + '월 기록 ' + ids.length + '건을 지울까요?\n지운 기록은 되돌릴 수 없어요.')) return;
    removeIds(ids);
  }

  function doDelAll() {
    if (el.confirmWord.value !== '지우기') return;
    var ids = allRows().map(function (r) { return r.id; });
    if (!ids.length) return;
    if (!window.confirm('모든 기록 ' + ids.length + '건을 지울까요?\n지운 기록은 되돌릴 수 없어요. (설정은 그대로 남아요)')) return;
    removeIds(ids);
  }

  /* ---------- 이벤트 (한 번만 연결) ---------- */
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-dt]');
    if (!b || b.disabled || busy) return;
    var k = b.getAttribute('data-dt');
    if (k === 'backup') doBackup();
    else if (k === 'rename') doRename();
    else if (k === 'delMonth') doDelMonth();
    else if (k === 'delAll') doDelAll();
  });
  root.addEventListener('change', function (e) {
    if (e.target === el.file) onFile();
  });
  root.addEventListener('input', function (e) {
    if (e.target === el.confirmWord) refreshState();
  });

  refreshState();
})();
