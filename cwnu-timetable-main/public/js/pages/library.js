  const ROOMS = {
    '3': {
      id: '20220328153700698',
      name: '제3열람실',
      link: 'https://cwlibclicker.changwon.ac.kr/Clicker/UserSeat/20220328153700698?DeviceName=normal3열람실',
      bg: 'https://cwlibclicker.changwon.ac.kr/clicker/users/cnul/layout_reading_room_floor3F.png',
      w: 1385,
      h: 778,
    },
    '4': {
      id: '20120821110254851',
      name: '제4열람실',
      link: 'https://cwlibclicker.changwon.ac.kr/Clicker/UserSeat/20120821110254851?DeviceName=normal4열람실',
      bg: 'https://cwlibclicker.changwon.ac.kr/clicker/users/cnul/layout_reading_room_floor4F.png',
      w: 1396,
      h: 822,
    },
  };

  let curRoom = '3';
  let curFilter = 'all';
  let curView = 'map';
  let allSeats = [];
  let autoTimer = null;
  let lastMapInfo = null;

  const STATUS_LABELS = {
    available: '빈 자리',
    occupied: '사용 중',
    reserved: '예약 중',
    pending: '게이트 인증 대기',
    closed: '사용불가',
    unavailable: '사용불가',
  };
  const TYPE_LABELS = {
    normal: '일반좌석',
    notebook: '노트북 좌석',
    partition: '칸막이 좌석',
    handicapped: '장애인 좌석',
    smartPhone: 'Smart Phone (+)',
    noKiosk: 'Smart Phone (+)',
    unknown: '기타 좌석',
  };
  const CATEGORY_LABELS = {
    normal: '일반좌석',
    partition: '칸막이 좌석',
    notebook: '노트북 좌석',
    handicapped: '장애인 좌석',
    unavailable: '사용불가',
    occupied: '사용 중',
    reserved: '예약 중',
    pending: '게이트 인증 대기',
    smartPhone: 'Smart Phone (+)',
  };
  const TYPE_ICONS = { notebook: '노트북', partition: '칸막이', handicapped: '장애인', smartPhone: 'SP+', noKiosk: 'SP+', normal: '일반' };

  function escapeHtml(v) {
    return String(v ?? '').replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
  }
  function getSeatTypeLabel(type) { return TYPE_LABELS[type] || TYPE_LABELS.unknown; }
  function getSeatStatusLabel(status) { return STATUS_LABELS[status] || STATUS_LABELS.unavailable; }
  function getSeatCategory(s) { return s.category || (s.status === 'unavailable' || s.status === 'closed' ? 'unavailable' : s.status === 'occupied' ? 'occupied' : s.status === 'reserved' ? 'reserved' : s.status === 'pending' ? 'pending' : s.type === 'smartPhone' || s.type === 'noKiosk' ? 'smartPhone' : s.type || 'normal'); }
  function getSeatCategoryLabel(category) { return CATEGORY_LABELS[category] || getSeatTypeLabel(category); }

  function tick() {
    const now = new Date();
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    document.getElementById('clockDisplay').textContent = `${days[now.getDay()]}요일 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
  tick();
  setInterval(tick, 30000);

  async function loadSeats() {
    const btn = document.getElementById('refreshBtn');
    btn.disabled = true;
    btn.textContent = '로딩 중...';
    document.getElementById('lastUpdated').textContent = '불러오는 중...';
    try {
      const res = await fetchLibrarySeats(curRoom);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      allSeats = data.seats || [];
      document.getElementById('statFree').textContent = data.available ?? '-';
      document.getElementById('statOccupied').textContent = data.occupied ?? '-';
      document.getElementById('statTotal').textContent = data.total ?? '-';
      const n = new Date();
      document.getElementById('lastUpdated').textContent = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')} 기준 · 20초 자동갱신`;
      render();
      document.getElementById('legend').style.display = 'flex';
    } catch (e) {
      console.error('[YEOGI library] load/render failed', e);
      document.getElementById('seatContainer').innerHTML = `
        <div class="loading-state" style="color:#dc2626">
          <p>좌석 정보를 불러올 수 없습니다</p>
          <small>${escapeHtml(e.message || e)}</small>
          <a href="${ROOMS[curRoom].link}" target="_blank" class="link-to-clicker" style="margin-top:8px">클리커 직접 방문</a>
        </div>`;
      ['statFree', 'statOccupied', 'statTotal'].forEach(id => { document.getElementById(id).textContent = '-'; });
      document.getElementById('lastUpdated').textContent = '오류 발생';
    } finally {
      btn.disabled = false;
      btn.textContent = '새로고침';
    }
  }

  function render() {
    const info = ROOMS[curRoom];
    document.getElementById('roomTitle').textContent = info.name;
    document.getElementById('clickerLink').href = info.link;
    document.getElementById('filterRow').style.display = curView === 'map' ? 'none' : 'flex';
    if (curView === 'map') renderMap(info);
    else renderList();
  }

  function calcMapScale(info) {
    const container = document.getElementById('seatContainer');
    const card = container.closest('.card');
    const width = Math.max(280, (card?.clientWidth || container.clientWidth || window.innerWidth) - 48);
    const height = Math.max(420, Math.min(window.innerHeight - 260, 760));
    return Math.max(0.2, Math.min(width / info.w, height / info.h, 1));
  }

  function renderMap(info) {
    lastMapInfo = info;
    document.getElementById('seatCountNote').textContent = `전체 ${allSeats.length}석`;
    const scale = calcMapScale(info);
    const divs = allSeats.map(s => {
      const typeClass = s.type === 'notebook' ? 'clicker_seat_status_notebook'
        : s.type === 'handicapped' ? 'clicker_seat_status_handicaped'
        : s.type === 'noKiosk' ? 'clicker_seat_status_no_kiosk'
        : '';
      const borderCls = s.type === 'partition' ? 'clicker_s_b_pa'
        : (s.status === 'occupied' || s.status === 'closed' || s.status === 'unavailable') ? 'clicker_s_b_o'
        : 'clicker_s_b_n';
      const stateCls = s.status === 'available' ? 'clicker_se_st_no'
        : s.status === 'occupied' ? 'clicker_se_st_in clicker_se_st_full_in'
        : (s.status === 'reserved' || s.status === 'pending') ? 'clicker_se_st_booking'
        : '';
      const closedCls = (s.status === 'closed' || s.status === 'unavailable') ? 'clicker_seat_status_closed' : '';
      const category = getSeatCategory(s);
      const title = `${s.num}번 · ${getSeatCategoryLabel(category)} · ${getSeatStatusLabel(s.status)}`;
      const badge = TYPE_ICONS[s.type] && s.type !== 'normal' ? `<small style="font-size:7px;display:block;line-height:8px">${TYPE_ICONS[s.type]}</small>` : '';
      return `<div class="clicker_s_o clicker_seat_size_normal seat-cat-${category} ${typeClass} ${borderCls} ${stateCls} ${closedCls}"
                   style="top:${s.top}px;left:${s.left}px;position:absolute;"
                   title="${escapeHtml(title)}">
                <span class="clicker_s_s_no" style="width:100%">${s.num}</span>${badge}
              </div>`;
    }).join('');

    document.getElementById('seatContainer').innerHTML = `
      <div class="map-fit-frame" id="mapFitFrame">
        <div class="map-scale-stage" style="width:${Math.round(info.w * scale)}px;height:${Math.round(info.h * scale)}px">
          <div class="map-inner" style="width:${info.w}px;height:${info.h}px;background-image:url(${info.bg});transform:scale(${scale})">
            ${divs}
          </div>
        </div>
      </div>
      <div class="map-fit-note">현재 화면에 맞춤 배율 ${Math.round(scale * 100)}%</div>`;
  }

  function renderFilterChips() {
    const row = document.getElementById('filterRow');
    const categoryOrder = ['normal','partition','notebook','handicapped','unavailable','occupied','reserved','pending','smartPhone'];
    const present = new Set(allSeats.map(getSeatCategory));
    const chips = [
      ['all', '전체'],
      ['status:available', '빈 자리만'],
      ...categoryOrder
        .filter(c => present.has(c) || ['occupied','reserved','pending','smartPhone'].includes(c))
        .map(c => [`category:${c}`, getSeatCategoryLabel(c)])
    ];
    row.innerHTML = chips.map(([filter, label]) => `<button class="filter-chip ${filter === curFilter ? 'active' : ''}" data-filter="${filter}" type="button">${escapeHtml(label)}</button>`).join('');
  }

  function renderList() {
    renderFilterChips();
    let list = allSeats;
    if (curFilter.startsWith('status:')) {
      list = list.filter(s => s.status === curFilter.split(':')[1]);
    } else if (curFilter.startsWith('category:')) {
      list = list.filter(s => getSeatCategory(s) === curFilter.split(':')[1]);
    } else if (curFilter.startsWith('type:')) {
      list = list.filter(s => s.type === curFilter.split(':')[1]);
    }
    document.getElementById('seatCountNote').textContent = `${list.length}석 표시 (전체 ${allSeats.length}석)`;
    if (!list.length) {
      document.getElementById('seatContainer').innerHTML = '<div class="loading-state">표시할 좌석이 없습니다.</div>';
      return;
    }
    document.getElementById('seatContainer').innerHTML = `<div class="seat-grid-real">` + list.map(s => `
      <div class="seat-real seat-cat-${escapeHtml(getSeatCategory(s))}" title="${escapeHtml(`${s.num}번 · ${getSeatCategoryLabel(getSeatCategory(s))} · ${getSeatStatusLabel(s.status)}`)}">
        <span>${s.num}</span>
        <span class="seat-type-badge">${escapeHtml(getSeatCategoryLabel(getSeatCategory(s)))}</span>
      </div>`).join('') + `</div>`;
  }

  document.getElementById('btnMapView').addEventListener('click', () => {
    curView = 'map';
    document.getElementById('btnMapView').classList.add('active');
    document.getElementById('btnListView').classList.remove('active');
    render();
  });
  document.getElementById('btnListView').addEventListener('click', () => {
    curView = 'list';
    document.getElementById('btnListView').classList.add('active');
    document.getElementById('btnMapView').classList.remove('active');
    render();
  });
  document.querySelectorAll('.floor-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.floor-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      curRoom = btn.dataset.room;
      curFilter = 'all';
      startAutoRefresh();
    });
  });
  document.getElementById('filterRow').addEventListener('click', event => {
    const btn = event.target.closest('.filter-chip');
    if (!btn) return;
    curFilter = btn.dataset.filter || 'all';
    renderList();
  });
  document.getElementById('refreshBtn').addEventListener('click', loadSeats);
  window.addEventListener('resize', () => {
    if (curView === 'map' && lastMapInfo) renderMap(lastMapInfo);
  });

  function startAutoRefresh() {
    if (autoTimer) clearInterval(autoTimer);
    loadSeats();
    autoTimer = setInterval(loadSeats, 20000);
  }
  startAutoRefresh();
