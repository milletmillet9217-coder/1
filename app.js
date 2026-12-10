// 가계부 앱 — 화면 동작
'use strict';

const $ = (sel, el = document) => el.querySelector(sel);
const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const PALETTE = ['#e0626b', '#e8c27a', '#6fc79a', '#7fb2e5', '#c58be0', '#f0935a', '#5fc7c7', '#e58bb0', '#a9c46c', '#9a9ae8', '#d9a87c', '#8fd0e8'];
const DEFAULT_CATS = ['식비', '교통', '문화', '생활', '주거', '통신', '교육', '공과금', '보험', '의료', '경조사', '선물', '급여', '용돈'];
const DEFAULT_PAYS = ['신용카드', '체크카드', '현금', '교통카드', '계좌이체'];

const now = new Date();
const state = {
  rows: [],
  y: now.getFullYear(),
  m: now.getMonth() + 1,
  store: null,
  sb: null,
  user: null,
  filterCat: null,
  filterDay: null, // 'YYYY-MM-DD' 하루만 보기
  settings: {},    // 예산 같은 설정값 (키 → 값)
  query: '',
  editingId: null,
};

/* ---------- 저장소: 이 기기(localStorage) 또는 Supabase ---------- */
const LocalStore = {
  key: 'ledger.rows.v1',
  _read() { try { return JSON.parse(localStorage.getItem(this.key) || '[]'); } catch { return []; } },
  _save(rows) { localStorage.setItem(this.key, JSON.stringify(rows)); },
  async list() { return this._read(); },
  async addMany(list) {
    const rows = this._read();
    const added = list.map((r) => ({ ...r, id: crypto.randomUUID() }));
    this._save(rows.concat(added));
    return added;
  },
  async update(id, patch) {
    const rows = this._read();
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) throw new Error('기록을 찾을 수 없어요');
    rows[i] = { ...rows[i], ...patch };
    this._save(rows);
    return rows[i];
  },
  async remove(id) { this._save(this._read().filter((r) => r.id !== id)); },
  async removeMany(ids) { const set = new Set(ids); this._save(this._read().filter((r) => !set.has(r.id))); },
  async updateMany(ids, patch) {
    const set = new Set(ids);
    const rows = this._read().map((r) => (set.has(r.id) ? { ...r, ...patch } : r));
    this._save(rows);
    return rows.filter((r) => set.has(r.id));
  },
  skey: 'ledger.settings.v1',
  async loadSettings() { try { return JSON.parse(localStorage.getItem(this.skey) || '{}'); } catch { return {}; } },
  async saveSetting(key, value) {
    const all = await this.loadSettings();
    all[key] = value;
    localStorage.setItem(this.skey, JSON.stringify(all));
  },
};

const COLS = 'id,date,kind,item,amount,category,payment';
function makeSupaStore(sb) {
  const t = () => sb.from('transactions');
  const check = ({ data, error }) => { if (error) throw error; return data; };
  return {
    async list() {
      // 1000건씩 끊어서 모두 가져온다
      const all = [];
      for (let from = 0; ; from += 1000) {
        const part = check(await t().select(COLS).order('date', { ascending: false }).range(from, from + 999));
        all.push(...part);
        if (part.length < 1000) break;
      }
      return all;
    },
    async addMany(list) { return check(await t().insert(list).select(COLS)); },
    async update(id, patch) { return check(await t().update(patch).eq('id', id).select(COLS).single()); },
    async remove(id) { check(await t().delete().eq('id', id)); },
    async removeMany(ids) {
      for (let i = 0; i < ids.length; i += 200) check(await t().delete().in('id', ids.slice(i, i + 200)));
    },
    async updateMany(ids, patch) {
      const out = [];
      for (let i = 0; i < ids.length; i += 200) out.push(...check(await t().update(patch).in('id', ids.slice(i, i + 200)).select(COLS)));
      return out;
    },
    async loadSettings() {
      const rows = check(await sb.from('settings').select('key,value'));
      return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    },
    async saveSetting(key, value) {
      check(await sb.from('settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'user_id,key' }));
    },
  };
}

/* ---------- 시작 ---------- */
document.addEventListener('DOMContentLoaded', init);

async function init() {
  buildLights();
  startSnow();
  bindUI();

  let cfg = null;
  try {
    const res = await fetch('/api/config');
    if (res.ok) cfg = await res.json();
  } catch { /* 서버 함수가 없으면 이 기기 저장 모드 */ }

  if (cfg && cfg.url && cfg.anonKey && window.supabase) {
    // Google 로그인 창에서 취소하거나 실패해서 돌아오면 주소 끝에 이유가 붙어 온다 → 로그인 화면에 알려 준다
    const back = new URLSearchParams(location.hash.slice(1) || location.search.slice(1));
    if (back.get('error') || back.get('error_description')) {
      $('#authMsg').className = 'auth-msg';
      $('#authMsg').textContent = back.get('error') === 'access_denied'
        ? 'Google 로그인을 취소했어요. 다시 시도해 주세요.'
        : 'Google 로그인을 마치지 못했어요. 잠시 뒤에 다시 시도해 주세요.';
      history.replaceState(null, '', location.pathname);
    }
    state.sb = window.supabase.createClient(cfg.url, cfg.anonKey);
    setupGoogle(cfg.googleClientId);
    state.sb.auth.onAuthStateChange((_event, session) => {
      // 콜백 안에서 바로 Supabase를 다시 부르면 멈출 수 있어 한 박자 늦춘다
      setTimeout(() => onUser(session ? session.user : null), 0);
    });
  } else {
    await enterApp(LocalStore, '이 기기에만 저장');
  }
}

/* ---------- Google 로그인 (보안 비밀번호 없이 Client ID 만 쓰는 방식) ----------
   Google이 그려 주는 버튼으로 로그인하면 Google이 "로그인 확인증(ID 토큰)"을 준다.
   그 확인증을 Supabase에 넘기면 Supabase가 Google 서명과 Client ID를 검사해 로그인시킨다. */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.async = true;
    el.onload = resolve; el.onerror = reject;
    document.head.appendChild(el);
  });
}

