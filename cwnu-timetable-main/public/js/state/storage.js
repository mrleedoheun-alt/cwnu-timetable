const USERS_KEY    = 'tt_users_v1';
const SESSION_KEY  = 'tt_session_v1';
const STATE_PREFIX = 'tt_state_v1_';

function getUsers() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY) || '[]'); } catch { return []; }
}
function saveUsers(u) { localStorage.setItem(USERS_KEY, JSON.stringify(u)); }

function getSession() {
  return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || null;
}
function setSession(sid) {
  sessionStorage.setItem(SESSION_KEY, sid);
  localStorage.setItem(SESSION_KEY, sid);
}
function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
function findUser(sid) {
  return getUsers().find(u => u.studentId === sid) || null;
}
function mergeServerUserLocal(user) {
  if (!user?.studentId) return;
  const users = getUsers();
  const idx = users.findIndex(u => u.studentId === user.studentId);
  const merged = { ...(idx >= 0 ? users[idx] : {}), studentId: user.studentId, department: user.department || '', shareTimetable: !!user.shareTimetable };
  if (idx >= 0) users[idx] = merged; else users.push(merged);
  saveUsers(users);
}
function applyServerState(studentId, serverState) {
  if (!studentId || !serverState || !Object.keys(serverState).length) return;
  const base = { ...DEFAULT_STATE, ...serverState, studentId };
  migrateLegacyCourses(base);
  localStorage.setItem(STATE_PREFIX + studentId, JSON.stringify(base));
}

/* ============================================================
   Per-user state
   ============================================================ */
const DEFAULT_STATE = {
  studentId: '', department: '', year: '', semester: '1학기',
  totalCredits: 0, prevGpa: 3.6, appliedCredits: 0, maxCredits: 20,
  timetables: {},        // { "2026_1학기": [...courses], "2025_2학기": [...] }
  courses: [],           // 하위호환: index 페이지에서 현재 학기 courses 참조
  completedCourses: [],  // array of course names already taken
  excludedCourses: [],   // array of course names to exclude from auto-gen
  pinnedCourses: [],     // array of course names to force-include in auto-gen
  retakeCourses: [],     // array of course names marked as needing retake (not counted as completed)
  allowRetake: false,    // if true, completed courses can appear in auto-gen
  shareTimetable: false
};

function loadState() {
  const sid = getSession();
  if (!sid) return { ...DEFAULT_STATE };
  const raw = localStorage.getItem(STATE_PREFIX + sid);
  const user = findUser(sid);
  const base = { ...DEFAULT_STATE, studentId: sid, department: user?.department || '' };
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw);
    const state = { ...base, ...parsed };
    migrateLegacyCourses(state); // 기존 단일 courses 배열 → timetables 마이그레이션
    return state;
  } catch { return base; }
}
function saveLocalState(s) {
  if (s.studentId) localStorage.setItem(STATE_PREFIX + s.studentId, JSON.stringify(s));
}
function saveState(s) {
  saveLocalState(s);
  return syncStateToServer(s);
}

/* ============================================================
   Timetable-per-semester helpers
   ============================================================ */
function ttKey(year, semester) {
  return `${year}_${semester || '1학기'}`;
}
function getTimetable(state, year, semester) {
  if (!state.timetables) state.timetables = {};
  const k = ttKey(year || state.year, semester || state.semester);
  return state.timetables[k] || [];
}
function setTimetable(state, year, semester, courses) {
  if (!state.timetables) state.timetables = {};
  const k = ttKey(year || state.year, semester || state.semester);
  state.timetables[k] = courses;
  // state.courses는 현재 선택 학기를 mirror (index 페이지 호환용)
  if (k === ttKey(state.year, state.semester)) state.courses = courses;
}
// 기존 state.courses(단일 배열)를 timetables로 마이그레이션
function migrateLegacyCourses(state) {
  if (!state.timetables) state.timetables = {};
  if (state.courses?.length) {
    const k = ttKey(state.year || new Date().getFullYear(), state.semester || '1학기');
    if (!state.timetables[k]) {
      state.timetables[k] = state.courses;
    }
  }
}

