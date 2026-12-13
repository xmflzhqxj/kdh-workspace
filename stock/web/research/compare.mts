// 지금 규칙(engine)과 다른 규칙을 같은 자료에서 비교한다. node compare.mts <자료폴더> [예전 engine.ts 경로]
import { load, q, mean } from "./common.mjs";

const stocks = load(process.argv[2]);
const engine = await import("../lib/engine.ts");
const { loadStrategy } = await import("../lib/strategy.ts");
const base = loadStrategy().config;
const old = process.argv[3] ? await import(process.argv[3]) : null;
const SPLIT = "20190101";

// 주마다 classify 를 다시 부르면 느리므로, 결과의 단계만 따라가는 trace 를 쓴다
function phasesNew(weeks: any[], c: any) {
  return engine.trace(weeks, c).map((x: any) => x && `${x.up ? "A" : "B"}${x.stage}`);
}
function phasesOld(weeks: any[], c: any) {
  const out: (string | null)[] = weeks.map(() => null);
  for (let k = 12; k < weeks.length; k++) out[k] = old.classify(weeks.slice(Math.max(0, k - 520), k + 1), c).phase;
  return out;
}

function score(name: string, phasesOf: (w: any[], c: any) => (string | null)[], c: any) {
  for (const test of [false, true]) {
    const per: Record<string, number[]> = {};
    const flips: number[] = [], changes: number[] = [];
    const after = { 매수: [] as number[], 매도: [] as number[] };
    const dip: number[] = [];
    for (const s of stocks) {
      const weeks = s.w.map((w: string, i: number) => ({ w, c: s.c[i], v: s.v[i], u: 0, d: 0 }));
      const p = (s as any)[name] ?? ((s as any)[name] = phasesOf(weeks, c));
      let weeksIn = 0, last: string | null = null, side: string | null = null, n = 0, f = 0, ch = 0;
      for (let k = 60; k < weeks.length; k++) {
        const inside = (s.w[k] >= SPLIT) === test;
        if (p[k] === last) weeksIn++;
        else {
          if (last && inside) { (per[last] ??= []).push(weeksIn); ch++; }
          last = p[k]; weeksIn = 1;
        }
        const a = engine.actionFor(p[k] as any, weeksIn, c);
        if (inside) n++;
        if (a !== "매수" && a !== "매도") continue;
        if (a !== side) {
          if (inside && side) f++;
          side = a;
          if (inside && k + 26 < weeks.length) {
            after[a].push(s.c[k + 26] / s.c[k] - 1);
            if (a === "매수") dip.push(Math.min(...s.c.slice(k + 1, k + 14)) / s.c[k] - 1 <= -0.15 ? 1 : 0);
          }
        }
      }
      if (n >= 52) { flips.push((f / n) * 52); changes.push((ch / n) * 52); }
    }
    const up = (a: number[]) => (100 * mean(a.map((x) => (x > 0 ? 1 : 0)))).toFixed(0);
    const stay = ["A1", "A2", "A3", "B1", "B2", "B3"].map((x) => `${x} ${per[x] ? q(per[x], 0.5) : "-"}`).join(" ");
    console.log(`${name.padEnd(14)} ${test ? "2019~ " : "~2018 "} 매수↔매도 연 ${mean(flips).toFixed(2)}번 · 단계 바뀜 연 ${mean(changes).toFixed(1)} · 26주 뒤 오름: 매수 ${up(after.매수)}% / 매도 ${up(after.매도)}% · 매수 뒤 15% 급락 ${(100 * mean(dip)).toFixed(0)}% · 단계 중간 주수 ${stay}`);
  }
}

if (old) score("예전 규칙", phasesOld, { ...base, volLow: 0.8, volRising: 1.15, b3Avg: 2 });
score("새 규칙", phasesNew, base);
score("A1 바로 매수", phasesNew, { ...base, a1Weeks: 1 });
score("A1 4주 확인", phasesNew, { ...base, a1Weeks: 4 });
score("폭발 1.8배", phasesNew, { ...base, volBurst: 1.8 });
score("폭발 2.5배", phasesNew, { ...base, volBurst: 2.5 });
score("확인 2주", phasesNew, { ...base, confirmWeeks: 2 });
score("확인 6주", phasesNew, { ...base, confirmWeeks: 6 });
score("늘어남 2주", phasesNew, { ...base, upWeeks: 2 });