async function setupGoogle(clientId) {
  const slot = $('#googleSlot');
  if (!clientId) { slot.hidden = true; $('#authOr').hidden = true; return; }
  try {
    await loadScript('https://accounts.google.com/gsi/client');
    // 한 번 쓰고 버리는 확인 번호(nonce): 남의 확인증을 다시 쓰는 것을 막는다
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    window.google.accounts.id.initialize({
      client_id: clientId,
      nonce: hashed,
      auto_select: false,
      itp_support: true,
      use_fedcm_for_button: true,
      callback: async (resp) => {
        const msg = $('#authMsg');
        msg.className = 'auth-msg';
        msg.textContent = 'Google 계정을 확인하고 있어요…';
        const { error } = await state.sb.auth.signInWithIdToken({ provider: 'google', token: resp.credential, nonce: raw });
        msg.textContent = error ? 'Google 로그인을 마치지 못했어요. 잠시 뒤에 다시 시도해 주세요.' : '';
        if (error) console.error(error);
      },
    });
    window.google.accounts.id.renderButton(slot, {
      type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill',
      text: 'signin_with', logo_alignment: 'center', locale: 'ko', width: 300,
    });
  } catch (e) {
    console.error(e);
    slot.textContent = 'Google 로그인 버튼을 불러오지 못했어요. 새로고침해 주세요.';
  }
}

async function onUser(user) {
  const same = (state.user && user && state.user.id === user.id);
  state.user = user;
  emit('auth', user); // 로그인·로그아웃을 기능 모듈에 알린다 (예: AI 채팅창 보이기/숨기기)
  if (user) {
    if (same && state.store !== LocalStore) return;
    $('#authBtn').textContent = '로그아웃';
    $('#authBtn').hidden = false;
    await enterApp(makeSupaStore(state.sb), user.email || '로그인됨');
  } else {
    if (state.store === LocalStore) return; // 체험 모드 유지
    showAuth();
  }
}

function showAuth() {
  state.store = null;
  $('#appView').hidden = true;
  $('#authView').hidden = false;
  $('#authBtn').hidden = true;
  $('#modeBadge').hidden = true;
}

async function enterApp(store, badgeText) {
  state.store = store;
  $('#authView').hidden = true;
  $('#appView').hidden = false;
  const badge = $('#modeBadge');
  badge.textContent = badgeText;
  badge.title = badgeText;
  badge.hidden = false;
  resetForm();
  await reload();
}

async function reload() {
  try {
    state.rows = await state.store.list();
  } catch (e) {
    console.error(e);
    state.rows = [];
    toast('내역을 불러오지 못했어요: ' + (e.message || e));
  }
  try {
    state.settings = await state.store.loadSettings();
  } catch (e) {
    console.warn('설정을 불러오지 못했어요', e);
    state.settings = {};
  }
  render();
}

/* ---------- 화면 그리기 ---------- */
const ymKey = (y, m) => `${y}-${pad(m)}`;
const monthRows = (y, m) => state.rows.filter((r) => r.date.startsWith(ymKey(y, m)));
const sum = (rows, kind) => rows.reduce((a, r) => a + (r.kind === kind ? Number(r.amount) : 0), 0);

