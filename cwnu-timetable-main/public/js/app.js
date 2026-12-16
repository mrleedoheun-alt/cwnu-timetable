const { timeToMin, courseToFlat, slotsOverlap, normName, baseName, courseNameMatchesBase, REQUIRED_LIBERAL_GROUPS, REQUIRED_GYUNHYUNG_AREAS, LIBERAL_REQ, getRequiredGroup, gradeOk } = TimetableEngine;

/* ============================================================
   Constants & Storage Keys
   ============================================================ */

// 학과 목록은 courses.json에서 동적으로 로드 (아래 loadDepartments 참조)
let DEPARTMENTS = [];

// 졸업요건 데이터가 없어 선택 불가한 학과
const DEPTS_NO_GRAD_REQS = new Set([
  'RISE사업단',
  '경영계열 자율전공학부',
  '공학계열 자율전공학부',
  '글로벌자율전공학부',
  '기술경영공학과',
  '기초과학부 에너지화학전공',
  '사림아너스학부',
  '사회계열 자율전공학부',
  '에너지화학공학과',
  '인공지능융합공학과',
  '인문계열 자율전공학부',
  '재료금속공학과',
  '첨단소재융합공학과',
]);

const DAY_NAMES   = ['월', '화', '수', '목', '금'];
const HOUR_ROWS   = ['09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00'];
const HOUR_ROWS_END = '18:00';

/* 강의 고유 ID: 학수번호+분반 (없으면 과목명+학과+분반) — 동명이강의 구분용 */
function courseId(c) {
  if (!c) return '';
  if (c.course_code) return c.course_code + '||' + (c.section || '');
  return c.name + '||' + (c.department || '') + '||' + (c.section || '');
}

// 에브리타임 스타일 파스텔 팔레트
const COLORS = [
  { bg: '#ffd6d6', border: '#e05555', text: '#8b0000' },
  { bg: '#ffdfc8', border: '#e07040', text: '#7a3000' },
  { bg: '#fff3c8', border: '#d4a017', text: '#6b4c00' },
  { bg: '#d6f5d6', border: '#4caf50', text: '#1b5e20' },
  { bg: '#c8e8ff', border: '#3a8fd4', text: '#0d3c6e' },
  { bg: '#e8d6ff', border: '#8b5cf6', text: '#4c1d95' },
  { bg: '#ffd6f0', border: '#d4509a', text: '#7a0050' },
  { bg: '#d6fff5', border: '#0ea87a', text: '#004d38' },
  { bg: '#ffe8e8', border: '#c0392b', text: '#7b0000' },
  { bg: '#fff8d6', border: '#c8a000', text: '#5a4000' }
];

// 카테고리별 고정 색상
const CAT_COLORS = {
  '전공필수': { bg: '#ffd6d6', border: '#e05555', text: '#8b0000' },
  '전공선택': { bg: '#ffdfc8', border: '#e07040', text: '#7a3000' },
  '융합전공필수': { bg: '#ffe8e8', border: '#c0392b', text: '#7b0000' },
  '융합전공': { bg: '#ffd6f0', border: '#d4509a', text: '#7a0050' },
  '기초교양': { bg: '#d6f5d6', border: '#4caf50', text: '#1b5e20' },
  '균형교양': { bg: '#c8e8ff', border: '#3a8fd4', text: '#0d3c6e' },
  '확대교양': { bg: '#e8d6ff', border: '#8b5cf6', text: '#4c1d95' },
  '자유선택':  { bg: '#d6fff5', border: '#0ea87a', text: '#004d38' },
};

/* ============================================================
   Auth helpers
   ============================================================ */
/* ============================================================
   Utilities
   ============================================================ */
function getAdmissionYear(sid) {
  return /^\d{8}$/.test(sid) ? Number(sid.slice(0, 4)) : null;
}
function buildAllowedYears(admYear) {
  const cur = new Date().getFullYear();
  const start = admYear || cur - 2;
  const years = [];
  for (let y = cur; y >= start; y--) years.push(y);
  return years;
}
function fillYearOptions(sel, selected, admYear) {
  if (!sel) return;
  sel.innerHTML = buildAllowedYears(admYear).map(y =>
    `<option value="${y}" ${String(y) === String(selected) ? 'selected' : ''}>${y}</option>`
  ).join('');
}
function fillDepartmentOptions(sel, selected = '') {
  if (!sel) return;
  sel.innerHTML = `<option value="">학과 선택</option>` + DEPARTMENTS.map(d =>
    `<option value="${d}" ${d === selected ? 'selected' : ''}>${d}</option>`
  ).join('');
}

