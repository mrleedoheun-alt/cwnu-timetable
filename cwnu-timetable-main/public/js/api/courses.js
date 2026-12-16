function fetchCourseTerm(year, semester) {
  return fetch(`/api/courses?year=${encodeURIComponent(year)}&semester=${encodeURIComponent(semester)}`);
}
