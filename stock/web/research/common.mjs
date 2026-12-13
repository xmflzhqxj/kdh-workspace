// 학습 스크립트가 같이 쓰는 것. 주봉은 lib/engine.ts 의 toWeeks 와 같은 방식이다.
import { readdirSync, readFileSync } from "node:fs";

const monday = (s) => {
  const d = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10).replaceAll("-", "");
};

export function load(dir) {
  return readdirSync(dir).map((file) => {
    const bars = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
    const weeks = [];
    for (const b of bars) {
      const w = monday(b.date);
      let last = weeks[weeks.length - 1];
      if (!last || last.w !== w) weeks.push((last = { w, c: 0, total: 0, n: 0 }));
      last.c = b.close;
      last.total += b.volume;
      last.n++;
    }
    return { symbol: file.replace(".json", ""), w: weeks.map((x) => x.w), c: weeks.map((x) => x.c), v: weeks.map((x) => Math.round(x.total / x.n)) };
  }).filter((s) => s.c.length >= 104);
}

/** 지나고 나서 본 정답: 고점에서 t 이상 내려야 하락장, 저점에서 t/(1-t) 이상 올라야 상승장 (20% ↔ 25%) */
export function turns(c, t) {
  const out = []; // { at, up: 이 지점부터의 방향 }
  let up = null, hi = 0, lo = 0;
  for (let k = 1; k < c.length; k++) {
    if (c[k] > c[hi]) hi = k;
    if (c[k] < c[lo]) lo = k;
    if (up !== false && c[k] <= c[hi] * (1 - t)) { out.push({ at: hi, up: false }); up = false; lo = k; }
    else if (up !== true && c[k] >= c[lo] / (1 - t)) { out.push({ at: lo, up: true }); up = true; hi = k; }
  }
  return out;
}

export const labels = (n, list) => {
  const a = new Array(n).fill(null);
  list.forEach((x, i) => a.fill(x.up, x.at + 1, (list[i + 1]?.at ?? n - 1) + 1));
  return a;
};
export const q = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
export const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
