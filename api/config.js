// Vercel 서버 함수: 환경변수에 넣어 둔 Supabase 주소와 "공개용" 키를 화면에 알려 준다.
// 공개용 키(anon / publishable)만 넣는다. service_role(secret) 키는 절대 넣지 않는다.
module.exports = (req, res) => {
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  res.setHeader('Cache-Control', 'no-store');
  // 실수로 비밀 키를 넣었으면 화면으로 내보내지 않는다
  const looksSecret = anonKey.startsWith('sb_secret_') || anonKey.includes('service_role');
  res.status(200).json({
    url: process.env.SUPABASE_URL || '',
    anonKey: looksSecret ? '' : anonKey,
    // Google 로그인용 Client ID (공개돼도 되는 값. 보안 비밀번호는 쓰지 않는다)
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  });
};
