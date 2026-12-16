const fs = require('fs');
const path = require('path');
const { COURSES_DIR } = require('../paths');
const { crawlCourses } = require('../courses/crawler');
const { crawlingInProgress, semesterToTerm, isSemesterPublished, isPastSemester, findLatestFallback, sendCache, sleep } = require('../courses/cache');

module.exports = async function (req, res, urlObj) {
  const { pathname } = urlObj;
  /* ── /api/courses?year=YYYY&semester=1학기 ── */
  if (pathname === '/api/courses') {
    const year = urlObj.searchParams.get('year') || String(new Date().getFullYear());
    const sem  = urlObj.searchParams.get('semester') || '1학기';
    const term = semesterToTerm(sem);
    const cacheKey  = `courses_${year}_${term}`;
    const cachePath = path.join(COURSES_DIR, `${cacheKey}.json`);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');

    // ── 기본 courses.json → courses_2026_1.json 으로 마이그레이션 (최초 1회)
    const defaultPath = path.join(COURSES_DIR, 'courses.json');
    const migrated    = path.join(COURSES_DIR, 'courses_2026_1.json');
    if (fs.existsSync(defaultPath) && !fs.existsSync(migrated)) {
      fs.copyFileSync(defaultPath, migrated);
    }

    const published = isSemesterPublished(year, term);
    const frozen    = isPastSemester(year, term); // 종강된 학기 → 데이터 불변, 영구 캐시
    const force     = urlObj.searchParams.get('force') === 'true'; // 강제 재크롤

    // force=true 이면 캐시 삭제 후 재크롤
    if (force && fs.existsSync(cachePath) && !crawlingInProgress.has(cacheKey)) {
      fs.unlinkSync(cachePath);
      console.log(`[server] ${year}-${sem} 강제 재크롤 요청 — 캐시 삭제`);
    }

    // ── 케이스 A-0: 이미 끝난 학기 — 캐시가 있으면 영구 사용, 없으면 1회만 크롤
    if (frozen) {
      if (fs.existsSync(cachePath)) {
        console.log(`[server] 지난 학기 캐시 반환 (영구): ${cachePath}`);
        return sendCache(res, cachePath, year, sem, false);
      }
      // 캐시 파일이 아직 없는 경우 → 1회 크롤 후 영구 저장
      if (crawlingInProgress.has(cacheKey)) {
        let waited = 0;
        while (crawlingInProgress.has(cacheKey) && waited < 60000) {
          await sleep(1000); waited += 1000;
        }
        if (fs.existsSync(cachePath)) return sendCache(res, cachePath, year, sem, false);
        res.writeHead(503); res.end(JSON.stringify({error:'크롤링 타임아웃'}));
        return;
      }
      crawlingInProgress.add(cacheKey);
      console.log(`[server] ${year}-${sem} 지난 학기 최초 크롤링 시작`);
      res.writeHead(202, {'Content-Type':'application/json', 'X-Is-Fallback':'false'});
      res.end(JSON.stringify({status:'crawling', message:`${year} ${sem} 강의 데이터 수집 중… 약 1~2분 후 자동으로 표시됩니다.`}));
      crawlCourses(year, term).then(courses => {
        if (!fs.existsSync(COURSES_DIR)) fs.mkdirSync(COURSES_DIR, {recursive:true});
        fs.writeFileSync(cachePath, JSON.stringify(courses, null, 2), 'utf-8');
        console.log(`[server] 지난 학기 캐시 저장 (영구): ${cachePath}`);
      }).catch(e => console.error('[server] 크롤링 실패:', e.message))
        .finally(() => crawlingInProgress.delete(cacheKey));
      return;
    }

    // ── 케이스 A: 진행 중/예정 학기 (개설 공시됨)
    if (published) {
      // 캐시가 있으면 무조건 즉시 반환 (TTL 없음 — 학기 데이터는 변하지 않음)
      if (fs.existsSync(cachePath)) {
        return sendCache(res, cachePath, year, sem, false);
      }

      // 크롤 진행 중이면 완료 대기 후 반환
      if (crawlingInProgress.has(cacheKey)) {
        let waited = 0;
        while (crawlingInProgress.has(cacheKey) && waited < 120000) {
          await sleep(1000); waited += 1000;
        }
        if (fs.existsSync(cachePath)) return sendCache(res, cachePath, year, sem, false);
        res.writeHead(503); res.end(JSON.stringify({error:'크롤링 타임아웃'}));
        return;
      }

      // 캐시 없음 → 크롤링 시작 (202 반환, 클라이언트가 폴링)
      crawlingInProgress.add(cacheKey);
      console.log(`[server] ${year}-${sem} 첫 크롤링 시작`);
      res.writeHead(202, {'Content-Type':'application/json', 'X-Is-Fallback':'false'});
      res.end(JSON.stringify({status:'crawling', message:`${year} ${sem} 강의 데이터 수집 중… 잠시만 기다려 주세요.`}));
      crawlCourses(year, term).then(courses => {
        if (!fs.existsSync(COURSES_DIR)) fs.mkdirSync(COURSES_DIR, {recursive:true});
        fs.writeFileSync(cachePath, JSON.stringify(courses, null, 2), 'utf-8');
        console.log(`[server] 캐시 저장 완료: ${cachePath}`);
      }).catch(e => console.error('[server] 크롤링 실패:', e.message))
        .finally(() => crawlingInProgress.delete(cacheKey));
      return;
    }

    // ── 케이스 B: 아직 미개설 학기 → 직전 동일 학기 폴백
    const fallback = findLatestFallback(term, year);
    if (fallback) {
      console.log(`[server] ${year} ${sem} 미개설 → ${fallback.year} ${sem} 폴백`);
      return sendCache(res, fallback.path, fallback.year, sem, true);
    }

    // 폴백도 없으면 빈 배열
    res.setHeader('X-Is-Fallback', 'false');
    res.writeHead(200);
    res.end('[]');
    return;
  }

};
