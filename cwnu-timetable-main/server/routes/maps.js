
module.exports = async function (req, res, urlObj) {
  const { pathname } = urlObj;
  /* ── Kakao Maps SDK proxy: 브라우저 확장/환경이 dapi.kakao.com을 막을 때 same-origin으로 우회 ── */
  if (pathname === '/api/kakao-maps-sdk') {
    const appkey = urlObj.searchParams.get('appkey') || process.env.KAKAO_JS_KEY || 'c92a1f184fb09dbf5ad4b080d204360e';
    try {
      const sdkUrl = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appkey)}`;
      const sdkRes = await fetch(sdkUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 YEOGI local dev proxy',
        },
      });
      if (!sdkRes.ok) throw new Error(`Kakao SDK HTTP ${sdkRes.status}`);
            let js = await sdkRes.text();
      js = js.replace(
        '/\\/(beta-)?dapi\\.kakao\\.com\\/v2\\/maps\\/sdk\\.js\\b/.test(i.src)',
        '(/\\/(beta-)?dapi\\.kakao\\.com\\/v2\\/maps\\/sdk\\.js\\b/.test(i.src)||/\\/api\\/kakao-maps-sdk\\b/.test(i.src))'
      );
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0, must-revalidate',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(js);
    } catch (e) {
      res.writeHead(502, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0, must-revalidate',
      });
      res.end(`console.error(${JSON.stringify('[Kakao Proxy] ' + e.message)});`);
    }
    return;
  }
  /* ── 정적 파일 ── */
};