async function loadDepartments() {
  if (DEPARTMENTS.length > 0) return; // 이미 로드됨
  try {
    const res  = await fetch('data/all_grad_reqs.json');
    const data = await res.json();
    DEPARTMENTS = Object.keys(data).sort((a, b) => a.localeCompare(b, 'ko'));
  } catch {
    DEPARTMENTS = [];
  }
}
/* ============================================================
   Color map (stable per course name)
   ============================================================ */
function buildColorMap(courses) {
  const map = {};
  let i = 0;
  courses.forEach(c => {
    if (!(c.name in map)) {
      // 카테고리 고정색 우선, 없으면 팔레트 순환
      map[c.name] = CAT_COLORS[c.category] || COLORS[i++ % COLORS.length];
    }
  });
  return map;
}

/* ============================================================
   Timetable Renderer  (handles grouped course objects)
   ============================================================ */
function flattenCourses(courses) {
  // Supports both old {name,day,start,end,room} and new {name,slots:[...]}
  return courses.flatMap(c =>
    c.slots
      ? c.slots.map(s => ({ name: c.name, day: s.day, start: s.start, end: s.end, room: s.room || '' }))
      : [c]
  );
}

function renderTimetable(container, courses, opts = {}) {
  if (!container) return;
  container.innerHTML = '';

  const flat     = flattenCourses(courses);
  const colorMap = buildColorMap(courses);

  const mini      = opts.mini || false;
  const timeColW  = opts.timeColW || (mini ? 32 : 48);
  const hourH     = opts.hourH    || (mini ? 44 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour-h'))  || 60);

  // 모바일에서 컨테이너 너비에 맞게 dayCol 자동 계산
  let dayCol;
  if (opts.dayCol) {
    dayCol = opts.dayCol;
  } else if (mini) {
    dayCol = 62;
  } else {
    const containerW = container.clientWidth || container.offsetWidth || 0;
    dayCol = containerW > 0
      ? Math.floor((containerW - timeColW) / 5)
      : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--day-col')) || 108);
  }

  const baseMin   = timeToMin('09:00');
  const lastMin   = timeToMin(HOUR_ROWS_END);
  const hours     = HOUR_ROWS;

  const wrap = document.createElement('div');
  wrap.className = 'et-wrap';
  if (mini) wrap.style.cssText = `--day-col:${dayCol}px;--hour-h:${hourH}px;font-size:11px;`;

  // Header row
  const top = document.createElement('div');
  top.className = 'et-top';
  top.style.gridTemplateColumns = `${timeColW}px repeat(5, ${dayCol}px)`;
  top.innerHTML = `<div class="corner">시간</div>` +
    DAY_NAMES.map(d => `<div class="day">${d}</div>`).join('');
  wrap.appendChild(top);

  const body = document.createElement('div');
  body.className = 'et-body';

  // Grid
  const grid = document.createElement('div');
  grid.className = 'et-grid';
  grid.style.gridTemplateColumns = `${timeColW}px repeat(5, ${dayCol}px)`;
  hours.forEach(time => {
    const lbl = document.createElement('div');
    lbl.className = 'time-label';
    lbl.style.height = `${hourH}px`;
    lbl.textContent = time;
    grid.appendChild(lbl);
    for (let d = 0; d < 5; d++) {
      const cell = document.createElement('div');
      cell.className = 'day-cell';
      cell.style.height = `${hourH}px`;
      grid.appendChild(cell);
    }
  });

  // Course blocks layer
  const layer = document.createElement('div');
  layer.className = 'courses-layer';
  layer.style.left = `${timeColW}px`;

  const retakeSet = new Set((opts.retakeCourses || []).map(n => n.trim().toLowerCase()));

  flat.forEach(slot => {
    const start = timeToMin(slot.start);
    const end   = timeToMin(slot.end);
    if (end <= start || start < baseMin || end > lastMin) return;
    if (slot.day < 0 || slot.day > 4) return;

    const topPx    = ((start - baseMin) / 60) * hourH;
    const heightPx = ((end - start) / 60) * hourH;
    const leftPx   = slot.day * dayCol + 2;
    const widthPx  = dayCol - 4;

    const color = colorMap[slot.name] || COLORS[0];
    const isRetake = retakeSet.has(slot.name.trim().toLowerCase());
    const block = document.createElement('div');
    block.className = 'course-block' + (isRetake ? ' retake' : '');
    block.style.cssText = `
      left:${leftPx}px; top:${topPx + 1}px;
      width:${widthPx}px; height:${heightPx - 2}px;
      background:${color.bg}; border:1.5px solid ${color.border}; color:${color.text};
    `;
    block.dataset.name = slot.name;
    block.innerHTML = `
      <div class="course-title">${slot.name}</div>
      ${isRetake && !mini ? `<div class="course-meta retake-label">🔄 재수강</div>` : ''}
      ${!mini ? `<div class="course-meta">${slot.start}–${slot.end}</div>` : ''}
      ${!mini && slot.room ? `<div class="course-meta">${slot.room}</div>` : ''}
    `;
    layer.appendChild(block);
  });

  body.appendChild(grid);
  body.appendChild(layer);
  wrap.appendChild(body);
  container.appendChild(wrap);

  // ── 온라인 강의 하단 바 ──
  // online:true 이거나 slots가 빈 배열(비대면/현장실습 등 시간표 없는 과목) 모두 포함
  const onlineCourses = courses.filter(c =>
    c.online || (Array.isArray(c.slots) && c.slots.length === 0)
  );
  if (onlineCourses.length) {
    const bar = document.createElement('div');
    bar.className = 'online-bar' + (mini ? ' online-bar-mini' : '');
    bar.innerHTML = `<div class="online-bar-title">📱 온라인 강의</div>
      <div class="online-bar-chips">${
        onlineCourses.map(c => {
          const color = colorMap[c.name] || COLORS[0];
          const isRetake = retakeSet.has((c.name || '').trim().toLowerCase());
          return `<div class="online-chip${isRetake ? ' retake' : ''}"
            style="background:${color.bg};border-color:${color.border};color:${color.text};"
            data-name="${esc(c.name)}">
            <span class="online-chip-name">${c.name}</span>
            <span class="online-chip-sep">·</span>
            <span class="online-chip-cr">${c.credits}학점</span>
            ${isRetake && !mini ? '<span class="online-chip-retake">🔄</span>' : ''}
          </div>`;
        }).join('')
      }</div>`;
    container.appendChild(bar);
  }

  return layer; // caller may attach click handlers
}

/* ============================================================
   Credit / GPA options
   ============================================================ */
function setupCreditOptions(state) {
  const maxSel  = document.getElementById('maxCredits');
  const gpaInp  = document.getElementById('prevGpa');
  const helpEl  = document.getElementById('creditHelp');
  if (!maxSel || !gpaInp) return;

  function refresh() {
    const gpa   = Number(gpaInp.value || 0);
    const upper = gpa >= 3.8 ? 23 : 20;
    const safe  = Math.min(Number(maxSel.value || state.maxCredits || 20), upper);
    maxSel.innerHTML = Array.from({ length: upper - 11 }, (_, i) => {
      const v = i + 12;
      return `<option value="${v}" ${v === safe ? 'selected' : ''}>${v}학점</option>`;
    }).join('');
    if (helpEl) helpEl.textContent = gpa >= 3.8
      ? '직전학기 성적 3.8 이상 → 최대 23학점'
      : '기본 최대 신청학점은 20학점입니다.';
    state.prevGpa  = gpa;
    state.maxCredits = safe;
    saveState(state);
  }
  gpaInp.addEventListener('input', refresh);
  maxSel.addEventListener('change', () => { state.maxCredits = Number(maxSel.value); saveState(state); });
  refresh();
}

/* ============================================================
   Logout
   ============================================================ */
function setupLogout() {
  document.querySelectorAll('.logout-btn').forEach(btn => {
    btn.addEventListener('click', () => { clearSession(); location.href = 'login.html'; });
  });
}

function setupSidebarToggle() {
  const sidebar  = document.querySelector('.sidebar');
  const overlay  = document.getElementById('sidebarOverlay');
  const openBtn  = document.getElementById('hamburgerBtn');
  const closeBtn = document.getElementById('sidebarCloseBtn');
  if (!sidebar || !overlay || !openBtn) return;

  const open  = () => { sidebar.classList.add('open');    overlay.classList.add('active'); };
  const close = () => { sidebar.classList.remove('open'); overlay.classList.remove('active'); };

  openBtn.addEventListener('click', open);
  closeBtn?.addEventListener('click', close);
  overlay.addEventListener('click', close);
  document.querySelectorAll('.side-link').forEach(a => a.addEventListener('click', close));
}

function setupBottomNav() {
  if (document.querySelector('.mobile-tabbar')) return;
  const page = document.body.dataset.page || '';
  const items = [
    { page: 'index', href: 'index.html', icon: '⌂', label: '홈' },
    { page: 'generate', href: 'generate.html', icon: '▦', label: '시간표' },
    { page: 'classroom', href: 'classroom.html', icon: '⌖', label: '강의실' },
    { page: 'library', href: 'library.html', icon: '▣', label: '도서관' },
    { page: 'settings', href: 'settings.html', icon: '⚙', label: '설정' },
  ];
  const nav = document.createElement('nav');
  nav.className = 'mobile-tabbar';
  nav.setAttribute('aria-label', '주요 메뉴');
  nav.innerHTML = items.map(item => `
    <a class="mobile-tab${item.page === page ? ' active' : ''}" href="${item.href}">
      <span class="mobile-tab-icon">${item.icon}</span>
      <span class="mobile-tab-label">${item.label}</span>
    </a>
  `).join('');
  document.body.appendChild(nav);
}

function setupHeaderLogout() {
  if (document.querySelector('.top-logout-btn')) return;
  const header = document.querySelector('.page-header');
  if (!header) return;
  const btn = document.createElement('button');
  btn.className = 'top-logout-btn logout-btn';
  btn.type = 'button';
  btn.title = '로그아웃';
  btn.setAttribute('aria-label', '로그아웃');
  btn.innerHTML = '<span class="top-logout-icon">⏻</span><span class="top-logout-label">로그아웃</span>';
  header.appendChild(btn);
}

/* ============================================================
   Helpers
   ============================================================ */
function esc(str) {
  return String(str).replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function catClass(cat) {
  if (cat === '전공필수')   return 'req';
  if (cat === '전공선택')   return 'elec';
  if (cat === '융합전공필수') return 'fusion-req';
  if (cat === '융합전공')   return 'fusion';
  if (cat === '기초교양')   return 'basic';
  if (cat === '균형교양')   return 'balance';
  if (cat === '확대교양')   return 'expand';
  if (cat === '자유선택')   return 'free';
  return 'other';
}

/* ============================================================
   Init
   ============================================================ */
async function init() {
  const page = document.body.dataset.page;

  if (page === 'login') {
    if (getSession()) { location.href = 'index.html'; return; }
    await setupLoginPage();
    return;
  }

  if (!getSession()) { location.href = 'login.html'; return; }

  setupSidebarToggle();
  setupBottomNav();
  setupHeaderLogout();
  setupLogout();
  let state = loadState();
  try {
    const profile = await socialProfile(state.studentId);
    mergeServerUserLocal(profile.user);
    if (profile.state && Object.keys(profile.state).length) {
      applyServerState(state.studentId, profile.state);
      state = loadState();
    }
    if (profile.user) state.shareTimetable = !!profile.user.shareTimetable;
  } catch (e) {
    console.warn('[social] profile load failed:', e.message);
  }

  if (typeof setupCurrentPage === 'function') await setupCurrentPage(state);
  if (page === 'signup')   location.href = getSession() ? 'index.html' : 'login.html';
}

document.addEventListener('DOMContentLoaded', init);

