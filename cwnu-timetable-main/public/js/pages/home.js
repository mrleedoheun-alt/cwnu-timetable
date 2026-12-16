/* ============================================================
   Page: Index  (data-page="index")
   ============================================================ */
function setupIndexPage(state) {
  const admYear    = getAdmissionYear(state.studentId);
  const yearSel    = document.getElementById('yearSelect');
  const semSel     = document.getElementById('semesterSelect');
  const container  = document.getElementById('timetableContainer');
  const title      = document.getElementById('timetableTitle');
  const termLabel  = document.getElementById('timetableTerm');

  const defaultYear = state.year || new Date().getFullYear();
  fillYearOptions(yearSel, defaultYear, admYear);
  if (!state.year && yearSel?.value) { state.year = yearSel.value; saveState(state); }
  if (semSel) semSel.value = state.semester || '1학기';

  const renderOwnTimetable = () => {
    if (title) title.textContent = '시간표 1';
    if (termLabel) termLabel.textContent = `${state.year || new Date().getFullYear()}년 ${state.semester || '1학기'}`;
    document.getElementById('friendViewBanner')?.classList.add('hidden');
    const friendViewName = document.getElementById('friendViewName');
    if (friendViewName) friendViewName.textContent = '';
    document.querySelectorAll('.friend-item.selected').forEach(el => el.classList.remove('selected'));
    renderTimetable(container, state.courses, { retakeCourses: state.retakeCourses });
    setupBlockClicks(container, state);
  };

  const refreshIndex = () => {
    state.year     = yearSel?.value || state.year;
    state.semester = semSel?.value  || state.semester;
    // 현재 선택 학기 시간표 반영
    state.courses = getTimetable(state, state.year, state.semester);
    saveState(state);
    updateSummary(state);
    renderOwnTimetable();
    setupFriendsPanel(state, renderOwnTimetable);
  };

  yearSel?.addEventListener('change', refreshIndex);
  semSel?.addEventListener('change',  refreshIndex);

  // 현재 학기 시간표 로드
  state.courses = getTimetable(state, state.year, state.semester);
  updateSummary(state);

  renderOwnTimetable();
  setupFriendsPanel(state, renderOwnTimetable);
}

