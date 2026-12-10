// Vercel 서버 함수: 결제 성공 페이지로 돌아왔을 때 결제를 "승인"한다.
// 1) 로그인 확인(없으면 401)  2) 금액이 1,000원인지, 주문번호가 이 사람 것인지 확인
// 3) 토스페이먼츠에 승인 요청  4) 승인되면 결제 기록 표(payments)에 저장 → 채팅이 열린다
const { PRICE, orderPrefix, toss, isValidPass, getUser, bearer, savePayment, passCache, send } = require('./_pay');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { ok: false, message: '잘못된 요청이에요.' });

  const token = bearer(req);
  const user = await getUser(token);
  if (!user) return send(res, 401, { ok: false, code: 'LOGIN_REQUIRED', message: '로그인이 필요해요. 다시 로그인해 주세요.' });

  let body = {};
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); } catch { body = {}; }
  const paymentKey = String(body.paymentKey || '').trim();
  const orderId = String(body.orderId || '').trim();
  const amount = Number(body.amount);

  // 금액 확인: 1,000원이 아니면 토스에 승인을 요청하지 않는다
  if (amount !== PRICE) {
    return send(res, 400, { ok: false, code: 'AMOUNT_MISMATCH', message: `결제 금액이 이용권 가격(${PRICE.toLocaleString('ko-KR')}원)과 달라서 승인하지 않았어요.` });
  }
  if (!paymentKey || paymentKey.length > 200 || !orderId.startsWith(orderPrefix(user.id)) || orderId.length > 64) {
    return send(res, 400, { ok: false, code: 'BAD_ORDER', message: '이 계정의 주문이 아니어서 승인하지 않았어요.' });
  }

  // 토스에 승인 요청
  let t = await toss('/payments/confirm', { method: 'POST', body: { paymentKey, orderId, amount } });

  // 새로고침 등으로 이미 승인된 주문이면, 토스에 결제 상태를 다시 물어 확인한다
  if (t.status !== 200 && t.data && t.data.code === 'ALREADY_PROCESSED_PAYMENT') {
    t = await toss(`/payments/orders/${encodeURIComponent(orderId)}`);
  }

  if (t.status !== 200 || !isValidPass(t.data, user.id)) {
    const message = (t.data && t.data.message) || '결제를 승인하지 못했어요.';
    return send(res, t.status === 200 ? 400 : (t.status || 502), { ok: false, code: (t.data && t.data.code) || 'CONFIRM_FAILED', message });
  }

  const saved = await savePayment(token, t.data);
  if (!saved) {
    return send(res, 500, { ok: false, code: 'SAVE_FAILED', message: '결제는 승인됐지만 기록을 저장하지 못했어요. 새로고침한 뒤 다시 확인해 주세요.' });
  }
  passCache.delete(user.id);
  return send(res, 200, { ok: true, orderId, amount: PRICE, approvedAt: t.data.approvedAt || null, method: t.data.method || '' });
};
