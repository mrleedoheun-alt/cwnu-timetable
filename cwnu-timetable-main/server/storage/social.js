const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const { isDeepStrictEqual } = require('node:util');
const { DATA_DIR } = require('../paths');
const { createTables, createStore } = require('./social-tables');

const SOCIAL_DIR = process.env.YEOGI_DATA_DIR || DATA_DIR;
const LEGACY_PATH = path.join(SOCIAL_DIR, 'social_users.json');
const SQLITE_PATH = path.join(SOCIAL_DIR, 'social.sqlite');
let storage;

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function readLegacyUsers() {
  let raw;
  try {
    raw = fs.readFileSync(LEGACY_PATH, 'utf-8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  const { users } = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!users || typeof users !== 'object' || Array.isArray(users) ||
      Object.values(users).some(user => !user || typeof user !== 'object' || Array.isArray(user))) {
    throw new Error('기존 계정 JSON의 형식이 올바르지 않습니다.');
  }
  return users;
}

function initializeSocialStorage() {
  if (storage) return storage;
  fs.mkdirSync(SOCIAL_DIR, { recursive: true });
  const db = new DatabaseSync(SQLITE_PATH);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
    storage = transaction(db, () => {
      const { user_version: version } = db.prepare('PRAGMA user_version').get();
      if (version === 2) return createStore(db, transaction);
      if (version !== 0 && version !== 1) {
        throw new Error(`지원하지 않는 계정 DB 버전입니다: ${version}`);
      }
      // Version 1 is authoritative; the legacy JSON may predate edits made in SQLite.
      const records = version === 1
        ? db.prepare('SELECT student_id, record_json FROM social_users ORDER BY rowid').all()
          .map(row => [row.student_id, JSON.parse(row.record_json)])
        : Object.entries(readLegacyUsers());
      createTables(db);
      const store = createStore(db, transaction);
      for (const [id, user] of records) store.writeUser(id, user);
      if (!isDeepStrictEqual({ ...store.readUsers() }, Object.fromEntries(records))) {
        throw new Error('SQLite 테이블 이전 결과가 기존 계정 데이터와 일치하지 않습니다.');
      }
      if (version === 1) db.exec('DROP TABLE social_users');
      db.exec('PRAGMA user_version = 2');
      return store;
    });
    return storage;
  } catch (error) {
    db.close();
    throw error;
  }
}

function readSocial() {
  return { users: initializeSocialStorage().readUsers() };
}

function writeSocial({ users }) {
  initializeSocialStorage().writeUsers(users);
}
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

module.exports = { initializeSocialStorage, readSocial, writeSocial, hashPassword, verifyPassword, publicUser };
