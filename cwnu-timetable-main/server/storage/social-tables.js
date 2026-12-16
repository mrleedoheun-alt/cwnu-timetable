const { isDeepStrictEqual } = require('node:util');

const ACCOUNT_FIELDS = [
  ['studentId', 'profile_student_id', 'string'],
  ['department', 'department', 'string'],
  ['passwordHash', 'password_hash', 'string'],
  ['shareTimetable', 'share_timetable', 'boolean'],
  ['createdAt', 'created_at', 'string'],
  ['updatedAt', 'updated_at', 'string']
];
const FRIEND_FIELDS = {
  friends: 'accepted',
  friendRequestsSent: 'outgoing',
  friendRequestsReceived: 'incoming'
};
const COURSE_FIELDS = {
  completedCourses: 'completed',
  retakeCourses: 'retake'
};

function createTables(db) {
  db.exec(
    "CREATE TABLE accounts (" +
    "student_id TEXT PRIMARY KEY NOT NULL, profile_student_id TEXT, department TEXT, " +
    "password_hash TEXT, share_timetable INTEGER, created_at TEXT, updated_at TEXT, " +
    "other_json TEXT NOT NULL CHECK (json_valid(other_json))) STRICT;" +
    "CREATE TABLE friendships (" +
    "student_id TEXT NOT NULL REFERENCES accounts(student_id) ON DELETE CASCADE, " +
    "status TEXT NOT NULL CHECK (status IN ('accepted','outgoing','incoming')), " +
    "position INTEGER NOT NULL, friend_student_id TEXT NOT NULL, " +
    "PRIMARY KEY (student_id, status, position)) STRICT;" +
    "CREATE TABLE timetables (" +
    "student_id TEXT NOT NULL REFERENCES accounts(student_id) ON DELETE CASCADE, " +
    "term TEXT NOT NULL, courses_json TEXT NOT NULL CHECK (json_valid(courses_json)), " +
    "PRIMARY KEY (student_id, term)) STRICT;" +
    "CREATE TABLE completed_courses (" +
    "student_id TEXT NOT NULL REFERENCES accounts(student_id) ON DELETE CASCADE, " +
    "status TEXT NOT NULL CHECK (status IN ('completed','retake')), " +
    "position INTEGER NOT NULL, course_name TEXT NOT NULL, " +
    "PRIMARY KEY (student_id, status, position)) STRICT;" +
    "CREATE VIEW timetable_courses AS " +
    "SELECT t.student_id, t.term, c.key AS position, " +
    "CASE WHEN c.type = 'object' THEN json_extract(c.value, '$.name') END AS course_name, " +
    "CASE WHEN c.type = 'object' THEN json_extract(c.value, '$.course_code') END AS course_code, " +
    "CASE WHEN c.type = 'object' THEN json_extract(c.value, '$.section') END AS section, " +
    "CASE WHEN c.type = 'object' THEN json_extract(c.value, '$.credits') END AS credits " +
    "FROM timetables t JOIN json_each(t.courses_json) c " +
    "WHERE json_type(t.courses_json) = 'array';"
  );
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function splitList(record, field, write) {
  const items = record[field];
  if (!Array.isArray(items) || !items.every(item => typeof item === 'string')) return;
  items.forEach(write);
  // The empty list preserves the distinction between an absent field and an empty one.
  record[field] = [];
}

function createStore(db, transaction) {
  const accounts = db.prepare('SELECT * FROM accounts ORDER BY rowid');
  const lists = {
    friends: db.prepare('SELECT * FROM friendships ORDER BY student_id, status, position'),
    timetables: db.prepare('SELECT * FROM timetables ORDER BY rowid'),
    completed: db.prepare('SELECT * FROM completed_courses ORDER BY student_id, status, position')
  };
  const clear = Object.fromEntries(['friendships', 'timetables', 'completed_courses'].map(table =>
    [table, db.prepare('DELETE FROM ' + table + ' WHERE student_id = ?')]
  ));
  const remove = db.prepare('DELETE FROM accounts WHERE student_id = ?');
  const upsert = db.prepare(
    'INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(student_id) DO UPDATE SET ' +
    'profile_student_id=excluded.profile_student_id, department=excluded.department, ' +
    'password_hash=excluded.password_hash, share_timetable=excluded.share_timetable, ' +
    'created_at=excluded.created_at, updated_at=excluded.updated_at, other_json=excluded.other_json'
  );
  const addFriend = db.prepare('INSERT INTO friendships VALUES (?, ?, ?, ?)');
  const addTerm = db.prepare('INSERT INTO timetables VALUES (?, ?, ?)');
  const addCourse = db.prepare('INSERT INTO completed_courses VALUES (?, ?, ?, ?)');

  function readUsers() {
    const users = Object.create(null);
    for (const row of accounts.all()) {
      const user = JSON.parse(row.other_json);
      for (const [field, column, type] of ACCOUNT_FIELDS) {
        if (row[column] !== null) user[field] = type === 'boolean' ? Boolean(row[column]) : row[column];
      }
      users[row.student_id] = user;
    }
    const friendField = Object.fromEntries(Object.entries(FRIEND_FIELDS).map(([field, status]) => [status, field]));
    const courseField = Object.fromEntries(Object.entries(COURSE_FIELDS).map(([field, status]) => [status, field]));
    for (const row of lists.friends.iterate()) users[row.student_id][friendField[row.status]].push(row.friend_student_id);
    for (const row of lists.timetables.iterate()) {
      Object.defineProperty(users[row.student_id].state.timetables, row.term, {
        value: JSON.parse(row.courses_json), enumerable: true, writable: true, configurable: true
      });
    }
    for (const row of lists.completed.iterate()) users[row.student_id].state[courseField[row.status]].push(row.course_name);
    return users;
  }

  function writeUser(id, user) {
    const other = { ...user };
    const columns = ACCOUNT_FIELDS.map(([field, , type]) => {
      const value = other[field];
      if (typeof value !== type) return null;
      delete other[field];
      return type === 'boolean' ? Number(value) : value;
    });

    const friends = [];
    for (const [field, status] of Object.entries(FRIEND_FIELDS)) {
      splitList(other, field, (name, position) => friends.push([status, position, name]));
    }
    const terms = [];
    const courses = [];
    if (isRecord(other.state)) {
      other.state = { ...other.state };
      if (isRecord(other.state.timetables)) {
        terms.push(...Object.entries(other.state.timetables));
        other.state.timetables = {};
      }
      for (const [field, status] of Object.entries(COURSE_FIELDS)) {
        splitList(other.state, field, (name, position) => courses.push([status, position, name]));
      }
    }

    upsert.run(id, ...columns, JSON.stringify(other));
    for (const statement of Object.values(clear)) statement.run(id);
    for (const row of friends) addFriend.run(id, ...row);
    for (const [term, value] of terms) addTerm.run(id, term, JSON.stringify(value));
    for (const row of courses) addCourse.run(id, ...row);
  }

  function writeUsers(users) {
    transaction(db, () => {
      const previous = readUsers();
      for (const [id, user] of Object.entries(users)) {
        if (!isDeepStrictEqual(previous[id], user)) writeUser(id, user);
      }
      for (const id of Object.keys(previous)) {
        if (!Object.hasOwn(users, id)) remove.run(id);
      }
    });
  }

  return { readUsers, writeUsers, writeUser };
}

module.exports = { createTables, createStore };