function colorMap() {
  const cats = [...new Set(state.rows.map((r) => r.category))].sort((a, b) => a.localeCompare(b, 'ko'));
  const map = new Map();
  cats.forEach((c, i) => map.set(c, PALETTE[i % PALETTE.length]));
  return map;
}

function render() {
  const { y, m } = state;
  const rows = monthRows(y, m);
  const colors = colorMap();
  $('#monthLabel').textContent = `${y}년 ${m}월`;

  renderSummary(rows);
  renderDonut(rows, colors);
  renderList(rows, colors);
  renderYear();
  renderWrap();
  renderDatalists();
  emit('render', { y, m, rows, colors });
}

function renderSummary(rows) {
  const { y, m } = state;
  const inc = sum(rows, '수입');
  const exp = sum(rows, '지출');
  $('#sumIncome').textContent = won(inc);
  $('#sumExpense').textContent = won(exp);
  const bal = $('#sumBalance');
  bal.textContent = won(inc - exp);
  bal.classList.toggle('minus', inc - exp < 0);
  $('#sumCount').textContent = rows.length ? `기록 ${rows.length}건` : '';

  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const prev = sum(monthRows(py, pm), '지출');
  let note = '';
  if (prev > 0 && exp > 0) {
    const diff = exp - prev;
    const pct = Math.round((Math.abs(diff) / prev) * 100);
    note = diff === 0 ? '지난달과 같아요' : `지난달보다 ${won(Math.abs(diff))}(${pct}%) ${diff > 0 ? '더 썼어요' : '덜 썼어요'}`;
  }
  $('#sumCompare').textContent = note;
}

