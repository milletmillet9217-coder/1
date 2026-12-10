// 내 컴퓨터에서 "로그인 되는 상태"로 앱을 띄우는 작은 서버 (배포에는 쓰이지 않는다).
// .env.local 의 값(SUPABASE_URL, SUPABASE_ANON_KEY, GEMINI_API_KEY)을 읽어 api/ 폴더의 서버 함수를 그대로 실행한다.
// 실행: node scripts/dev-server.js   → http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const envFile = path.join(root, '.env.local');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', () => resolve(''));
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  // api/ 폴더의 서버 함수: Vercel 이 하는 것처럼 req.body, res.status(), res.json() 을 붙여서 부른다
  // _ 로 시작하는 파일(공용 도구)은 Vercel 처럼 바깥에 열지 않는다
  const api = /^\/api\/([a-z0-9][a-z0-9_-]*)$/i.exec(url.pathname);
  if (api) {
    const file = path.join(root, 'api', api[1] + '.js');
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('not found'); }
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (obj) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); };
    const raw = await readBody(req);
    try { req.body = raw && /json/i.test(req.headers['content-type'] || '') ? JSON.parse(raw) : raw; } catch { req.body = {}; }
    try {
      return await require(file)(req, res);
    } catch (e) {
      console.error(e);
      res.statusCode = 500;
      return res.end('server error');
    }
  }

  let file = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
  const rel = path.relative(root, file).split(path.sep);
  // 숨김 파일·폴더(.env.local, .git, .vercel 등)는 내보내지 않는다
  if (!file.startsWith(root) || rel.some((part) => part.startsWith('.') && part !== '.')) { res.statusCode = 404; return res.end('not found'); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  });
}).listen(3000, () => console.log('가계부 앱 (로그인 모드): http://localhost:3000'));
