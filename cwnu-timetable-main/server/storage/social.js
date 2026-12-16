const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('../paths');

const SOCIAL_DIR = process.env.YEOGI_DATA_DIR || DATA_DIR;
const SOCIAL_PATH = path.join(SOCIAL_DIR, 'social_users.json');

function readJsonFileSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}
function writeJsonFileSafe(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}
function readSocial() {
  const db = readJsonFileSafe(SOCIAL_PATH, { users: {} });
  if (!db.users) db.users = {};
  return db;
}
function writeSocial(db) { writeJsonFileSafe(SOCIAL_PATH, db); }
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password || ''), salt, 120000, 32, 'sha256').toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.pbkdf2Sync(String(password || ''), salt, 120000, 32, 'sha256').toString('hex');
  try { return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex')); }
  catch { return false; }
}
function publicUser(u) {
  if (!u) return null;
  return {
    studentId: u.studentId,
    department: u.department || '',
    shareTimetable: !!u.shareTimetable,
    friends: Array.isArray(u.friends) ? u.friends : [],
    friendRequestsSent: Array.isArray(u.friendRequestsSent) ? u.friendRequestsSent : [],
    friendRequestsReceived: Array.isArray(u.friendRequestsReceived) ? u.friendRequestsReceived : [],
    createdAt: u.createdAt || '',
    updatedAt: u.updatedAt || '',
  };
}

module.exports = { readSocial, writeSocial, hashPassword, verifyPassword, publicUser };
