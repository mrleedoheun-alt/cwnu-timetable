/* ============================================================
   Page: Generate  (data-page="generate")
   ============================================================ */
let _allCourses     = [];   // loaded from data/courses.json
let _selected       = [];   // courses user has picked (temp, not saved yet)
let _myDepartment   = '';   // 로그인한 사용자의 학과
let _gradReqs       = null; // loaded from data/all_grad_reqs.json
let _currentState   = null; // reference to current page state

// Filter state
let _activeType     = '';   // '' | 'liberal' | 'major'
let _activeDept     = '';   // major: 학과명
let _activeCategory = '';   // liberal: category
let _activeSubtitle = '';   // liberal: subtitle
let _activeYear     = 0;    // 0=전체 1~4=학년

function setupGeneratePage(state) {
  _currentState = state;
  const admYear = getAdmissionYear(state.studentId);

  // Header info
  const sidEl  = document.getElementById('studentIdDisplay');
  const deptEl = document.getElementById('departmentDisplay');
  if (sidEl)  sidEl.textContent  = state.studentId || '-';
  if (deptEl) deptEl.textContent = state.department || '-';

  const yearSel = document.getElementById('generateYear');
  const semSel  = document.getElementById('generateSemester');
  // 기본 선택: 저장된 year > 현재 연도. admYear는 선택 범위 시작값일 뿐
  const defaultYear = state.year || new Date().getFullYear();
  fillYearOptions(yearSel, defaultYear, admYear);
  if (semSel) semSel.value = state.semester || '1학기';

  const reloadCourses = () => {
    state.year     = yearSel?.value || state.year;
    state.semester = semSel?.value  || state.semester;
    // 해당 학기에 저장된 시간표 불러오기
    _selected = [...getTimetable(state, state.year, state.semester)];
    renderSelectedList();
    renderMiniTimetable();
    saveState(state);
    loadCoursesForTerm(state.year, state.semester);
  };
  yearSel?.addEventListener('change', reloadCourses);
  semSel?.addEventListener('change',  reloadCourses);

  const gpaInp = document.getElementById('prevGpa');
  if (gpaInp) gpaInp.value = state.prevGpa ?? 3.6;
  setupCreditOptions(state);

  // Initialize selected from current semester's saved timetable
  _selected = [...getTimetable(state, state.year, state.semester)];

  // 내 학과 세팅
  _myDepartment = state.department || '';

  // Reset filter state on page load
  _activeType = _activeDept = _activeCategory = _activeSubtitle = '';
  _activeYear = 0;

  // Load courses.json + grad reqs + roadmap in parallel, then setup panels
  Promise.all([loadCoursesForTerm(state.year, state.semester), loadGradReqs(), loadRoadmap()]).then(() => {
    setupGradReqPanel(state);
    setupPinnedCourses(state);
    setupExcludedCourses(state);
    setupCompletedCourses(state);
    setupAutoGen(state);
  });

  // Search
  document.getElementById('courseSearch')?.addEventListener('input', renderCourseList);

  // Save button
  document.getElementById('saveCoursesBtn')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = '저장 중…';
    try {
      setTimetable(state, state.year, state.semester, [..._selected]);
      updateSummaryGen(state);
      await saveState(state);
      location.href = 'index.html';
    } catch (error) {
      alert(`서버에 시간표를 저장하지 못했습니다. 다시 시도해 주세요.\n${error.message}`);
      button.disabled = false;
      button.textContent = originalLabel;
    }
  });

  // Clear all
  document.getElementById('clearSelectionBtn')?.addEventListener('click', () => {
    _selected = [];
    renderSelectedList();
    renderMiniTimetable();
    renderCourseList();
  });

  renderMiniTimetable();
  renderSelectedList();
}

async function loadGradReqs() {
  if (_gradReqs) return _gradReqs;
  try {
    const res = await fetch('data/all_grad_reqs.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    _gradReqs = await res.json();
  } catch (e) {
    _gradReqs = {};
  }
  return _gradReqs;
}

let _roadmap = null;
async function loadRoadmap() {
  if (_roadmap) return _roadmap;
  try {
    const res = await fetch('data/curriculum_roadmap.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    _roadmap = await res.json();
  } catch (e) {
    _roadmap = {};
  }
  return _roadmap;
}

// 학과+학년+학기 기준 로드맵 과목명 목록 반환
function getRoadmapCourses(dept, grade, semester) {
  if (!_roadmap || !dept) return [];
  const deptMap = _roadmap[dept];
  if (!deptMap) return [];
  const semKey = String(semester).replace('학기', '').trim(); // '1학기' → '1'
  return (deptMap[String(grade)]?.[semKey]) || [];
}

// 현재 로드된 학년도/학기 기록 (중복 로드 방지)
let _loadedTerm = '';

async function loadCoursesForTerm(year, semester) {
  const statusEl  = document.getElementById('courseLoadStatus');
  const noticeEl  = document.getElementById('fallbackNotice');
  const y   = year     || String(new Date().getFullYear());
  const sem = semester || '1학기';

  if (statusEl) { statusEl.textContent = '로딩중…'; statusEl.className = 'status-badge warn'; }
  if (noticeEl) noticeEl.classList.add('hidden');

  try {
    const res  = await fetchCourseTerm(y, sem);

    // 202: 서버에서 크롤링 중 → 5초 후 자동 재시도
    if (res.status === 202) {
      if (statusEl) { statusEl.textContent = '수집중…'; statusEl.className = 'status-badge warn'; }
      const listEl = document.getElementById('courseList');
      if (listEl) listEl.innerHTML = `<div class="course-list-empty">
        <strong>${y} ${sem}</strong> 강의 데이터를 처음 수집 중입니다.<br>
        <small>잠시 후 자동으로 다시 불러옵니다…</small>
      </div>`;
      setTimeout(() => loadCoursesForTerm(year, semester), 5000);
      return;
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    _allCourses = data;

    // 폴백 여부 확인 (서버 헤더)
    const isFallback   = res.headers.get('X-Is-Fallback') === 'true';
    const actualYear   = res.headers.get('X-Actual-Year') || y;
    const actualSemRaw = res.headers.get('X-Actual-Semester') || encodeURIComponent(sem);
    const actualSem    = (() => { try { return decodeURIComponent(actualSemRaw); } catch { return sem; } })();

    if (statusEl) {
      statusEl.textContent = `${_allCourses.length}개 강의`;
      statusEl.className   = 'status-badge ok';
    }

    // 폴백 안내 배지 표시
    if (noticeEl) {
      if (isFallback && (actualYear !== y || actualSem !== sem)) {
        noticeEl.textContent = `📅 ${y} ${sem} 미개설 → ${actualYear} ${actualSem} 기준으로 표시`;
        noticeEl.classList.remove('hidden');
      } else {
        noticeEl.classList.add('hidden');
      }
    }

    buildTypePills();
    renderCourseList();
  } catch (err) {
    if (statusEl) { statusEl.textContent = '로드 실패'; statusEl.className = 'status-badge warn'; }
    const listEl = document.getElementById('courseList');
    if (listEl) listEl.innerHTML = `<div class="course-list-empty">강의 데이터를 불러오지 못했습니다.<br><small>${err.message}</small></div>`;
  }
}

/* ============================================================
   3단계 필터 pill 시스템
   ① 교양/전공  ② 교양→분류 / 전공→학과  ③ 교양→세부 / 전공→학년
   ============================================================ */

/* ① 타입 pills: [전체] [교양] [내 전공] */
function buildTypePills() {
  const row = document.getElementById('catFilterRow');
  if (!row) return;

  // 내 학과 전공 과목 수
  const myDept      = _myDepartment;
  const myMajorCount = myDept
    ? _allCourses.filter(c => c.type === 'major' && c.department === myDept).length
    : _allCourses.filter(c => c.type === 'major').length;

  const types = [
    { val: '',           label: '전체',   count: _allCourses.length },
    { val: 'liberal',    label: '교양',   count: _allCourses.filter(c => c.type === 'liberal').length },
    { val: 'major',      label: myDept ? `내 전공 (${myDept})` : '전공', count: myMajorCount },
    { val: '자유선택',   label: '자유선택', count: _allCourses.filter(c => c.type === '자유선택').length }
  ].filter(t => t.val === '' || t.count > 0);

  row.innerHTML = types.map(t => {
    const active = _activeType === t.val;
    return `<button class="filter-pill${active ? ' active' : ''}"
                    data-type="${t.val}" type="button">
              ${t.label} <span class="pill-count">${t.count}</span>
            </button>`;
  }).join('');

  row.querySelectorAll('.filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      _activeType     = pill.dataset.type;
      _activeDept     = _activeType === 'major' && _myDepartment ? _myDepartment : '';
      _activeCategory = '';
      _activeSubtitle = '';
      _activeYear     = 0;
      buildTypePills();
      buildSecondRow();
      buildThirdRow();
      renderCourseList();
    });
  });

  buildSecondRow();
}

/* ② 두 번째 행: 교양→분류 / 전공→학과 */
function buildSecondRow() {
  const row = document.getElementById('subFilterRow');
  if (!row) return;

  if (!_activeType) { row.classList.add('hidden'); buildThirdRow(); return; }

  // 자유선택 탭: 세부 필터 불필요 → 숨김
  if (_activeType === '자유선택') {
    row.classList.add('hidden');
    buildThirdRow();
    return;
  }

  row.classList.remove('hidden');

  if (_activeType === 'liberal') {
    // 교양 카테고리 pills
    const cats = [...new Set(
      _allCourses.filter(c => c.type === 'liberal').map(c => c.category).filter(Boolean)
    )];
    const libBase = _allCourses.filter(c => c.type === 'liberal');
    row.innerHTML = makeRow([
      { val: '', label: '전체', count: libBase.length },
      ...cats.map(cat => ({ val: cat, label: cat, count: libBase.filter(c => c.category === cat).length }))
    ], 'data-cat', _activeCategory, 'sub');

    row.querySelectorAll('.filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        _activeCategory = pill.dataset.cat;
        _activeSubtitle = '';
        buildSecondRow();
        buildThirdRow();
        renderCourseList();
      });
    });

  } else {
    // 전공: 내 학과가 있으면 자동 선택, 없으면 전체 학과 목록
    if (_myDepartment) {
      // 내 학과 자동 고정 → 2단계 행 숨김
      _activeDept = _myDepartment;
      row.classList.add('hidden');
      buildThirdRow();
      return;
    }

    // 학과 선택 pills (학과명 오름차순)
    const depts = [...new Set(
      _allCourses.filter(c => c.type === 'major' && c.department).map(c => c.department)
    )].sort((a, b) => a.localeCompare(b, 'ko'));
    const majBase = _allCourses.filter(c => c.type === 'major');
    row.innerHTML = makeRow([
      { val: '', label: '전체', count: majBase.length },
      ...depts.map(d => ({ val: d, label: d, count: majBase.filter(c => c.department === d).length }))
    ], 'data-dept', _activeDept, 'sub dept-row');

    row.querySelectorAll('.filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        _activeDept = pill.dataset.dept;
        _activeYear = 0;
        buildSecondRow();
        buildThirdRow();
        renderCourseList();
      });
    });
  }

  buildThirdRow();
}