function byCategory(rows) {
  const map = new Map();
  rows.filter((r) => r.kind === '지출').forEach((r) => map.set(r.category, (map.get(r.category) || 0) + Number(r.amount)));
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function renderDonut(rows, colors) {
  const cats = byCategory(rows);
  const total = cats.reduce((a, [, v]) => a + v, 0);
  const R = 72;
  const C = 2 * Math.PI * R;
  let svg = `<circle cx="100" cy="100" r="${R}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="26"/>`;
  let acc = 0;
  if (total > 0) {
    cats.forEach(([name, v]) => {
      const len = (v / total) * C;
      const gap = cats.length > 1 ? 1.5 : 0;
      svg += `<circle class="seg" cx="100" cy="100" r="${R}" stroke="${colors.get(name)}" stroke-dasharray="${Math.max(len - gap, 0.5)} ${C}" stroke-dashoffset="${-acc}" transform="rotate(-90 100 100)"><title>${esc(name)} ${won(v)}</title></circle>`;
      acc += len;
    });
  }
  svg += `<text class="center-label" x="100" y="92">총 지출</text><text class="center-value" x="100" y="114">${won(total)}</text>`;
  $('#donut').innerHTML = svg;

  $('#legend').innerHTML = total > 0
    ? cats.map(([name, v]) => `<li><span class="dot" style="background:${colors.get(name)}"></span><span>${esc(name)}</span><span class="amt">${won(v)}<span class="pct">${Math.round((v / total) * 100)}%</span></span></li>`).join('')
    : '<li class="muted" style="display:block">이번 달 지출 기록이 없어요.</li>';
}

function renderList(rows, colors) {
  const cats = [...new Set(rows.map((r) => r.category))];
  if (state.filterCat && !cats.includes(state.filterCat)) state.filterCat = null;
  const dayChip = state.filterDay
    ? `<button class="chip on" data-day="clear">${Number(state.filterDay.slice(5, 7))}월 ${Number(state.filterDay.slice(8))}일만 보는 중 ✕</button>`
    : '';
  $('#chips').innerHTML = dayChip + (cats.length > 1
    ? [`<button class="chip ${state.filterCat ? '' : 'on'}" data-cat="">전체</button>`]
        .concat(cats.map((c) => `<button class="chip ${state.filterCat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`)).join('')
    : '');

  const q = state.query.trim().toLowerCase();
  const shown = rows
    .filter((r) => !state.filterDay || r.date === state.filterDay)
    .filter((r) => !state.filterCat || r.category === state.filterCat)
    .filter((r) => !q || r.item.toLowerCase().includes(q))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  $('#list').innerHTML = shown.map((r) => {
    const d = new Date(r.date + 'T00:00:00');
    const isExp = r.kind === '지출';
    return `<li class="tx" data-id="${esc(r.id)}">
      <div class="tx-date"><b>${d.getDate()}일</b>${DAYS[d.getDay()]}요일</div>
      <div class="tx-item">
        <div class="name">${esc(r.item)}</div>
        <div class="meta"><span class="tag"><i style="background:${colors.get(r.category)}"></i>${esc(r.category)}</span>${r.payment ? `<span>· ${esc(r.payment)}</span>` : ''}</div>
      </div>
      <div class="tx-amt ${isExp ? 'exp' : 'inc'}">${isExp ? '-' : '+'}${won(r.amount)}</div>
      <div class="tx-actions"><button type="button" data-act="edit">수정</button><button type="button" data-act="del">삭제</button></div>
    </li>`;
  }).join('');

  const empty = $('#empty');
  empty.hidden = shown.length > 0;
  empty.textContent = rows.length ? '조건에 맞는 기록이 없어요.' : '아직 기록이 없어요. "입력" 메뉴에서 첫 기록을 남기거나 "예시 자료 불러오기"를 눌러 보세요 ✨';
}

function yearTotals(y) {
  const t = Array(12).fill(0);
  state.rows.forEach((r) => {
    if (r.kind === '지출' && r.date.startsWith(y + '-')) t[Number(r.date.slice(5, 7)) - 1] += Number(r.amount);
  });
  return t;
}

function renderYear() {
  const { y, m } = state;
  $('#yearTitle').textContent = `${y}년 한 해 흐름`;
  const totals = yearTotals(y);
  const max = Math.max(...totals, 1);
  $('#yearBars').innerHTML = totals.map((v, i) => `
    <button type="button" class="ybar ${i + 1 === m ? 'now' : ''} ${v ? '' : 'zero'}" data-m="${i + 1}" title="${i + 1}월 지출 ${won(v)}" aria-label="${i + 1}월 지출 ${won(v)}">
      <span class="v">${v ? Math.round(v / 10000) + '만' : ''}</span>
      <span class="col"><span class="fill" style="height:${v ? Math.max((v / max) * 100, 3) : 2}%"></span></span>
      <span>${i + 1}월</span>
    </button>`).join('');
}

// 한 해 결산 숫자 계산 (지출 기록이 없으면 null)
function wrapStats(y) {
  const rows = state.rows.filter((r) => r.date.startsWith(y + '-'));
  const exps = rows.filter((r) => r.kind === '지출');
  if (!exps.length) return null;
  const total = sum(rows, '지출');
  const income = sum(rows, '수입');
  const [topCat, topCatAmt] = byCategory(rows)[0];
  const totals = yearTotals(y);
  const topIdx = totals.indexOf(Math.max(...totals));
  const big = exps.reduce((a, r) => (Number(r.amount) > Number(a.amount) ? r : a));
  const months = totals.filter((v) => v > 0).length;
  return {
    year: y, total, income, count: rows.length,
    days: new Set(rows.map((r) => r.date)).size,
    months, avg: total / months,
    topCat, topCatAmt, topCatPct: Math.round((topCatAmt / total) * 100),
    topMonth: topIdx + 1, topMonthAmt: totals[topIdx],
    big: { item: big.item, amount: Number(big.amount), date: big.date },
    totals,
  };
}

function renderWrap() {
  const y = state.y;
  $('#wrapTitle').textContent = `${y} 연말 결산`;
  const st = wrapStats(y);
  const grid = $('#wrapGrid');
  if (!st) {
    grid.innerHTML = '';
    $('#wrapMsg').textContent = `${y}년 지출 기록이 쌓이면 한 해를 돌아보는 결산이 여기에 나타나요.`;
    return;
  }
  const items = [
    ['올해 쓴 돈', won(st.total), `월 평균 ${won(st.avg)}`],
    ['가장 많이 쓴 곳', st.topCat, `${won(st.topCatAmt)} · ${st.topCatPct}%`],
    ['가장 바빴던 달', `${st.topMonth}월`, won(st.topMonthAmt)],
    ['가장 큰 지출', st.big.item, `${won(st.big.amount)} · ${Number(st.big.date.slice(5, 7))}월 ${Number(st.big.date.slice(8))}일`],
  ];
  grid.innerHTML = items.map(([k, v, s]) => `<div class="wrap-item"><p class="k">${esc(k)}</p><p class="v">${esc(v)}</p><p class="s">${esc(s)}</p></div>`).join('');
  $('#wrapMsg').textContent = `${st.days}일 동안 ${st.count}건을 기록했어요.` +
    (st.income >= st.total ? ` 올해 남긴 돈은 ${won(st.income - st.total)}. ` : ' ') + '꼼꼼했던 한 해, 수고 많았어요 🥂';
}

function renderDatalists() {
  const cats = [...new Set(state.rows.map((r) => r.category).concat(DEFAULT_CATS))];
  const pays = [...new Set(state.rows.map((r) => r.payment).filter(Boolean).concat(DEFAULT_PAYS))];
  $('#catList').innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join('');
  $('#payList').innerHTML = pays.map((c) => `<option value="${esc(c)}">`).join('');
}

/* ---------- 입력 ---------- */
function defaultDate() {
  const t = new Date();
  if (t.getFullYear() === state.y && t.getMonth() + 1 === state.m) return `${state.y}-${pad(state.m)}-${pad(t.getDate())}`;
  return `${state.y}-${pad(state.m)}-01`;
}

function resetForm() {
  const f = $('#entryForm');
  f.reset();
  f.date.value = defaultDate();
  state.editingId = null;
  $('#formTitle').textContent = '새 기록 남기기';
  $('#submitBtn').textContent = '기록하기';
  $('#cancelEdit').hidden = true;
}

function startEdit(id) {
  const r = state.rows.find((x) => x.id === id);
  if (!r) return;
  const f = $('#entryForm');
  f.kind.value = r.kind;
  f.date.value = r.date;
  f.item.value = r.item;
  f.amount.value = Number(r.amount).toLocaleString('ko-KR');
  f.category.value = r.category;
  f.payment.value = r.payment || '';
  state.editingId = id;
  $('#formTitle').textContent = '기록 고치기';
  $('#submitBtn').textContent = '수정 저장';
  $('#cancelEdit').hidden = false;
  $('.form-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  f.item.focus({ preventScroll: true });
}

async function submitEntry(e) {
  e.preventDefault();
  const f = e.currentTarget;
  const amount = Number(f.amount.value.replace(/[^\d]/g, ''));
  if (!amount) { toast('금액을 숫자로 적어 주세요'); f.amount.focus(); return; }
  const rec = {
    date: f.date.value,
    kind: f.kind.value,
    item: f.item.value.trim(),
    amount,
    category: f.category.value.trim(),
    payment: f.payment.value.trim(),
  };
  if (!rec.date || !rec.item || !rec.category) { toast('날짜·항목·카테고리를 채워 주세요'); return; }

  const btn = $('#submitBtn');
  btn.disabled = true;
  try {
    if (state.editingId) {
      const saved = await state.store.update(state.editingId, rec);
      state.rows = state.rows.map((r) => (r.id === saved.id ? saved : r));
      toast('고쳤어요');
    } else {
      const [saved] = await state.store.addMany([rec]);
      state.rows.push(saved);
      toast('기록했어요 ✨');
    }
    state.y = Number(rec.date.slice(0, 4));
    state.m = Number(rec.date.slice(5, 7));
    if (state.filterDay && state.filterDay !== rec.date) state.filterDay = null;
    const keepDate = rec.date;
    resetForm();
    f.date.value = keepDate;
    render();
    f.item.focus({ preventScroll: true });
  } catch (err) {
    console.error(err);
    toast('저장하지 못했어요: ' + (err.message || err));
  } finally {
    btn.disabled = false;
  }
}

async function removeEntry(id) {
  const r = state.rows.find((x) => x.id === id);
  if (!r || !confirm(`"${r.item}" ${won(r.amount)} 기록을 지울까요?`)) return;
  try {
    await state.store.remove(id);
    state.rows = state.rows.filter((x) => x.id !== id);
    if (state.editingId === id) resetForm();
    render();
    toast('지웠어요');
  } catch (err) {
    console.error(err);
    toast('지우지 못했어요: ' + (err.message || err));
  }
}

/* ---------- 엑셀 가져오기 / CSV 내보내기 ---------- */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('엑셀 읽기 도구를 불러오지 못했어요 (인터넷 연결 확인)'));
    document.head.appendChild(s);
  });
}

