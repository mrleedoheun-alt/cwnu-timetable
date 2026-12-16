  console.log('[YEOGI] classroom.html version 2026-06-03-kakao-dynamic-loader');
  window.addEventListener('error', e=>{
    console.error('[YEOGI] classroom uncaught error', e.error || e.message);
    setTimeout(()=>{
      const el=document.getElementById('roomsContainer');
      if(el && el.querySelector('.spinner')) el.innerHTML=`<div class="loading-state" style="color:#dc2626">⚠ 화면 처리 중 오류가 발생했습니다.<br><small>${e.message}</small></div>`;
    },0);
  });
  window.addEventListener('unhandledrejection', e=>{
    console.error('[YEOGI] classroom unhandled rejection', e.reason);
    const msg=e.reason?.message || String(e.reason || '알 수 없는 오류');
    const el=document.getElementById('roomsContainer');
    if(el && el.querySelector('.spinner')) el.innerHTML=`<div class="loading-state" style="color:#dc2626">⚠ 데이터 처리 중 오류가 발생했습니다.<br><small>${msg}</small></div>`;
  });

  /* ══════════════════════════════════════════════
     강의실 현황 — 캠퍼스 지도 + 달력
  ══════════════════════════════════════════════ */

  const PERIOD_MAP = {
    '0A':['08:00','08:30'],'0B':['08:30','09:00'],
    '1A':['09:00','09:30'],'1B':['09:30','10:00'],
    '2A':['10:00','10:30'],'2B':['10:30','11:00'],
    '3A':['11:00','11:30'],'3B':['11:30','12:00'],
    '4A':['12:00','12:30'],'4B':['12:30','13:00'],
    '5A':['13:00','13:30'],'5B':['13:30','14:00'],
    '6A':['14:00','14:30'],'6B':['14:30','15:00'],
    '7A':['15:00','15:30'],'7B':['15:30','16:00'],
    '8A':['16:00','16:30'],'8B':['16:30','17:00'],
    '9A':['17:00','17:30'],'9B':['17:30','18:00'],
    'A':['09:00','09:30'],'B':['09:30','10:00'],
    'C':['10:00','10:30'],'D':['10:30','11:00'],
    'E':['11:00','11:30'],'F':['11:30','12:00'],
  };
  const DAY_KO = {'월':0,'화':1,'수':2,'목':3,'금':4};
  const MONTH_KO = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];

  function toMin(t) { const [h,m]=t.split(':').map(Number); return h*60+m; }

  /* ── 선택 상태 ── */
  const now = new Date();
  let selectedDate = new Date(now);
  let selectedMin  = now.getHours()*60 + Math.floor(now.getMinutes()/30)*30;
  let calYear  = now.getFullYear();
  let calMonth = now.getMonth();

  /* ── 달력 ── */
  function renderCalendar() {
    document.getElementById('calMonthLabel').textContent = `${calYear}년 ${MONTH_KO[calMonth]}`;
    const grid = document.getElementById('calGrid');
    grid.querySelectorAll('.cal-day').forEach(e=>e.remove());
    const firstDow = new Date(calYear,calMonth,1).getDay();
    const offset   = firstDow===0 ? 6 : firstDow-1;
    const days     = new Date(calYear,calMonth+1,0).getDate();
    const todayStr = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    const selStr   = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}-${selectedDate.getDate()}`;
    for(let i=0;i<offset;i++){const e=document.createElement('div');e.className='cal-day empty';grid.appendChild(e);}
    for(let d=1;d<=days;d++){
      const dow = new Date(calYear,calMonth,d).getDay();
      const isWE = dow===0||dow===6;
      const btn  = document.createElement('button');
      btn.type='button'; btn.textContent=d;
      btn.className='cal-day'+(isWE?(dow===6?' weekend sat':' weekend sun'):'')+
        (`${calYear}-${calMonth}-${d}`===todayStr?' today':'')+
        (`${calYear}-${calMonth}-${d}`===selStr?' selected':'');
      if(!isWE) btn.addEventListener('click',()=>{
        selectedDate=new Date(calYear,calMonth,d);
        renderCalendar(); applySelection();
      });
      grid.appendChild(btn);
    }
  }

  /* ── 교시 정의 ── */
  const PERIODS = [
    {n:1, label:'1교시', min:540},  // 09:00
    {n:2, label:'2교시', min:600},  // 10:00
    {n:3, label:'3교시', min:660},  // 11:00
    {n:4, label:'4교시', min:720},  // 12:00
    {n:5, label:'5교시', min:780},  // 13:00
    {n:6, label:'6교시', min:840},  // 14:00
    {n:7, label:'7교시', min:900},  // 15:00
    {n:8, label:'8교시', min:960},  // 16:00
    {n:9, label:'9교시', min:1020}, // 17:00
  ];

  function minToHHMM(m) {
    return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  }

  function buildTimePicker() {
    const row = document.getElementById('periodRow');
    for (const p of PERIODS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'period-btn' + (p.min === selectedMin ? ' active' : '');
      btn.dataset.min = p.min;
      btn.innerHTML = `<span class="p-num">${p.n}</span><span class="p-time">${minToHHMM(p.min)}</span>`;
      btn.title = `${p.label} (${minToHHMM(p.min)})`;
      btn.addEventListener('click', () => {
        setTime(p.min);
        applySelection();
      });
      row.appendChild(btn);
    }
  }

  function setTime(min) {
    selectedMin = min;
    // 슬라이더 동기화
    document.getElementById('timeSlider').value = min;
    document.getElementById('sliderTimeLabel').textContent = minToHHMM(min);
    // 교시 버튼 active 갱신
    document.querySelectorAll('.period-btn').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.min) === min);
    });
  }

  /* 슬라이더 이벤트 */
  document.getElementById('timeSlider').addEventListener('input', function() {
    setTime(Number(this.value));
    applySelection();
  });

  function renderTimePicker() { /* 하위호환용 빈 함수 */ }

  /* ── 날짜 뱃지 ── */
  function updateBadge(){
    const dow=selectedDate.getDay();
    const isWE=dow===0||dow===6;
    const dayKo=['일','월','화','수','목','금','토'][dow];
    const h=String(Math.floor(selectedMin/60)).padStart(2,'0');
    const m=String(selectedMin%60).padStart(2,'0');
    const badge=document.getElementById('selectedDateBadge');
    badge.className='selected-date-badge'+(isWE?' weekend':'');
    badge.innerHTML=isWE
      ?`📅 ${selectedDate.getFullYear()}년 ${selectedDate.getMonth()+1}월 ${selectedDate.getDate()}일 (${dayKo}) — 주말은 수업이 없습니다`
      :`📅 ${selectedDate.getFullYear()}년 ${selectedDate.getMonth()+1}월 ${selectedDate.getDate()}일 (${dayKo}) · ${h}:${m} 기준`;
  }

  /* ── 건물 유틸 ── */
  function parseRaw(raw){
    if(!raw) return[];
    const results=[],lastRoom={};
    for(const seg of raw.split(',').map(s=>s.trim()).filter(Boolean)){
      const m=seg.match(/^([월화수목금])(\d{1,2}[AB]|[A-F])(?:\(([^)]+)\))?$/);
      if(!m) continue;
      const day=DAY_KO[m[1]],pair=PERIOD_MAP[m[2]];
      if(day===undefined||!pair) continue;
      const room=m[3]||lastRoom[day]||'';
      if(m[3]) lastRoom[day]=m[3];
      if(room) results.push({day,start:pair[0],end:pair[1],room});
    }
    return results;
  }

  function extractBuilding(room){
    if(!room) return'기타';
    room = room.replace(/-\d+$/, ''); // "52305-1" → "52305"
    for(const p of ['T98','N98','BAC2','BAC','B21']){ if(room.startsWith(p)) return p+'관'; }
    for(const p of ['사천캠퍼스','전산','인문홀','공기원','공실관','사림강당','학군단','테니스장','CWNU']){
      if(room.startsWith(p)) return p;
    }
    const nm=room.match(/^(\d+)$/);
    if(nm){ const c=nm[1]; return c.length>3?c.slice(0,-3)+'관':c+'관'; }
    const km=room.match(/^([가-힣]+)\d+$/); // "사천208" → "사천캠퍼스"
    if(km){ const p=km[1]; return p==='사천'?'사천캠퍼스':p; }
    return room.replace(/\d+$/,'')||'기타';
  }

  /* building key → 공식 캠퍼스맵 buildings.json key */
  const BUILDING_ALIAS_TO_OFFICIAL = {
    'BAC관':'3','BAC2관':'3','BAC':'3','BAC2':'3',
    'B21관':'21','B21':'21',
    'T98관':'98','N98관':'98','T98':'98','N98':'98',
    'CWNU':'87','CWNU이룸홀':'87',
    '공기원':'7','공실관':'7','전산':'6',
    '학군단':'4','테니스장':'91',
    '사천':'사천캠퍼스'
  };
  const KOREAN_BKEYS = new Set(['전산','인문홀','공기원','공실관','사림강당','사천캠퍼스','학군단','테니스장','CWNU']);
  function toGeoKey(bKey){
    if(BUILDING_ALIAS_TO_OFFICIAL[bKey]) return BUILDING_ALIAS_TO_OFFICIAL[bKey];
    if(KOREAN_BKEYS.has(bKey)) return bKey;
    const raw = bKey.endsWith('관') ? bKey.slice(0,-1) : bKey;
    return BUILDING_ALIAS_TO_OFFICIAL[raw] || raw;
  }

  const BNAMES={
    'BAC관':'BAC(3호관)','BAC2관':'BAC(3호관)','B21관':'경영대학(21호관)',
    'T98관':'글로벌평생학습관(공과대학)(98호관)','N98관':'글로벌평생학습관(자연과학대학)(98호관)',
    '4관':'인공지능특화센터(4호관)','6관':'COSS(사림관)(6호관)','8관':'체육관(8호관)',
    '11관':'인문대학(11호관)','21관':'경영대학(21호관)','22관':'사회과학대학(22호관)',
    '31관':'자연대1호관(31호관)','32관':'자연대2호관(32호관)','33관':'자연대3호관(33호관)','34관':'자연대4호관(34호관)','35관':'자연대5호관(바이오연구동)(35호관)',
    '50관':'공대실험1동(50호관)','51관':'공대1호관(51호관)','52관':'공대2호관(52호관)','53관':'공대3호관(53호관)','54관':'공대4호관(54호관)','55관':'공대5호관(55호관)','56관':'공대실험2동(해양플랜트실험동)(56호관)',
    '61관':'예술대1호관(61호관)','62관':'예술대2호관(62호관)','63관':'예술대3호관(63호관)','64관':'예술대실습관(64호관)',
    '81관':'산학협동관1동(81호관)','82관':'산학협동관2동(82호관)','83관':'산학협동관3동(83호관)','84관':'산학협동관4동(초전도응용연구동)(84호관)',
    '85관':'종합교육관(85호관)','86관':'국제교류교육원(86호관)','87관':'두레관(87호관)','98관':'글로벌평생학습관(98호관)','99관':'99호관',
    '전산':'전산관','인문홀':'인문홀','공기원':'공동기기원(7호관)','공실관':'공동실험실습관','CWNU':'두레관/CWNU이룸홀',
    '학군단':'학군단(4호관)','테니스장':'테니스장관리동(91호관)'
  };
  function bName(key){return BNAMES[key]||key;}

  function buildingSortNumber(bKey){
    const geoKey=String(toGeoKey(bKey)||bKey||'');
    const numeric=geoKey.match(/\d+/)||String(bKey||'').match(/\d+/);
    return numeric ? Number(numeric[0]) : 9999;
  }

  function buildingCompare(a,b){
    const na=buildingSortNumber(a);
    const nb=buildingSortNumber(b);
    if(na!==nb) return na-nb;
    return String(a).localeCompare(String(b),'ko',{numeric:true});
  }

  function roomCompare(a,b){
    const byBuilding=buildingCompare(a.building,b.building);
    if(byBuilding) return byBuilding;
    return String(a.room).localeCompare(String(b.room),'ko',{numeric:true});
  }

  /* ── 상태 ── */
  let coursesCache=null, buildingsGeo={};
  let allRooms=[], curBuilding='all', searchQ='';
  let kakaoMap=null, leafletMap=null, markerLayers={};
  const CLASSROOM_KAKAO_APP_KEY='c92a1f184fb09dbf5ad4b080d204360e';
  let mapProvider='none';

  function setRoomsMessage(message, tone='muted'){
    const el=document.getElementById('roomsContainer');
    if(!el) return;
    const color=tone==='error'?'#dc2626':tone==='info'?'#2563eb':'var(--muted)';
    el.innerHTML=`<div class="loading-state" style="color:${color}">${message}</div>`;
  }

  function fetchJsonWithTimeout(url, timeoutMs=12000){
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(), timeoutMs);
    return fetch(url,{cache:'no-store',signal:ctrl.signal})
      .then(async r=>{
        const text=await r.text();
        let data=null;
        try{ data=text?JSON.parse(text):null; }
        catch(e){ throw new Error(`${url} JSON 파싱 실패`); }
        return {ok:r.ok,status:r.status,data};
      })
      .finally(()=>clearTimeout(timer));
  }

  function useCourses(courses, sourceLabel){
    if(!Array.isArray(courses) || courses.length===0) throw new Error(`${sourceLabel} 강의 데이터가 비어 있습니다.`);
    coursesCache=courses;
    try{
      applySelection();
      console.log('[YEOGI] classroom courses loaded', sourceLabel, courses.length, 'rooms', allRooms.length);
    }catch(e){
      console.error('[YEOGI] classroom render failed', e);
      setRoomsMessage(`⚠ 강의실 렌더링 중 오류가 발생했습니다.<br><small>${e.message}</small>`, 'error');
    }
  }

  /* ── Kakao 지도 초기화: 공식 가이드의 지도 생성 방식 ── */
  function initKakaoMap(){
    const container=document.getElementById('campusMap');
    const options={
      center:new kakao.maps.LatLng(35.2437,128.6951),
      level:4,
    };
    kakaoMap=new kakao.maps.Map(container,options);
    mapProvider='kakao';
    console.log('[Kakao] 지도 객체 생성 완료');
    if(allRooms.length>0) updateMapMarkers();
  }

  function waitForKakaoMapConstructor(resolve,reject){
    const started=Date.now();
    const check=()=>{
      if(window.kakao?.maps?.Map) return resolve('map-ready');
      if(Date.now()-started>6000) return reject(new Error('SDK는 로드됐지만 kakao.maps.Map 준비가 지연됩니다. t1.daumcdn.net 추가 스크립트 차단 여부를 확인하세요.'));
      setTimeout(check,100);
    };
    check();
  }

  function loadKakaoSdk(){
    if(window.kakao?.maps?.Map) return Promise.resolve('already-loaded');
    return new Promise((resolve,reject)=>{
      const previous=document.getElementById('kakaoMapSdk');
      if(previous) previous.remove();
      const script=document.createElement('script');
      script.id='kakaoMapSdk';
      script.type='text/javascript';
      script.src=`/api/kakao-maps-sdk?appkey=${CLASSROOM_KAKAO_APP_KEY}&autoload=false&v=yeogi_20260603_autoload_false`;
      script.onload=()=>{
        console.log('[Kakao] sdk.js onload via same-origin proxy');
        if(!window.kakao?.maps) {
          reject(new Error('sdk.js는 로드됐지만 window.kakao.maps가 없습니다. JavaScript 키/지도 API 활성화/도메인 등록을 확인하세요.'));
          return;
        }
        if(typeof window.kakao.maps.load === 'function') {
          window.kakao.maps.load(()=>{
            if(window.kakao?.maps?.Map && window.kakao?.maps?.LatLng) resolve('loaded-after-kakao-load');
            else reject(new Error('kakao.maps.load 콜백 후에도 Map/LatLng 생성자가 없습니다.'));
          });
          return;
        }
        if(window.kakao.maps.Map && window.kakao.maps.LatLng) {
          resolve('loaded');
          return;
        }
        waitForKakaoMapConstructor(resolve,reject);
      };
      script.onerror=()=>reject(new Error('same-origin SDK 프록시 스크립트 로드 실패'));
      document.head.appendChild(script);
    });
  }

  /* ── Leaflet(OpenStreetMap) 폴백 초기화 ── */
  function initLeafletMap(){
    if(leafletMap) return;
    mapProvider='leaflet';
    leafletMap=L.map('campusMap',{center:[35.2437,128.6951],zoom:16});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'© <a href="https://openstreetmap.org">OSM</a>',maxZoom:19
    }).addTo(leafletMap);
    if(allRooms.length>0) updateMapMarkers();
  }

  function initMap(){ /* 하위호환 */ }

  /* 마커 색상 */
  function markerColor(freeCount,total){
    if(total===0) return'#94a3b8';
    const r=freeCount/total;
    return r>0.6?'#16a34a':r>0.3?'#f59e0b':'#dc2626';
  }

  /* 건물별 그룹핑 */
  function groupByBuilding(){
    const map={};
    for(const r of allRooms){ if(!map[r.building]) map[r.building]=[]; map[r.building].push(r); }
    return map;
  }

  function displayBuildingName(bKey, geo){
    return BNAMES[bKey] || BNAMES[`${bKey}관`] || geo?.name || bKey;
  }

  const OFFICIAL_CAMPUS_KEYS = new Set([
    '1','2','3','4','5','6','7','8','9','11','21','22','31','32','33','34','35',
    '50','51','52','53','54','55','56','61','62','63','64',
    '70','71','72','73','74','75','76','77','81','82','83','84','85','86','87','88','90','91','92','94','95','96','97','98'
  ]);

  function officialMarkerKeys(){
    const keys=[];
    for(const key of OFFICIAL_CAMPUS_KEYS){
      const geo=buildingsGeo[key];
      if(geo?.lat&&geo?.lng) keys.push(key);
    }
    return keys.sort((a,b)=>String(a).localeCompare(String(b),'ko',{numeric:true}));
  }

  function makeMapMarker({key, geo, rooms=[]}){
    const freeCount=rooms.filter(r=>r.free).length;
    const total=rooms.length;
    const hasClassrooms=total>0;
    const color=hasClassrooms ? markerColor(freeCount,total) : '#94a3b8';
    const isSelected=key===curBuilding || `${key}관`===curBuilding || key===toGeoKey(curBuilding);
    const label=String(key).length<=4 ? String(key) : String(key).slice(0,4);
    const name=displayBuildingName(key,geo);

    const el=document.createElement('div');
    el.className=`campus-marker${isSelected?' selected pin-selected':''}${hasClassrooms?'':' no-classroom'}`;
    el.style.background=color;
    el.style.opacity=hasClassrooms?'1':'.72';
    el.innerHTML=isSelected
      ? `<span class="marker-pin-label">${label}</span><span class="marker-pin-caption">${name}</span>`
      : `<span style="font-size:9px;font-weight:800;line-height:1">${label}</span>`;
    el.title=hasClassrooms ? `${name} — 빈 강의실 ${freeCount}/${total}` : `${name} — 강의 데이터 없음`;
    if(hasClassrooms) el.addEventListener('click',()=>window.__selectBld(rooms[0].building));

    if(kakaoMap){
      const ov=new kakao.maps.CustomOverlay({
        position:new kakao.maps.LatLng(geo.lat,geo.lng),
        content:el, yAnchor:0.5, xAnchor:0.5, zIndex:isSelected?10:(hasClassrooms?2:1),
      });
      ov.setMap(kakaoMap);
      markerLayers[key]=ov;
    } else {
      const mk=L.marker([geo.lat,geo.lng],{
        icon:L.divIcon({html:el,iconSize:[36,36],iconAnchor:[18,18],className:''}),
        zIndexOffset:isSelected?1000:(hasClassrooms?100:0),
      }).addTo(leafletMap);
      mk.bindTooltip(hasClassrooms?`<b>${name}</b><br>빈 ${freeCount}/${total}`:`<b>${name}</b><br>강의 데이터 없음`,{direction:'top',offset:[0,-20]});
      markerLayers[key]=mk;
    }
  }

  /* ── 마커 업데이트 (Kakao / Leaflet 공통) ── */
  function updateMapMarkers(){
    if(!kakaoMap && !leafletMap) return;

    Object.values(markerLayers).forEach(m=>{
      if(kakaoMap) m.setMap?.(null);
      else m.remove?.();
    });
    markerLayers={};

    const byBuilding=groupByBuilding();
    const roomGroupsByGeo={};
    for(const [bKey,rooms] of Object.entries(byBuilding)){
      const geoKey=toGeoKey(bKey);
      if(!roomGroupsByGeo[geoKey]) roomGroupsByGeo[geoKey]=[];
      roomGroupsByGeo[geoKey].push(...rooms);
    }

    const drawn=new Set();
    for(const key of officialMarkerKeys()){
      const geo=buildingsGeo[key];
      const rooms=roomGroupsByGeo[key] || [];
      makeMapMarker({key,geo,rooms});
      drawn.add(key);
    }

    // 공식 캠퍼스맵에 없는 별칭/추정 건물은 지도에 추가하지 않는다.
  }

  /* ── 건물 선택 ── */
  function selectBuilding(bKey){
    curBuilding=bKey;
    const rooms=allRooms.filter(r=>r.building===bKey);
    const freeCount=rooms.filter(r=>r.free).length;
    const bar=document.getElementById('buildingSelectedBar');
    bar.style.display='flex';
    document.getElementById('bldSelName').textContent=`${bName(bKey)} (${toGeoKey(bKey)})`;
    document.getElementById('bldSelStat').textContent=`빈 ${freeCount} / 전체 ${rooms.length}`;
    searchQ=''; document.getElementById('roomSearch').value='';
    updateMapMarkers(); render(); updateStats();
    flashMapFocus(bKey, freeCount, rooms.length);
    // 지도 해당 건물로 이동
    const geo=buildingsGeo[toGeoKey(bKey)];
    if(geo?.lat){
      focusCampusMap(geo.lat, geo.lng);
    }
  }

  function flashMapFocus(bKey, freeCount, total){
    const panel=document.querySelector('.map-panel');
    const badge=document.getElementById('mapFocusBadge');
    if(!panel||!badge) return;
    badge.innerHTML=`<strong>${bName(bKey)}</strong><span>선택됨 · 빈 ${freeCount} / 전체 ${total}</span>`;
    badge.classList.remove('hidden','pop');
    panel.classList.remove('map-focus-pop');
    void badge.offsetWidth;
    badge.classList.add('pop');
    panel.classList.add('map-focus-pop');
    clearTimeout(window.__mapFocusTimer);
    window.__mapFocusTimer=setTimeout(()=>{
      badge.classList.remove('pop');
      panel.classList.remove('map-focus-pop');
    }, 900);
  }

  function focusCampusMap(lat,lng){
    if(kakaoMap){
      const level=typeof kakaoMap.getLevel==='function' ? kakaoMap.getLevel() : 4;
      const pos=new kakao.maps.LatLng(lat,lng);
      kakaoMap.relayout?.();
      kakaoMap.setLevel?.(level);
      kakaoMap.setCenter(pos);
      requestAnimationFrame(()=>{
        kakaoMap.relayout?.();
        kakaoMap.setLevel?.(level);
        kakaoMap.setCenter(pos);
      });
      return;
    }
    if(leafletMap){
      const zoom=leafletMap.getZoom();
      leafletMap.invalidateSize({pan:false});
      leafletMap.setView([lat,lng], zoom, {animate:false});
      requestAnimationFrame(()=>{
        leafletMap.invalidateSize({pan:false});
        leafletMap.setView([lat,lng], zoom, {animate:false});
      });
    }
  }

  function resetBuilding(){
    curBuilding='all';
    document.getElementById('buildingSelectedBar').style.display='none';
    document.getElementById('mapFocusBadge')?.classList.add('hidden');
    updateMapMarkers(); render(); updateStats();
  }

  window.__selectBld = selectBuilding;

  /* ── 강의실 계산 ── */
  function applySelection(){
    updateBadge();
    if(!coursesCache) return;
    const dow=selectedDate.getDay();
    const dayIdx=(dow===0||dow===6)?-1:dow-1;
    const tMin=selectedMin;
    if(dayIdx<0){ allRooms=[]; updateMapMarkers(); buildRoomCards(); return; }
    if(coursesCache[0]?.slots!==undefined) buildFromApi(coursesCache,dayIdx,tMin);
    else buildFromRaw(coursesCache,dayIdx,tMin);
  }

  function buildFromApi(courses,dayIdx,tMin){
    const map={};
    for(const c of courses){
      if(!c.slots) continue;
      for(const s of c.slots){
        if(!s.room) continue;
        if(!map[s.room]) map[s.room]={room:s.room,building:extractBuilding(s.room),slots:[]};
        if(s.day===dayIdx) map[s.room].slots.push({start:s.start,end:s.end,name:c.name,prof:c.professor||''});
      }
    }
    finalize(map,dayIdx,tMin);
  }

  function buildFromRaw(rawList,dayIdx,tMin){
    const map={};
    for(const c of rawList){
      const cname=c.course_name||c.name||'';
      if(!c.schedule_room||!cname||cname==='과목명') continue;
      for(const s of parseRaw(c.schedule_room)){
        if(!s.room) continue;
        if(!map[s.room]) map[s.room]={room:s.room,building:extractBuilding(s.room),slots:[]};
        if(s.day===dayIdx) map[s.room].slots.push({start:s.start,end:s.end,name:cname,prof:c.professor||''});
      }
    }
    finalize(map,dayIdx,tMin);
  }

  function finalize(map,dayIdx,tMin){
    allRooms=Object.values(map).map(r=>{
      const sorted=r.slots.sort((a,b)=>toMin(a.start)-toMin(b.start));
      const cur=sorted.find(s=>toMin(s.start)<=tMin&&tMin<toMin(s.end));
      const next=sorted.find(s=>toMin(s.start)>tMin);
      return{room:r.room,building:r.building,free:!cur,
        curName:cur?.name||null,curProf:cur?.prof||null,curStart:cur?.start||null,curEnd:cur?.end||null,
        nextName:next?.name||null,nextStart:next?.start||null};
    });
    allRooms.sort(roomCompare);
    updateMapMarkers();
    buildRoomCards();
  }

  function buildRoomCards(){
    // 건물 선택이 유효한지 확인
    if(curBuilding!=='all'&&!allRooms.some(r=>r.building===curBuilding)) resetBuilding();
    else if(curBuilding!=='all'){
      const rooms=allRooms.filter(r=>r.building===curBuilding);
      const freeCount=rooms.filter(r=>r.free).length;
      document.getElementById('bldSelStat').textContent=`빈 강의실 ${freeCount}개 / 전체 ${rooms.length}개`;
    }
    render(); updateStats();
  }

  function filtered(){
    let list=curBuilding==='all'?allRooms:allRooms.filter(r=>r.building===curBuilding);
    if(searchQ){
      const q=searchQ.toLowerCase();
      list=list.filter(r=>
        r.room.toLowerCase().includes(q)||
        (r.curName||'').toLowerCase().includes(q)||
        (r.curProf||'').toLowerCase().includes(q)||
        (r.nextName||'').toLowerCase().includes(q)
      );
    }
    return list;
  }

  function render(){
    const list=filtered();
    const el=document.getElementById('roomsContainer');
    if(!list.length){
      const dow=selectedDate.getDay();
      const msg=(dow===0||dow===6)?'주말에는 정규 수업이 없습니다.':'해당하는 강의실이 없습니다.';
      el.innerHTML=`<div class="loading-state">${msg}</div>`;
      return;
    }

    // 건물 선택 or 검색 중 → 카드형
    if(curBuilding!=='all'||searchQ){
      el.innerHTML=`<div style="display:flex;flex-direction:column;gap:8px;padding:4px 0">${list.map(roomCard).join('')}</div>`;
      return;
    }

    // 전체 보기 → 건물별 아코디언
    const byBld={};
    for(const r of list){ if(!byBld[r.building]) byBld[r.building]=[]; byBld[r.building].push(r); }
    const sorted=Object.entries(byBld).sort((a,b)=>buildingCompare(a[0],b[0]));

    el.innerHTML=`<div style="border:1.5px solid var(--line);border-radius:12px;overflow:hidden;background:var(--card)">
      ${sorted.map(([bKey,rooms])=>{
        const free=rooms.filter(r=>r.free).length;
        const total=rooms.length;
        const color=markerColor(free,total);
        const safeKey=bKey.replace(/[^a-zA-Z0-9가-힣]/g,'_');
        return`<div class="bld-accordion">
          <div class="bld-accordion-head" onclick="window.__selectBldBySafe('${safeKey}')" title="지도에서 ${bName(bKey)} 위치 보기">
            <span class="bld-dot" style="background:${color}"></span>
            <span class="bld-acc-name">${bName(bKey)}</span>
            <span class="bld-acc-stat">
              <span style="color:#16a34a;font-weight:700">${free}</span>
              <span style="color:var(--muted)">/${total}</span>
            </span>
            <button class="bld-acc-toggle" type="button" onclick="event.stopPropagation();window.__toggleAcc('${safeKey}')" aria-label="${bName(bKey)} 강의실 펼치기">
              <span class="bld-acc-chevron" id="acc-chev-${safeKey}">▶</span>
            </button>
          </div>
          <div class="bld-accordion-body" id="acc-body-${safeKey}" style="display:none">
            ${rooms.map(roomRow).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>`;

    // 건물 등록 (key 매핑 저장)
    for(const [bKey] of sorted){
      const safeKey=bKey.replace(/[^a-zA-Z0-9가-힣]/g,'_');
      window[`__bld_${safeKey}`]=bKey;
    }
  }

  function roomRow(r){
    const isFree=r.free;
    const statusText=isFree
      ?'빈 자리'
      :`${r.curName||'수업 중'} · ${r.curStart}~${r.curEnd}`;
    const nextText=r.nextName?`<span class="room-row-next">다음 ${r.nextStart}</span>`:'';
    return`<div class="room-row-compact room-clickable" onclick="window.__showRoomSchedule(${JSON.stringify(r.room)})" title="강의실 주간 일정 보기">
      <span class="room-row-num">${r.room}</span>
      <span class="room-row-status ${isFree?'free':'busy'}">
        <span class="room-row-dot" style="background:${isFree?'#16a34a':'#dc2626'}"></span>
        ${statusText}
      </span>
      ${nextText}
    </div>`;
  }

  function roomCard(r){
    const badge=r.free
      ?`<span class="status-free"><span class="status-dot-green"></span>비어있음</span>`
      :`<span class="status-in-use"><span class="status-dot-red"></span>수업 중</span>`;
    const body=r.free
      ?`<div class="room-empty-label">이 시간 수업 없음</div>`
      :`<div class="room-course-name">${r.curName}</div>
        <div class="room-professor">${r.curProf}</div>
        <div class="room-time">⏱ ${r.curStart} ~ ${r.curEnd}</div>`;
    const next=r.nextName?`<div class="room-next">다음 수업 ${r.nextStart} · ${r.nextName}</div>`:'';
    return`<div class="room-card room-clickable ${r.free?'free':'in-use'}" onclick="window.__showRoomSchedule(${JSON.stringify(r.room)})" title="강의실 주간 일정 보기">
      <div class="room-card-header"><span class="room-name">${r.room}</span>${badge}</div>
      ${body}${next}
    </div>`;
  }

  /* 아코디언 토글 (safeKey → bKey 역매핑 포함) */
  function toggleAccordion(safeKey){
    const body=document.getElementById('acc-body-'+safeKey);
    const chev=document.getElementById('acc-chev-'+safeKey);
    if(!body) return;
    const open=body.style.display!=='none';
    body.style.display=open?'none':'block';
    chev.classList.toggle('open',!open);
  }
  window.__toggleAcc=toggleAccordion;

  function selectBuildingBySafe(safeKey){
    const bKey=window[`__bld_${safeKey}`];
    if(bKey) selectBuilding(bKey);
  }
  window.__selectBldBySafe=selectBuildingBySafe;

  function getCourseSlotsForRoom(room){
    if(!coursesCache || !room) return [];
    const rows=[];
    const pushSlot=(slot, courseName, prof)=>{
      if(slot.room!==room) return;
      rows.push({day:slot.day,start:slot.start,end:slot.end,name:courseName||'과목명 없음',prof:prof||''});
    };
    if(coursesCache[0]?.slots!==undefined){
      for(const c of coursesCache){ for(const s of c.slots||[]) pushSlot(s,c.name,c.professor); }
    }else{
      for(const c of coursesCache){ const cname=c.course_name||c.name||''; for(const s of parseRaw(c.schedule_room||'')) pushSlot(s,cname,c.professor); }
    }
    const seen=new Set();
    return rows.filter(r=>{const key=r.day+'|'+r.start+'|'+r.end+'|'+r.name+'|'+r.prof; if(seen.has(key)) return false; seen.add(key); return true;})
      .sort((a,b)=>a.day!==b.day?a.day-b.day:toMin(a.start)-toMin(b.start));
  }

  function currentSlotClass(s){
    const dow=selectedDate.getDay();
    const dayIdx=(dow===0||dow===6)?-1:dow-1;
    return s.day===dayIdx && toMin(s.start)<=selectedMin && selectedMin<toMin(s.end) ? ' class=\"current-slot\"' : '';
  }

  function renderRoomScheduleRows(slots){
    const days=['월','화','수','목','금'];
    if(!slots.length) return '<tr><td colspan=\"3\" style=\"text-align:center;color:var(--muted);padding:28px\">이 강의실의 정규 수업 일정이 없습니다.</td></tr>';
    return slots.map(s=>'<tr'+currentSlotClass(s)+'><td class=\"room-week-day\">'+(days[s.day]||'?')+'</td><td class=\"room-week-time\">'+s.start+'~'+s.end+'</td><td><div class=\"room-week-course\">'+s.name+'</div>'+(s.prof?'<div class=\"room-week-prof\">'+s.prof+'</div>':'')+'</td></tr>').join('');
  }

  function showRoomSchedule(room){
    const building=extractBuilding(room);
    const geoKey=toGeoKey(building);
    const geo=buildingsGeo[geoKey];
    const slots=getCourseSlotsForRoom(room);
    const backdrop=document.createElement('div');
    backdrop.className='room-detail-backdrop';
    const modal=document.createElement('div');
    modal.className='room-detail-modal';
    const mapHtml=geo?.lat?'<div id=\"roomDetailMap\" class=\"room-detail-map\"></div>':'<div class=\"room-detail-map map-error\"><strong>위치 정보 없음</strong><span>공식 캠퍼스맵에 연결되지 않았습니다.</span></div>';
    const coordHtml=geo?.lat?'공식 좌표: '+geo.lat+', '+geo.lng:'좌표 없음';
    modal.innerHTML='<div class=\"room-detail-head\"><div><div class=\"room-detail-title\">'+room+'</div><div class=\"room-detail-sub\">'+bName(building)+' · 주간 강의실 일정</div></div><button class=\"room-detail-close\" type=\"button\">✕</button></div><div class=\"room-detail-body\"><div class=\"room-detail-grid\"><div><table class=\"room-week-table\"><thead><tr><th>요일</th><th>시간</th><th>수업</th></tr></thead><tbody>'+renderRoomScheduleRows(slots)+'</tbody></table></div><div>'+mapHtml+'<div class=\"room-detail-info\"><strong>'+(geo?.name||bName(building))+'</strong><br>'+coordHtml+'<br>일정 '+slots.length+'개</div></div></div></div>';
    document.body.appendChild(backdrop);
    backdrop.appendChild(modal);
    const close=()=>backdrop.remove();
    backdrop.addEventListener('click',e=>{ if(e.target===backdrop) close(); });
    modal.querySelector('.room-detail-close').addEventListener('click',close);
    if(geo?.lat){
      setTimeout(async()=>{
        const el=document.getElementById('roomDetailMap');
        if(!el) return;
        try{
          await loadKakaoSdk();
          const pos=new kakao.maps.LatLng(geo.lat,geo.lng);
          const map=new kakao.maps.Map(el,{center:pos,level:3});
          const marker=new kakao.maps.Marker({position:pos,map});
          const info=new kakao.maps.InfoWindow({content:'<div style=\"padding:6px 9px;font-size:12px;font-weight:700;white-space:nowrap\">'+(geo.name||room)+'</div>'});
          info.open(map,marker);
          setTimeout(()=>map.relayout(),80);
        }catch(e){ el.innerHTML='<div class=\"map-error\"><strong>지도 로드 실패</strong><span>'+e.message+'</span></div>'; }
      },80);
    }
  }
  window.__showRoomSchedule=showRoomSchedule;

  function updateStats(){
    const list=filtered();
    const inUse=list.filter(r=>!r.free).length;
    document.getElementById('totalRooms').textContent=list.length;
    document.getElementById('inUseRooms').textContent=inUse;
    document.getElementById('freeRooms').textContent=list.length-inUse;
  }

  /* ── 시계 ── */
  function tick(){
    const n=new Date(),days=['일','월','화','수','목','금','토'];
    document.getElementById('clockDisplay').textContent=
      `${days[n.getDay()]}요일 ${String(n.getHours()).padStart(2,'0')}:${String(n.getMinutes()).padStart(2,'0')}`;
  }
  tick(); setInterval(tick,30000);

  /* ── 달력 네비 ── */
  document.getElementById('calPrev').addEventListener('click',()=>{
    calMonth--; if(calMonth<0){calMonth=11;calYear--;} renderCalendar();
  });
  document.getElementById('calNext').addEventListener('click',()=>{
    calMonth++; if(calMonth>11){calMonth=0;calYear++;} renderCalendar();
  });


  /* ── 건물 초기화 버튼 ── */
  document.getElementById('bldResetBtn').addEventListener('click',resetBuilding);

  /* ── 검색 ── */
  document.getElementById('roomSearch').addEventListener('input',e=>{
    searchQ=e.target.value.trim();
    // 검색 시 건물 필터 유지
    render(); updateStats();
  });

  /* ── 데이터 로드 ── */
  async function loadData(){
    setRoomsMessage('<div class="spinner"></div><span>강의 데이터를 불러오는 중...</span>', 'info');

    try{
      const r=await fetchJsonWithTimeout('/data/buildings.json?source=official-campus-20260603', 8000);
      if(r.ok && r.data){
        buildingsGeo=r.data;
        window.__YEOGI_BUILDINGS=buildingsGeo;
        console.log('[YEOGI] official campus buildings loaded', buildingsGeo['22'], buildingsGeo['52'], buildingsGeo['85']);
      }
    }catch(e){
      console.warn('buildings.json 로드 실패',e);
    }

    const localFallbacks=[
      ['/data/courses_2026_1.json','local cache courses_2026_1'],
      ['/data/courses.json','local cache courses'],
      ['/courses_all.json','legacy courses_all']
    ];

    try{
      const api=await fetchJsonWithTimeout('/api/courses?year=2026&semester='+encodeURIComponent('1학기')+'&_='+Date.now(), 12000);
      if(api.ok && Array.isArray(api.data) && api.data.length>0){
        useCourses(api.data,'api/courses');
        return;
      }
      if(api.status===202 || api.data?.status==='crawling'){
        console.warn('[YEOGI] courses API is crawling, using local cache first');
      }else{
        console.warn('[YEOGI] courses API returned non-array', api.status, api.data);
      }
    }catch(e){
      console.warn('[YEOGI] courses API failed, using local cache', e.message);
    }

    for(const [url,label] of localFallbacks){
      try{
        const local=await fetchJsonWithTimeout(url+'?_='+Date.now(), 10000);
        if(local.ok && Array.isArray(local.data) && local.data.length>0){
          useCourses(local.data,label);
          return;
        }
      }catch(e){
        console.warn('[YEOGI] local course fallback failed', url, e.message);
      }
    }

    setRoomsMessage('⚠ 강의 데이터를 불러올 수 없습니다.<br><small>서버를 재시작하거나 data/courses_2026_1.json 파일을 확인해주세요.</small>', 'error');
    updateStats();
  }

  async function load(){
    await Promise.allSettled([
      loadData(),
      (async()=>{
        try{
          const result=await loadKakaoSdk();
          console.log('[Kakao] SDK 준비 완료:', result);
          initKakaoMap();
        }catch(e){
          console.warn('[Kakao] 초기화 실패:', e.message, '→ OpenStreetMap 폴백');
          initLeafletMap();
        }
      })()
    ]);
  }

  /* ── 초기화 ── */
  renderCalendar();
  buildTimePicker();
  // 슬라이더 초기값 = 현재 선택 시간
  document.getElementById('timeSlider').value = selectedMin;
  document.getElementById('sliderTimeLabel').textContent = minToHHMM(selectedMin);
  updateBadge();
  load();
