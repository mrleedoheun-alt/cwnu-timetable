const TimetableEngine = (() => {
  function timeToMin(t) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  }

  const DEPT_COURSE_PREFERENCES = [
    {
      departmentIncludes: '건설시스템',
      courseName: '일반물리학',
      professorIncludes: '류시완',
      score: 10000,
    },
  ];

  /* ── 과목 슬롯 → 분 단위 변환 ── */
  function courseToFlat(course) {
    return (course.slots || []).map(s => ({
      day:       s.day,
      start_min: timeToMin(s.start),
      end_min:   timeToMin(s.end),
      room:      s.room || ''
    })).filter(s => s.start_min < s.end_min && s.day >= 0 && s.day <= 4);
  }

  /* ── 충돌 검사 ── */
  function slotsOverlap(a, b) {
    return a.day === b.day && a.start_min < b.end_min && a.end_min > b.start_min;
  }

  function flatConflict(aSlots, bSlots) {
    return aSlots.some(a => bSlots.some(b => slotsOverlap(a, b)));
  }

  function checkConflict(newCourse, selected) {
    const slots = courseToFlat(newCourse);
    const existing = selected.find(course => flatConflict(slots, courseToFlat(course)));
    return existing ? existing.name : null;
  }

  /* ── 스코어링: 이 과목을 추가했을 때 얼마나 선호도에 맞는가 ── */
  function scoreCourse(course, usedFlat, prefs) {
    const cFlat   = courseToFlat(course);
    const allFlat = [...usedFlat, ...cFlat];
    let score = 0;

    // 아침 회피형 — 09:00 이전 강하게, 10:00 이전도 패널티
    if (prefs.has('avoid_morning')) {
      cFlat.forEach(s => {
        if (s.start_min < 9 * 60)        score -= 80;  // 09:00 이전
        else if (s.start_min < 9.5 * 60) score -= 50;  // 09:00~09:30
        else if (s.start_min < 10 * 60)  score -= 20;  // 09:30~10:00
      });
    }

    // 우주공강 회피형: 긴 공강일수록 강한 패널티
    if (prefs.has('avoid_gap')) {
      for (let day = 0; day < 5; day++) {
        const daySlots = allFlat.filter(s => s.day === day)
          .sort((a, b) => a.start_min - b.start_min);
        for (let i = 1; i < daySlots.length; i++) {
          const gap = daySlots[i].start_min - daySlots[i - 1].end_min;
          if (gap > 120) score -= 60;
          else if (gap > 60)  score -= 30;
          else if (gap > 0)   score -= 5;
        }
      }
    }

    // 몰아듣기형: 이미 수업 있는 날 강하게 선호, 새 날은 패널티
    if (prefs.has('cluster')) {
      const usedDays = new Set(usedFlat.map(s => s.day));
      cFlat.forEach(s => {
        if (usedDays.has(s.day)) score += 50;
        else                     score -= 30;
      });
    }

    // 널널한 분산형: 새로운 요일 강하게 선호
    if (prefs.has('spread')) {
      const usedDays = new Set(usedFlat.map(s => s.day));
      cFlat.forEach(s => {
        if (!usedDays.has(s.day)) score += 40;
        else                      score -= 15;
      });
    }

    return score;
  }

  /* ── 과목명 정규화 (★ 등 제거, 중복 방지용) ── */
  function normName(name) {
    return name.replace(/★/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  /* ── 기본 과목명 추출 (괄호 설명, ★ 제거 → 수강완료 비교용) ── */
  function baseName(name) {
    return name
      .replace(/★/g, '')
      .replace(/\s*\(.*/g, '') // 첫 괄호 이후 설명 제거
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function courseNameMatchesBase(courseName, targetName) {
    const courseBase = baseName(courseName);
    const targetBase = baseName(targetName);
    return courseBase === targetBase || courseBase.startsWith(targetBase) || normName(courseName).startsWith(targetBase);
  }

  function deptCoursePreferenceScore(course, dept) {
    if (!course || !dept) return 0;
    return DEPT_COURSE_PREFERENCES.reduce((score, rule) => {
      if (!dept.includes(rule.departmentIncludes)) return score;
      if (!courseNameMatchesBase(course.name || '', rule.courseName)) return score;
      if (rule.professorIncludes && !(course.professor || '').includes(rule.professorIncludes)) return score;
      return score + rule.score;
    }, 0);
  }

  /* ── 기초교양 필수 이수 그룹 (전교 공통, subtitle 기준)
     subtitles 배열: 연도별로 subtitle이 다를 수 있어 복수 지정
     - 2026: AI융합기초 / 2025: SW융합기초(subtitle없음, name fallback) / 2024: subtitle없음
     ── */
  const REQUIRED_LIBERAL_GROUPS = [
    { label: '미래설계',       picks: 1, subtitles: ['미래설계'],                        minCredits: 1 },
    { label: 'AI융합기초',     picks: 1, subtitles: ['AI융합기초', 'SW융합기초'],         minCredits: 3 },
    { label: '열린사고와표현', picks: 1, subtitles: ['열린사고와표현'],                   minCredits: 3 },
    { label: '글로벌의사소통', picks: 1, subtitles: ['글로벌의사소통'],                   minCredits: 2 },
  ];
  // subtitle 단수 접근 호환 (기존 코드에서 .subtitle 사용하는 곳 대비)
  REQUIRED_LIBERAL_GROUPS.forEach(g => { g.subtitle = g.subtitles[0]; });

  /* ── 균형교양 필수 영역 (4개 영역 각 1과목 이상) ── */
  const REQUIRED_GYUNHYUNG_AREAS = [
    '디지털커뮤니케이션',
    '인문예술',
    '사회와문화',
    '자연과학기술의이해',
  ];

  /* ── 교양 이수 기준 (전교 공통) ── */
  const LIBERAL_REQ = {
    기초교양: 9,   // 미래설계1 + AI융합기초3 + 열린사고와표현3 + 글로벌의사소통2
    균형교양: 12,  // 4개 영역 각 1과목 이상
    확대교양: 0,   // 자율이수
    total: 34,
  };

  /* ── 과목이 어느 필수 그룹에 속하는지 반환 ── */
  function getRequiredGroup(course) {
    if (course.type !== 'liberal' || course.category !== '기초교양') return null;
    const g = REQUIRED_LIBERAL_GROUPS.find(x =>
      x.subtitles.some(s => s && course.subtitle === s)
    );
    return g ? g.label : null;
  }

  /* 해당 학년이 수강 가능한지 판단
     - eligible_years 미설정: 모든 학년 허용
     - eligible_years 설정됨: grade 이하의 학년이 하나라도 포함되면 허용
       → 4학년은 1·2·3학년 과목도 들을 수 있고,
         1학년은 2·3·4학년 전용 과목은 추천받지 않음 */
  function gradeOk(course, grade) {
    if (!course.eligible_years?.length) return true;
    return course.eligible_years.some(y => y <= grade);
  }

  /* ── 학년별 교양 풀 ── */
  function getLiberalPool(courses, grade) {
    return courses.filter(c => {
      if (c.type !== 'liberal') return false;
      return gradeOk(c, grade);
    });
  }

  /* ── 한 가지 시간표 변형 생성 ── */
  function generateVariant(state, { grade, prefs, inclRequired, inclElective, inclLiberal, shuffleSeed = 0 }, { courses, pastNames, roadmapCourses, gradRequirements }) {
    const dept      = state.department || '';
    const maxCr     = state.maxCredits || 18;
    const completed = new Set((state.completedCourses || []).map(n => n.trim().toLowerCase()));
    const excluded  = new Set((state.excludedCourses  || []).map(n => n.trim().toLowerCase()));
    const retake    = new Set((state.retakeCourses    || []).map(n => n.trim().toLowerCase()));
    const allowRtk  = state.allowRetake || false;

    let schedule = [];
    let usedFlat = [];
    let totalCr  = 0;

    /* 수강완료 과목 제외 (재수강 허용 시 포함, 재수강 필요 표시 시 제외에서 제외) */
    const isCompleted = (course) => {
      if (allowRtk) return false;
      const lower = course.name.trim().toLowerCase();
      const norm  = normName(course.name);
      const base  = baseName(course.name);
      // 재수강 필요 과목은 이수완료로 처리하지 않음
      if (retake.has(lower) || retake.has(norm) || retake.has(base)) return false;
      // 수동 완료 또는 지난 학기 자동 완료 과목
      return completed.has(lower) || completed.has(norm) || completed.has(base)
          || pastNames.has(lower);
    };

    /* 제외 과목 체크 */
    const isExcluded = (course) => (
      excluded.has(course.name.trim().toLowerCase()) ||
      excluded.has(normName(course.name)) ||
      excluded.has(baseName(course.name))
    );

    /* 추가 가능 여부 판단 */
    const canAdd = (course) => {
      const cr = Number(course.credits) || 0;
      if (cr === 0) return false;
      if (course.type === '교직' || course.category === '교직') return false;
      if (isCompleted(course)) return false;
      if (isExcluded(course)) return false;
      if (totalCr + cr > maxCr) return false;
      const cFlat = courseToFlat(course);
      // 온라인(비대면) 과목은 슬롯이 없어도 추가 가능 (시간 충돌 없음)
      if (!cFlat.length && !course.online) return false;
      if (cFlat.length && flatConflict(cFlat, usedFlat)) return false;
      // ★ 정규화 + 괄호 설명 제거: 같은 과목명 중복 방지
      if (schedule.some(s =>
        normName(s.name) === normName(course.name) ||
        baseName(s.name) === baseName(course.name)
      )) return false;
      // 같은 필수 그룹에서 이미 1과목 이수한 경우 추가 차단 (단, picks > 1인 그룹 제외)
      const grp = getRequiredGroup(course);
      if (grp) {
        const g = REQUIRED_LIBERAL_GROUPS.find(x => x.label === grp);
        const alreadyInGroup = schedule.filter(s => getRequiredGroup(s) === grp).length;
        if (g && alreadyInGroup >= g.picks) return false;
      }
      return true;
    };

    /* 과목 추가 */
    const addCourse = (course) => {
      schedule.push(course);
      usedFlat.push(...courseToFlat(course));
      totalCr += Number(course.credits) || 0;
    };

    /* 간단한 seeded PRNG (mulberry32 계열) */
    let _rngState = shuffleSeed * 2654435761 >>> 0 || 1;
    const rng = () => {
      _rngState ^= _rngState << 13; _rngState ^= _rngState >> 17; _rngState ^= _rngState << 5;
      return ((_rngState >>> 0) / 4294967296);
    };

    // 스타일 없이 선택할 때 사용하는 빈 prefs (1·2단계용)
    const NOSTYLE = new Set();
    const autoScoreCourse = (course, sp = prefs) => scoreCourse(course, usedFlat, sp) + deptCoursePreferenceScore(course, dept);

    /* 풀에서 베스트 섹션 선택 — sp(stylePrefs) 기본값 = prefs(스타일 적용) */
    /* 상위 N개 후보 중 랜덤 선택 (seed=0이면 항상 1등 확정) */
    const pickRandom = (scored) => {
      if (!shuffleSeed || scored.length <= 1) return scored[0].c;
      // 상위 min(6, 전체의 40%) 개 중 균등 랜덤
      const topN = Math.max(2, Math.min(6, Math.ceil(scored.length * 0.4)));
      return scored[Math.floor(rng() * topN)].c;
    };

    const pickBest = (pool, sp = prefs) => {
      const valid = pool.filter(canAdd);
      if (!valid.length) return null;
      const scored = valid
        .map(c => ({ c, s: autoScoreCourse(c, sp) }))
        .sort((a, b) => b.s - a.s);
      return pickRandom(scored);
    };

    /* 전체 pool에서 스타일 가중 랜덤 (기초교양·균형교양 그룹 선택에 사용)
       스타일이 없으면 순수 균등 랜덤, 있으면 스타일 점수 비례 가중 */
    const pickBestFull = (pool) => {
      const valid = pool.filter(canAdd);
      if (!valid.length) return null;
      if (valid.length === 1) return valid[0];
      if (!prefs.size) return valid[Math.floor(rng() * valid.length)];
      // 스타일 점수 → 가중치 (음수여도 최소 0.05 보장)
      const scored = valid.map(c => ({
        c, w: Math.max(0.05, 1 + autoScoreCourse(c, prefs) * 0.025)
      }));
      const totalW = scored.reduce((s, x) => s + x.w, 0);
      let rand = rng() * totalW;
      for (const item of scored) { rand -= item.w; if (rand <= 0) return item.c; }
      return scored[scored.length - 1].c;
    };

    /* 과목명으로 묶어서 베스트 섹션만 추가 — sp 기본값 = prefs */
    const addPoolByName = (pool, sp = prefs) => {
      const nameMap = new Map();
      for (const c of pool) {
        const key = baseName(c.name);
        if (!nameMap.has(key)) nameMap.set(key, []);
        nameMap.get(key).push(c);
      }
      // 과목명 순서도 seed 있으면 셔플
      const keys = [...nameMap.keys()];
      if (shuffleSeed) keys.sort(() => rng() - 0.5);
      for (const key of keys) {
        if (totalCr >= maxCr) break;
        const best = pickBest(nameMap.get(key), sp);
        if (best) addCourse(best);
      }
    };

    /* 과목 전체를 스코어순으로 추가 — sp 기본값 = prefs */
    const addPoolGreedy = (pool, sp = prefs) => {
      const usedBaseNames = new Set(schedule.map(c => baseName(c.name)));
      // 과목명별로 최고 섹션만 남기고 스코어 정렬
      const nameMap = new Map();
      for (const c of pool.filter(c => !usedBaseNames.has(baseName(c.name)) && canAdd(c))) {
        const key = baseName(c.name);
        const s = autoScoreCourse(c, sp);
        if (!nameMap.has(key) || s > nameMap.get(key).s) nameMap.set(key, { c, s });
      }
      let candidates = [...nameMap.values()].sort((a, b) => b.s - a.s);

      // seed 있으면 상위 40% 이내 과목들을 셔플해서 다양성 확보
      if (shuffleSeed && candidates.length > 1) {
        const cutIdx = Math.max(2, Math.ceil(candidates.length * 0.4));
        const top    = candidates.slice(0, cutIdx).sort(() => rng() - 0.5);
        const rest   = candidates.slice(cutIdx);
        candidates   = [...top, ...rest];
      }

      const seenInRound = new Set();
      for (const { c } of candidates) {
        if (totalCr >= maxCr) break;
        if (seenInRound.has(baseName(c.name))) continue;
        if (canAdd(c)) {
          addCourse(c);
          seenInRound.add(baseName(c.name));
        }
      }
    };

    // ① 로드맵 과목 우선 강제 포함 (해당 학년·학기 이수체계도 과목)
    const roadmapNames = roadmapCourses;
    if (roadmapNames.length) {
      const usedBase = new Set(schedule.map(c => baseName(c.name)));
      for (const name of roadmapNames) {
        if (totalCr >= maxCr) break;
        const bn = baseName(name);
        if (usedBase.has(bn)) continue;
        // 같은 이름의 과목 모든 분반 중 추가 가능한 것 선택 (shuffleSeed로 변형)
        // 전공 과목은 내 학과 것만 허용, 교양 과목은 학과 무관
        const candidates = courses.filter(c =>
          baseName(c.name) === bn && canAdd(c) &&
          (c.type !== 'major' || !dept || c.department === dept) &&
          gradeOk(c, grade)
        );
        if (!candidates.length) continue;
        // 시간 충돌 없는 후보 중 선택 — 이수체계도는 스타일 없이 (NOSTYLE)
        const valid = candidates.filter(c => !checkConflict(c, schedule));
        if (!valid.length) continue;
        const picked = valid.sort((a, b) =>
          autoScoreCourse(b, NOSTYLE) - autoScoreCourse(a, NOSTYLE)
        )[shuffleSeed ? Math.floor(rng() * Math.min(valid.length, 2)) : 0];
        if (picked) { addCourse(picked); usedBase.add(bn); }
      }
    }

    // ② 전공필수 (로드맵에 없는 것) — 스타일 없이
    if (inclRequired) {
      const req = courses.filter(c =>
        c.type === 'major' && c.category === '전공필수' &&
        c.department === dept && gradeOk(c, grade)
      );
      addPoolByName(req, NOSTYLE);
    }

    // ③ 전공선택
    const fillElective = () => {
      if (!inclElective || totalCr >= maxCr) return;
      const elec = courses.filter(c =>
        c.type === 'major' && c.category === '전공선택' &&
        c.department === dept && gradeOk(c, grade)
      );
      addPoolGreedy(elec);
    };

    // ④ 꼭 듣고 싶은 강의 — 스타일 없이 (요청 과목이므로 스타일 무관하게 포함)
    const fillPinned = () => {
      const pinned = (state.pinnedCourses || []).map(n => n.trim().toLowerCase());
      for (const pname of pinned) {
        if (totalCr >= maxCr) break;
        const candidates = courses.filter(c =>
          c.name.trim().toLowerCase() === pname && !flatConflict(courseToFlat(c), usedFlat) &&
          schedule.every(s => normName(s.name) !== normName(c.name)) &&
          gradeOk(c, grade)
        );
        if (!candidates.length) continue;
        // 분반 선택만 — 스타일 없이
        const scored = candidates
          .map(c => ({ c, s: autoScoreCourse(c, NOSTYLE) + (shuffleSeed ? (rng() - 0.5) * 10 : 0) }))
          .sort((a, b) => b.s - a.s);
        addCourse(scored[0].c);
      }
    };

    /* ── 기초교양 필수 그룹에서 각각 1과목씩 먼저 채우기 ── */
    const fillRequiredLiberalGroups = () => {
      if (!inclLiberal || totalCr >= maxCr) return;
      const liberalPool = getLiberalPool(courses, grade);
      // shuffleSeed가 있으면 그룹 순서도 셔플해서 다양성 확보
      const groups = shuffleSeed ? [...REQUIRED_LIBERAL_GROUPS].sort(() => rng() - 0.5) : REQUIRED_LIBERAL_GROUPS;
      for (const group of groups) {
        if (totalCr >= maxCr) break;
        const alreadyHas = schedule.some(s => getRequiredGroup(s) === group.label);
        if (alreadyHas) continue;
        const groupPool = liberalPool.filter(c => getRequiredGroup(c) === group.label);
        if (!groupPool.length) continue;
        // shuffleSeed 있으면 전체 pool에서 균등 랜덤 (top 제한 없음)
        const best = shuffleSeed ? pickBestFull(groupPool) : pickBest(groupPool, NOSTYLE);
        if (best) addCourse(best);
      }
    };

    /* ── 균형교양 4개 영역 각 1과목 채우기 ── */
    const fillRequiredGyunhyungAreas = () => {
      if (!inclLiberal || totalCr >= maxCr) return;
      const liberalPool = getLiberalPool(courses, grade);
      const areas = shuffleSeed ? [...REQUIRED_GYUNHYUNG_AREAS].sort(() => rng() - 0.5) : REQUIRED_GYUNHYUNG_AREAS;
      for (const area of areas) {
        if (totalCr >= maxCr) break;
        const alreadyHas = schedule.some(s => s.type === 'liberal' && s.subtitle === area);
        if (alreadyHas) continue;
        const areaPool = liberalPool.filter(c => c.category === '균형교양' && c.subtitle === area);
        if (!areaPool.length) continue;
        const best = shuffleSeed ? pickBestFull(areaPool) : pickBest(areaPool, NOSTYLE);
        if (best) addCourse(best);
      }
    };

    const fillLiberal = () => {
      if (!inclLiberal || totalCr >= maxCr) return;
      addPoolGreedy(getLiberalPool(courses, grade));
    };

    /* ── 4순위 교양: 가중치 랜덤 (매 실행마다 다른 과목 조합) ── */
    const fillLiberalRandom = () => {
      if (!inclLiberal || totalCr >= maxCr) return;

      // ① 이미 이수 완료된 기초교양 필수 그룹 파악 (completed + pastNames + 현 schedule)
      const doneGichyoGroups = new Set();
      for (const g of REQUIRED_LIBERAL_GROUPS) {
        const inCompleted = courses.some(c =>
          getRequiredGroup(c) === g.label &&
          (completed.has(c.name.trim().toLowerCase()) || pastNames.has(c.name.trim().toLowerCase()))
        );
        const inSchedule = schedule.some(c => getRequiredGroup(c) === g.label);
        if (inCompleted || inSchedule) doneGichyoGroups.add(g.label);
      }

      // ② 이미 이수 완료된 균형교양 영역 파악
      const doneGyunhyungAreas = new Set();
      for (const area of REQUIRED_GYUNHYUNG_AREAS) {
        const inCompleted = courses.some(c =>
          c.category === '균형교양' && c.subtitle === area &&
          (completed.has(c.name.trim().toLowerCase()) || pastNames.has(c.name.trim().toLowerCase()))
        );
        const inSchedule = schedule.some(c => c.category === '균형교양' && c.subtitle === area);
        if (inCompleted || inSchedule) doneGyunhyungAreas.add(area);
      }

      // ③ 긴박도 계산: 남은 학기 대비 미이수 필수 영역 수
      const semOrd = ((grade || 1) - 1) * 2 + (['2학기','겨울학기'].includes(state.semester) ? 2 : 1);
      const remainingAfter = Math.max(1, 8 - semOrd);
      const unfulfilledRequired =
        REQUIRED_LIBERAL_GROUPS.filter(g => !doneGichyoGroups.has(g.label)).length +
        REQUIRED_GYUNHYUNG_AREAS.filter(a => !doneGyunhyungAreas.has(a)).length;
      // urgency 0~4: 남은 학기보다 미이수가 많을수록 올라감
      const urgency = Math.min(4, unfulfilledRequired / remainingAfter);

      // ④ 가중치: 긴박도에 비례해서 필수 영역 가중치 스케일업
      //    urgency=0 → 기초교양×3, 균형교양×2 (기본)
      //    urgency=4 → 기초교양×15, 균형교양×10 (거의 강제)
      const getWeight = (c) => {
        const grp = getRequiredGroup(c);
        if (grp) return doneGichyoGroups.has(grp) ? 0.5 : 3 * (1 + urgency);
        if (c.category === '균형교양' && c.subtitle)
          return doneGyunhyungAreas.has(c.subtitle) ? 0.5 : 2 * (1 + urgency);
        return 1;
      };

      // ⑤ 유효 가중치 계산: 졸업 가중치 × 스타일 배율
      //    스타일 점수 범위 대략 -100~+100 → 배율 0.05~3.5
      //    스타일 없으면 배율 1.0 (졸업 가중치 그대로)
      const effectiveW = (c) => {
        const gw = getWeight(c);                              // 졸업 가중치
        if (!prefs.size) return gw;
        const ss = autoScoreCourse(c, prefs);                 // 스타일 점수 + 학과별 우선 분반
        const multiplier = Math.max(0.05, 1 + ss * 0.025);   // 스타일 배율
        return gw * multiplier;
      };

      // ⑥ 과목명 기준 dedup — 같은 이름 중 유효가중치 높은 섹션 선택
      const pool = getLiberalPool(courses, grade);
      const nameMap = new Map();
      for (const c of pool) {
        if (!canAdd(c)) continue;
        const key = baseName(c.name);
        const ew  = effectiveW(c);
        const cur = nameMap.get(key);
        if (!cur || ew > cur.ew) nameMap.set(key, { c, ew });
      }

      // ⑦ 유효가중치 기반 랜덤 선택 — 한 과목씩 뽑아서 추가
      const candidates = [...nameMap.values()];
      while (totalCr < maxCr && candidates.length > 0) {
        const available = candidates.filter(({ c }) => canAdd(c));
        if (!available.length) break;

        // canAdd 재확인 후 유효가중치 재계산 (시간표 변화 반영)
        const weighted = available.map(({ c }) => ({ c, ew: effectiveW(c) }));
        const totalW = weighted.reduce((sum, x) => sum + x.ew, 0);
        if (totalW <= 0) break;

        let rand = rng() * totalW;
        let picked = weighted[weighted.length - 1];
        for (const item of weighted) { rand -= item.ew; if (rand <= 0) { picked = item; break; } }

        if (canAdd(picked.c)) addCourse(picked.c);

        // candidates에서 동일 과목(baseName 기준) 제거
        const pickedKey = baseName(picked.c.name);
        const idx = candidates.findIndex(x => baseName(x.c.name) === pickedKey);
        if (idx !== -1) candidates.splice(idx, 1);
      }
    };

    /* ── 학과 권장 균형교양 과목 우선 채우기 — 스타일 없이 ── */
    const recLibNames = new Set(
      (gradRequirements?.[dept]?.recommended_liberal || []).map(r => baseName(r.name))
    );
    const fillRecommendedLiberal = () => {
      if (!inclLiberal || totalCr >= maxCr || !recLibNames.size) return;
      const recommendedNames = [...recLibNames];
      const pool = getLiberalPool(courses, grade).filter(c =>
        recommendedNames.some(name => courseNameMatchesBase(c.name, name))
      );
      addPoolByName(pool, NOSTYLE);   // 권장교양은 스타일 없이
    };

    /* ══════════════════════════════════════════════════════
       자동 생성 우선순위:
         1단계 (스타일 없음): 전공 이수체계도 → 전공필수 → 꼭 듣고싶은 강의
         2단계 (스타일 없음): 학과 권장교양
         3단계 (스타일 적용): 졸업요건 기초교양 → 균형교양 → 나머지(전공선택/교양)
       시간표 스타일(아침회피, 몰아듣기 등)은 3단계에서만 작동
       ══════════════════════════════════════════════════════ */

    // 1단계: 이수체계도(①②) 이미 완료 → 꼭 듣고 싶은 강의
    fillPinned();

    // 2단계: 학과 권장교양 (스타일 무관)
    fillRecommendedLiberal();

    // 3단계: 졸업요건 교양 (스타일 적용 시작)
    fillRequiredLiberalGroups();    // 기초교양 필수 4개 영역
    fillRequiredGyunhyungAreas();   // 균형교양 4개 영역

    // 나머지 학점: 전공우선 스타일이면 전공선택 먼저, 아니면 교양 먼저
    // liberal_req_first 스타일: 랜덤 없이 필수 영역 강제 채우기 (졸업 촉박 시)
    // shuffleSeed=0(추천 A): 결정론적 최적
    // 그 외: 긴박도 반영 가중치 랜덤
    const _fillLib = (prefs.has('liberal_req_first') || !shuffleSeed) ? fillLiberal : fillLiberalRandom;
    if (prefs.has('major_first')) {
      fillElective();
      _fillLib();
    } else {
      _fillLib();
      fillElective();
    }

    // ★ 최종 학점 채우기 fallback
    // 위 단계에서 시간 충돌 등으로 학점이 덜 채워진 경우,
    // 스타일/가중치 없이 남은 자리를 최대한 채움
    if (totalCr < maxCr) {
      addPoolGreedy(getLiberalPool(courses, grade), NOSTYLE);  // 남은 교양 greedy
      if (totalCr < maxCr) {
        const elecPool = courses.filter(c =>
          c.type === 'major' && c.department === dept && gradeOk(c, grade)
        );
        addPoolGreedy(elecPool, NOSTYLE);             // 남은 전공 greedy
      }
    }

    return schedule;
  }

  /* ── 시간표 요약 정보 계산 ── */
  function summarizeSchedule(schedule) {
    const totalCr  = schedule.reduce((s, c) => s + (Number(c.credits) || 0), 0);
    const flat     = schedule.flatMap(courseToFlat);
    const daysUsed = new Set(flat.map(s => s.day)).size;

    // 가장 이른 시작
    const earliest = flat.length ? Math.min(...flat.map(s => s.start_min)) : 0;
    const h = Math.floor(earliest / 60), m = earliest % 60;
    const earliestStr = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;

    // 최대 공강
    let maxGap = 0;
    for (let day = 0; day < 5; day++) {
      const ds = flat.filter(s => s.day === day).sort((a,b) => a.start_min - b.start_min);
      for (let i = 1; i < ds.length; i++) {
        maxGap = Math.max(maxGap, ds[i].start_min - ds[i-1].end_min);
      }
    }

    return { totalCr, daysUsed, earliestStr, maxGap };
  }

  return { checkConflict, summarizeSchedule, flatConflict, timeToMin, courseToFlat, slotsOverlap, normName, baseName, courseNameMatchesBase, REQUIRED_LIBERAL_GROUPS, REQUIRED_GYUNHYUNG_AREAS, LIBERAL_REQ, getRequiredGroup, gradeOk, generateVariant };
})();

if (typeof module !== "undefined") module.exports = TimetableEngine;
