const fs = require('fs');
const path = require('path');
const { COURSES_DIR } = require('../paths');
const { crawlCourses } = require('./crawler');

/* ─────────────────────────────────────────────
   Shared helpers (copied from crawl_to_courses_json.js)
───────────────────────────────────────────── */
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

/* ─────────────────────────────────────────────
   서버
───────────────────────────────────────────── */
const crawlingInProgress = new Set();

function semesterToTerm(sem) {
  return({'1학기':'1','2학기':'2','여름학기':'3','겨울학기':'4'})[sem] || '1';
}
function termToSemester(term) {
  return({'1':'1학기','2':'2학기','3':'여름학기','4':'겨울학기'})[String(term)] || '1학기';
}

/* 해당 학기 개설강좌가 실제로 공시됐을 법한 시점인지 판단
   1학기: 2월 이후 공시 (term=1)
   2학기: 7월 이후 공시 (term=2)
   여름학기: 6월 이후 (term=3)
   겨울학기: 11월 이후 (term=4) */
function isSemesterPublished(year, term) {
  const now  = new Date();
  const nowY = now.getFullYear();
  const nowM = now.getMonth() + 1;
  const yr   = Number(year);
  if (yr < nowY) return true;
  if (yr > nowY) return false;
  const pubMonth = { '1': 2, '2': 7, '3': 6, '4': 11 };
  return nowM >= (pubMonth[String(term)] || 1);
}

/* 이미 끝난 학기인지 판단 — 지난 학기는 데이터가 변하지 않으므로 영구 캐시 사용
   끝났다고 보는 기준:
     - 요청 연도 < 현재 연도: 모든 학기
     - 요청 연도 == 현재 연도:
         1학기(term=1): 7월 이후 (종강 기준)
         여름학기(term=3): 9월 이후
         2학기·겨울학기: 같은 연도 내에는 아직 끝나지 않음 */
function isPastSemester(year, term) {
  const now  = new Date();
  const nowY = now.getFullYear();
  const nowM = now.getMonth() + 1;
  const yr   = Number(year);
  if (yr < nowY) return true;
  if (yr > nowY) return false;
  const endMonth = { '1': 7, '3': 9 }; // 2·4학기는 같은 연도 내 종강 없음
  return nowM >= (endMonth[String(term)] ?? Infinity);
}

/* 캐시 파일이 있으면 항상 즉시 반환 — TTL 없음 (학기 데이터는 바뀌지 않음) */

/* data/ 폴더에서 특정 term의 가장 최근 캐시 파일 탐색
   beforeYear: 이 연도보다 strictly 이전 년도만 허용 (미개설 폴백용) */
function findLatestFallback(term, beforeYear) {
  if (!fs.existsSync(COURSES_DIR)) return null;
  const files = fs.readdirSync(COURSES_DIR);
  let best = null;
  for (const f of files) {
    const m = f.match(/^courses_(\d{4})_(\d)\.json$/);
    if (!m || m[2] !== String(term)) continue;
    const yr = Number(m[1]);
    if (beforeYear && yr >= Number(beforeYear)) continue; // 요청 연도 이상은 제외
    if (!best || yr > best.year) best = { year: yr, path: path.join(COURSES_DIR, f) };
  }
  // 기본 courses.json → 2026 1학기로 간주
  if (!best && String(term) === '1') {
    const def = path.join(COURSES_DIR, 'courses.json');
    if (fs.existsSync(def)) best = { year: 2026, path: def };
  }
  return best;
}

/* 캐시를 반환하되, 폴백인 경우 헤더에 실제 년도/학기 표시 */
function sendCache(res, cachePath, actualYear, actualSem, isFallback) {
  res.setHeader('X-Actual-Year',     String(actualYear));
  res.setHeader('X-Actual-Semester', encodeURIComponent(actualSem)); // 한글 → URI 인코딩
  res.setHeader('X-Is-Fallback',     isFallback ? 'true' : 'false');
  res.writeHead(200);
  fs.createReadStream(cachePath).pipe(res);
}


function warmCurrentSemester() {
  // → 첫 방문자가 로딩을 기다리지 않도록 미리 준비
  (() => {
    const now   = new Date();
    const year  = String(now.getFullYear());
    const month = now.getMonth() + 1;
    // 현재 달 기준 진행 중인 학기 추정
    let term;
    if      (month >= 9)  term = '2'; // 2학기
    else if (month >= 7)  term = '3'; // 여름학기
    else if (month >= 3)  term = '1'; // 1학기
    else                  term = '4'; // 겨울학기 (1~2월)

    const cacheKey  = `courses_${year}_${term}`;
    const cachePath = path.join(COURSES_DIR, `${cacheKey}.json`);
    if (!fs.existsSync(cachePath) && !crawlingInProgress.has(cacheKey)) {
      const sem = termToSemester(term);
      console.log(`[server] 시작 시 ${year} ${sem} 선크롤 시작…`);
      crawlingInProgress.add(cacheKey);
      crawlCourses(year, term).then(courses => {
        if (!fs.existsSync(COURSES_DIR)) fs.mkdirSync(COURSES_DIR, {recursive:true});
        fs.writeFileSync(cachePath, JSON.stringify(courses, null, 2), 'utf-8');
        console.log(`[server] 선크롤 완료: ${cachePath}`);
      }).catch(e => console.error('[server] 선크롤 실패:', e.message))
        .finally(() => crawlingInProgress.delete(cacheKey));
    }
  })();
}

module.exports = { crawlingInProgress, semesterToTerm, isSemesterPublished, isPastSemester, findLatestFallback, sendCache, sleep, warmCurrentSemester };