async function setupFriendsPanel(state, renderOwnTimetable) {
  const input = document.getElementById('friendStudentId');
  const addBtn = document.getElementById('addFriendBtn');
  const msg = document.getElementById('friendMessage');
  const list = document.getElementById('friendsList');
  const container = document.getElementById('timetableContainer');
  const title = document.getElementById('timetableTitle');
  const termLabel = document.getElementById('timetableTerm');
  const banner = document.getElementById('friendViewBanner');
  const bannerName = document.getElementById('friendViewName');
  const bannerClose = document.getElementById('friendViewCloseBtn');
  if (!input || !addBtn || !list) return;

  const setMsg = (text, tone = '') => {
    if (!msg) return;
    msg.textContent = text || '';
    msg.dataset.tone = tone;
  };

  const closeFriendView = () => {
    banner?.classList.add('hidden');
    if (bannerName) bannerName.textContent = '';
    list.querySelectorAll('.friend-item.selected').forEach(el => el.classList.remove('selected'));
    renderOwnTimetable();
    setMsg('', '');
  };

  bannerClose?.addEventListener('click', closeFriendView);

  const renderLoading = () => {
    list.innerHTML = '<div class="friend-empty">불러오는 중</div>';
  };

  const renderFriends = ({ friends = [], incoming = [], outgoing = [] }) => {
    const all = [
      ...incoming.map(friend => ({ ...friend, status: 'incoming' })),
      ...friends.map(friend => ({ ...friend, status: 'accepted' })),
      ...outgoing.map(friend => ({ ...friend, status: 'outgoing' })),
    ];
    if (!all.length) {
      list.innerHTML = '<div class="friend-empty">친구 없음</div>';
      return;
    }

    list.innerHTML = all.map(friend => {
      const canView = friend.status === 'accepted' && !!friend.canViewTimetable;
      const statusText = friend.status === 'incoming'
        ? '요청 받음'
        : friend.status === 'outgoing'
          ? '수락 대기'
          : canView ? '공유 가능' : '비공개';
      const statusClass = friend.status === 'incoming' ? 'incoming'
        : friend.status === 'outgoing' ? 'pending'
        : canView ? 'open' : 'closed';
      return `
        <div class="friend-item" data-friend-id="${friend.studentId}" data-status="${friend.status}">
          <div class="friend-main">
            <strong>${esc(friend.studentId)}</strong>
            <span>${esc(friend.department || '학과 미입력')}</span>
          </div>
          <span class="friend-status ${statusClass}">${statusText}</span>
          <div class="friend-actions">
            ${friend.status === 'incoming' ? '<button class="friend-accept-btn secondary-btn" type="button">수락</button><button class="friend-reject-btn ghost-btn" type="button">거절</button>' : ''}
            ${friend.status === 'outgoing' ? '<button class="friend-remove-btn ghost-btn" type="button">취소</button>' : ''}
            ${friend.status === 'accepted' && canView ? '<button class="friend-view-btn secondary-btn" type="button">보기</button>' : ''}
            ${friend.status === 'accepted' ? '<button class="friend-remove-btn ghost-btn" type="button">삭제</button>' : ''}
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('.friend-item').forEach(item => {
      const friendId = item.dataset.friendId;
      const friend = all.find(f => f.studentId === friendId);

      item.querySelector('.friend-view-btn')?.addEventListener('click', () => {
        const courses = friend?.sharedCourses || [];
        if (!courses.length) {
          setMsg('이 학기에 공유된 시간표가 없습니다.', 'error');
          return;
        }
        list.querySelectorAll('.friend-item.selected').forEach(el => el.classList.remove('selected'));
        item.classList.add('selected');
        if (title) title.textContent = '친구 시간표';
        if (termLabel) termLabel.textContent = `${state.year}년 ${state.semester}`;
        if (bannerName) bannerName.textContent = `${friendId} · ${friend?.department || '학과 미입력'}`;
        banner?.classList.remove('hidden');
        renderTimetable(container, courses, { retakeCourses: [] });
        setMsg(`${friendId}`, 'ok');
      });

      item.querySelector('.friend-accept-btn')?.addEventListener('click', async () => {
        try {
          await socialAcceptFriend(state.studentId, friendId);
          setMsg('친구 요청을 수락했습니다.', 'ok');
          await loadFriends();
        } catch (e) {
          setMsg(e.message || '친구 요청 수락에 실패했습니다.', 'error');
        }
      });

      item.querySelector('.friend-reject-btn')?.addEventListener('click', async () => {
        try {
          await socialRejectFriend(state.studentId, friendId);
          setMsg('친구 요청을 거절했습니다.', 'ok');
          await loadFriends();
        } catch (e) {
          setMsg(e.message || '친구 요청 거절에 실패했습니다.', 'error');
        }
      });

      item.querySelector('.friend-remove-btn')?.addEventListener('click', async () => {
        try {
          await socialRemoveFriend(state.studentId, friendId);
          if (item.classList.contains('selected')) closeFriendView();
          setMsg('친구 목록에서 삭제했습니다.', 'ok');
          await loadFriends();
        } catch (e) {
          setMsg(e.message || '친구 삭제에 실패했습니다.', 'error');
        }
      });
    });
  };

  async function loadFriends() {
    renderLoading();
    try {
      const data = await socialFriends(state.studentId, state.year, state.semester);
      renderFriends(data);
    } catch (e) {
      list.innerHTML = '<div class="friend-empty">연결 실패</div>';
      setMsg(e.message || '서버 연결을 확인해 주세요.', 'error');
    }
  }

  if (!addBtn.dataset.bound) {
    addBtn.dataset.bound = '1';
    addBtn.addEventListener('click', async () => {
      const friendId = input.value.trim();
      if (!/^\d{8}$/.test(friendId)) {
        setMsg('친구 학번은 8자리 숫자로 입력해 주세요.', 'error');
        input.focus();
        return;
      }
      try {
        await socialAddFriend(state.studentId, friendId);
        input.value = '';
        setMsg('친구 요청을 보냈습니다.', 'ok');
        await loadFriends();
      } catch (e) {
        setMsg(e.message || '친구 요청에 실패했습니다.', 'error');
      }
    });
  }

  await loadFriends();
}

function setupBlockClicks(container, state) {
  const onDelete = () => {
    updateSummary(state);
    renderTimetable(container, state.courses, { retakeCourses: state.retakeCourses });
    setupBlockClicks(container, state);
  };

  // 일반 블록 클릭
  const layer = container.querySelector('.courses-layer');
  if (layer) {
    layer.addEventListener('click', e => {
      const block = e.target.closest('.course-block');
      if (!block) return;
      showCoursePopup(block, block.dataset.name, state, onDelete);
    }, { once: true });
  }

  // 온라인 칩 클릭
  container.querySelectorAll('.online-chip').forEach(chip => {
    chip.style.cursor = 'pointer';
    chip.addEventListener('click', () => {
      showCoursePopup(chip, chip.dataset.name, state, onDelete);
    });
  });
}

function updateSummary(state) {
  const credits     = state.courses.reduce((sum, c) => sum + (Number(c.credits) || 0), 0);
  const accumulated = calcAccumulatedCredits(state);
  state.appliedCredits = credits;
  state.totalCredits   = accumulated;
  saveState(state);
  const el      = document.getElementById('appliedCredits');
  const totalEl = document.getElementById('totalCredits');
  if (el)      el.textContent = credits;
  if (totalEl) totalEl.textContent = accumulated;
}

/* ── Course block popup (index page) ── */
let _popup = null;
function showCoursePopup(block, courseName, state, onDelete) {
  closePopup();

  if (!state.retakeCourses) state.retakeCourses = [];
  const course    = state.courses.find(c => c.name === courseName);
  const isRetake  = state.retakeCourses.includes(courseName);
  const rect      = block.getBoundingClientRect();

  const popup = document.createElement('div');
  popup.className = 'course-popup';
  popup.innerHTML = `
    <div class="popup-name">${courseName}</div>
    ${course?.professor ? `<div class="popup-meta">👤 ${course.professor}</div>` : ''}
    ${course?.category  ? `<div class="popup-meta">📚 ${course.category}${course.subtitle ? ' · '+course.subtitle : ''}</div>` : ''}
    ${course?.credits   ? `<div class="popup-meta">✏️ ${course.credits}학점</div>` : ''}
    <button class="popup-retake-btn${isRetake ? ' active' : ''}" type="button">
      🔄 ${isRetake ? '재수강 취소' : '재수강 필요'}
    </button>
    <button class="popup-detail-btn" type="button">지도/상세 보기</button>
    <button class="popup-del-btn" type="button">시간표에서 삭제</button>
  `;

  // Position popup
  const scrollY = window.scrollY;
  const scrollX = window.scrollX;
  popup.style.top  = `${rect.bottom + scrollY + 8}px`;
  popup.style.left = `${rect.left  + scrollX}px`;
  document.body.appendChild(popup);
  _popup = popup;

  popup.querySelector('.popup-detail-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closePopup();
    showBlockInfoModal(course);
  });

  popup.querySelector('.popup-retake-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.retakeCourses) state.retakeCourses = [];
    if (state.retakeCourses.includes(courseName)) {
      state.retakeCourses = state.retakeCourses.filter(n => n !== courseName);
    } else {
      state.retakeCourses.push(courseName);
    }
    saveState(state);
    closePopup();
    onDelete?.();
  });

  popup.querySelector('.popup-del-btn').addEventListener('click', () => {
    state.courses = state.courses.filter(c => c.name !== courseName);
    setTimetable(state, state.year, state.semester, state.courses);
    saveState(state);
    closePopup();
    onDelete?.();
  });

  // Dismiss on outside click
  setTimeout(() => {
    document.addEventListener('click', closePopup, { once: true });
  }, 0);
}

function closePopup() {
  if (_popup) { _popup.remove(); _popup = null; }
}



const setupCurrentPage = setupIndexPage;
