// 실제 사례: 상승장·하락장은 얼마나 가고, 그 안의 반대 움직임은 몇 주나 가나. node cycles.mjs <자료폴더>
import { load, turns, q } from "./common.mjs";
const stocks = load(process.argv[2]);
for (const t of [0.2, 0.3]) {
  const legs = { true: [], false: [] };
  const counters = { true: [], false: [] };
  for (const s of stocks) {
    const list = turns(s.c, t);
    for (let i = 0; i + 1 < list.length; i++) {
      const from = list[i].at, to = list[i + 1].at, up = list[i].up;
      legs[up].push(to - from);
      // 큰 흐름 안에서 반대로 3% 넘게 움직인 구간: 반대 방향의 끝점까지 몇 주, 몇 %
      let ext = from, against = null;
      const close = () => { if (against) counters[up].push({ weeks: against.end - against.start, size: Math.abs(s.c[against.end] / s.c[against.start] - 1) }); against = null; };
      for (let k = from + 1; k < to; k++) {
        const better = up ? s.c[k] > s.c[ext] : s.c[k] < s.c[ext];
        if (better) { close(); ext = k; continue; }
        if (Math.abs(s.c[k] / s.c[ext] - 1) < 0.03) continue;
        if (!against) against = { start: ext, end: k };
        else if (up ? s.c[k] < s.c[against.end] : s.c[k] > s.c[against.end]) against.end = k;
      }
      close();
    }
  }
  console.log(`\n== 기준 ${t * 100}% (종목 ${stocks.length}개)`);
  for (const up of [true, false]) {
    const name = up ? "상승장" : "하락장";
    const w = counters[up].map((x) => x.weeks), z = counters[up].map((x) => x.size * 100);
    console.log(`${name} ${legs[up].length}번: 길이(주) 25%=${q(legs[up], 0.25)} 중간=${q(legs[up], 0.5)} 75%=${q(legs[up], 0.75)}`);
    console.log(`  그 안의 반대 움직임 ${w.length}번: 길이(주) 중간=${q(w, 0.5)} 75%=${q(w, 0.75)} 90%=${q(w, 0.9)} 95%=${q(w, 0.95)} / 크기% 중간=${q(z, 0.5).toFixed(0)} 90%=${q(z, 0.9).toFixed(0)}`);
    console.log(`  n주 넘게 이어진 비율: ${[1, 2, 3, 4, 6, 8, 13].map((n) => `${n}주 ${(100 * w.filter((x) => x > n).length / w.length).toFixed(0)}%`).join(", ")}`);
  }
}