function toYmd(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    const d = window.XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : null;
  }
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  const mt = String(v).trim().match(/^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
  return mt ? `${mt[1]}-${pad(mt[2])}-${pad(mt[3])}` : null;
}

async function importFile(file) {
  try {
    if (!window.XLSX) await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const ws = wb.Sheets['지출내역'] || wb.Sheets[wb.SheetNames[0]];
    const raw = window.XLSX.utils.sheet_to_json(ws, { defval: '' });
    const list = [];
    for (const row of raw) {
      const o = {};
      Object.keys(row).forEach((k) => { o[k.trim()] = row[k]; });
      const date = toYmd(o['날짜']);
      const amount = Number(String(o['금액']).replace(/[^\d.-]/g, ''));
      const item = String(o['항목']).trim();
      if (!date || !item || !(amount > 0)) continue;
      list.push({
        date,
        kind: String(o['구분']).trim() === '수입' ? '수입' : '지출',
        item,
        amount: Math.round(amount),
        category: String(o['카테고리']).trim() || '기타',
        payment: String(o['결제수단'] ?? '').trim(),
      });
    }
    if (!list.length) { toast('가져올 기록을 찾지 못했어요. 열 이름(날짜·항목·금액)을 확인해 주세요'); return; }
    await addImported(list, list[0].date);
  } catch (err) {
    console.error(err);
    toast('가져오지 못했어요: ' + (err.message || err));
  }
}

