// Vercel 서버 함수: AI 채팅.
// 1) 로그인 세션을 확인한다(없으면 401).  2) 그 사람 권한으로 볼 수 있는 기록만 읽는다(RLS 그대로).
// 3) 서버가 기간·항목별 합계와 건수를 계산한다.  4) 그 "요약"만 Gemini에 보낸다(원본 기록은 보내지 않는다).
// 5) 순위·금액 표는 서버가 계산한 값으로 만들어 돌려주고, Gemini는 어떤 표를 보여 줄지 고르고 설명만 한다.
// Gemini 키는 Vercel 환경변수 GEMINI_API_KEY 에서만 읽는다. 화면으로 내보내지 않는다.

const { hasPass } = require('./_pay');

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const MONTHS_BACK = 12;      // 이번 달을 포함해 최근 12개월
const MAX_QUESTION = 300;    // 질문 글자 수 제한
const MAX_ROWS = 20000;      // 읽어 오는 기록 수 상한
const PER_MINUTE = 8;        // 한 사람이 1분에 물을 수 있는 횟수(무료 키 한도 보호)

const hits = new Map();      // 사용자별 최근 요청 시각 (서버가 잠깐 기억하는 정도)

const pad = (n) => String(n).padStart(2, '0');
const won = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

// 한국 시간 기준 오늘 날짜 (YYYY-MM-DD)
function todayKST() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/* ---------- 합계 계산 ---------- */
const bucket = () => ({ exp: 0, expN: 0, inc: 0, incN: 0, cat: new Map(), pay: new Map(), item: new Map(), incCat: new Map() });
function bump(map, key, amount) {
  const k = String(key || '').trim() || '(없음)';
  const v = map.get(k) || { t: 0, n: 0 };
  v.t += amount; v.n += 1;
  map.set(k, v);
}
function addRow(b, r) {
  const amount = Number(r.amount) || 0;
  if (r.kind === '수입') {
    b.inc += amount; b.incN += 1;
    bump(b.incCat, r.category, amount);
  } else {
    b.exp += amount; b.expN += 1;
    bump(b.cat, r.category, amount);
    bump(b.pay, r.payment || '(결제수단 없음)', amount);
    bump(b.item, r.item, amount);
  }
}
const ranked = (map, limit) => [...map.entries()]
  .sort((a, b) => b[1].t - a[1].t || b[1].n - a[1].n || a[0].localeCompare(b[0], 'ko'))
  .slice(0, limit);

function summarize(rows, today) {
  const [ty, tm] = today.split('-').map(Number);
  const months = [];
  for (let i = MONTHS_BACK - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
    months.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
  }
  const data = { all: bucket(), year: bucket() };
  months.forEach((k) => { data[k] = bucket(); });
  for (const r of rows) {
    const key = String(r.date).slice(0, 7);
    if (!data[key]) continue;
    addRow(data[key], r);
    addRow(data.all, r);
    if (key.startsWith(ty + '-')) addRow(data.year, r);
  }
  const thisKey = months[months.length - 1];
  const from = months[0] + '-01';
  const periods = {};
  months.forEach((k) => {
    const [y, m] = k.split('-').map(Number);
    const isThis = k === thisKey;
    periods[k] = {
      key: k,
      from: `${k}-01`,
      to: isThis ? today : `${k}-${pad(lastDay(y, m))}`,
      label: isThis
        ? `${y}년 ${m}월 (${m}월 1일~${m}월 ${Number(today.slice(8))}일, 오늘까지)`
        : `${y}년 ${m}월`,
    };
  });
  periods.all = { key: 'all', from, to: today, label: `최근 ${MONTHS_BACK}개월 (${from} ~ ${today})` };
  periods.year = { key: 'year', from: `${ty}-01-01`, to: today, label: `${ty}년 (1월 1일 ~ 오늘 ${today})` };
  return { today, months, thisKey, lastKey: months[months.length - 2], data, periods };
}

