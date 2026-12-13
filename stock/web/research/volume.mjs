// 거래량을 몇 주 묶어, 평소의 몇 배부터 인정해야 하나. 방향은 direction.mjs 에서 고른 규칙. node volume.mjs <자료폴더>
import { load, turns, labels, q, mean } from "./common.mjs";
import { direction, ma } from "./direction.mjs";
const stocks = load(process.argv[2]);
const SPLIT = "20190101";
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 1;

for (const s of stocks) {
  s.usual = s.v.map((_, k) => med(s.v.slice(Math.max(0, k - 51), k + 1).filter((v) => v > 0)) || 1);
  s.dir = direction(s.c, ma(20), 4);
  s.turns = turns(s.c, 0.2);
}
const inside = (s, k, test) => (s.w[k] >= SPLIT) === test;
const window = (s, k, n) => { let t = 0; for (let i = k - n + 1; i <= k; i++) t += s.v[i]; return t / n / s.usual[k]; };

console.log("== 1) 거래량이 k주 연속 평소의 1.2배 이상이었을 때, 다음 4주 평균도 1.2배 이상일 확률");
for (const k of [1, 2, 3, 4, 6, 8]) {
  const hit = [];
  for (const s of stocks) for (let i = 60, run = 0; i + 4 < s.c.length; i++) {
    run = s.v[i] >= 1.2 * s.usual[i] ? run + 1 : 0;
    if (run === k) hit.push((s.v[i + 1] + s.v[i + 2] + s.v[i + 3] + s.v[i + 4]) / 4 >= 1.2 * s.usual[i] ? 1 : 0);
  }
  console.log(`  ${k}주 연속: ${(100 * mean(hit)).toFixed(0)}% (${hit.length}번)`);
}

console.log("\n== 2) 실제 고점·저점(20% 기준) 앞뒤 8주 안에서 가장 많았던 n주 평균 거래량 (평소의 몇 배)");
for (const n of [1, 2, 4, 8]) {
  const top = [], bottom = [], any = [];
  for (const s of stocks) {
    const peak = (at) => { let m = 0; for (let k = at - 8; k <= at + 8; k++) m = Math.max(m, window(s, k, n)); return m; };
    for (const t of s.turns) if (t.at >= 60 && t.at + 8 < s.c.length) (t.up ? bottom : top).push(peak(t.at));
    for (let at = 60; at + 8 < s.c.length; at += 17) any.push(peak(at));
  }
  const line = (a) => `중간 ${q(a, 0.5).toFixed(2)}배, 2배 넘음 ${(100 * mean(a.map((x) => (x >= 2 ? 1 : 0)))).toFixed(0)}%`;
  console.log(`  ${n}주 묶음 | 고점: ${line(top)} | 저점: ${line(bottom)} | 아무 때나: ${line(any)}`);
}

// 한 방향이 이어지는 동안 처음으로 조건이 맞은 주를 신호로 본다
function signals(up, n, x, test) {
  const out = { again: [], move: [], near: [], gap: [], count: 0, years: 0 };
  for (const s of stocks) {
    let done = false;
    for (let k = 60; k < s.c.length; k++) {
      if (s.dir[k] !== s.dir[k - 1]) done = false;
      if (inside(s, k, test)) out.years += 1 / 52;
      if (done || s.dir[k] !== up || window(s, k, n) < x) continue;
      done = true;
      if (!inside(s, k, test) || k + 26 >= s.c.length) continue;
      out.count++;
      const next = s.c.slice(k + 1, k + 27), r = next[25] / s.c[k] - 1;
      out.again.push((up ? r < 0 : r > 0) ? 1 : 0); // 고점 신호는 26주 뒤 내렸는지, 저점 신호는 올랐는지
      const worst = up ? Math.max(...next.slice(0, 13)) / s.c[k] - 1 : 1 - Math.min(...next.slice(0, 13)) / s.c[k];
      out.move.push(worst >= 0.15 ? 1 : 0);
      out.near.push(s.turns.some((t) => t.up === !up && Math.abs(t.at - k) <= 8) ? 1 : 0);
    }
  }
  return out;
}
const pct = (a) => (100 * mean(a)).toFixed(0);
for (const test of [false, true]) {
  console.log(`\n== 3) ${test ? "2019년 이후 (확인)" : "2019년 전 (고르기)"}`);
  for (const up of [false, true]) {
    const base = { again: [], move: [], near: [] };
    for (const s of stocks) for (let k = 60; k + 26 < s.c.length; k++) if (s.dir[k] === up && inside(s, k, test)) {
      const next = s.c.slice(k + 1, k + 27), r = next[25] / s.c[k] - 1;
      base.again.push((up ? r < 0 : r > 0) ? 1 : 0);
      base.move.push((up ? Math.max(...next.slice(0, 13)) / s.c[k] - 1 : 1 - Math.min(...next.slice(0, 13)) / s.c[k]) >= 0.15 ? 1 : 0);
      base.near.push(s.turns.some((t) => t.up === !up && Math.abs(t.at - k) <= 8) ? 1 : 0);
    }
    const head = up ? "A3(매도): 26주 뒤 내림 / 13주 안 15% 더 오름 / 실제 고점 8주 안" : "B3(매수): 26주 뒤 오름 / 13주 안 15% 더 빠짐 / 실제 저점 8주 안";
    console.log(`${head}\n  조건 없음        ${pct(base.again)}% / ${pct(base.move)}% / ${pct(base.near)}%`);
    for (const n of [1, 2, 3, 4, 6, 8, 13]) for (const x of [1.5, 2, 2.5]) {
      const r = signals(up, n, x, test);
      console.log(`  ${String(n).padStart(2)}주 평균 ${x}배  ${pct(r.again)}% / ${pct(r.move)}% / ${pct(r.near)}%  (${r.count}번, 종목당 ${(r.count / r.years).toFixed(2)}번/년)`);
    }
  }
}