// 가져온 기록을 가계부에 넣는다. 이미 있는 것과 똑같은 기록은 빼고 넣는다.
// showDate: 넣은 뒤 보여 줄 달을 정하는 날짜('YYYY-MM-DD')
async function addImported(list, showDate, label = '') {
  const sig = (r) => [r.date, r.kind, r.item, Number(r.amount), r.category, r.payment || ''].join('|');
  const have = new Set(state.rows.map(sig));
  const fresh = list.filter((r) => !have.has(sig(r)));
  const dup = list.length - fresh.length;
  if (!fresh.length) { toast(`${list.length}건 모두 이미 들어 있어요`); return; }
  if (!confirm(`${label}${fresh.length}건을 가계부에 추가할까요?` + (dup ? `\n(이미 있는 ${dup}건은 건너뜁니다)` : ''))) return;

  const saved = await state.store.addMany(fresh);
  state.rows.push(...saved);
  state.y = Number(showDate.slice(0, 4));
  state.m = Number(showDate.slice(5, 7));
  state.filterDay = null;
  resetForm();
  render();
  toast(`${fresh.length}건을 가져왔어요 🎁`);
}

// 예시 자료: 연습용 엑셀 6개(2026년 7~12월, 가상의 가족)를 미리 변환해 둔 sample-data.json
async function loadSample() {
  const btn = $('#sampleBtn');
  btn.disabled = true;
  try {
    const res = await fetch('sample-data.json');
    if (!res.ok) throw new Error('예시 자료 파일을 찾지 못했어요');
    const list = (await res.json())
      .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.item && Number(r.amount) > 0)
      .map((r) => ({
        date: r.date,
        kind: r.kind === '수입' ? '수입' : '지출',
        item: String(r.item),
        amount: Math.round(Number(r.amount)),
        category: String(r.category || '기타'),
        payment: String(r.payment || ''),
      }));
    if (!list.length) throw new Error('예시 자료가 비어 있어요');
    const last = list.reduce((a, r) => (r.date > a ? r.date : a), list[0].date);
    await addImported(list, last, '예시 자료(가상의 가족, 2026년 7~12월) ');
  } catch (err) {
    console.error(err);
    toast('예시 자료를 불러오지 못했어요: ' + (err.message || err));
  } finally {
    btn.disabled = false;
  }
}