/* ③ 세 번째 행: 교양→세부분류 / 전공→학년 */
function buildThirdRow() {
  const row = document.getElementById('thirdFilterRow');
  if (!row) return;

  if (_activeType === 'liberal' && _activeCategory) {
    // 세부분류 pills
    const subs = [...new Set(
      _allCourses.filter(c => c.type === 'liberal' && c.category === _activeCategory && c.subtitle).map(c => c.subtitle)
    )];
    if (!subs.length) { row.classList.add('hidden'); return; }
    const base = _allCourses.filter(c => c.type === 'liberal' && c.category === _activeCategory);
    row.classList.remove('hidden');
    row.innerHTML = makeRow([
      { val: '', label: '전체', count: base.length },
      ...subs.map(s => ({ val: s, label: s, count: base.filter(c => c.subtitle === s).length }))
    ], 'data-sub', _activeSubtitle, 'sub');

    row.querySelectorAll('.filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        _activeSubtitle = pill.dataset.sub;
        buildThirdRow();
        renderCourseList();
      });
    });

  } else if (_activeType === 'major' && _activeDept) {
    // 학년 pills — gradeOk 기준: 해당 학년 학생이 수강 가능한 과목 수
    // (상위 학년은 하위 학년 과목 재수강 가능, 하위 학년은 상위 학년 과목 수강 불가)
    const base = _allCourses.filter(c => c.type === 'major' && c.department === _activeDept);
    row.classList.remove('hidden');
    row.innerHTML = makeRow([
      { val: '0', label: '전 학년', count: base.length },
      ...[1,2,3,4].map(y => ({
        val: String(y), label: `${y}학년`,
        count: base.filter(c => gradeOk(c, y)).length
      })).filter(y => y.count > 0)
    ], 'data-year', String(_activeYear), 'sub');

    row.querySelectorAll('.filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        _activeYear = Number(pill.dataset.year);
        buildThirdRow();
        renderCourseList();
      });
    });

  } else {
    row.classList.add('hidden');
  }
}

/* pill HTML 생성 헬퍼 */
function makeRow(items, dataAttr, activeVal, extraClass = '') {
  return items.map(item => {
    const active = item.val === activeVal;
    return `<button class="filter-pill ${extraClass}${active ? ' active' : ''}"
                    ${dataAttr}="${esc(item.val)}" type="button">
              ${item.label} <span class="pill-count">${item.count}</span>
            </button>`;
  }).join('');
}

function renderCourseList() {
  const listEl  = document.getElementById('courseList');
  const countEl = document.getElementById('courseCount');
  const query   = (document.getElementById('courseSearch')?.value || '').trim().toLowerCase();

  if (!listEl) return;

  const filtered = _allCourses.filter(c => {
    if (_activeType && c.type !== _activeType) return false;
    if (_activeType === 'liberal') {
      if (_activeCategory && c.category !== _activeCategory) return false;
      if (_activeSubtitle && c.subtitle !== _activeSubtitle) return false;
    }
    if (_activeType === 'major') {
      if (_activeDept && c.department !== _activeDept) return false;
      // 상위 학년은 하위 학년 과목 수강 가능(재수강), 하위 학년은 상위 학년 과목 수강 불가
      if (_activeYear && !gradeOk(c, _activeYear)) return false;
    }
    if (query && !c.name.toLowerCase().includes(query) &&
        !(c.professor   || '').toLowerCase().includes(query) &&
        !(c.subtitle    || '').toLowerCase().includes(query) &&
        !(c.department  || '').toLowerCase().includes(query)) return false;
    return true;
  });

  if (countEl) countEl.textContent = `${filtered.length}개 강의`;

  if (!filtered.length) {
    listEl.innerHTML = '<div class="course-list-empty">검색 결과가 없습니다.</div>';
    return;
  }

  listEl.innerHTML = filtered.map(course => {
    const cid     = courseId(course);
    const isAdded = _selected.some(s => courseId(s) === cid);
    const slotText = (course.online || !(course.slots || []).length)
      ? '📱 비대면 (시간표 없음)'
      : course.slots.map(s => `${DAY_NAMES[s.day] || '?'} ${s.start}–${s.end}`).join(' / ');

    // 학년 뱃지
    const yearBadge = course.eligible_years?.length
      ? `<span class="year-badge">${course.eligible_years.map(y => `${y}학년`).join('·')}</span>`
      : '';
    // 학과 뱃지: 내 학과로 필터 중이면 생략, 아니면 표시
    const deptBadge = course.type === 'major' && course.department && !_myDepartment
      ? `<span class="dept-badge">${course.department}</span>`
      : '';

    return `
      <div class="course-card ${isAdded ? 'added' : ''}"
           data-name="${esc(course.name)}"
           data-section="${esc(course.section || '')}"
           data-cid="${esc(cid)}">
        <div class="course-card-left">
          <div class="course-card-name">${course.name}</div>
          <div class="course-card-meta">
            <span class="cat-badge cat-${catClass(course.category)}">${course.category}</span>
            ${course.subtitle ? `<span class="sub-badge">${course.subtitle}</span>` : ''}
            ${deptBadge}
            ${yearBadge}
            ${course.professor ? `<span class="prof-text">${course.professor}</span>` : ''}
            <span class="credit-text">${course.credits}학점</span>
            ${course.course_code ? `<span class="haksu-text">${course.course_code}</span>` : ''}
          </div>
          <div class="course-card-time">${slotText}</div>
        </div>
        <button class="add-btn ${isAdded ? 'added' : ''}" type="button"
                data-name="${esc(course.name)}" data-section="${esc(course.section || '')}"
                data-cid="${esc(cid)}">
          ${isAdded ? '✓' : '+'}
        </button>
      </div>
    `;
  }).join('');

  // Attach click events to + buttons
  listEl.querySelectorAll('.add-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const cid    = btn.dataset.cid;
      const course = _allCourses.find(c => courseId(c) === cid);
      if (!course) return;
      toggleCourse(course);
    });
  });
}

function toggleCourse(course) {
  const idx = _selected.findIndex(s => courseId(s) === courseId(course));
  if (idx >= 0) {
    _selected.splice(idx, 1);
  } else {
    // Conflict check
    const conflict = TimetableEngine.checkConflict(course, _selected);
    if (conflict) {
      alert(`시간 충돌: "${conflict}" 강의와 시간이 겹칩니다.`);
      return;
    }
    _selected.push(course);
  }
  renderCourseList();
  renderSelectedList();
  renderMiniTimetable();
  if (_gradReqs && _currentState) renderGradReq(_currentState);
  syncResultAddButtons();
}

function renderSelectedList() {
  const listEl  = document.getElementById('selectedList');
  const infoEl  = document.getElementById('selectedInfo');
  if (!listEl) return;

  const totalCredits = _selected.reduce((s, c) => s + (Number(c.credits) || 0), 0);
  if (infoEl) infoEl.textContent = `${_selected.length}개 · ${totalCredits}학점`;

  if (!_selected.length) {
    listEl.classList.add('empty');
    listEl.innerHTML = '왼쪽에서 강의를 담아주세요';
    return;
  }

  listEl.classList.remove('empty');
  listEl.innerHTML = _selected.map(c => `
    <div class="selected-item">
      <div class="selected-item-info">
        <div class="selected-item-name">${c.name}</div>
        <div class="selected-item-meta">
          ${c.category} · ${c.credits}학점
          ${c.professor ? ` · ${c.professor}` : ''}
        </div>
      </div>
      <button class="remove-btn" type="button"
              data-cid="${esc(courseId(c))}">×</button>
    </div>
  `).join('');

  listEl.querySelectorAll('.remove-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = _selected.findIndex(s => courseId(s) === btn.dataset.cid);
      if (idx >= 0) {
        _selected.splice(idx, 1);
        renderSelectedList();
        renderMiniTimetable();
        renderCourseList();
        if (_gradReqs) renderGradReq(_currentState);
      }
    });
  });
}

function renderMiniTimetable() {
  const el = document.getElementById('miniTimetable');
  if (!el) return;
  const doRender = () => {
    // 실제 렌더링 너비 기준으로 dayCol 계산
    const containerW = el.getBoundingClientRect().width || el.offsetWidth || 300;
    const timeColW   = 32;
    const dayCol     = Math.max(40, Math.floor((containerW - timeColW - 2) / 5));
    renderTimetable(el, _selected, { mini: true, dayCol, timeColW });
  };
  // 레이아웃이 완성된 후 실행
  if (el.offsetWidth > 0) { doRender(); }
  else requestAnimationFrame(doRender);
}

function updateSummaryGen(state) {
  state.appliedCredits = state.courses.reduce((s, c) => s + (Number(c.credits) || 0), 0);
}

/* ============================================================
   Auto Timetable Generation
   ============================================================ */

// State
let _autoGrade = 0;
const _autoPrefs = new Set();

const STYLE_META = {
  avoid_morning:  { label: '아침 회피형',    desc: '9시~10시 이전 수업을 최대한 배제합니다.' },
  avoid_gap:      { label: '우주공강 회피',   desc: '같은 날 긴 공강(1시간 이상)이 생기지 않도록 합니다.' },
  cluster:        { label: '몰아듣기형',     desc: '수업이 적은 날 수를 만들어 공강일을 확보합니다.' },
  spread:         { label: '널널한 분산형',   desc: '요일별로 고르게 분산하여 과부하 없이 구성합니다.' },
  major_first:       { label: '전공 우선',          desc: '전공 과목을 최대한 채운 뒤 교양으로 나머지를 채웁니다.' },
  liberal_first:     { label: '교양 우선',          desc: '교양 과목을 먼저 채운 뒤 전공 선택으로 마무리합니다.' },
  liberal_req_first: { label: '교양 졸업요건 우선', desc: '필수 교양(기초·균형) 영역을 랜덤 없이 반드시 먼저 채웁니다. 졸업이 촉박할 때 권장합니다.' }
};

function generateVariant(state, options) {
  return TimetableEngine.generateVariant(state, options, {
    courses: _allCourses,
    pastNames: getPastTimetableCourseNames(state),
    roadmapCourses: getRoadmapCourses(state.department, options.grade, state.semester || '1학기'),
    gradRequirements: _gradReqs
  });
}

