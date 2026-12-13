// 방향(A/B)을 몇 주 지켜보고 바꿔야 하나. 2019년 전으로 고르고 그 뒤로 확인한다. node direction.mjs <자료폴더>
import { load, turns, labels, q, mean } from "./common.mjs";
const stocks = load(process.argv[2]);
const SPLIT = "20190101";
const avg = (c, a, b) => { let s = 0; for (let i = a; i < b; i++) s += c[i]; return s / (b - a); };

// 규칙은 주마다 +1(상승 표), -1(하락 표), 0 을 낸다. confirm 주 이어지면 방향을 바꾼다
const vote = (d) => (c, k) => {
  if (k < d * 2) return 0;
  let ups = 0;
  for (let i = k - d + 1; i <= k; i++) ups += Math.sign(c[i] - c[i - 1]);
  const v = Math.sign(ups) + Math.sign(c[k] - c[k - d]) + Math.sign(avg(c, k - d + 1, k + 1) - avg(c, k - 2 * d + 1, k - d + 1));
  return v >= 2 ? 1 : v <= -2 ? -1 : 0;
};
const ma = (n) => (c, k) => (k < n ? 0 : Math.sign(c[k] - avg(c, k - n + 1, k + 1)));

export function direction(c, rule, confirm) {
  const out = new Array(c.length).fill(null);
  let up = null, run = 0, side = 0;
  for (let k = 8; k < c.length; k++) {
    const s = rule(c, k);
    run = s && s === side ? run + 1 : s ? 1 : 0;
    side = s;
    if (up === null) { if (s) up = s > 0; }
    else if (run >= confirm && (s > 0) !== up) up = s > 0;
    out[k] = up;
  }
  return out;
}

function score(rule, confirm, test) {
  const acc = [], flips = [], lag = [], found = [], short = [], upRet = [], downRet = [];
  for (const s of stocks) {
    const truth = turns(s.c, 0.2), t = labels(s.c.length, truth), d = direction(s.c, rule, confirm);
    const inside = (k) => (s.w[k] >= SPLIT) === test;
    let n = 0, hit = 0, changes = 0, start = null;
    for (let k = 52; k < s.c.length - 1; k++) {
      if (!inside(k) || t[k] === null || d[k] === null) continue;
      n++; if (t[k] === d[k]) hit++;
      (d[k] ? upRet : downRet).push(Math.log(s.c[k + 1] / s.c[k]));
      if (d[k] !== d[k - 1]) { changes++; if (start !== null) short.push(k - start < 8 ? 1 : 0); start = k; }
    }
    if (n < 52) continue;
    acc.push(hit / n); flips.push((changes / n) * 52);
    truth.forEach((x, i) => {
      const end = truth[i + 1]?.at;
      if (end === undefined || !inside(x.at) || x.at < 52) return;
      let k = x.at + 1;
      while (k <= end && d[k] !== x.up) k++;
      found.push(k <= end ? 1 : 0);
      if (k <= end) lag.push(k - x.at);
    });
  }
  return { acc: 100 * mean(acc), flips: mean(flips), lag: q(lag, 0.5), found: 100 * mean(found), short: 100 * mean(short), upY: 5200 * mean(upRet), downY: 5200 * mean(downRet) };
}

const row = (name, r) => console.log(`${name.padEnd(16)} 일치 ${r.acc.toFixed(1)}%  연 전환 ${r.flips.toFixed(1)}  8주 못 간 전환 ${r.short.toFixed(0)}%  늦음 ${r.lag}주  잡은 흐름 ${r.found.toFixed(0)}%  A일 때 연 ${r.upY.toFixed(0)}%  B일 때 연 ${r.downY.toFixed(0)}%`);
if (process.argv[1].endsWith("direction.mjs")) {
  for (const test of [false, true]) {
    console.log(`\n== ${test ? "2019년 이후 (확인)" : "2019년 전 (고르기)"}`);
    for (const d of [4, 6, 8, 10, 13]) for (const k of [1, 2, 3, 4]) row(`표결 ${d}주·${k}주`, score(vote(d), k, test));
    for (const n of [10, 13, 20, 26, 40]) for (const k of [1, 2, 3, 4, 6]) row(`${n}주평균·${k}주`, score(ma(n), k, test));
  }
}
export { vote, ma, score };
