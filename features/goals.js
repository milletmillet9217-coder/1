// 저축 목표 — features/goals.js
(function () {
  'use strict';
  var L = window.Ledger;
  var root = document.getElementById('goalsCard');
  if (!L || !root) return;

  var DAY = 24 * 60 * 60 * 1000;
  var NAME_MAX = 30;

  var editing = false; // 추가/수정 폼이 열려 있으면 다시 그리지 않는다
  var editId = null;   // 수정 중인 목표 id (추가 중이면 null)
  var saving = false;

  /* ---------- 읽기 도우미 ---------- */
  function num(v) { v = Number(v); return isFinite(v) && v > 0 ? Math.floor(v) : 0; }
  function parseAmt(s) { return num(String(s == null ? '' : s).replace(/[^\d]/g, '')); }
  function fmt(n) { return n ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''; }
  function pct(saved, target) { return Math.round((saved / target) * 100); }
  function fillWidth(saved, target) { return Math.min(100, (saved / target) * 100).toFixed(1); }

  function newId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  // 'YYYY-MM-DD' 를 실제 있는 날짜인지 확인해 Date 로 돌려준다. 아니면 null.
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  // 오늘부터 기한까지 남은 날 수 (지났으면 음수). 기한이 없으면 null.
  function daysLeft(due) {
    var d = parseDate(due);
    if (!d) return null;
    var t = new Date();
    t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / DAY);
  }

  // 저장된 값을 안전하게 읽는다. 쓸 수 없는 항목은 버린다.
  function readGoals() {
    var raw = L.settings.get('goals', []);
    if (!Array.isArray(raw)) return [];
    var out = [];
    var seen = {};
    raw.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      var id = typeof g.id === 'string' ? g.id.trim() : '';
      var name = typeof g.name === 'string' ? g.name.trim().slice(0, NAME_MAX) : '';
      var target = num(g.target);
      if (!id || !name || !target || seen[id]) return;
      seen[id] = true;
      out.push({
        id: id,
        name: name,
        target: target,
        saved: num(g.saved),
        due: parseDate(g.due) ? String(g.due) : ''
      });
    });
    return out;
  }

  function findGoal(goals, id) {
    for (var i = 0; i < goals.length; i++) if (goals[i].id === id) return goals[i];
    return null;
  }

  // 모으기 금액 칸에 이미 입력한 내용이 있는지 (있으면 다시 그리지 않는다)
  function typing() {
    var ins = root.querySelectorAll('input[data-goal-amt]');
    for (var i = 0; i < ins.length; i++) if (String(ins[i].value).trim() !== '') return true;
    return false;
  }

  /* ---------- 보기 화면 ---------- */
  function head(withAdd) {
    return '<div class="card-head"><h3>저축 목표</h3>' +
      (withAdd ? '<button class="btn ghost small" type="button" data-goal="add">목표 추가</button>' : '') +
      '</div>';
  }

  function tileHtml(g) {
    var done = g.saved >= g.target;
    var p = pct(g.saved, g.target);
    var name = L.esc(g.name);
    var id = L.esc(g.id);
    var html = '<article class="goal-tile' + (done ? ' goal-done' : '') + '">' +
      '<p class="goal-name">' + name + '</p>' +
      '<p class="goal-nums">' + L.won(g.saved) + ' / ' + L.won(g.target) + ' (' + p + '%)</p>' +
      '<div class="goal-track" role="progressbar" aria-label="' + name + '" aria-valuemin="0" aria-valuemax="' +
      g.target + '" aria-valuenow="' + Math.min(g.saved, g.target) + '">' +
      '<div class="goal-fill" style="width:' + fillWidth(g.saved, g.target) + '%"></div></div>';

    if (done) {
      html += '<p class="goal-remain goal-reached">🎉 목표 달성!</p>';
    } else {
      var remain = g.target - g.saved;
      html += '<p class="goal-remain">' + L.won(remain) + ' 남았어요</p>';
      if (g.due) {
        var left = daysLeft(g.due);
        if (left < 0) {
          html += '<p class="goal-due goal-late">기한이 지났어요</p>';
        } else {
          var months = Math.max(1, Math.ceil(left / 30));
          html += '<p class="goal-due"><span class="goal-dday">' + (left === 0 ? 'D-DAY' : 'D-' + left) + '</span> · ' +
            '매달 약 ' + L.won(Math.ceil(remain / months)) + '씩 모으면 돼요</p>';
        }
      }
    }

    html += '<p class="goal-add-label">모으기</p>' +
      '<div class="goal-add">' +
      '<input class="goal-amt" type="text" inputmode="numeric" autocomplete="off" placeholder="금액" data-fmt data-goal-amt aria-label="' + name + ' 에 넣거나 뺄 금액">' +
      '<button class="btn gold small" type="button" data-goal-act="in" data-goal-id="' + id + '">＋ 넣기</button>' +
      '<button class="btn ghost small" type="button" data-goal-act="out" data-goal-id="' + id + '">－ 빼기</button>' +
      '</div>' +
      '<div class="goal-tools">' +
      '<button class="link-btn" type="button" data-goal-act="edit" data-goal-id="' + id + '">수정</button>' +
      '<button class="link-btn" type="button" data-goal-act="del" data-goal-id="' + id + '">삭제</button>' +
      '</div>' +
      '</article>';
    return html;
  }

  function renderView() {
    var goals = readGoals();
    var html = head(true);
    if (!goals.length) {
      html += '<p class="goal-empty">여행·비상금처럼 모으고 싶은 목표를 정하고, 모을 때마다 기록해 보세요.</p>';
    } else {
      var t = 0, s = 0;
      goals.forEach(function (g) { t += g.target; s += g.saved; });
      html += '<p class="goal-overall">전체 ' + L.won(s) + ' / ' + L.won(t) + ' (' + pct(s, t) + '%)</p>' +
        '<div class="goal-grid">' + goals.map(tileHtml).join('') + '</div>';
    }
    root.innerHTML = html;
    root.hidden = false;
  }

  /* ---------- 추가·수정 폼 ---------- */
  function renderForm() {
    var goals = readGoals();
    var g = editId ? findGoal(goals, editId) : null;
    if (editId && !g) { editing = false; editId = null; renderView(); return; }

    var v = {
      name: g ? g.name : '',
      target: g ? g.target : '',
      saved: g ? g.saved : '',
      due: g ? g.due : ''
    };
    var html = head(false) +
      '<form class="goal-form" autocomplete="off" novalidate>' +
      '<p class="goal-sub">' + (g ? '목표 고치기' : '새 목표 추가') + '</p>' +
      '<div class="goal-form-grid">' +
      '<label>목표 이름 (' + NAME_MAX + '자 이내)<input type="text" maxlength="' + NAME_MAX + '" data-goal-field="name" value="' + L.esc(v.name) + '"></label>' +
      '<label>목표 금액<input type="text" inputmode="numeric" placeholder="0" data-fmt data-goal-field="target" value="' + fmt(v.target) + '"></label>' +
      '<label>지금까지 모은 금액 (선택)<input type="text" inputmode="numeric" placeholder="0" data-fmt data-goal-field="saved" value="' + fmt(v.saved) + '"></label>' +
      '<label>목표 날짜 (선택)<input type="date" data-goal-field="due" value="' + L.esc(v.due) + '"></label>' +
      '</div>' +
      '<div class="goal-actions"><button class="btn gold small" type="submit" data-goal="save">저장</button>' +
      '<button class="btn ghost small" type="button" data-goal="cancel">취소</button></div>' +
      '</form>';
    root.innerHTML = html;
    root.hidden = false;
  }

  function openForm(id) {
    editing = true;
    editId = id || null;
    renderForm();
    var f = root.querySelector('[data-goal-field="name"]');
    if (f) f.focus();
  }

  function closeForm() {
    editing = false;
    editId = null;
    renderView();
  }

  function formValues() {
    var nameEl = root.querySelector('[data-goal-field="name"]');
    var targetEl = root.querySelector('[data-goal-field="target"]');
    var savedEl = root.querySelector('[data-goal-field="saved"]');
    var dueEl = root.querySelector('[data-goal-field="due"]');
    if (!nameEl || !targetEl || !savedEl || !dueEl) return null;

    var name = nameEl.value.trim();
    var target = parseAmt(targetEl.value);
    var saved = parseAmt(savedEl.value);
    var due = dueEl.value || '';

    if (!name) { L.toast('목표 이름을 적어 주세요'); nameEl.focus(); return null; }
    if (name.length > NAME_MAX) { L.toast('목표 이름은 ' + NAME_MAX + '자 이하로 적어 주세요'); nameEl.focus(); return null; }
    if (!target) { L.toast('목표 금액을 1원 이상으로 적어 주세요'); targetEl.focus(); return null; }
    if (due && !parseDate(due)) { L.toast('목표 날짜를 다시 골라 주세요'); dueEl.focus(); return null; }
    return { name: name, target: target, saved: saved, due: due };
  }

  /* ---------- 저장 동작 ---------- */
  function setBusy(on) {
    saving = on;
    root.querySelectorAll('button').forEach(function (b) { b.disabled = on; });
  }

  async function saveForm() {
    if (saving) return;
    var v = formValues();
    if (!v) return;
    var goals = readGoals();
    var list;
    if (editId) {
      list = goals.map(function (g) {
        return g.id === editId ? { id: g.id, name: v.name, target: v.target, saved: v.saved, due: v.due } : g;
      });
    } else {
      list = goals.concat([{ id: newId(), name: v.name, target: v.target, saved: v.saved, due: v.due }]);
    }
    setBusy(true);
    try {
      await L.settings.set('goals', list); // 저장 중 render 는 폼이 열려 있어 건너뛴다
      editing = false;
      editId = null;
      saving = false; // 저장 끝: 다음 동작을 받을 수 있게 푼다
      L.toast('목표를 저장했어요');
      renderView();
    } catch (e) {
      L.toast('목표를 저장하지 못했어요: ' + (e && e.message ? e.message : e));
      setBusy(false);
    }
  }

  async function move(id, dir, tile) {
    if (saving || !tile) return;
    var input = tile.querySelector('[data-goal-amt]');
    var amt = parseAmt(input ? input.value : '');
    if (!amt) {
      L.toast('금액을 숫자로 적어 주세요');
      if (input) input.focus();
      return;
    }
    var goals = readGoals();
    var g = findGoal(goals, id);
    if (!g) return;

    var moved = dir === 'in' ? amt : Math.min(amt, g.saved); // 0원 밑으로는 내려가지 않는다
    if (dir === 'out' && moved === 0) {
      L.toast('뺄 돈이 없어요');
      return;
    }
    var next = dir === 'in' ? g.saved + amt : g.saved - moved;
    var list = goals.map(function (x) {
      return x.id === id ? { id: x.id, name: x.name, target: x.target, saved: next, due: x.due } : x;
    });

    setBusy(true);
    try {
      await L.settings.set('goals', list);
      saving = false; // 저장 끝: 다음 동작을 받을 수 있게 푼다
      L.toast(dir === 'in' ? L.won(amt) + '을 넣었어요' : L.won(moved) + '을 뺐어요');
      renderView(); // 입력 칸 비우기
    } catch (e) {
      L.toast('목표를 저장하지 못했어요: ' + (e && e.message ? e.message : e));
      setBusy(false);
    }
  }

  async function remove(id) {
    if (saving) return;
    var goals = readGoals();
    var g = findGoal(goals, id);
    if (!g) return;
    if (!window.confirm('"' + g.name + '" 목표를 지울까요?\n지운 목표는 되돌릴 수 없어요.')) return;
    setBusy(true);
    try {
      await L.settings.set('goals', goals.filter(function (x) { return x.id !== id; }));
      saving = false; // 저장 끝: 다음 동작을 받을 수 있게 푼다
      L.toast('목표를 지웠어요');
      renderView();
    } catch (e) {
      L.toast('목표를 지우지 못했어요: ' + (e && e.message ? e.message : e));
      setBusy(false);
    }
  }

  /* ---------- 이벤트 (한 번만 연결) ---------- */
  root.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('button');
    if (!btn || !root.contains(btn)) return;

    var k = btn.getAttribute('data-goal');
    if (k) {
      if (k === 'add' && !saving) openForm(null);
      else if (k === 'cancel' && !saving) closeForm();
      return;
    }

    var act = btn.getAttribute('data-goal-act');
    if (!act || saving) return;
    var id = btn.getAttribute('data-goal-id');
    if (act === 'in' || act === 'out') move(id, act, btn.closest('.goal-tile'));
    else if (act === 'edit') openForm(id);
    else if (act === 'del') remove(id);
  });

  root.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var el = e.target;
    if (!el.matches || !el.matches('input[data-goal-amt]')) return;
    e.preventDefault();
    var tile = el.closest('.goal-tile');
    var btn = tile && tile.querySelector('[data-goal-act="in"]');
    if (btn) btn.click();
  });

  root.addEventListener('input', function (e) {
    var el = e.target;
    if (!el.matches || !el.matches('input[data-fmt]')) return;
    var pos = el.selectionStart || 0;
    var digitsBefore = el.value.slice(0, pos).replace(/\D/g, '').length;
    var digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    var text = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    el.value = text;
    var p = 0, seen = 0;
    while (p < text.length && seen < digitsBefore) { if (/\d/.test(text[p])) seen++; p++; }
    try { el.setSelectionRange(p, p); } catch (err) { /* 무시 */ }
  });

  root.addEventListener('submit', function (e) {
    e.preventDefault();
    if (editing) saveForm();
  });

  L.on('render', function () {
    if (editing || typing()) return; // 입력 중에는 다시 그리지 않는다
    renderView();
  });

  // 첫 화면 그리기 (render 이벤트가 이미 지나갔을 수 있으므로)
  renderView();
})();
