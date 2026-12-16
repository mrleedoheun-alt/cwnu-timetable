
module.exports = async function (req, res, urlObj) {
  const { pathname } = urlObj;
  /* ── /api/library?room=3 또는 room=4 ── */
  if (pathname === '/api/library') {
    const room   = urlObj.searchParams.get('room') || '3';
    const roomId = room === '4' ? '20120821110254851' : '20220328153700698';
    const floor  = room === '4' ? '4' : '3';

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');

    try {
      const body = `strRoomId=${roomId}&Cname=userseat`;
      const libRes = await fetch('https://cwlibclicker.changwon.ac.kr/Clicker/GetSeatObjects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Referer': `https://cwlibclicker.changwon.ac.kr/Clicker/UserSeat/${roomId}`,
        },
        body,
      });
      const data = await libRes.json();

      if (data.l_communication_status !== '0') throw new Error('Clicker API error');

      const seats = (data._Model_lg_clicker_for_compact_object_list || []).map(s => {
        const div    = s.l_seat_object_div || '';
        const num    = (div.match(/clicker_s_s_no[^>]*>(\d+)<\/span>/) || div.match(/<b>(\d+)<\/b>/) || [])[1] || '?';
        const top    = parseInt((div.match(/top:\s*(\d+)px/) || [])[1] || '0', 10);
        const left   = parseInt((div.match(/left:\s*(\d+)px/) || [])[1] || '0', 10);
        const title  = (div.match(/title="([^"]+)"/) || [])[1] || '';
        const className = (div.match(/class="([^"]+)"/) || [])[1] || '';
        const classes = className.split(/\s+/).filter(Boolean);
        const has = token => div.includes(token) || classes.includes(token);

        let status = 'occupied';
        if (has('clicker_seat_status_closed') || has('clicker_s_b_c') || /closed|disable|unavailable/i.test(className) || /불가|사용중지|폐쇄/.test(title)) status = 'unavailable';
        else if (has('clicker_se_st_booking') || /booking|reserve/i.test(className) || /예약|배정중|신청/.test(title)) status = 'reserved';
        else if (has('clicker_se_st_need_confirm') || /gate|confirm|need_confirm/i.test(className) || /게이트|인증|확인/.test(title)) status = 'pending';
        else if (has('clicker_se_st_in') || has('clicker_se_st_full_in') || has('clicker_s_b_o') || /occupied|using|full/i.test(className) || /사용중|이용중/.test(title)) status = 'occupied';
        else if (title === '배정가능' || has('clicker_se_st_no') || has('clicker_s_b_n') || has('clicker_s_b_pa')) status = 'available';
        else status = 'available';

        let type = 'normal';
        if (has('clicker_se_st_no_kiosk') || has('clicker_seat_status_no_kiosk') || /smart.?phone|no_kiosk|kiosk/i.test(className) || /Smart\s*Phone|스마트폰/i.test(title)) type = 'smartPhone';
        else if (has('clicker_seat_status_handicaped') || has('clicker_seat_status_handicapped') || /handicap|disabled/i.test(className) || /장애/i.test(title)) type = 'handicapped';
        else if (has('clicker_seat_status_notebook') || /notebook|laptop/i.test(className) || /노트북/i.test(title)) type = 'notebook';
        else if (has('clicker_s_b_pa') || /partition/i.test(className) || /칸막/i.test(title)) type = 'partition';

        const category = status === 'unavailable' || status === 'closed' ? 'unavailable'
          : status === 'occupied' ? 'occupied'
          : status === 'reserved' ? 'reserved'
          : status === 'pending' ? 'pending'
          : type === 'smartPhone' ? 'smartPhone'
          : type === 'handicapped' ? 'handicapped'
          : type === 'notebook' ? 'notebook'
          : type === 'partition' ? 'partition'
          : 'normal';

        return { num: parseInt(num, 10) || 0, status, type, category, top, left, title, classes };
      });

      seats.sort((a, b) => a.num - b.num);

      const available = seats.filter(s => s.status === 'available').length;
      const occupied  = seats.filter(s => s.status === 'occupied').length;
      const reserved  = seats.filter(s => s.status === 'reserved').length;
      const closed    = seats.filter(s => s.status === 'closed' || s.status === 'unavailable').length;
      const categories = seats.reduce((acc, s) => { acc[s.category] = (acc[s.category] || 0) + 1; return acc; }, {});

      res.writeHead(200);
      res.end(JSON.stringify({ status: 'ok', room: floor, total: seats.length, available, occupied, reserved, closed, categories, seats }));
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(502);
        res.end(JSON.stringify({ error: e.message }));
      } else {
        console.error('[library] response failed after headers:', e.message);
        res.end();
      }
    }
    return;
  }

};
