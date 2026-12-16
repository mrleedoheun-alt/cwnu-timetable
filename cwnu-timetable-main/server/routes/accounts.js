const { sendJson, readBody, getSocialUserOrSend } = require('../http');
const { readSocial, writeSocial, hashPassword, verifyPassword, publicUser } = require('../storage/social');


module.exports = async function (req, res, urlObj) {
  const { pathname } = urlObj;
  if (pathname === '/api/social/signup' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const department = String(body.department || '').trim();
      const password = String(body.password || '');
      if (!/^\d{8}$/.test(studentId)) return sendJson(res, 400, { error: '학번은 8자리 숫자로 입력해 주세요.' });
      if (!department) return sendJson(res, 400, { error: '학과를 선택해 주세요.' });
      if (password.length < 4) return sendJson(res, 400, { error: '비밀번호는 4자 이상 입력해 주세요.' });
      const db = readSocial();
      if (db.users[studentId]) return sendJson(res, 409, { error: '이미 등록된 학번입니다.' });
      const now = new Date().toISOString();
      db.users[studentId] = {
        studentId, department, passwordHash: hashPassword(password),
        shareTimetable: false, friends: [], friendRequestsSent: [], friendRequestsReceived: [], state: body.state || {}, createdAt: now, updatedAt: now,
      };
      writeSocial(db);
      return sendJson(res, 200, { ok: true, user: publicUser(db.users[studentId]), state: db.users[studentId].state });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/login' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const password = String(body.password || '');
      const db = readSocial();
      const user = db.users[studentId];
      if (!user || !verifyPassword(password, user.passwordHash)) return sendJson(res, 401, { error: '학번 또는 비밀번호가 일치하지 않습니다.' });
      return sendJson(res, 200, { ok: true, user: publicUser(user), state: user.state || {} });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/password/reset' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const department = String(body.department || '').trim();
      const password = String(body.password || '');
      if (!/^\d{8}$/.test(studentId)) return sendJson(res, 400, { error: '학번은 8자리 숫자로 입력해 주세요.' });
      if (!department) return sendJson(res, 400, { error: '학과를 선택해 주세요.' });
      if (password.length < 4) return sendJson(res, 400, { error: '비밀번호는 4자 이상 입력해 주세요.' });
      const db = readSocial();
      const user = getSocialUserOrSend(res, db, studentId);
      if (!user) return;
      if ((user.department || '') !== department) return sendJson(res, 403, { error: '가입된 학과 정보가 일치하지 않습니다.' });
      user.passwordHash = hashPassword(password);
      user.updatedAt = new Date().toISOString();
      writeSocial(db);
      return sendJson(res, 200, { ok: true, user: publicUser(user) });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/profile' && req.method === 'GET') {
    const sid = urlObj.searchParams.get('studentId');
    const db = readSocial();
    const user = getSocialUserOrSend(res, db, sid);
    if (!user) return;
    return sendJson(res, 200, { ok: true, user: publicUser(user), state: user.state || {} });
  }

  if (pathname === '/api/social/profile' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const oldStudentId = String(body.oldStudentId || '').trim();
      const db = readSocial();
      if (oldStudentId && oldStudentId !== studentId && db.users[oldStudentId]) {
        if (db.users[studentId]) return sendJson(res, 409, { error: '이미 등록된 학번입니다.' });
        db.users[studentId] = { ...db.users[oldStudentId], studentId };
        delete db.users[oldStudentId];
        for (const u of Object.values(db.users)) {
          u.friends = (u.friends || []).map(id => id === oldStudentId ? studentId : id);
          u.friendRequestsSent = (u.friendRequestsSent || []).map(id => id === oldStudentId ? studentId : id);
          u.friendRequestsReceived = (u.friendRequestsReceived || []).map(id => id === oldStudentId ? studentId : id);
        }
      }
      const user = getSocialUserOrSend(res, db, studentId);
      if (!user) return;
      if (body.department !== undefined) user.department = String(body.department || '').trim();
      if (body.shareTimetable !== undefined) user.shareTimetable = !!body.shareTimetable;
      user.updatedAt = new Date().toISOString();
      writeSocial(db);
      return sendJson(res, 200, { ok: true, user: publicUser(user) });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

};
