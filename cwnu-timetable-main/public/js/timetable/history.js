function semOrdinal(sem) {
  return ({ '1학기': 1, '여름학기': 2, '2학기': 3, '겨울학기': 4 })[sem] ?? 3;
}

/* 해당 학년도+학기가 현재 시점 기준으로 이미 끝났는지 판단
   1학기: 3~7월 → 8월 이후부터 종료로 간주
   여름학기: 7~8월 → 9월 이후부터 종료로 간주
   2학기: 9~12월 → 다음해부터 종료로 간주
   겨울학기: 1~2월 → 3월 이후(같은 해 혹은 다음해)부터 종료로 간주 */
function isPastSemester(year, sem) {
  const now  = new Date();
  const nowY = now.getFullYear();
  const nowM = now.getMonth() + 1; // 1~12
  const yr   = Number(year);
  if (yr < nowY) return true;
  if (yr > nowY) return false;
  // 같은 연도
  if (sem === '1학기')   return nowM >= 7;   // 7월 이후면 1학기 종료
  if (sem === '여름학기') return nowM >= 9;   // 9월 이후면 여름학기 종료
  if (sem === '2학기')   return false;        // 2학기는 같은 해엔 아직 안 끝남
  if (sem === '겨울학기') return false;        // 겨울학기도 마찬가지
  return false;
}

/* 지난 학기 timetables에서 과목명 Set 반환 */
function getPastTimetableCourseNames(state) {
  const names = new Set();
  for (const [key, courses] of Object.entries(state.timetables || {})) {
    const m = key.match(/^(\d{4})_(.+)$/);
    if (!m) continue;
    if (isPastSemester(m[1], m[2])) {
      (courses || []).forEach(c => names.add(c.name.trim().toLowerCase()));
    }
  }
  return names;
}
function calcAccumulatedCredits(state) {
  let total = 0;
  for (const [key, courses] of Object.entries(state.timetables || {})) {
    const m = key.match(/^(\d{4})_(.+)$/);
    if (!m) continue;
    if (isPastSemester(m[1], m[2])) {
      total += (courses || []).reduce((s, c) => s + (Number(c.credits) || 0), 0);
    }
  }
  return total;
}