// Gemini에 보내는 요약(JSON). 거래 한 건 한 건은 들어가지 않는다.
function digestFor(s) {
  const one = (key, itemLimit) => {
    const b = s.data[key];
    const p = s.periods[key];
    if (!b.expN && !b.incN) return { key, from: p.from, to: p.to, noRecords: true };
    const list = (map, limit) => ranked(map, limit).map(([name, v]) => [name, v.t, v.n]);
    return {
      key, from: p.from, to: p.to,
      expense: b.exp, expenseCount: b.expN, income: b.inc, incomeCount: b.incN, balance: b.inc - b.exp,
      expenseByCategory: list(b.cat, 20),
      expenseByPayment: list(b.pay, 10),
      topExpenseItems: list(b.item, itemLimit),
      incomeByCategory: list(b.incCat, 10),
    };
  };
  return {
    note: '목록의 각 줄은 [이름, 합계(원), 건수] 이다.',
    today: s.today,
    range: { from: s.periods.all.from, to: s.today },
    thisMonth: { key: s.thisKey, from: s.periods[s.thisKey].from, to: s.today },
    lastMonth: s.lastKey,
    months: s.months.map((k) => one(k, 10)),
    year: one('year', 15),
    all: one('all', 15),
  };
}

/* ---------- 화면에 그대로 보여 줄 표 (서버가 계산한 숫자) ---------- */
const TABLE_TYPES = ['summary', 'category', 'item', 'payment', 'income', 'monthly'];

function buildTable(s, type, periodKey) {
  if (type === 'monthly') {
    const rows = s.months.map((k) => {
      const b = s.data[k];
      const [y, m] = k.split('-').map(Number);
      const name = `${y}년 ${m}월` + (k === s.thisKey ? ' (오늘까지)' : '');
      if (!b.expN && !b.incN) return [name, '기록 없음', '기록 없음', '-', '0건'];
      return [name, won(b.exp), won(b.inc), won(b.inc - b.exp), `${b.expN + b.incN}건`];
    });
    return { title: '월별 지출·수입', note: `${s.periods.all.from} ~ ${s.today}`, columns: ['달', '지출', '수입', '남은 돈', '건수'], numeric: [1, 2, 3, 4], rows };
  }
  const p = s.periods[periodKey];
  const b = s.data[periodKey];
  if (!p || !b) return null;
  const range = `${p.from} ~ ${p.to}`;
  if (!b.expN && !b.incN) return { empty: true, label: p.label };
  const rankRows = (map, total, limit) => ranked(map, limit).map(([name, v], i) =>
    [String(i + 1), name, won(v.t), `${v.n}건`, total ? `${Math.round((v.t / total) * 100)}%` : '-']);
  if (type === 'summary') {
    return {
      title: `${p.label} 합계`, note: range, columns: ['구분', '금액', '건수'], numeric: [1, 2],
      rows: [['지출', won(b.exp), `${b.expN}건`], ['수입', won(b.inc), `${b.incN}건`], ['남은 돈 (수입 − 지출)', won(b.inc - b.exp), '']],
    };
  }
  const kinds = {
    category: [b.cat, b.exp, 20, '지출 카테고리별', '카테고리', b.expN, '지출'],
    item: [b.item, b.exp, 10, '지출 항목별 상위 10', '항목', b.expN, '지출'],
    payment: [b.pay, b.exp, 10, '지출 결제수단별', '결제수단', b.expN, '지출'],
    income: [b.incCat, b.inc, 10, '수입 카테고리별', '카테고리', b.incN, '수입'],
  }[type];
  if (!kinds) return null;
  const [map, total, limit, name, col, count, kind] = kinds;
  if (!count) return { empty: true, label: `${p.label} ${kind}` };
  return {
    title: `${p.label} ${name}`,
    note: `${range} · ${kind} ${count}건 · 합계 ${won(total)}`,
    columns: ['순위', col, '금액', '건수', '비율'], numeric: [0, 2, 3, 4],
    rows: rankRows(map, total, limit),
  };
}

