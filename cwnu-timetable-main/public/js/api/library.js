function fetchLibrarySeats(room) {
  return fetch(`/api/library?room=${room}`, { cache: 'no-store' });
}
