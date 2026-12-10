// 결제 관련 공용 도구 (파일 이름이 _ 로 시작해서 Vercel 서버 함수로 공개되지 않는다).
// - 토스페이먼츠 시크릿 키는 환경변수 TOSS_SECRET_KEY 에서만 읽는다. live_ 키는 받지 않는다(테스트 결제만).
// - "이용권이 있는지"는 결제 기록 표만 믿지 않고, 토스에 그 주문이 정말 결제 완료(DONE)인지 다시 물어서 정한다.

const PRICE = 1000;                    // AI 상담 이용권 가격(원)
const PRODUCT = 'AI 상담 이용권';
const TOSS_API = 'https://api.tosspayments.com/v1';

// 주문번호는 "chat-<사용자ID>-<임의 글자>" 모양으로 만든다 → 주문번호만 보고도 누구 것인지 확인할 수 있다
const orderPrefix = (userId) => `chat-${userId}-`;

function tossKey() {
  const key = process.env.TOSS_SECRET_KEY || '';
  if (!key.startsWith('test_')) return ''; // 비어 있거나 live_ 키면 쓰지 않는다
  return key;
}

async function toss(path, { method = 'GET', body } = {}) {
  const key = tossKey();
  if (!key) return { status: 503, data: { code: 'NOT_CONFIGURED', message: '결제가 아직 준비되지 않았어요.' } };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(TOSS_API + path, {
      method,
      headers: {
        // 토스 API는 "시크릿 키:" 를 base64 로 바꿔 Basic 인증으로 보낸다
        Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'),
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    let data = {};
    try { data = await r.json(); } catch { /* 빈 응답 */ }
    return { status: r.status, data };
  } catch {
    return { status: 504, data: { code: 'TIMEOUT', message: '토스페이먼츠에 연결하지 못했어요.' } };
  } finally {
    clearTimeout(timer);
  }
}

// 토스가 알려 준 결제가 "이 사람의 1,000원 이용권 결제 완료"인지
function isValidPass(p, userId) {
  return !!p && p.status === 'DONE' && Number(p.totalAmount) === PRICE &&
    typeof p.orderId === 'string' && p.orderId.startsWith(orderPrefix(userId));
}

/* ---------- Supabase (로그인한 사람의 토큰으로 → 행 규칙 RLS 그대로 적용) ---------- */
function supa() {
  return {
    url: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY || '',
  };
}

function bearer(req) {
  const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  return m ? m[1].trim() : '';
}

async function getUser(token) {
  const { url, anonKey } = supa();
  if (!url || !anonKey || !token) return null;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id ? u : null;
  } catch {
    return null;
  }
}

async function rest(token, path, opts = {}) {
  const { url, anonKey } = supa();
  return fetch(`${url}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
}

// 결제 기록 한 줄 저장 (이미 있으면 그대로 둔다)
async function savePayment(token, p) {
  const r = await rest(token, 'payments', {
    method: 'POST',
    headers: { Prefer: 'return=minimal,resolution=ignore-duplicates' },
    body: JSON.stringify({
      order_id: p.orderId,
      payment_key: String(p.paymentKey || '').slice(0, 200),
      amount: Number(p.totalAmount),
      status: 'DONE',
      approved_at: p.approvedAt || null,
    }),
  });
  return r.ok || r.status === 409;
}

// 이용권이 있는지: 내 결제 기록(최근 5개)을 토스에 다시 확인한다. 같은 사람은 10분 동안 결과를 기억한다.
const passCache = new Map();
async function hasPass(token, userId) {
  const hit = passCache.get(userId);
  if (hit && hit.until > Date.now()) return true;
  const r = await rest(token, `payments?select=order_id&user_id=eq.${userId}&status=eq.DONE&order=created_at.desc&limit=5`);
  if (!r.ok) return false;
  const rows = await r.json();
  for (const row of rows) {
    if (!String(row.order_id).startsWith(orderPrefix(userId))) continue;
    const t = await toss(`/payments/orders/${encodeURIComponent(row.order_id)}`);
    if (t.status === 200 && isValidPass(t.data, userId)) {
      if (passCache.size > 1000) passCache.clear();
      passCache.set(userId, { until: Date.now() + 10 * 60 * 1000 });
      return true;
    }
  }
  return false;
}

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

module.exports = { PRICE, PRODUCT, orderPrefix, toss, isValidPass, getUser, bearer, savePayment, hasPass, passCache, send };
