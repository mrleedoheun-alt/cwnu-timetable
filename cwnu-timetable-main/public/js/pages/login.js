/* ============================================================
   Page: Login  (data-page="login")
   ============================================================ */
async function setupLoginPage() {
  const tabs       = document.querySelectorAll('.auth-tab');
  const loginForm  = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const resetForm  = document.getElementById('resetForm');
  const loginErr   = document.getElementById('loginError');
  const signupErr  = document.getElementById('signupError');
  const resetErr   = document.getElementById('resetError');

  // 학과 목록 로드 후 select 채우기
  await loadDepartments();
  fillDepartmentOptions(document.getElementById('signupDepartment'));
  fillDepartmentOptions(document.getElementById('resetDepartment'));

  // Tab switching
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const isLogin = tab.dataset.tab === 'login';
    const isSignup = tab.dataset.tab === 'signup';
    const isReset = tab.dataset.tab === 'reset';
    loginForm.classList.toggle('hidden', !isLogin);
    signupForm.classList.toggle('hidden', !isSignup);
    resetForm?.classList.toggle('hidden', !isReset);
    loginErr.classList.add('hidden');
    signupErr.classList.add('hidden');
    resetErr?.classList.add('hidden');
  }));

  // Enter key
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (!loginForm.classList.contains('hidden')) document.getElementById('loginBtn')?.click();
    else if (!signupForm.classList.contains('hidden')) document.getElementById('signupBtn')?.click();
    else document.getElementById('resetPasswordBtn')?.click();
  });

  // Login
  document.getElementById('loginBtn')?.addEventListener('click', async () => {
    const sid  = document.getElementById('loginStudentId').value.trim();
    const pass = document.getElementById('loginPassword').value;
    if (!/^\d{8}$/.test(sid)) return showErr(loginErr, '학번은 8자리 숫자로 입력해 주세요.');
    if (!pass)                 return showErr(loginErr, '비밀번호를 입력해 주세요.');
    try {
      const data = await socialLogin(sid, pass);
      mergeServerUserLocal(data.user);
      applyServerState(sid, data.state);
      setSession(sid);
      location.href = 'index.html';
    } catch (e) {
      const user = findUser(sid);
      if (!user) return showErr(loginErr, e.message || '등록되지 않은 학번입니다. 회원가입을 해주세요.');
      if (!user.password) return showErr(loginErr, e.message || '서버 로그인이 필요합니다. 잠시 후 다시 시도해 주세요.');
      if (user.password !== pass) return showErr(loginErr, '비밀번호가 일치하지 않습니다.');
      setSession(sid);
      location.href = 'index.html';
    }
  });
  // Signup
  document.getElementById('signupBtn')?.addEventListener('click', async () => {
    const sid   = document.getElementById('signupStudentId').value.trim();
    const dept  = document.getElementById('signupDepartment')?.value || '';
    const pass  = document.getElementById('signupPassword').value;
    const pass2 = document.getElementById('signupPasswordConfirm').value;
    if (!/^\d{8}$/.test(sid)) return showErr(signupErr, '학번은 8자리 숫자로 입력해 주세요.');
    if (!dept)                 return showErr(signupErr, '학과를 선택해 주세요.');
    if (pass.length < 4)       return showErr(signupErr, '비밀번호는 4자 이상 입력해 주세요.');
    if (pass !== pass2)        return showErr(signupErr, '비밀번호가 일치하지 않습니다.');
    if (findUser(sid))         return showErr(signupErr, '이미 등록된 학번입니다. 로그인해 주세요.');
    const initState = {
      ...DEFAULT_STATE, studentId: sid, department: dept,
      year: String(getAdmissionYear(sid) || new Date().getFullYear())
    };
    try {
      const data = await socialSignup({ studentId: sid, department: dept, password: pass, state: initState });
      mergeServerUserLocal(data.user);
    } catch (e) {
      console.warn('[social] signup sync failed:', e.message);
    }
    const users = getUsers();
    const idx = users.findIndex(u => u.studentId === sid);
    if (idx >= 0) {
      users[idx] = { ...users[idx], department: dept, password: pass, shareTimetable: !!users[idx].shareTimetable };
    } else {
      users.push({ studentId: sid, department: dept, password: pass, shareTimetable: false });
    }
    saveUsers(users);
    saveState(initState);
    setSession(sid);
    location.href = 'index.html';
  });

  document.getElementById('resetPasswordBtn')?.addEventListener('click', async () => {
    const sid = document.getElementById('resetStudentId').value.trim();
    const dept = document.getElementById('resetDepartment')?.value || '';
    const pass = document.getElementById('resetPassword').value;
    const pass2 = document.getElementById('resetPasswordConfirm').value;
    if (!/^\d{8}$/.test(sid)) return showErr(resetErr, '학번은 8자리 숫자로 입력해 주세요.');
    if (!dept) return showErr(resetErr, '학과를 선택해 주세요.');
    if (pass.length < 4) return showErr(resetErr, '비밀번호는 4자 이상 입력해 주세요.');
    if (pass !== pass2) return showErr(resetErr, '비밀번호가 일치하지 않습니다.');
    try {
      const data = await socialResetPassword({ studentId: sid, department: dept, password: pass });
      mergeServerUserLocal(data.user);
      const users = getUsers();
      const idx = users.findIndex(u => u.studentId === sid);
      if (idx >= 0) users[idx] = { ...users[idx], department: dept, password: pass };
      else users.push({ studentId: sid, department: dept, password: pass, shareTimetable: !!data.user?.shareTimetable });
      saveUsers(users);
      showSuccess(loginErr, '비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.');
      tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === 'login'));
      loginForm.classList.remove('hidden');
      signupForm.classList.add('hidden');
      resetForm?.classList.add('hidden');
      document.getElementById('loginStudentId').value = sid;
      document.getElementById('loginPassword').value = '';
    } catch (e) {
      showErr(resetErr, e.message || '비밀번호 변경에 실패했습니다.');
    }
  });
}

function showErr(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.classList.add('auth-error');
  el.classList.remove('auth-success');
  el.classList.remove('hidden');
}
function showSuccess(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.classList.add('auth-success');
  el.classList.remove('auth-error');
  el.classList.remove('hidden');
}