function exportCsv() {
  if (!state.rows.length) { toast('내보낼 기록이 없어요'); return; }
  const q = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 엑셀이 수식으로 읽지 않게
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [...state.rows].sort((a, b) => (a.date < b.date ? -1 : 1));
  const lines = [['날짜', '구분', '항목', '금액', '카테고리', '결제수단'].join(',')]
    .concat(rows.map((r) => [r.date, q(r.kind), q(r.item), Number(r.amount), q(r.category), q(r.payment)].join(',')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '가계부_전체내역.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- 버튼 연결 ---------- */
function moveMonth(delta) {
  let m = state.m + delta;
  let y = state.y;
  if (m < 1) { m = 12; y -= 1; }
  if (m > 12) { m = 1; y += 1; }
  goMonth(y, m);
}
function goMonth(y, m) {
  state.y = y;
  state.m = m;
  state.filterCat = null;
  state.filterDay = null;
  if (!state.editingId) $('#entryForm').date.value = defaultDate();
  render();
}

function bindUI() {
  $('#prevMonth').addEventListener('click', () => moveMonth(-1));
  $('#nextMonth').addEventListener('click', () => moveMonth(1));
  $('#todayBtn').addEventListener('click', () => { const t = new Date(); goMonth(t.getFullYear(), t.getMonth() + 1); });
  $('#entryForm').addEventListener('submit', submitEntry);
  $('#cancelEdit').addEventListener('click', resetForm);

  $('#entryForm').amount.addEventListener('input', (e) => {
    const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 13);
    e.target.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
  });

  $('#list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('.tx').dataset.id;
    if (btn.dataset.act === 'edit') startEdit(id); else removeEntry(id);
  });
  $('#chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    if (chip.dataset.day) { state.filterDay = null; render(); return; }
    state.filterCat = chip.dataset.cat || null;
    render();
  });
  $('#search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
  $('#yearBars').addEventListener('click', (e) => {
    const bar = e.target.closest('.ybar');
    if (bar) goMonth(state.y, Number(bar.dataset.m));
  });

  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await importFile(file);
  });
  $('#exportBtn').addEventListener('click', exportCsv);
  $('#sampleBtn').addEventListener('click', loadSample);

  // 로그인 · 회원가입
  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const action = (e.submitter && e.submitter.dataset.action) || 'login';
    const email = e.currentTarget.email.value.trim();
    const password = e.currentTarget.password.value;
    const msg = $('#authMsg');
    msg.className = 'auth-msg';
    msg.textContent = '잠시만요…';
    const { data, error } = action === 'signup'
      ? await state.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
      : await state.sb.auth.signInWithPassword({ email, password });
    if (error) {
      msg.textContent = /Invalid login/i.test(error.message) ? '이메일 또는 비밀번호가 맞지 않아요.'
        : /not confirmed/i.test(error.message) ? '이메일로 보낸 확인 링크를 먼저 눌러 주세요.'
        : error.message;
    } else if (action === 'signup' && !data.session) {
      msg.className = 'auth-msg ok';
      msg.textContent = '확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.';
    } else {
      msg.textContent = '';
      e.currentTarget.reset();
    }
  });
  // Google 로그인: Google 화면으로 갔다가 이 주소로 돌아온다. 이메일과 기본 프로필만 요청한다(Supabase 기본값).
  $('#guestBtn').addEventListener('click', async () => {
    $('#authBtn').textContent = '로그인';
    $('#authBtn').hidden = false;
    await enterApp(LocalStore, '체험 모드 · 이 기기에만 저장');
  });
  $('#authBtn').addEventListener('click', async () => {
    if (state.store === LocalStore) { showAuth(); return; } // 체험 모드 → 로그인 화면
    await state.sb.auth.signOut();
  });
}

/* ---------- 꾸밈: 알림, 전구, 눈 ---------- */
let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function buildLights() {
  const colors = ['#ff6b6b', '#ffd166', '#6fe3a5', '#6fb7ff', '#ff9ad5'];
  const n = Math.max(12, Math.min(40, Math.floor(window.innerWidth / 42)));
  $('.lights').innerHTML = Array.from({ length: n }, (_, i) =>
    `<i style="--c:${colors[i % colors.length]};--d:${((i * 0.37) % 2.4).toFixed(2)}s"></i>`).join('');
}

function startSnow() {
  const canvas = $('#snow');
  const ctx = canvas.getContext('2d');
  const btn = $('#snowToggle');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let on = localStorage.getItem('ledger.snow') ? localStorage.getItem('ledger.snow') === 'on' : !reduce;
  let flakes = [];
  let raf = 0;
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(110, Math.floor((w * h) / 14000));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 2.4,
      v: 0.25 + Math.random() * 0.8, drift: Math.random() * Math.PI * 2, o: 0.3 + Math.random() * 0.6,
    }));
  }
  function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.v;
      f.drift += 0.01;
      f.x += Math.sin(f.drift) * 0.35;
      if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
      ctx.globalAlpha = f.o;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    raf = requestAnimationFrame(tick);
  }
  function apply() {
    cancelAnimationFrame(raf);
    btn.classList.toggle('off', !on);
    if (on && !document.hidden) tick(); else ctx.clearRect(0, 0, w, h);
  }
  btn.addEventListener('click', () => { on = !on; localStorage.setItem('ledger.snow', on ? 'on' : 'off'); apply(); });
  window.addEventListener('resize', () => { resize(); buildLights(); });
  document.addEventListener('visibilitychange', apply);
  resize();
  apply();
}

/* ---------- 기능 모듈 연결 (features/ 폴더의 파일들이 쓰는 창구) ---------- */
const listeners = {};
function emit(evt, arg) {
  (listeners[evt] || []).forEach((fn) => { try { fn(arg); } catch (e) { console.error(e); } });
}
window.Ledger = {
  state, won, esc, pad, toast, DAYS, PALETTE,
  // on('render', fn): 화면을 다시 그릴 때마다 fn({ y, m, rows, colors }) 호출
  on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
  monthRows, sum, byCategory, yearTotals, colorMap, wrapStats, goMonth,
  rerender: () => render(),
  // 로그인 정보: user() 는 로그인한 사람(없으면 null), token() 은 서버 함수에 보낼 로그인 증표
  auth: {
    user: () => state.user || null,
    async token() {
      if (!state.sb || !state.user) return null;
      const { data } = await state.sb.auth.getSession();
      return data && data.session ? data.session.access_token : null;
    },
  },
  // 하루만 보기 (같은 날을 다시 누르면 해제, null이면 해제)
  setDay(date) {
    state.filterDay = date && date !== state.filterDay ? date : null;
    if (date && !state.editingId) $('#entryForm').date.value = date;
    render();
  },
  setCategory(cat) { state.filterCat = cat || null; render(); },
  settings: {
    get(key, fallback = null) { const v = state.settings[key]; return v === undefined ? fallback : v; },
    async set(key, value) {
      await state.store.saveSetting(key, value);
      state.settings[key] = value;
      render();
    },
  },
};

