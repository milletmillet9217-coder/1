// Vercel 서버 함수: 로그인한 사람에게 AI 상담 이용권이 있는지 알려 준다 ({ paid: true/false }).
const { PRICE, PRODUCT, getUser, bearer, hasPass, send } = require('./_pay');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { message: '잘못된 요청이에요.' });
  const token = bearer(req);
  const user = await getUser(token);
  if (!user) return send(res, 401, { message: '로그인이 필요해요.' });
  let paid = false;
  try { paid = await hasPass(token, user.id); } catch { paid = false; }
  return send(res, 200, { paid, price: PRICE, product: PRODUCT });
};