/* ── 긴박도 경고 배너 렌더링 ── */
function renderUrgencyWarning(urgency, unfull, remain, isReqFirstOn) {
  const wrap = document.getElementById('autoResults');
  const existing = document.getElementById('urgencyBanner');
  if (existing) existing.remove();
  if (!wrap) return;

  // urgency < 0.8 이면 경고 없음
  if (urgency < 0.8 || unfull === 0) return;

  let level, icon, msg;
  if (urgency >= 2) {
    // 매우 위험: 남은 학기보다 미이수가 2배 이상
    level = 'danger';
    icon  = '🚨';
    msg   = `졸업까지 <strong>${remain}학기</strong> 남았는데 필수 교양이 <strong>${unfull}개 영역</strong> 미이수입니다. 지금 바로 채우지 않으면 위험합니다!`;
  } else if (urgency >= 1) {
    // 경고: 남은 학기와 미이수가 비슷
    level = 'warn';
    icon  = '⚠️';
    msg   = `졸업까지 <strong>${remain}학기</strong> 남았고 필수 교양이 <strong>${unfull}개 영역</strong> 미이수입니다. 매 학기 1~2개씩 채워야 합니다.`;
  } else {
    // 주의
    level = 'info';
    icon  = '📋';
    msg   = `필수 교양 <strong>${unfull}개 영역</strong>이 아직 미이수입니다. 꾸준히 채워가세요.`;
  }

  const hint = isReqFirstOn
    ? `<span class="ub-hint">✅ '교양 졸업요건 우선' 옵션이 켜져 있습니다.</span>`
    : `<span class="ub-hint">💡 스타일에서 <strong>교양 졸업요건 우선</strong>을 선택하면 필수 영역을 강제 배정합니다.</span>`;

  const banner = document.createElement('div');
  banner.id = 'urgencyBanner';
  banner.className = `urgency-banner urgency-${level}`;
  banner.innerHTML = `<span class="ub-icon">${icon}</span><div class="ub-body"><p>${msg}</p>${hint}</div>`;
  wrap.before(banner);
}

/* ── 자동 생성 결과 렌더링 ── */
function renderAutoResults(variants, state) {
  const wrap   = document.getElementById('autoResults');
  const grid   = document.getElementById('autoResultsGrid');
  const desc   = document.getElementById('autoResultsDesc');
  if (!wrap || !grid) return;

  if (!variants.length || variants.every(v => !v.schedule.length)) {
    wrap.classList.remove('hidden');
    grid.innerHTML = `<div class="auto-empty">
      선택한 조건으로 생성된 시간표가 없습니다.<br>
      <small>학점 한도를 높이거나 포함 옵션을 확인해 주세요.</small>
    </div>`;
    desc.textContent = '';
    return;
  }

  const labels = ['추천 A', '추천 B', '추천 C'];
  const labelIcons = ['🥇', '🥈', '🥉'];

  grid.innerHTML = variants.map((v, i) => {
    const { totalCr, daysUsed, earliestStr, maxGap } = TimetableEngine.summarizeSchedule(v.schedule);
    const colorMap = buildColorMap(v.schedule);
    const flat     = v.schedule.flatMap(courseToFlat);

    // 미니 시간표 HTML
    const dayCol = 60, hourH = 36, timeColW = 32;
    const baseMin = timeToMin('09:00');
    const hours   = HOUR_ROWS;

    let gridCells = '';
    hours.forEach(t => {
      gridCells += `<div class="rt-time">${t}</div>`;
      for (let d = 0; d < 5; d++) gridCells += `<div class="rt-cell"></div>`;
    });

    let blocks = '';
    flat.forEach(slot => {
      if (slot.start_min < baseMin || slot.end_min > timeToMin('18:00')) return;
      const topPx    = ((slot.start_min - baseMin) / 60) * hourH;
      const heightPx = ((slot.end_min - slot.start_min) / 60) * hourH;
      const leftPx   = slot.day * dayCol + 1;
      const widthPx  = dayCol - 2;
      const color    = colorMap[flat.find(f => f === slot)?.name] || COLORS[0];
      // 이름 찾기
      const blockCourse = v.schedule.find(c =>
        courseToFlat(c).some(f =>
          f.day === slot.day && f.start_min === slot.start_min
        )
      );
      const courseName = blockCourse?.name || '';
      const blockCid   = blockCourse ? courseId(blockCourse) : '';
      const bg = color?.bg || '#dbe9ff';
      const bd = color?.border || '#8fb1f5';
      blocks += `<div class="rt-block" data-name="${esc(courseName)}" data-cid="${esc(blockCid)}" data-variant-idx="${i}" style="left:${leftPx}px;top:${topPx}px;width:${widthPx}px;height:${heightPx - 1}px;background:${bg};border:1px solid ${bd};pointer-events:auto;cursor:pointer;">
        <div class="rt-block-name">${courseName}</div>
      </div>`;
    });

    const gapText = maxGap > 90 ? `최대 공강 ${Math.round(maxGap/60*10)/10}h` : '공강 적음';

    // 온라인 강의 바 (추천 카드용)
    const onlineInVariant = v.schedule.filter(c =>
      c.online || (Array.isArray(c.slots) && c.slots.length === 0)
    );
    const onlineBarHtml = onlineInVariant.length ? `
      <div class="online-bar online-bar-mini">
        <div class="online-bar-title">📱 온라인 강의</div>
        <div class="online-bar-chips">${
          onlineInVariant.map(c => {
            const color = colorMap[c.name] || COLORS[0];
            return `<div class="online-chip"
              style="background:${color.bg};border-color:${color.border};color:${color.text};">
              <span class="online-chip-name">${c.name}</span>
              <span class="online-chip-sep">·</span>
              <span class="online-chip-cr">${c.credits}학점</span>
            </div>`;
          }).join('')
        }</div>
      </div>` : '';

    return `
      <div class="result-card" data-variant="${i}">
        <div class="result-card-head">
          <div class="result-label">${labelIcons[i]} ${labels[i]}</div>
          <div class="result-tag-row">
            <span class="result-tag">${totalCr}학점</span>
            <span class="result-tag">${daysUsed}일 수업</span>
            <span class="result-tag">${earliestStr} 시작</span>
            <span class="result-tag">${gapText}</span>
          </div>
        </div>

        <!-- 인라인 미니 시간표 -->
        <div class="result-tt">
          <div class="rt-header">
            <div class="rt-corner">시간</div>
            ${DAY_NAMES.map(d => `<div class="rt-day">${d}</div>`).join('')}
          </div>
          <div class="rt-body">
            <div class="rt-grid" style="grid-template-columns:${timeColW}px repeat(5,${dayCol}px)">
              ${gridCells}
            </div>
            <div class="rt-layer" style="left:${timeColW}px">${blocks}</div>
          </div>
        </div>
        ${onlineBarHtml}

        <!-- 과목 목록 -->
        <div class="result-course-list">
          ${v.schedule.map(c => `
            <div class="result-course-item" data-name="${esc(c.name)}" data-variant-idx="${i}">
              <span class="result-course-name">${c.name}</span>
              <span class="cat-badge cat-${catClass(c.category)} small">${c.category}</span>
              <span class="result-course-credit">${c.credits}학점</span>
              <button class="result-course-add-btn" data-name="${esc(c.name)}" data-cid="${esc(courseId(c))}" data-variant-idx="${i}" type="button" title="담기">＋담기</button>
              <button class="result-course-exc-btn" data-name="${esc(c.name)}" type="button" title="추천 제외">🚫</button>
              <button class="result-course-info-btn" data-name="${esc(c.name)}" type="button" title="상세 정보">ℹ</button>
            </div>
          `).join('')}
        </div>

        <button class="result-apply-btn primary-btn full" data-variant="${i}" type="button">
          이 시간표 적용하기
        </button>
      </div>
    `;
  }).join('');

  desc.textContent = `${_autoGrade}학년 기준 · 최대 ${state.maxCredits}학점`;
  wrap.classList.remove('hidden');
  wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // 적용 버튼 이벤트
  grid.querySelectorAll('.result-apply-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.variant);
      _selected = [...variants[idx].schedule];
      renderSelectedList();
      renderMiniTimetable();
      renderCourseList();
      syncResultAddButtons();
      document.getElementById('miniTimetable')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // 과목 목록 — ＋담기 버튼 토글 (담기 ↔ 해제)
  grid.querySelectorAll('.result-course-add-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const vIdx   = Number(btn.dataset.variantIdx);
      const cName  = btn.dataset.name;
      const course = variants[vIdx]?.schedule.find(c => c.name === cName);
      if (course) toggleCourseFromResult(course, btn);
    });
  });

  // 과목 목록 — 🚫 제외 버튼 클릭
  grid.querySelectorAll('.result-course-exc-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      excludeCourseFromResult(btn.dataset.name);
    });
  });

  // 과목 목록 — ℹ 버튼 클릭 → 상세 팝업
  grid.querySelectorAll('.result-course-info-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      showCourseInfoPopup(btn.dataset.name);
    });
  });

  // rt-block 좌클릭 → 강의 정보 + 위치 지도 모달
  grid.querySelectorAll('.rt-block').forEach(block => {
    block.addEventListener('click', e => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const vIdx   = Number(block.dataset.variantIdx);
      const cName  = block.dataset.name;
      const course = variants[vIdx]?.schedule.find(c => c.name === cName);
      showGeneratedCourseDetails(cName, course);
    });
  });

  // rt-block 우클릭 → 컨텍스트 메뉴 (담기/해제 + 제외 + 수강완료)
  grid.querySelectorAll('.rt-block').forEach(block => {
    block.addEventListener('contextmenu', e => {
      e.preventDefault();
      const vIdx   = Number(block.dataset.variantIdx);
      const cName  = block.dataset.name;
      const course = variants[vIdx]?.schedule.find(c => c.name === cName);
      showResultContextMenu(e.clientX, e.clientY, cName, course);
    });
  });
}

/* ── 추천 시간표 담기 버튼 토글 (담기 ↔ 해제) ── */
function toggleCourseFromResult(course, btnEl) {
  if (!course) return;
  const idx = _selected.findIndex(s => courseId(s) === courseId(course));

  if (idx >= 0) {
    // 이미 담겨있으면 → 해제
    _selected.splice(idx, 1);
    renderCourseList();
    renderSelectedList();
    renderMiniTimetable();
    if (_gradReqs && _currentState) renderGradReq(_currentState);
    syncResultAddButtons();
    showToast(`"${course.name}" 담기 해제`);
  } else {
    // 없으면 → 담기
    const conflict = TimetableEngine.checkConflict(course, _selected);
    if (conflict) {
      showToast(`⚠ 시간 충돌: "${conflict}"와 겹쳐 담을 수 없습니다.`);
      return;
    }
    _selected.push(course);
    renderCourseList();
    renderSelectedList();
    renderMiniTimetable();
    if (_gradReqs && _currentState) renderGradReq(_currentState);
    syncResultAddButtons();
    showToast(`"${course.name}" 담았습니다 ✓`);
  }
}