/* ---------- 기능 모듈이 기록을 넣고·고치고·지울 때 쓰는 창구 ---------- */
// 들어온 값을 가계부 기록 모양으로 다듬는다. 쓸 수 없는 값이면 null.
function normalizeRow(r) {
  if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) return null;
  const amount = Math.round(Number(r.amount));
  const item = String(r.item ?? '').trim().slice(0, 60);
  if (!item || !(amount > 0)) return null;
  return {
    date: String(r.date),
    kind: r.kind === '수입' ? '수입' : '지출',
    item,
    amount,
    category: (String(r.category ?? '').trim() || '기타').slice(0, 20),
    payment: String(r.payment ?? '').trim().slice(0, 20),
  };
}
const rowSig = (r) => [r.date, r.kind, r.item, Number(r.amount), r.category, r.payment || ''].join('|');

Object.assign(window.Ledger, {
  rowSig,
  // 기록 여러 건 넣기. 이미 똑같은 기록이 있으면 건너뛴다(dedupe: false 면 그대로 넣음). 넣은 건수를 돌려준다.
  async addRows(list, { dedupe = true } = {}) {
    let fresh = (list || []).map(normalizeRow).filter(Boolean);
    if (dedupe) {
      const have = new Set(state.rows.map(rowSig));
      fresh = fresh.filter((r) => !have.has(rowSig(r)));
    }
    if (!fresh.length) return 0;
    const saved = await state.store.addMany(fresh);
    state.rows.push(...saved);
    render();
    return saved.length;
  },
  // 기록 여러 건 지우기 (id 목록). 지운 건수를 돌려준다. 되돌릴 수 없다.
  async removeRows(ids) {
    const set = new Set(ids);
    const target = state.rows.filter((r) => set.has(r.id)).map((r) => r.id);
    if (!target.length) return 0;
    await state.store.removeMany(target);
    state.rows = state.rows.filter((r) => !set.has(r.id));
    if (state.editingId && set.has(state.editingId)) resetForm();
    render();
    return target.length;
  },
  // 기록 여러 건의 일부 값(구분·항목·카테고리·결제수단)을 한꺼번에 고친다. 고친 건수를 돌려준다.
  async updateRows(ids, patch) {
    const clean = {};
    ['kind', 'item', 'category', 'payment'].forEach((k) => {
      if (patch && typeof patch[k] === 'string') clean[k] = patch[k].trim().slice(0, k === 'item' ? 60 : 20);
    });
    if (clean.kind && clean.kind !== '수입' && clean.kind !== '지출') delete clean.kind;
    if ('item' in clean && !clean.item) delete clean.item;
    if ('category' in clean && !clean.category) delete clean.category;
    const set = new Set(ids);
    const target = state.rows.filter((r) => set.has(r.id)).map((r) => r.id);
    if (!target.length || !Object.keys(clean).length) return 0;
    const saved = await state.store.updateMany(target, clean);
    const byId = new Map(saved.map((r) => [r.id, r]));
    state.rows = state.rows.map((r) => byId.get(r.id) || r);
    render();
    return saved.length;
  },
  // 입력 칸을 미리 채운다 (수정 중일 때는 건드리지 않고 false). 값이 있는 것만 채운다.
  fillForm(v) {
    if (state.editingId || !v) return false;
    const f = $('#entryForm');
    if (v.kind === '수입' || v.kind === '지출') f.kind.value = v.kind;
    if (v.item != null) f.item.value = String(v.item).slice(0, 60);
    if (v.amount != null && Number(v.amount) > 0) f.amount.value = Math.round(Number(v.amount)).toLocaleString('ko-KR');
    if (v.category != null) f.category.value = String(v.category).slice(0, 20);
    if (v.payment != null) f.payment.value = String(v.payment).slice(0, 20);
    if (window.Ledger.setView) window.Ledger.setView('entry');
    (f.amount.value ? f.item : f.amount).focus({ preventScroll: true });
    return true;
  },
  // 저장된 설정 전체의 사본 (백업용)
  allSettings: () => JSON.parse(JSON.stringify(state.settings)),
});
