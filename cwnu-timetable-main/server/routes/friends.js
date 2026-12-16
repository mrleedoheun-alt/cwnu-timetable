const { sendJson, readBody, getSocialUserOrSend } = require('../http');
const { readSocial, writeSocial, publicUser } = require('../storage/social');

module.exports = async function (req, res, urlObj) {
  const { pathname } = urlObj;
  if (pathname === '/api/social/friends/add' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const friendId = String(body.friendId || '').trim();
      if (studentId === friendId) return sendJson(res, 400, { error: '자기 자신은 친구로 추가할 수 없습니다.' });
      const db = readSocial();
      const user = getSocialUserOrSend(res, db, studentId);
      if (!user) return;
      const friend = getSocialUserOrSend(res, db, friendId);
      if (!friend) return;
      if (user.friends.includes(friendId)) return sendJson(res, 200, { ok: true, status: 'accepted', friend: publicUser(friend), friends: user.friends });
      if (user.friendRequestsReceived.includes(friendId)) return sendJson(res, 409, { error: '이미 받은 요청이 있습니다. 요청을 수락해 주세요.' });
      if (!user.friendRequestsSent.includes(friendId)) user.friendRequestsSent.push(friendId);
      if (!friend.friendRequestsReceived.includes(studentId)) friend.friendRequestsReceived.push(studentId);
      user.updatedAt = new Date().toISOString();
      friend.updatedAt = user.updatedAt;
      writeSocial(db);
      return sendJson(res, 200, { ok: true, status: 'pending', friend: publicUser(friend), friends: user.friends });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/friends/accept' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const friendId = String(body.friendId || '').trim();
      const db = readSocial();
      const user = getSocialUserOrSend(res, db, studentId);
      if (!user) return;
      const friend = getSocialUserOrSend(res, db, friendId);
      if (!friend) return;
      if (!user.friendRequestsReceived.includes(friendId)) return sendJson(res, 404, { error: '받은 친구 요청이 없습니다.' });
      user.friendRequestsReceived = user.friendRequestsReceived.filter(id => id !== friendId);
      friend.friendRequestsSent = friend.friendRequestsSent.filter(id => id !== studentId);
      if (!user.friends.includes(friendId)) user.friends.push(friendId);
      if (!friend.friends.includes(studentId)) friend.friends.push(studentId);
      const now = new Date().toISOString();
      user.updatedAt = now;
      friend.updatedAt = now;
      writeSocial(db);
      return sendJson(res, 200, { ok: true, friend: publicUser(friend), friends: user.friends });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/friends/reject' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const friendId = String(body.friendId || '').trim();
      const db = readSocial();
      const user = getSocialUserOrSend(res, db, studentId);
      if (!user) return;
      const friend = getSocialUserOrSend(res, db, friendId);
      if (!friend) return;
      user.friendRequestsReceived = user.friendRequestsReceived.filter(id => id !== friendId);
      friend.friendRequestsSent = friend.friendRequestsSent.filter(id => id !== studentId);
      const now = new Date().toISOString();
      user.updatedAt = now;
      friend.updatedAt = now;
      writeSocial(db);
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/friends/remove' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const friendId = String(body.friendId || '').trim();
      const db = readSocial();
      const user = getSocialUserOrSend(res, db, studentId);
      if (!user) return;
      user.friends = user.friends.filter(id => id !== friendId);
      user.friendRequestsSent = user.friendRequestsSent.filter(id => id !== friendId);
      user.friendRequestsReceived = user.friendRequestsReceived.filter(id => id !== friendId);
      const friend = db.users[friendId];
      if (friend) {
        getSocialUserOrSend(res, db, friendId);
        friend.friends = friend.friends.filter(id => id !== studentId);
        friend.friendRequestsSent = friend.friendRequestsSent.filter(id => id !== studentId);
        friend.friendRequestsReceived = friend.friendRequestsReceived.filter(id => id !== studentId);
        friend.updatedAt = new Date().toISOString();
      }
      user.updatedAt = new Date().toISOString();
      writeSocial(db);
      return sendJson(res, 200, { ok: true, friends: user.friends });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/social/friends' && req.method === 'GET') {
    const studentId = urlObj.searchParams.get('studentId');
    const year = urlObj.searchParams.get('year');
    const semester = urlObj.searchParams.get('semester');
    const key = year && semester ? `${year}_${semester}` : '';
    const db = readSocial();
    const user = getSocialUserOrSend(res, db, studentId);
    if (!user) return;
    const friends = (user.friends || []).map(id => {
      const friend = db.users[id];
      if (!friend) return null;
      const state = friend.state || {};
      const courses = friend.shareTimetable && key ? (state.timetables?.[key] || state.courses || []) : [];
      return { ...publicUser(friend), status: 'accepted', sharedCourses: courses, canViewTimetable: !!friend.shareTimetable };
    }).filter(Boolean);
    const incoming = (user.friendRequestsReceived || []).map(id => db.users[id]).filter(Boolean)
      .map(u => ({ ...publicUser(u), status: 'incoming', sharedCourses: [], canViewTimetable: false }));
    const outgoing = (user.friendRequestsSent || []).map(id => db.users[id]).filter(Boolean)
      .map(u => ({ ...publicUser(u), status: 'outgoing', sharedCourses: [], canViewTimetable: false }));
    return sendJson(res, 200, { ok: true, friends, incoming, outgoing });
  }
};
