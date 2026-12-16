// 전체 학기 강제 갱신: node scripts/recrawl.js
const fs = require('fs');
const path = require('path');
const { COURSES_DIR } = require('../server/paths');
const { crawlCourses } = require('../server/courses/crawler');

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ── 재크롤 대상 ── */
const TARGETS = [
  ['2021','1'],['2021','2'],['2021','3'],['2021','4'],
  ['2022','1'],['2022','2'],['2022','3'],['2022','4'],
  ['2023','1'],['2023','2'],['2023','3'],['2023','4'],
  ['2024','1'],['2024','2'],['2024','3'],['2024','4'],
  ['2025','1'],['2025','2'],['2025','3'],['2025','4'],
  ['2026','1'],
];

async function main() {
  fs.mkdirSync(COURSES_DIR, { recursive: true });
  console.log(`총 ${TARGETS.length}개 학기 재크롤 시작\n`);
  let done=0, skipped=0;
  for(const [year,term] of TARGETS) {
    const key=`${year}_${term}`;
    const filePath=path.join(COURSES_DIR,`courses_${key}.json`);
    try {
      const courses=await crawlCourses(year,term);
      if(courses.length===0){
        console.log(`  ⚠ 결과 없음 — 기존 유지\n`);
        skipped++; continue;
      }
      fs.writeFileSync(filePath,JSON.stringify(courses,null,2),'utf-8');
      console.log(`  ✓ 저장 완료: ${courses.length}개\n`);
      done++;
    } catch(e){
      console.error(`  ✗ 실패:`,e.message,'— 기존 유지\n');
      skipped++;
    }
    await sleep(800);
  }
  console.log(`\n완료: ${done}개 업데이트, ${skipped}개 스킵`);
}

main().catch(console.error);
