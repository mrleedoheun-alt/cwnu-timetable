function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store, max-age=0, must-revalidate',
  });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5_000_000) {
        reject(new Error('request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); }
      catch { reject(new Error('invalid json body')); }
    });
    req.on('error', reject);
  });
}

function getSocialUserOrSend(res, db, sid) {
  const user = db.users[String(sid || '')];
  if (!user) {
    sendJson(res, 404, { error: '사용자를 찾을 수 없습니다.' });
    return null;
  }
  if (!Array.isArray(user.friends)) user.friends = [];
  if (!Array.isArray(user.friendRequestsSent)) user.friendRequestsSent = [];
  if (!Array.isArray(user.friendRequestsReceived)) user.friendRequestsReceived = [];
  if (!user.state) user.state = {};
  return user;
}

module.exports = { sendJson, readBody, getSocialUserOrSend };