/* ---------- Supabase: 로그인 확인 + 내 기록 읽기 ---------- */
async function getUser(url, anonKey, token) {
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

async function readRows(url, anonKey, token, userId, from, to) {
  const out = [];
  for (let offset = 0; offset < MAX_ROWS; offset += 1000) {
    const q = `select=date,kind,item,amount,category,payment&user_id=eq.${userId}&date=gte.${from}&date=lte.${to}` +
      `&order=date.asc,id.asc&limit=1000&offset=${offset}`;
    // 로그인한 사람의 토큰으로 읽는다 → 행 규칙(RLS)이 그대로 적용되어 자기 기록만 나온다
    const r = await fetch(`${url}/rest/v1/transactions?${q}`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error('read_failed');
    const part = await r.json();
    out.push(...part);
    if (part.length < 1000) break;
  }
  return out;
}

/* ---------- Gemini ---------- */
const SYSTEM = `너는 '가계부 앱'의 도우미다. 아래에 주어지는 사용자의 가계부 "요약(JSON)"만 근거로 한국어로 답한다.

규칙
1. 요약에 있는 숫자만 쓴다. 요약에 없는 금액·건수·항목·날짜는 절대 지어내지 않는다. 계산이 필요하면 요약의 숫자로만 한다.
2. 요약의 범위는 range.from ~ range.to 이다. 그 밖의 기간, noRecords 가 true 인 기간, 요약에 없는 항목을 물으면 "그 기간(또는 항목)은 기록이 없어요"라고 답한다. 추측하거나 비슷한 값으로 대신하지 않는다.
3. "이번 달"은 thisMonth.from(1일)부터 thisMonth.to(오늘)까지다. 이번 달을 말할 때는 답에 그 날짜 범위를 함께 적는다. "지난달"은 lastMonth, "올해"는 year 이다.
4. 요약은 월 단위 합계다. 특정 날짜·주 단위, 거래 한 건 한 건은 알 수 없다고 말한다.
5. 순위, 금액 목록, 합계처럼 숫자가 중요한 질문이면 tables 에 화면에 보여 줄 표를 고른다(최대 2개). 표의 숫자는 서버가 직접 채운다. answer 에는 목록을 다시 나열하지 말고, 표를 1~3문장으로 설명만 한다.
6. 가계부 기록과 관계없는 질문에는 "가계부 기록에 대해서만 답할 수 있어요"라고 짧게 말하고 tables 는 비운다.
7. 투자·대출 권유 같은 금융 조언은 하지 않는다.
8. answer 는 쉬운 말로 4문장 이하로 쓴다. 마크다운 기호(*, #, |)는 쓰지 않는다.

표 종류(type)
- summary: 그 기간의 지출·수입·남은 돈 합계
- category: 지출 카테고리별 순위
- item: 지출 항목별 상위 10
- payment: 지출 결제수단별
- income: 수입 카테고리별
- monthly: 월별 지출·수입 추이 (period 는 "all")
period 는 달 키("YYYY-MM"), "year"(올해), "all"(요약 전체 범위) 중 하나다.`;

async function askGemini(key, digest, question) {
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: `요약(JSON):\n${JSON.stringify(digest)}\n\n질문: ${question}` }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1500,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          answer: { type: 'STRING' },
          tables: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { type: { type: 'STRING', enum: TABLE_TYPES }, period: { type: 'STRING' } },
              required: ['type', 'period'],
            },
          },
        },
        required: ['answer', 'tables'],
      },
    },
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!r.ok) return { status: r.status };
    const j = await r.json();
    const text = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [])
      .filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
    if (!text) return { status: 502 };
    try {
      const o = JSON.parse(text);
      return { status: 200, answer: String(o.answer || '').trim(), tables: Array.isArray(o.tables) ? o.tables : [] };
    } catch {
      return { status: 200, answer: text.slice(0, 600), tables: [] };
    }
  } catch {
    return { status: 504 };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- 요청 처리 ---------- */
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });

  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  const geminiKey = process.env.GEMINI_API_KEY || '';

  // 1) 로그인 확인: 토큰이 없거나 Supabase가 모르는 토큰이면 거절
  const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  if (!m) return send(res, 401, { error: 'login_required', message: '로그인이 필요해요.' });
  if (!url || !anonKey) return send(res, 503, { error: 'not_configured', message: 'AI 채팅이 아직 준비되지 않았어요.' });
  const token = m[1].trim();
  let user = null;
  try { user = await getUser(url, anonKey, token); } catch { /* 아래에서 거절 */ }
  if (!user) return send(res, 401, { error: 'login_required', message: '로그인이 필요해요. 다시 로그인해 주세요.' });

  // 이용권 확인: AI 상담 이용권(1,000원)을 결제해 토스 승인이 끝난 사람만 쓸 수 있다
  let paid = false;
  try { paid = await hasPass(token, user.id); } catch { paid = false; }
  if (!paid) return send(res, 402, { error: 'payment_required', message: 'AI 상담 이용권(1,000원)을 결제하면 채팅이 열려요.' });

  if (!geminiKey) return send(res, 503, { error: 'not_configured', message: 'AI 채팅이 아직 준비되지 않았어요.' });

  // 2) 질문 확인
  let body = {};
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); } catch { body = {}; }
  const question = String(body.question || '').replace(/\s+/g, ' ').trim();
  if (!question) return send(res, 400, { error: 'bad_request', message: '질문을 적어 주세요.' });
  if (question.length > MAX_QUESTION) return send(res, 400, { error: 'bad_request', message: `질문은 ${MAX_QUESTION}자까지 적을 수 있어요.` });

  // 너무 잦은 요청 막기
  const now = Date.now();
  const recent = (hits.get(user.id) || []).filter((t) => now - t < 60000);
  if (recent.length >= PER_MINUTE) return send(res, 429, { error: 'rate_limited', message: '질문이 너무 잦아요. 1분 뒤에 다시 물어봐 주세요.' });
  recent.push(now);
  hits.set(user.id, recent);
  if (hits.size > 500) hits.clear();

  // 3) 내 기록 읽기 → 합계 계산
  const today = todayKST();
  const [ty, tm] = today.split('-').map(Number);
  const first = new Date(Date.UTC(ty, tm - MONTHS_BACK, 1));
  const from = `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-01`;
  let rows;
  try {
    rows = await readRows(url, anonKey, token, user.id, from, today);
  } catch {
    return send(res, 502, { error: 'read_failed', message: '기록을 읽지 못했어요. 잠시 뒤에 다시 시도해 주세요.' });
  }
  const s = summarize(rows, today);
  const base = {
    today,
    range: { from, to: today },
    thisMonth: { from: s.periods[s.thisKey].from, to: today },
    model: MODEL,
  };

  // 기록이 하나도 없으면 Gemini에 묻지 않고 바로 답한다(지어낼 여지를 없앤다)
  if (!rows.length) {
    return send(res, 200, { ...base, answer: `${from}부터 오늘(${today})까지 기록이 없어요. 기록을 넣은 뒤에 다시 물어봐 주세요.`, tables: [], notes: [] });
  }

  // 4) 요약만 Gemini에 보낸다
  const g = await askGemini(geminiKey, digestFor(s), question);
  if (g.status === 429) return send(res, 429, { error: 'rate_limited', message: '지금은 AI 사용 한도를 넘었어요. 잠시 뒤에 다시 물어봐 주세요.' });
  if (g.status !== 200) return send(res, 502, { error: 'ai_failed', message: 'AI가 답을 만들지 못했어요. 잠시 뒤에 다시 시도해 주세요.' });

  // 5) 표는 서버가 계산한 숫자로 만든다 (Gemini가 고른 것은 "종류와 기간"뿐)
  const tables = [];
  const notes = [];
  const seen = new Set();
  let usesThisMonth = /이번\s*달|이달|당월|금월/.test(question);
  for (const t of g.tables.slice(0, 3)) {
    const type = TABLE_TYPES.includes(t && t.type) ? t.type : null;
    const period = type === 'monthly' ? 'all' : String((t && t.period) || '');
    if (!type || seen.has(type + period)) continue;
    seen.add(type + period);
    const table = buildTable(s, type, period);
    if (!table) continue;
    if (table.empty) { notes.push(`${table.label}: 기록이 없어요.`); continue; }
    if (period === s.thisKey) usesThisMonth = true;
    tables.push(table);
    if (tables.length >= 2) break;
  }
  if (usesThisMonth) notes.unshift(`"이번 달"은 ${s.periods[s.thisKey].from}(1일)부터 ${today}(오늘)까지로 계산했어요.`);
  if (tables.length) notes.push('표의 숫자는 가계부 기록으로 서버가 직접 계산한 값이에요.');

  return send(res, 200, { ...base, answer: g.answer || '답을 만들지 못했어요. 질문을 조금 바꿔서 다시 물어봐 주세요.', tables, notes });
};

// 계산 부분만 따로 시험할 수 있게 내보낸다
module.exports._test = { summarize, digestFor, buildTable, won, askGemini };
