async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    cache: 'no-store',
  });
  let data = null;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
async function socialSignup(payload) {
  return apiJson('/api/social/signup', { method: 'POST', body: JSON.stringify(payload) });
}
async function socialLogin(studentId, password) {
  return apiJson('/api/social/login', { method: 'POST', body: JSON.stringify({ studentId, password }) });
}
async function socialResetPassword(payload) {
  return apiJson('/api/social/password/reset', { method: 'POST', body: JSON.stringify(payload) });
}
async function socialProfile(studentId) {
  return apiJson(`/api/social/profile?studentId=${encodeURIComponent(studentId)}`);
}
async function socialUpdateProfile(payload) {
  return apiJson('/api/social/profile', { method: 'POST', body: JSON.stringify(payload) });
}
async function socialAddFriend(studentId, friendStudentId) {
  return apiJson('/api/social/friends/add', { method: 'POST', body: JSON.stringify({ studentId, friendId: friendStudentId }) });
}
async function socialRemoveFriend(studentId, friendStudentId) {
  return apiJson('/api/social/friends/remove', { method: 'POST', body: JSON.stringify({ studentId, friendId: friendStudentId }) });
}
async function socialAcceptFriend(studentId, friendStudentId) {
  return apiJson('/api/social/friends/accept', { method: 'POST', body: JSON.stringify({ studentId, friendId: friendStudentId }) });
}
async function socialRejectFriend(studentId, friendStudentId) {
  return apiJson('/api/social/friends/reject', { method: 'POST', body: JSON.stringify({ studentId, friendId: friendStudentId }) });
}
async function socialFriends(studentId, year, semester) {
  const qs = new URLSearchParams({ studentId, year: year || '', semester: semester || '' });
  return apiJson(`/api/social/friends?${qs.toString()}`);
}
let pendingStateSync = Promise.resolve();
function syncStateToServer(state) {
  if (!state?.studentId) return;
  const body = JSON.stringify({ studentId: state.studentId, state });
  const request = pendingStateSync.then(() => apiJson('/api/social/state', { method: 'POST', body }));
  pendingStateSync = request.catch(e => console.warn('[social] state sync failed:', e.message));
  return request;
}
