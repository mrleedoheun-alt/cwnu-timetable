let _blockInfoModal = null;

function showBlockInfoModal(course, { isSelected, toggleSelection } = {}) {
  // 기존 모달 닫기
  if (_blockInfoModal) { _blockInfoModal.backdrop.remove(); _blockInfoModal.modal.remove(); _blockInfoModal = null; }

  if (!course) return;

  const days = ['월','화','수','목','금'];
  const slotRows = (course.slots || []).map(s =>
    `<div>${days[s.day] || '?'}요일 ${s.start}~${s.end}${s.room ? ' · ' + s.room : ''}</div>`
  ).join('') || '<div>시간 정보 없음</div>';

  // 건물 추출 (지도용)
  const rooms = (course.slots || []).map(s => s.room).filter(Boolean);
  const blds  = [...new Set(rooms.map(r => getRoomBuilding(r)).filter(b => b && BUILDING_COORDS[b]))];
  const hasMap = blds.length > 0;

  const isIn = isSelected?.(course) || false;

  const backdrop = document.createElement('div');
  backdrop.className = 'cip-backdrop';

  const modal = document.createElement('div');
  modal.className = 'course-info-popup cip-block-modal';
  modal.innerHTML = `
    <div class="cip-header">
      <span class="cat-badge cat-${catClass(course.category)}">${course.category}</span>
      <button class="cip-close" type="button">✕</button>
    </div>
    <div class="cip-name">${course.name}</div>
    <div class="cip-rows">
      ${course.course_code ? `<div class="cip-row"><span class="cip-label">학수번호</span><span class="cip-haksu">${course.course_code}</span></div>` : ''}
      <div class="cip-row"><span class="cip-label">담당교수</span><span>${course.professor || '미정'}</span></div>
      <div class="cip-row"><span class="cip-label">학점</span><span>${course.credits}학점</span></div>
      <div class="cip-row"><span class="cip-label">분반</span><span>${course.section || '-'}</span></div>
      <div class="cip-row cip-row-slots"><span class="cip-label">시간/장소</span><span>${slotRows}</span></div>
      ${course.department ? `<div class="cip-row"><span class="cip-label">개설학과</span><span>${course.department}</span></div>` : ''}
    </div>
    ${hasMap
      ? `<div class="cip-map-wrap"><div id="cipMapEl" class="cip-map-el"></div></div>`
      : `<div class="cip-map-none">🏫 강의실 위치 정보 없음 (온라인 또는 미정)</div>`}
    ${toggleSelection ? `<div class="cip-actions">
      <button class="cip-add-btn${isIn ? ' active' : ''}" type="button">
        ${isIn ? '✓ 담김 — 클릭 시 해제' : '＋ 담기'}
      </button>
    </div>` : ''}
  `;

  document.body.appendChild(backdrop);
  document.body.appendChild(modal);
  _blockInfoModal = { backdrop, modal };

  const close = () => {
    backdrop.remove(); modal.remove(); _blockInfoModal = null;
  };
  backdrop.addEventListener('click', close);
  modal.querySelector('.cip-close').addEventListener('click', close);

  // 담기 버튼 토글
  modal.querySelector('.cip-add-btn')?.addEventListener('click', () => {
    toggleSelection(course);
    const btn = modal.querySelector('.cip-add-btn');
    const nowIn = isSelected(course);
    btn.classList.toggle('active', nowIn);
    btn.textContent = nowIn ? '✓ 담김 — 클릭 시 해제' : '＋ 담기';
  });

  // Kakao 지도 (건물 위치)
  if (hasMap) {
    setTimeout(async () => {
      const el = document.getElementById('cipMapEl');
      if (!el) return;
      try {
        await loadKakaoMapsForGenerate();
        const firstCoord = BUILDING_COORDS[blds[0]];
        const map = new kakao.maps.Map(el, {
          center: new kakao.maps.LatLng(firstCoord.lat, firstCoord.lng),
          level: 3,
        });

        const bounds = new kakao.maps.LatLngBounds();
        blds.forEach(bld => {
          const c = BUILDING_COORDS[bld];
          const pos = new kakao.maps.LatLng(c.lat, c.lng);
          bounds.extend(pos);
          const marker = new kakao.maps.Marker({ position: pos, map });
          const info = new kakao.maps.InfoWindow({
            content: `<div style="padding:6px 9px;font-size:12px;font-weight:700;white-space:nowrap">${c.name}</div>`,
          });
          info.open(map, marker);
        });
        if (blds.length > 1) map.setBounds(bounds, 40, 40, 40, 40);
        else setTimeout(() => map.relayout(), 80);
      } catch (e) {
        console.warn('[Kakao][generate] 지도 초기화 실패:', e.message);
        el.innerHTML = `<div class="map-error"><strong>지도 로드 실패</strong><span>${e.message}</span></div>`;
      }
    }, 120);
  }
}

