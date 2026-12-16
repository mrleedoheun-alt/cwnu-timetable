const http = require('http');
const fs = require('fs');
const path = require('path');
const { ROOT_DIR, PUBLIC_DIR, COURSES_DIR, REFERENCE_DIR } = require('./paths');

// .env 파일 자동 로드 (dotenv 없이 직접 파싱)
try {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.+?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    });
  }
} catch {}

const accounts = require('./routes/accounts');
const timetables = require('./routes/timetables');
const friends = require('./routes/friends');
const courses = require('./routes/courses');
const library = require('./routes/library');
const maps = require('./routes/maps');
const { warmCurrentSemester } = require('./courses/cache');
const { initializeSocialStorage } = require('./storage/social');

const MIME = {
  html: 'text/html; charset=utf-8',
  css:  'text/css',
  js:   'application/javascript',
  json: 'application/json'
};

const PORT     = Number(process.env.PORT) || 3000;

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  if ((pathname === '/api/social/signup' && req.method === 'POST') ||
      (pathname === '/api/social/login' && req.method === 'POST') ||
      (pathname === '/api/social/password/reset' && req.method === 'POST') ||
      (pathname === '/api/social/profile' && req.method === 'GET') ||
      (pathname === '/api/social/profile' && req.method === 'POST')) return accounts(req, res, urlObj);
  if (pathname === '/api/social/state' && req.method === 'POST') return timetables(req, res, urlObj);
  if ((pathname === '/api/social/friends/add' && req.method === 'POST') ||
      (pathname === '/api/social/friends/accept' && req.method === 'POST') ||
      (pathname === '/api/social/friends/reject' && req.method === 'POST') ||
      (pathname === '/api/social/friends/remove' && req.method === 'POST') ||
      (pathname === '/api/social/friends' && req.method === 'GET')) return friends(req, res, urlObj);
  if (pathname === '/api/courses') return courses(req, res, urlObj);
  if (pathname === '/api/library') return library(req, res, urlObj);
  if (pathname === '/api/kakao-maps-sdk') return maps(req, res, urlObj);
  const publicData = /^\/data\/(?:all_grad_reqs|curriculum_roadmap|buildings|courses(?:_\d{4}_[1-4])?)\.json$/.test(pathname);
  const fp = publicData
    ? path.join(pathname.startsWith('/data/courses') ? COURSES_DIR : REFERENCE_DIR, path.basename(pathname))
    : path.join(PUBLIC_DIR, pathname === '/' ? 'login.html' : /^\/(?:styles|leaflet)\.css$/.test(pathname) ? '/css' + pathname : pathname);

  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(fp).slice(1);
  res.writeHead(200, {
    'Content-Type':  MIME[ext] || 'text/plain',
    'Cache-Control': 'no-store, max-age=0, must-revalidate',
  });
  fs.createReadStream(fp).pipe(res);
});


initializeSocialStorage();
server.listen(PORT, () => {
  console.log(`서버 실행중: http://localhost:${PORT}`);
  warmCurrentSemester();
});