/* ── 추천 카드의 담기 버튼 상태를 _selected 기준으로 동기화 ── */
function syncResultAddButtons() {
  document.querySelectorAll('.result-course-add-btn').forEach(btn => {
    const cid  = btn.dataset.cid || btn.dataset.name; // cid 우선, 없으면 name 폴백
    const isIn = cid
      ? _selected.some(s => courseId(s) === cid)
      : false;
    btn.classList.toggle('active', isIn);
    btn.textContent = isIn ? '✓담김' : '＋담기';
  });
  // rt-block에도 담긴 상태 표시
  document.querySelectorAll('.rt-block').forEach(block => {
    const cid  = block.dataset.cid || block.dataset.name;
    const isIn = cid
      ? _selected.some(s => courseId(s) === cid)
      : false;
    block.classList.toggle('rt-block--added', isIn);
  });
}

/* ── 추천 시간표에서 과목 제외 처리 (공통) ── */
function excludeCourseFromResult(courseName) {
  if (!courseName || !_currentState) return;
  const idx = _currentState.excludedCourses.indexOf(courseName);
  if (idx >= 0) {
    // 이미 제외 중 → 해제
    _currentState.excludedCourses.splice(idx, 1);
    saveState(_currentState);
    setupExcludedCourses(_currentState);
    syncResultExcButtons();
    showToast(`"${courseName}" 제외 해제됐습니다.`);
  } else {
    // 없으면 → 제외 추가
    _currentState.excludedCourses.push(courseName);
    saveState(_currentState);
    setupExcludedCourses(_currentState);
    // 제외 패널 펼치기
    const body    = document.getElementById('excludedBody');
    const chevron = document.getElementById('excludedChevron');
    if (body?.classList.contains('hidden')) {
      body.classList.remove('hidden');
      if (chevron) chevron.textContent = '▼';
    }
    syncResultExcButtons();
    showToast(`"${courseName}" 추천 제외 목록에 추가했습니다.`);
  }
}

/* ── 추천 카드의 제외 버튼 상태를 excludedCourses 기준으로 동기화 ── */
function syncResultExcButtons() {
  const excluded = _currentState?.excludedCourses || [];
  document.querySelectorAll('.result-course-exc-btn').forEach(btn => {
    const isExc = excluded.includes(btn.dataset.name);
    btn.classList.toggle('active', isExc);
    btn.textContent = isExc ? '✓제외중' : '🚫';
    btn.title = isExc ? '제외 해제' : '추천 제외';
  });
}

/* ── 자동생성 결과 과목 클릭 → 상세 정보 팝업 ── */
let _infoPopup = null;
/* ── 추천 시간표 블록 좌클릭 → 강의 정보 + 위치 지도 모달 ── */
function showGeneratedCourseDetails(courseName, courseObj) {
  showBlockInfoModal(courseObj || _allCourses.find(course => course.name === courseName), {
    isSelected: course => _selected.some(selected => courseId(selected) === courseId(course)),
    toggleSelection: course => toggleCourseFromResult(course, null)
  });
}

function showCourseInfoPopup(courseName) {
  if (_infoPopup) { _infoPopup.remove(); _infoPopup = null; }
  if (!courseName) return;

  const course = _allCourses.find(c => c.name === courseName);
  if (!course) return;

  const slotText = (course.slots || []).map(s => {
    const days = ['월','화','수','목','금'];
    return `${days[s.day] || '?'} ${s.start}~${s.end}${s.room ? ' '+s.room : ''}`;
  }).join(', ') || '시간 정보 없음';

  const popup = document.createElement('div');
  popup.className = 'course-info-popup';
  popup.innerHTML = `
    <div class="cip-header">
      <span class="cat-badge cat-${catClass(course.category)}">${course.category}</span>
      <button class="cip-close" type="button">✕</button>
    </div>
    <div class="cip-name">${course.name}</div>
    <div class="cip-rows">
      ${course.course_code ? `<div class="cip-row"><span class="cip-label">학수번호</span><span class="cip-haksu">${course.course_code}</span></div>` : ''}
      <div class="cip-row"><span class="cip-label">담당교수</span><span>${course.professor || '미정'}</span></div>
      <div class="cip-row"><span class="cip-label">학점</span><span>${course.credits}학점</span></div>
      <div class="cip-row"><span class="cip-label">분반</span><span>${course.section || '-'}</span></div>
      <div class="cip-row"><span class="cip-label">시간/장소</span><span>${slotText}</span></div>
      ${course.department ? `<div class="cip-row"><span class="cip-label">개설학과</span><span>${course.department}</span></div>` : ''}
      ${course.eligible_years?.length ? `<div class="cip-row"><span class="cip-label">수강대상</span><span>${course.eligible_years.join('·')}학년</span></div>` : ''}
    </div>
  `;

  document.body.appendChild(popup);
  _infoPopup = popup;

  // 화면 중앙 고정
  popup.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:10000;';

  popup.querySelector('.cip-close').addEventListener('click', () => {
    popup.remove(); _infoPopup = null;
  });

  // 배경 클릭 시 닫기
  const backdrop = document.createElement('div');
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.3);';
  backdrop.addEventListener('click', () => {
    popup.remove(); backdrop.remove(); _infoPopup = null;
  });
  document.body.insertBefore(backdrop, popup);
}

