const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const COURSES_DIR = path.join(DATA_DIR, 'courses');
const REFERENCE_DIR = path.join(DATA_DIR, 'reference');

module.exports = { ROOT_DIR, PUBLIC_DIR, DATA_DIR, COURSES_DIR, REFERENCE_DIR };
