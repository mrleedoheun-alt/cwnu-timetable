/* ============================================================
   Page: Settings  (data-page="settings")
   ============================================================ */
async function setupSettingsPage(state) {
  const sidInp  = document.getElementById('settingsStudentId');
  const deptSel = document.getElementById('settingsDepartment');
  const saveBtn = document.getElementById('saveSettingsBtn');
  const shareToggle = document.getElementById('shareTimetableToggle');

  if (sidInp) sidInp.value = state.studentId || '';
  if (shareToggle) shareToggle.checked = !!state.shareTimetable;

  await loadDepartments();
  fillDepartmentOptions(deptSel, state.department || '');

  saveBtn?.addEventListener('click', async () => {
    const id   = sidInp?.value.trim() || '';
    const dept = deptSel?.value || '';
    if (!/^\d{8}$/.test(id)) { alert('학번은 8자리 숫자로 입력해 주세요.'); sidInp?.focus(); return; }
    if (!dept)                { alert('학과를 선택해 주세요.'); deptSel?.focus(); return; }

    const users = getUsers();
    const idx   = users.findIndex(u => u.studentId === state.studentId);
    const oldStudentId = state.studentId;
    if (idx >= 0) {
      users[idx].studentId  = id;
      users[idx].department = dept;
      users[idx].shareTimetable = !!shareToggle?.checked;
    } else {
      users.push({ studentId: id, department: dept, shareTimetable: !!shareToggle?.checked });
    }
    saveUsers(users);

    // 학번이 바뀌면 기존 state를 새 키로 이전
    if (id !== oldStudentId) {
      const oldKey = STATE_PREFIX + oldStudentId;
      const existing = localStorage.getItem(oldKey);
      if (existing) {
        localStorage.setItem(STATE_PREFIX + id, existing);
        localStorage.removeItem(oldKey);
      }
      setSession(id);
    }

    state.studentId  = id;
    state.department = dept;
    state.shareTimetable = !!shareToggle?.checked;
    const admYear = getAdmissionYear(id);
    if (!buildAllowedYears(admYear).includes(Number(state.year))) state.year = String(admYear);
    saveBtn.disabled = true;
    try {
      saveState(state);
      await socialUpdateProfile({ studentId: id, oldStudentId, department: dept, shareTimetable: state.shareTimetable });
      alert('설정이 저장되었습니다.');
      location.href = 'index.html';
    } catch (e) {
      alert(e.message || '설정 저장 중 오류가 발생했습니다.');
      saveBtn.disabled = false;
    }
  });
}


const setupCurrentPage = setupSettingsPage;