/* ── 자동생성 결과 과목 우클릭 메뉴 ── */
let _ctxMenu = null;
function showResultContextMenu(x, y, courseName, courseObj) {
  closeCtxMenu();
  if (!courseName) return;

  const isInCart    = courseObj ? _selected.some(s => courseId(s) === courseId(courseObj)) : false;
  const isExcluded  = _currentState?.excludedCourses?.includes(courseName) ?? false;

  const menu = document.createElement('div');
  menu.className = 'result-ctx-menu';
  menu.innerHTML = `
    <div class="ctx-course-name">${courseName}</div>
    <button class="ctx-item ctx-add${isInCart ? ' active' : ''}" data-action="add" type="button">
      ${isInCart ? '✓ 담김 — 클릭 시 해제' : '📥 담기'}
    </button>
    <div class="ctx-divider"></div>
    <button class="ctx-item${isExcluded ? ' active' : ''}" data-action="exclude" type="button">
      ${isExcluded ? '✓ 제외 중 — 클릭 시 해제' : '🚫 추천 제외 과목으로 설정'}
    </button>
    <button class="ctx-item" data-action="completed" type="button">✅ 수강 완료로 표시</button>
    <div class="ctx-divider"></div>
    <button class="ctx-item ctx-cancel" data-action="close" type="button">닫기</button>
  `;

  // 화면 경계 체크
  menu.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:9999;`;
  document.body.appendChild(menu);
  _ctxMenu = menu;

  // 화면 밖으로 나가면 보정
  requestAnimationFrame(() => {
    const r = menu.getBoundingClientRect();
    if (r.right  > window.innerWidth)  menu.style.left = `${x - r.width}px`;
    if (r.bottom > window.innerHeight) menu.style.top  = `${y - r.height}px`;
  });

  menu.querySelectorAll('.ctx-item').forEach(item => {
    item.addEventListener('click', () => {
      const action = item.dataset.action;
      if (action === 'exclude') {
        excludeCourseFromResult(courseName);
      } else if (action === 'completed') {
        if (_currentState && !_currentState.completedCourses.includes(courseName)) {
          _currentState.completedCourses.push(courseName);
          saveState(_currentState);
          if (_gradReqs) renderGradReq(_currentState);
          showToast(`"${courseName}"을(를) 수강 완료로 표시했습니다.`);
        } else {
          showToast(`이미 수강 완료 목록에 있는 과목입니다.`);
        }
      } else if (action === 'add') {
        if (courseObj) toggleCourseFromResult(courseObj, null);
        else showToast('과목 정보를 찾을 수 없습니다.');
      }
      closeCtxMenu();
    });
  });

  setTimeout(() => document.addEventListener('click', closeCtxMenu, { once: true }), 0);
}

function closeCtxMenu() {
  if (_ctxMenu) { _ctxMenu.remove(); _ctxMenu = null; }
}

function showToast(msg) {
  const existing = document.querySelector('.tt-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.className = 'tt-toast';
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 2500);
}

/* ── 자동 생성 UI 설정 ── */
/* ============================================================
   졸업요건 현황 패널
   ============================================================ */
let gradEditDraft = null;

function setupGradReqPanel(state) {
  const toggle  = document.getElementById('gradReqToggle');
  const body    = document.getElementById('gradReqBody');
  const chevron = document.getElementById('gradReqChevron');
  if (!toggle) return;
  const content = document.getElementById('gradReqContent');
  const edit = document.getElementById('gradEdit');
  const actions = document.getElementById('gradEditActions');
  const cancel = document.getElementById('gradEditCancel');
  const save = document.getElementById('gradEditSave');
  const status = document.getElementById('gradEditStatus');
  let saving = false;

  const closeEditor = message => {
    gradEditDraft = null;
    actions.hidden = true;
    edit.hidden = false;
    status.textContent = message;
    renderGradReq(state);
    edit.focus({ preventScroll: true });
  };

  edit.hidden = !_gradReqs?.[state.department];
  edit.addEventListener('click', () => {
    gradEditDraft = {
      completedCourses: [...(state.completedCourses || [])],
      retakeCourses: [...(state.retakeCourses || [])]
    };
    edit.hidden = true;
    actions.hidden = false;
    status.textContent = '이수한 과목을 체크한 뒤 수정완료를 누르세요.';
    renderGradReq(state);
    save.focus({ preventScroll: true });
  });
  cancel.addEventListener('click', () => {
    if (!saving) closeEditor('');
  });
  save.addEventListener('click', async () => {
    if (!gradEditDraft || saving) return;
    saving = true;
    save.disabled = cancel.disabled = content.inert = true;
    status.textContent = '저장 중…';
    try {
      await syncStateToServer({ ...state, ...gradEditDraft });
      Object.assign(state, gradEditDraft);
      saveLocalState(state);
      closeEditor('이수 현황을 저장했습니다.');
      document.getElementById('completedSection')?.dispatchEvent(new Event('completed-courses-change'));
    } catch (error) {
      status.textContent = '저장하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
      console.warn('[completion] save failed:', error);
    } finally {
      saving = false;
      save.disabled = cancel.disabled = content.inert = false;
    }
  });

  toggle.addEventListener('click', () => {
    const open = !body.classList.contains('hidden');
    body.classList.toggle('hidden', open);
    if (chevron) chevron.textContent = open ? '▶' : '▼';
  });

  content.addEventListener('change', event => {
    const checkbox = event.target.closest('input[data-completed-course]');
    if (!checkbox || !gradEditDraft || saving) return;
    const name = checkbox.dataset.completedCourse;
    const key = name.trim().toLowerCase();
    const matches = value => value.trim().toLowerCase() === key;
    gradEditDraft.completedCourses = gradEditDraft.completedCourses.filter(value => !matches(value));
    if (checkbox.checked) {
      gradEditDraft.completedCourses.push(name);
      gradEditDraft.retakeCourses = gradEditDraft.retakeCourses.filter(value => !matches(value));
    }
    renderGradReq(state);
    const next = [...event.currentTarget.querySelectorAll('input[data-completed-course]')]
      .find(input => input.dataset.completedCourse === name && !input.disabled);
    next?.focus({ preventScroll: true });
  });

  renderGradReq(state);
}

function renderGradReq(state) {
  const editing = gradEditDraft !== null;
  if (editing) state = { ...state, ...gradEditDraft };
  const content = document.getElementById('gradReqContent');
  const badge   = document.getElementById('gradTotalBadge');
  if (!content) return;

  const dept = state.department || '';
  const req  = _gradReqs?.[dept];

  if (!req) {
    content.innerHTML = `<div class="grad-no-data">
      <span>📋</span>
      <p><strong>${dept || '학과 미설정'}</strong>의 졸업요건 데이터가 없습니다.</p>
      <small>설정 페이지에서 학과를 확인하거나 학교 학사지원팀에 문의하세요.</small>
    </div>`;
    if (badge) badge.textContent = '';
    return;
  }

  // 수강완료 과목 계산
  // 1) 수동 완료 표시  2) 지난 학기 timetable 과목 (자동)  3) 현재 담은 과목
  const completed    = new Set((state.completedCourses || []).map(n => n.trim().toLowerCase()));
  const pastCourses  = getPastTimetableCourseNames(state);
  const retakeSet    = new Set((state.retakeCourses   || []).map(n => n.trim().toLowerCase()));
  const selected     = _selected || [];
  const confirmed = new Set([...completed, ...pastCourses].filter(name => !retakeSet.has(name)));
  const courseCheckbox = (name, label = name) => {
    const key = name.trim().toLowerCase();
    const checked = confirmed.has(key);
    const auto = checked && pastCourses.has(key) && !completed.has(key);
    const safeName = esc(name.replace(/&/g, '&amp;'));
    const safeLabel = esc(label.replace(/&/g, '&amp;'));
    if (!editing) return safeLabel;
    return `<label class="completed-course-check"${auto ? ' title="지난 학기 시간표에서 자동 반영"' : ''}>
      <input type="checkbox" data-completed-course="${safeName}" aria-label="${safeName} 이수 완료"${checked ? ' checked' : ''}${auto ? ' disabled' : ''}>
      <span>${safeLabel}</span>
    </label>`;
  };

  // 모든 이수 과목 = 수동완료 + 지난학기 자동완료 + 현재 선택중 (단, 재수강 과목 제외)
  const allTaken = new Set([
    ...Array.from(completed).filter(n => !retakeSet.has(n)),
    ...Array.from(pastCourses).filter(n => !retakeSet.has(n)),
    ...selected.map(c => c.name.trim().toLowerCase())
  ]);

  // 과목명 → 학점/타입 조회 (courses.json 우선, 없으면 졸업요건 필수과목 목록, 없으면 기본 3학점)
  const reqCourseMap = {};
  (req.required_courses || []).forEach(rc => {
    reqCourseMap[rc.name.trim().toLowerCase()] = rc;
  });

  const lookupCourse = (nameLower) => {
    // courses.json에서 찾기
    const c = _allCourses.find(x => x.name.trim().toLowerCase() === nameLower);
    if (c) return c;
    // 졸업요건 필수과목 목록에서 찾기 → 전공필수로 간주
    const rc = reqCourseMap[nameLower];
    if (rc) return { type: 'major', category: '전공필수', department: dept, credits: rc.credits || 3 };
    // 기본: 전공선택 3학점으로 추정
    return null;
  };

  // 카테고리별 이수 학점 계산 (수동완료 + 지난학기 자동완료 + 현재담은과목)
  const calcEarned = (filterFn) => {
    let cr = 0;
    const counted = new Set();
    // 수동 완료 + 지난 학기 자동 완료
    for (const name of allTaken) {
      if (counted.has(name)) continue;
      const c = lookupCourse(name);
      if (c && filterFn(c)) { cr += Number(c.credits) || 0; counted.add(name); }
    }
    // 현재 담은 과목 (allTaken에 없는 것만)
    for (const c of selected) {
      const name = c.name.trim().toLowerCase();
      if (!counted.has(name) && filterFn(c)) { cr += Number(c.credits) || 0; counted.add(name); }
    }
    return cr;
  };

  // 완료과목 중 courses.json에 없는 것은 전공필수 여부를 reqCourseMap으로 판단
  const earnedLiberal   = calcEarned(c => c.type === 'liberal');
  const earnedMajorReq  = calcEarned(c => c.type === 'major' && c.category === '전공필수');
  const earnedMajorElec = calcEarned(c => c.type === 'major' && c.category === '전공선택' && (!c.department || c.department === dept));
  const earnedMajor     = earnedMajorReq + earnedMajorElec;
  const earnedTotal     = earnedLiberal + earnedMajor;
  const totalReq         = req.total || 130;

  if (badge) {
    const pct = Math.round(earnedTotal / totalReq * 100);
    badge.textContent = `${earnedTotal}/${totalReq}학점 (${pct}%)`;
    badge.style.background = pct >= 80 ? '#e3f7df' : pct >= 50 ? '#fff1d8' : '#f0f4ff';
    badge.style.color       = pct >= 80 ? '#1a6a1a' : pct >= 50 ? '#8a5800' : '#3b6bdc';
  }

  // 카테고리별 Progress bar 데이터
  const liberal = req.liberal || {};
  const major   = req.major   || {};
  const libReq  = LIBERAL_REQ.기초교양 + LIBERAL_REQ.균형교양; // 34학점 기준 최소 필수
  const majReq  = (major['전공필수'] || 0) + (major['전공선택'] || 0);

  // 교양 세부 earned
  const earnedGichyo    = calcEarned(c => c.type === 'liberal' && c.category === '기초교양');
  const earnedGyunhyung = calcEarned(c => c.type === 'liberal' && c.category === '균형교양');
  const earnedHwakdae   = calcEarned(c => c.type === 'liberal' && c.category === '확대교양');

  // 기초교양 그룹별 이수 여부 (subtitle 복수 + liberal_areas 과목명 fallback)
  const _liberalAreasMap = {};
  (req.liberal_areas || []).forEach(a => { _liberalAreasMap[a.name] = a; });
  const gichyoGroups = REQUIRED_LIBERAL_GROUPS.map(g => {
    // subtitle 매칭
    const subtitleDone = Array.from(allTaken).some(name => {
      const c = _allCourses.find(x => x.name.trim().toLowerCase() === name);
      return c && c.type === 'liberal' && g.subtitles.some(s => c.subtitle === s);
    }) || selected.some(c => c.type === 'liberal' && g.subtitles.some(s => c.subtitle === s));
    // liberal_areas 과목명 baseName 매칭 (구형 데이터 fallback)
    const areaInfo = _liberalAreasMap[g.label];
    const nameDone = areaInfo
      ? Array.from(allTaken).some(name => areaInfo.courses.some(n => baseName(n) === baseName(name)))
        || selected.some(c => areaInfo.courses.some(n => baseName(n) === baseName(c.name)))
      : false;
    return { label: g.label, minCr: g.minCredits, done: subtitleDone || nameDone };
  });

  // 균형교양 4개 영역 이수 여부
  const gyunhyungAreas = REQUIRED_GYUNHYUNG_AREAS.map(area => {
    const done = Array.from(allTaken).some(name => {
      const c = _allCourses.find(x => x.name.trim().toLowerCase() === name);
      return c && c.type === 'liberal' && c.subtitle === area;
    }) || selected.some(c => c.type === 'liberal' && c.subtitle === area);
    return { label: area, done };
  });
  const gyunhyungDoneCount = gyunhyungAreas.filter(a => a.done).length;

  const subMaj = [
    { label: '전공필수', earned: earnedMajorReq,  req: major['전공필수'] || 0 },
    { label: '전공선택', earned: earnedMajorElec, req: major['전공선택'] || 0 },
  ].filter(x => x.req > 0);

  if (major['심화전공']) subMaj.push({ label: '심화전공', earned: 0, req: major['심화전공'] });

  // 이수 체계도 표 (roadmap 기반, 전공필수+전공선택)
  const roadmap = _roadmap?.[dept] || {};
  // required_courses를 name→{grade,semester} 맵으로 변환
  const reqMap = {};
  (req.required_courses || []).forEach(rc => {
    reqMap[rc.name.trim().toLowerCase()] = rc;
  });

  const makeRoadmapTable = () => {
    // roadmap에서 학과 전공과목만 추출 (이미 dept 기준)
    // 구조: roadmap[grade][sem] = [courseName, ...]
    const grades = ['1', '2', '3', '4'];
    const sems   = ['1', '2'];

    // 각 셀(grade×sem)의 과목 목록 빌드
    const cells = {};
    for (const g of grades) {
      for (const s of sems) {
        const names = roadmap[g]?.[s] || [];
        cells[`${g}_${s}`] = names.map(name => {
          const lower = name.trim().toLowerCase();
          const course = _allCourses.find(c =>
            c.name.trim().toLowerCase() === lower &&
            (c.type === 'major') && (!c.department || c.department === dept)
          );
          const isReq = !!reqMap[lower];
          const cat = course?.category || (isReq ? '전공필수' : '전공선택');
          const credits = course?.credits ?? reqMap[lower]?.credits ?? 3;
          const isRetakeMarked = retakeSet.has(lower);
          const done = !isRetakeMarked && allTaken.has(lower);
          const inProgress = !done && !isRetakeMarked && selected.some(c => c.name.trim().toLowerCase() === lower);
          return { name, cat, credits, done, inProgress, isReq, isRetakeMarked };
        });
      }
    }

    // 실제 데이터가 있는 학년만 표시
    const activeGrades = grades.filter(g => sems.some(s => cells[`${g}_${s}`]?.length));
    if (!activeGrades.length) return '';

    const semLabel = { '1': '1학기', '2': '2학기' };

    const headerRow = `
      <tr class="rmap-header-row">
        <th class="rmap-grade-th"></th>
        ${sems.map(s => `<th class="rmap-sem-th">${semLabel[s]}</th>`).join('')}
      </tr>`;

    const bodyRows = activeGrades.map(g => {
      const cols = sems.map(s => {
        const items = cells[`${g}_${s}`];
        if (!items.length) return `<td class="rmap-cell rmap-empty">—</td>`;
        return `<td class="rmap-cell">
          ${items.map(item => {
            const cls = item.isRetakeMarked ? 'rmap-course retake'
              : item.done ? 'rmap-course done'
              : item.inProgress ? 'rmap-course in-progress'
              : 'rmap-course';
            const badge = item.isReq
              ? `<span class="rmap-badge req">필수</span>`
              : `<span class="rmap-badge elec">선택</span>`;
            const status = item.isRetakeMarked
              ? `<span class="rmap-status retake-icon">🔄재수강</span>`
              : item.done
              ? `<span class="rmap-status done-icon">✓</span>`
              : item.inProgress
              ? `<span class="rmap-status prog-icon">담는중</span>`
              : '';
            return `<div class="${cls}" title="${item.name} · ${item.credits}학점">
              ${badge}
              ${editing ? courseCheckbox(item.name) : `<span class="rmap-name">${courseCheckbox(item.name)}</span>`}
              <span class="rmap-cr">${item.credits}학점</span>
              ${status}
            </div>`;
          }).join('')}
        </td>`;
      }).join('');
      return `<tr><td class="rmap-grade-label">${g}학년</td>${cols}</tr>`;
    }).join('');

    return `
      <div class="grad-section">
        <div class="grad-section-title">전공 이수 체계도
          <span class="rmap-legend">
            <span class="rmap-badge req">필수</span> 전공필수 &nbsp;
            <span class="rmap-badge elec">선택</span> 전공선택 &nbsp;
            <span class="rmap-status done-icon">✓</span> 이수완료 &nbsp;
            <span class="rmap-status prog-icon">담는중</span> 현재 담음 &nbsp;
            <span class="rmap-status retake-icon">🔄재수강</span> 재수강 필요
          </span>
        </div>
        <div class="rmap-scroll">
          <table class="rmap-table">
            <thead>${headerRow}</thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </div>
      </div>
    `;
  };

  const roadmapHtml = makeRoadmapTable();

  /* ── 교양 이수 현황 테이블 ── */
  const makeLiberalTable = () => {
    const liberalOptions = new Map();
    for (const course of _allCourses) {
      if (course.type !== 'liberal' || !course.subtitle) continue;
      if (!liberalOptions.has(course.subtitle)) liberalOptions.set(course.subtitle, new Set());
      liberalOptions.get(course.subtitle).add(course.name);
    }
    const optionsFor = area => [...(liberalOptions.get(area) || [])];
    const HWAKDAE_AREAS = ['언어의세계', '소양교육'];

    // liberal_areas 맵 (이름 → {courses, credits}) — all_grad_reqs.json에서
    const liberalAreasMap = {};
    (req.liberal_areas || []).forEach(a => { liberalAreasMap[a.name] = a; });

    // subtitle 기준으로 이수 과목 찾기 + liberal_areas 과목명 기준 보완
    const findTakenByArea = (subtitle, areaName) => {
      const result = [];
      const seen = new Set();

      // 1) subtitle 기준 (기존 방식)
      for (const name of confirmed) {
        const c = _allCourses.find(x => x.name.trim().toLowerCase() === name && x.type === 'liberal' && x.subtitle === subtitle);
        if (c && !seen.has(c.name)) { seen.add(c.name); result.push({ ...c, status: 'done' }); }
      }
      for (const c of selected) {
        if (c.type === 'liberal' && c.subtitle === subtitle && !seen.has(c.name)) {
          seen.add(c.name); result.push({ ...c, status: 'inProgress' });
        }
      }

      // 2) liberal_areas 과목명 기준 보완 (subtitle이 없는 구형 데이터 커버)
      // baseName 기준으로 매칭 → 괄호 설명·★이 다른 변형도 인식
      const areaInfo = liberalAreasMap[areaName];
      if (areaInfo) {
        const baseSet = new Set(areaInfo.courses.map(n => baseName(n)));
        for (const name of confirmed) {
          if (baseSet.has(baseName(name)) && !seen.has(name)) {
            const c = _allCourses.find(x => x.name.trim().toLowerCase() === name);
            const displayName = areaInfo.courses.find(n => baseName(n) === baseName(name)) || name;
            seen.add(name);
            result.push({ name: c?.name || displayName, credits: c?.credits ?? areaInfo.credits, status: 'done' });
          }
        }
        for (const c of selected) {
          const lower = c.name.trim().toLowerCase();
          if (baseSet.has(baseName(c.name)) && !seen.has(lower)) {
            seen.add(lower);
            result.push({ ...c, status: 'inProgress' });
          }
        }
      }

      return result;
    };

    // subtitle 기준만 (균형교양·확대교양용)
    const findTakenBySubtitle = (subtitle) => {
      const result = [];
      const seen = new Set();
      for (const name of confirmed) {
        const c = _allCourses.find(x => x.name.trim().toLowerCase() === name && x.type === 'liberal' && x.subtitle === subtitle);
        if (c && !seen.has(c.name)) { seen.add(c.name); result.push({ ...c, status: 'done' }); }
      }
      for (const c of selected) {
        if (c.type === 'liberal' && c.subtitle === subtitle && !seen.has(c.name)) {
          seen.add(c.name); result.push({ ...c, status: 'inProgress' });
        }
      }
      return result;
    };

    const courseTag = (c) => {
      const retake = retakeSet.has(c.name.trim().toLowerCase());
      const cls = retake ? 'lib-tag retake' : c.status === 'inProgress' ? 'lib-tag prog' : 'lib-tag done';
      const icon = retake ? '🔄' : c.status === 'inProgress' ? '' : '✓';
      return `<span class="${cls}">${icon} ${courseCheckbox(c.name)}<span class="lib-tag-cr">${c.credits}학점</span></span>`;
    };

    const statusCell = (taken, required) => {
      if (required) {
        return taken.length ? `<span class="rmap-status done-icon">✓</span>` : `<span class="lib-required">필수</span>`;
      }
      return taken.length ? `<span class="rmap-status done-icon">✓</span>` : `<span class="lib-optional">자율</span>`;
    };

    // 기초교양 rows — liberal_areas 과목명 힌트 포함
    const gichyoRows = REQUIRED_LIBERAL_GROUPS.map(g => {
      const areaInfo = liberalAreasMap[g.label];
      return {
        area: g.label,
        minCr: g.minCredits,
        taken: findTakenByArea(g.subtitle, g.label),
        required: true,
        hintCourses: areaInfo ? areaInfo.courses : []
      };
    });

    // 균형교양 rows
    const gyunRows = REQUIRED_GYUNHYUNG_AREAS.map(area => ({
      area, minCr: null, taken: findTakenBySubtitle(area), required: true, hintCourses: optionsFor(area)
    }));

    // 확대교양 rows
    const hwakRows = HWAKDAE_AREAS.map(area => ({
      area, minCr: null, taken: findTakenBySubtitle(area), required: false, hintCourses: optionsFor(area)
    }));

    const renderRows = (rows, catLabel, catNote, rowspan) => rows.map((row, i) => {
      const takenNames = new Set(row.taken.map(course => baseName(course.name)));
      const options = row.hintCourses.filter(name => !takenNames.has(baseName(name)));
      const hintHtml = editing && options.length
        ? `<div class="lib-check-options">${options.map(name => courseCheckbox(name)).join('')}</div>`
        : !editing && catLabel === '기초교양' && !row.taken.length && options.length
          ? `<div class="lib-hint-courses">이수 가능: ${options.map(name => `<span class="lib-hint-tag">${courseCheckbox(name)}</span>`).join('')}</div>`
          : '';
      return `
      <tr class="${row.taken.length ? 'lib-row-done' : 'lib-row'}">
        ${i === 0 ? `<td class="lib-cat-cell" rowspan="${rowspan}">${catLabel}${catNote ? `<br><small>${catNote}</small>` : ''}</td>` : ''}
        <td class="lib-area-cell">${row.area}${row.minCr ? `<br><small class="lib-cr-hint">${row.minCr}학점</small>` : ''}</td>
        <td class="lib-courses-cell">
          ${row.taken.length ? row.taken.map(courseTag).join('') : '<span class="lib-empty">미이수</span>'}
          ${hintHtml}
        </td>
        <td class="lib-status-cell">${statusCell(row.taken, row.required)}</td>
      </tr>`;
    }).join('');

    return `
      <div class="grad-section">
        <div class="grad-section-title">교양 이수 현황
          <span class="rmap-legend">
            <span class="lib-tag done">✓ 이수완료</span> &nbsp;
            <span class="lib-tag prog">담는중</span> &nbsp;
            <span class="lib-tag retake">🔄 재수강</span>
          </span>
        </div>
        <div class="rmap-scroll">
          <table class="lib-table">
            <thead>
              <tr>
                <th class="lib-cat-th">구분</th>
                <th class="lib-area-th">영역</th>
                <th class="lib-courses-th">이수 과목</th>
                <th class="lib-status-th">상태</th>
              </tr>
            </thead>
            <tbody>
              ${renderRows(gichyoRows, '기초교양', `${earnedGichyo}/${LIBERAL_REQ.기초교양}학점`, gichyoRows.length)}
              ${renderRows(gyunRows,   '균형교양', `${earnedGyunhyung}학점`, gyunRows.length)}
              ${renderRows(hwakRows,   '확대교양', '자율이수', hwakRows.length)}
            </tbody>
          </table>
        </div>
      </div>
    `;
  };

  /* ── 학과 권장 균형교양 이수 현황 ── */
  const makeRecommendedLiberalTable = () => {
    const recList = req.recommended_liberal || [];
    if (!recList.length) return '';

    const rows = recList.map(r => {
      const nameLower = baseName(r.name);
      // 이수 여부: allTaken 또는 현재 선택
      const doneName = Array.from(confirmed).find(n => baseName(n) === nameLower);
      const inProgressCourse = selected.find(c => baseName(c.name) === nameLower);
      const retake = doneName ? retakeSet.has(doneName) : false;
      const done = !retake && !!doneName;
      const inProgress = !done && !retake && !!inProgressCourse;

      let statusHtml;
      if (retake)       statusHtml = `<span class="lib-tag retake">🔄 재수강</span>`;
      else if (done)    statusHtml = `<span class="rmap-status done-icon">✓</span>`;
      else if (inProgress) statusHtml = `<span class="lib-tag prog">담는중</span>`;
      else              statusHtml = `<span class="rec-lib-pending">미이수</span>`;

      return `
        <tr class="${done ? 'lib-row-done' : 'lib-row'}">
          <td class="lib-area-cell">${courseCheckbox(doneName ? (state.completedCourses || []).find(name => name.trim().toLowerCase() === doneName) || doneName : r.name, r.name)}<br><small class="lib-cr-hint">${r.credits}학점</small></td>
          <td class="lib-area-cell rec-lib-area">${r.area}</td>
          <td class="lib-status-cell">${statusHtml}</td>
        </tr>`;
    });

    const doneCount = recList.filter(r => {
      const n = baseName(r.name);
      const dn = Array.from(confirmed).find(x => baseName(x) === n);
      return dn && !retakeSet.has(dn);
    }).length + selected.filter(c => recList.some(r => baseName(r.name) === baseName(c.name))).length;

    return `
      <div class="grad-section">
        <div class="grad-section-title">학과 권장 교양과목
          <span class="rec-lib-badge">${doneCount}/${recList.length} 이수</span>
        </div>
        <div class="rmap-scroll">
          <table class="lib-table">
            <thead>
              <tr>
                <th class="lib-area-th">과목명</th>
                <th class="lib-area-th">균형교양 영역</th>
                <th class="lib-status-th">상태</th>
              </tr>
            </thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>
        <small class="rec-lib-note">📌 학과에서 균형교양으로 권장하는 과목입니다. 자동 시간표 생성 시 우선 포함됩니다.</small>
      </div>
    `;
  };

  const makeBar = (label, earned, req, color, subRows) => {
    const pct   = req > 0 ? Math.min(100, Math.round(earned / req * 100)) : 0;
    const done  = earned >= req;
    const subHtml = subRows ? `
      <div class="grad-sub-rows">
        ${subRows.map(s => {
          const ep = s.earned !== undefined ? s.earned : 0;
          const sp = s.req > 0 ? Math.min(100, Math.round(ep / s.req * 100)) : 0;
          return `<div class="grad-sub-row">
            <span class="grad-sub-label">${s.label}</span>
            <div class="grad-sub-bar-wrap">
              <div class="grad-sub-bar" style="width:${sp}%;background:${color}"></div>
            </div>
            <span class="grad-sub-val">${ep}/${s.req}</span>
          </div>`;
        }).join('')}
      </div>
    ` : '';
    return `
      <div class="grad-bar-block">
        <div class="grad-bar-header">
          <span class="grad-bar-label">${done ? '✓ ' : ''}${label}</span>
          <span class="grad-bar-val ${done ? 'done' : ''}">${earned}/${req}학점</span>
        </div>
        <div class="grad-bar-wrap">
          <div class="grad-bar" style="width:${pct}%;background:${color}"></div>
        </div>
        ${subHtml}
      </div>
    `;
  };

  // 총 이수 진행
  const totalPct = Math.min(100, Math.round(earnedTotal / totalReq * 100));

  content.innerHTML = `
    <div class="grad-total-row">
      <div class="grad-total-label">전체 이수 진행률</div>
      <div class="grad-total-bar-wrap">
        <div class="grad-total-bar" style="width:${totalPct}%"></div>
      </div>
      <div class="grad-total-val">${earnedTotal} / ${totalReq}학점 (${totalPct}%)</div>
    </div>

    <div class="grad-bars-grid">
      ${makeBar('교양', earnedLiberal, LIBERAL_REQ.기초교양 + LIBERAL_REQ.균형교양, '#3b6bdc', null)}
      ${makeBar('전공', earnedMajor,   majReq, '#2a7a1a', subMaj)}
    </div>

    ${roadmapHtml}
    ${makeLiberalTable()}
    ${makeRecommendedLiberalTable()}

    <div class="grad-note">
      <small>* 수강완료 과목과 현재 담은 강의 기준으로 계산됩니다. 실제 이수 학점은 학교 학사시스템을 확인하세요.</small>
    </div>
  `;
}

/* ============================================================
   추천 제외 과목 관리
   ============================================================ */
function findSelectableCourses(query) {
  const names = new Set();
  return _allCourses.filter(course => {
    if (!course.name.toLowerCase().includes(query) || names.has(course.name)) return false;
    names.add(course.name);
    return true;
  });
}

function setupExcludedCourses(state) {
  const section    = document.getElementById('excludedSection');
  const toggle     = document.getElementById('excludedToggle');
  const body       = document.getElementById('excludedBody');
  const chevron    = document.getElementById('excludedChevron');
  const searchInp  = document.getElementById('excludedSearch');
  const suggestions= document.getElementById('excludedSuggestions');
  const listEl     = document.getElementById('excludedList');
  const countEl    = document.getElementById('excludedCount');
  if (!section) return;

  if (!state.excludedCourses) state.excludedCourses = [];

  const renderList = () => {
    const list = state.excludedCourses;
    if (countEl) countEl.textContent = list.length ? `${list.length}과목` : '';
    if (!listEl) return;
    if (!list.length) {
      listEl.innerHTML = '<span class="completed-empty">제외할 과목이 없습니다.</span>';
      return;
    }
    listEl.innerHTML = list.map((name, i) => `
      <span class="completed-tag excluded-tag">
        ${name}
        <button class="completed-tag-del" data-idx="${i}" type="button" title="삭제">×</button>
      </span>
    `).join('');
    listEl.querySelectorAll('.completed-tag-del').forEach(btn => {
      btn.addEventListener('click', () => {
        state.excludedCourses.splice(Number(btn.dataset.idx), 1);
        saveState(state);
        renderList();
      });
    });
  };

  toggle?.addEventListener('click', () => {
    const open = !body.classList.contains('hidden');
    body.classList.toggle('hidden', open);
    if (chevron) chevron.textContent = open ? '▶' : '▼';
  });

  let debounceTimer;
  searchInp?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const q = searchInp.value.trim().toLowerCase();
      if (!q) { suggestions.innerHTML = ''; return; }
      const matches = findSelectableCourses(q);
      if (!matches.length) { suggestions.innerHTML = ''; return; }
      suggestions.innerHTML = matches.map(c => `
        <div class="completed-sug-item" data-name="${esc(c.name)}">
          <span class="completed-sug-name">${c.name}</span>
          <span class="completed-sug-meta">${
            c.type === 'major' ? '전공' :
            c.type === '자유선택' ? '자유선택' : '교양'
          } · ${c.credits}학점</span>
        </div>
      `).join('');
      suggestions.querySelectorAll('.completed-sug-item').forEach(item => {
        item.addEventListener('click', () => {
          const name = item.dataset.name;
          if (!state.excludedCourses.includes(name)) {
            state.excludedCourses.push(name);
            saveState(state);
            renderList();
          }
          searchInp.value = '';
          suggestions.innerHTML = '';
        });
      });
    }, 200);
  });

  document.addEventListener('click', (e) => {
    if (!suggestions?.contains(e.target) && e.target !== searchInp) {
      if (suggestions) suggestions.innerHTML = '';
    }
  });

  document.getElementById('excludedClearAll')?.addEventListener('click', () => {
    if (!state.excludedCourses.length) return;
    if (confirm(`제외 과목 ${state.excludedCourses.length}개를 모두 삭제할까요?`)) {
      state.excludedCourses = [];
      saveState(state);
      renderList();
    }
  });

  renderList();
}

/* ============================================================
   꼭 듣고 싶은 강의 (pinnedCourses) 관리
   ============================================================ */
function setupPinnedCourses(state) {
  const section    = document.getElementById('pinnedSection');
  const toggle     = document.getElementById('pinnedToggle');
  const body       = document.getElementById('pinnedBody');
  const chevron    = document.getElementById('pinnedChevron');
  const searchInp  = document.getElementById('pinnedSearch');
  const suggestions= document.getElementById('pinnedSuggestions');
  const listEl     = document.getElementById('pinnedList');
  const countEl    = document.getElementById('pinnedCount');
  if (!section) return;

  if (!state.pinnedCourses) state.pinnedCourses = [];

  const renderList = () => {
    const list = state.pinnedCourses;
    if (countEl) countEl.textContent = list.length ? `${list.length}과목` : '';
    if (!listEl) return;
    if (!list.length) {
      listEl.innerHTML = '<span class="completed-empty">지정된 과목이 없습니다.</span>';
      return;
    }
    listEl.innerHTML = list.map((name, i) => {
      const course = _allCourses.find(c => c.name === name);
      const slotText = course
        ? (course.slots || []).map(s => `${DAY_NAMES[s.day]} ${s.start}–${s.end}`).join(' / ')
        : '';
      return `
        <span class="completed-tag pinned-tag">
          📌 ${name}
          ${slotText ? `<span class="pinned-slot">${slotText}</span>` : ''}
          <button class="completed-tag-del" data-idx="${i}" type="button" title="삭제">×</button>
        </span>
      `;
    }).join('');
    listEl.querySelectorAll('.completed-tag-del').forEach(btn => {
      btn.addEventListener('click', () => {
        state.pinnedCourses.splice(Number(btn.dataset.idx), 1);
        saveState(state);
        renderList();
      });
    });
  };

  // 패널 토글
  toggle?.addEventListener('click', () => {
    const open = !body.classList.contains('hidden');
    body.classList.toggle('hidden', open);
    if (chevron) chevron.textContent = open ? '▶' : '▼';
  });

  // 검색 + 자동완성
  let debounceTimer;
  searchInp?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const q = searchInp.value.trim().toLowerCase();
      if (!q) { suggestions.innerHTML = ''; return; }
      const matches = findSelectableCourses(q);
      if (!matches.length) { suggestions.innerHTML = ''; return; }
      suggestions.innerHTML = matches.map(c => {
        const slotText = (c.slots || []).map(s => `${DAY_NAMES[s.day]} ${s.start}–${s.end}`).join(' / ');
        return `
          <div class="completed-sug-item" data-name="${esc(c.name)}">
            <span class="completed-sug-name">${c.name}</span>
            <span class="completed-sug-meta">${c.type === 'major' ? '전공' : c.type === '자유선택' ? '자유선택' : '교양'} · ${c.credits}학점 · ${slotText}</span>
          </div>
        `;
      }).join('');
      suggestions.querySelectorAll('.completed-sug-item').forEach(item => {
        item.addEventListener('click', () => {
          const name = item.dataset.name;
          if (!state.pinnedCourses.includes(name)) {
            state.pinnedCourses.push(name);
            saveState(state);
            renderList();
            // 패널이 닫혀 있으면 열어줌
            if (body.classList.contains('hidden')) {
              body.classList.remove('hidden');
              if (chevron) chevron.textContent = '▼';
            }
          }
          searchInp.value = '';
          suggestions.innerHTML = '';
        });
      });
    }, 200);
  });

  // 외부 클릭 시 자동완성 닫기
  document.addEventListener('click', (e) => {
    if (!suggestions?.contains(e.target) && e.target !== searchInp) {
      if (suggestions) suggestions.innerHTML = '';
    }
  });

  // 전체 삭제
  document.getElementById('pinnedClearAll')?.addEventListener('click', () => {
    if (!state.pinnedCourses.length) return;
    if (confirm(`필수 포함 과목 ${state.pinnedCourses.length}개를 모두 삭제할까요?`)) {
      state.pinnedCourses = [];
      saveState(state);
      renderList();
    }
  });

  renderList();
}

/* ============================================================
   수강 완료 과목 관리
   ============================================================ */
function setupCompletedCourses(state) {
  const section    = document.getElementById('completedSection');
  const toggle     = document.getElementById('completedToggle');
  const body       = document.getElementById('completedBody');
  const chevron    = document.getElementById('completedChevron');
  const searchInp  = document.getElementById('completedSearch');
  const suggestions= document.getElementById('completedSuggestions');
  const listEl     = document.getElementById('completedList');
  const countEl    = document.getElementById('completedCount');
  if (!section) return;

  if (!state.completedCourses) state.completedCourses = [];

  const renderList = () => {
    const list = state.completedCourses;
    if (countEl) countEl.textContent = list.length ? `${list.length}과목` : '';
    if (!listEl) return;
    if (!list.length) {
      listEl.innerHTML = '<span class="completed-empty">아직 추가된 과목이 없습니다.</span>';
      return;
    }
    listEl.innerHTML = list.map((name, i) => `
      <span class="completed-tag">
        ${name}
        <button class="completed-tag-del" data-idx="${i}" type="button" title="삭제">×</button>
      </span>
    `).join('');
    listEl.querySelectorAll('.completed-tag-del').forEach(btn => {
      btn.addEventListener('click', () => {
        state.completedCourses.splice(Number(btn.dataset.idx), 1);
        saveState(state);
        renderList();
        if (_gradReqs) renderGradReq(state);
      });
    });
  };

  // Panel toggle
  toggle?.addEventListener('click', () => {
    const open = !body.classList.contains('hidden');
    body.classList.toggle('hidden', open);
    if (chevron) chevron.textContent = open ? '▶' : '▼';
  });

  // Search + suggestion
  let debounceTimer;
  searchInp?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const q = searchInp.value.trim().toLowerCase();
      if (!q || q.length < 1) { suggestions.innerHTML = ''; return; }
      const matches = _allCourses
        .filter(c => c.name.toLowerCase().includes(q))
        .reduce((acc, c) => { if (!acc.find(x => x.name === c.name)) acc.push(c); return acc; }, [])
        .slice(0, 8);
      if (!matches.length) { suggestions.innerHTML = ''; return; }
      suggestions.innerHTML = matches.map(c => `
        <div class="completed-sug-item" data-name="${c.name}">
          <span class="completed-sug-name">${c.name}</span>
          <span class="completed-sug-meta">${c.type === 'major' ? '전공' : c.type === '자유선택' ? '자유선택' : '교양'} · ${c.credits}학점</span>
        </div>
      `).join('');
      suggestions.querySelectorAll('.completed-sug-item').forEach(item => {
        item.addEventListener('click', () => {
          const name = item.dataset.name;
          if (!state.completedCourses.includes(name)) {
            state.completedCourses.push(name);
            saveState(state);
            renderList();
            if (_gradReqs) renderGradReq(state);
          }
          searchInp.value = '';
          suggestions.innerHTML = '';
        });
      });
    }, 200);
  });

  // Hide suggestions on outside click
  document.addEventListener('click', (e) => {
    if (!suggestions?.contains(e.target) && e.target !== searchInp) {
      if (suggestions) suggestions.innerHTML = '';
    }
  });

  // Clear all button
  document.getElementById('completedClearAll')?.addEventListener('click', () => {
    if (!state.completedCourses.length) return;
    if (confirm(`수강 완료 과목 ${state.completedCourses.length}개를 모두 삭제할까요?`)) {
      state.completedCourses = [];
      saveState(state);
      renderList();
    }
  });

  section.addEventListener('completed-courses-change', renderList);
  renderList();
}

function setupAutoGen(state) {
  // 패널 토글
  const toggle  = document.getElementById('autoGenToggle');
  const body    = document.getElementById('autoGenBody');
  const chevron = document.getElementById('autoGenChevron');
  toggle?.addEventListener('click', () => {
    const open = !body.classList.contains('hidden');
    body.classList.toggle('hidden', open);
    chevron.textContent = open ? '▶' : '▼';
  });

  // 학년 pills
  const gradePills = document.getElementById('gradePills');
  gradePills?.querySelectorAll('.ag-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      gradePills.querySelectorAll('.ag-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      _autoGrade = Number(btn.dataset.grade);
    });
  });
  // 학번에서 입학년도 → 학년 추정
  const admYear = getAdmissionYear(state.studentId);
  if (admYear) {
    const guessGrade = Math.min(4, Math.max(1, new Date().getFullYear() - admYear + 1));
    _autoGrade = guessGrade;
    gradePills?.querySelectorAll('.ag-pill').forEach(btn => {
      if (Number(btn.dataset.grade) === guessGrade) btn.classList.add('active');
    });
  }

  // 스타일 pills (복수 선택)
  const descRow = document.getElementById('styleDescRow');
  document.getElementById('stylePills')?.querySelectorAll('.ag-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.style;
      // cluster ↔ spread 상호 배제
      if (s === 'cluster' && _autoPrefs.has('spread'))   _autoPrefs.delete('spread');
      if (s === 'spread'  && _autoPrefs.has('cluster'))  _autoPrefs.delete('cluster');
      // major_first ↔ liberal_first 상호 배제
      if (s === 'major_first'   && _autoPrefs.has('liberal_first'))     _autoPrefs.delete('liberal_first');
      if (s === 'liberal_first' && _autoPrefs.has('major_first'))       _autoPrefs.delete('major_first');
      // liberal_req_first ↔ liberal_first 상호 배제
      if (s === 'liberal_req_first' && _autoPrefs.has('liberal_first')) _autoPrefs.delete('liberal_first');
      if (s === 'liberal_first' && _autoPrefs.has('liberal_req_first')) _autoPrefs.delete('liberal_req_first');

      if (_autoPrefs.has(s)) _autoPrefs.delete(s);
      else                   _autoPrefs.add(s);

      // 버튼 상태 업데이트
      document.getElementById('stylePills').querySelectorAll('.ag-pill').forEach(b => {
        b.classList.toggle('active', _autoPrefs.has(b.dataset.style));
      });
      // 설명 업데이트
      if (descRow) {
        descRow.innerHTML = [..._autoPrefs].map(p =>
          `<span class="style-desc-item">${STYLE_META[p]?.desc || ''}</span>`
        ).join('');
      }
    });
  });

  // 재수강 허용 토글 (숨겨진 고급 옵션)
  const retakeToggle = document.getElementById('allowRetake');
  if (retakeToggle) {
    retakeToggle.checked = state.allowRetake || false;
    retakeToggle.addEventListener('change', () => {
      state.allowRetake = retakeToggle.checked;
      saveState(state);
    });
  }

  document.getElementById('maxCredits')?.addEventListener('change', () => {});

  // 생성 버튼
  document.getElementById('autoGenBtn')?.addEventListener('click', () => {
    if (!_autoGrade) {
      alert('먼저 현재 학년을 선택해 주세요.');
      return;
    }
    if (!state.department) {
      alert('시작하기 전에 설정에서 학과를 지정해 주세요.');
      return;
    }

    const btn = document.getElementById('autoGenBtn');
    btn.textContent = '생성 중…';
    btn.disabled = true;

    // 약간 delay 줘서 UI 업데이트 후 생성
    setTimeout(() => {
      const options = {
        grade:       _autoGrade,
        prefs:       new Set(_autoPrefs),
        inclRequired: document.getElementById('inclRequired')?.checked ?? true,
        inclElective: document.getElementById('inclElective')?.checked ?? true,
        inclLiberal:  document.getElementById('inclLiberal')?.checked ?? true
      };

      try {
        // A: 결정론적 최적 / B·C: 매 실행마다 다른 seed → 다른 교양 조합
        const now = Date.now();
        const seedB = (now % 65521) + 1;          // 1~65521
        const seedC = ((now >> 5) % 65521) + 101; // 101~65621 (B와 구분)
        const v0 = generateVariant(state, { ...options, shuffleSeed: 0 });
        const v1 = generateVariant(state, { ...options, shuffleSeed: seedB });
        const v2 = generateVariant(state, { ...options, shuffleSeed: seedC });

        // 중복 체크: A=B면 B에서 A 과목 일부 강제 제외 후 재생성
        const scheduleKey = s => s.map(c => c.name + (c.section||'')).sort().join('|');
        const k0 = scheduleKey(v0), k1 = scheduleKey(v1), k2 = scheduleKey(v2);

        const forceExclude = (base, seed) => {
          const excNames = new Set([
            ...state.excludedCourses.map(n => n.trim().toLowerCase()),
            ...base.slice(0, Math.ceil(base.length / 2)).map(c => c.name.trim().toLowerCase())
          ]);
          const fakeState = { ...state, excludedCourses: [...excNames] };
          return generateVariant(fakeState, { ...options, shuffleSeed: seed });
        };

        const variants = [
          { schedule: v0 },
          { schedule: k1 === k0 ? forceExclude(v0, seedB + 17) : v1 },
          { schedule: k2 === k0 || k2 === k1 ? forceExclude(v0, seedC + 37) : v2 }
        ];

        // 긴박도 경고 계산
        const _comp    = new Set((state.completedCourses || []).map(n => n.trim().toLowerCase()));
        const _past    = getPastTimetableCourseNames(state);
        const _isDone  = c => _comp.has(c.name.trim().toLowerCase()) || _past.has(c.name.trim().toLowerCase());
        const _doneG   = REQUIRED_LIBERAL_GROUPS.filter(g => _allCourses.some(c => getRequiredGroup(c) === g.label && _isDone(c))).length;
        const _doneA   = REQUIRED_GYUNHYUNG_AREAS.filter(a => _allCourses.some(c => c.category === '균형교양' && c.subtitle === a && _isDone(c))).length;
        const _unfull  = (REQUIRED_LIBERAL_GROUPS.length - _doneG) + (REQUIRED_GYUNHYUNG_AREAS.length - _doneA);
        const _semOrd  = ((_autoGrade || 1) - 1) * 2 + (['2학기','겨울학기'].includes(state.semester) ? 2 : 1);
        const _remain  = Math.max(1, 8 - _semOrd);
        const _urgency = _unfull / _remain;
        renderUrgencyWarning(_urgency, _unfull, _remain, _autoPrefs.has('liberal_req_first'));

        renderAutoResults(variants, state);
      } finally {
        btn.textContent = '✨ 시간표 자동 생성';
        btn.disabled = false;
      }
    }, 60);
  });
}


const setupCurrentPage = setupGeneratePage;
