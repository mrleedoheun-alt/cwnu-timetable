const { sendJson, readBody } = require('../http');
const { readSocial, writeSocial } = require('../storage/social');


module.exports = async function (req, res, urlObj) {
  const { pathname } = urlObj;
  if (pathname === '/api/social/state' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const studentId = String(body.studentId || '').trim();
      const db = readSocial();
      let user = db.users[studentId];
      if (!user) {
        const now = new Date().toISOString();
        user = db.users[studentId] = {
          studentId, department: body.state?.department || '', passwordHash: '',
          shareTimetable: false, friends: [], friendRequestsSent: [], friendRequestsReceived: [], state: {}, createdAt: now, updatedAt: now,
        };
      }
      user.state = body.state || {};
      if (body.state?.department) user.department = body.state.department;
      user.updatedAt = new Date().toISOString();
      writeSocial(db);
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
  }

};
