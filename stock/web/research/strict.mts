// 지금 방식(단계를 건너뛸 수 있음)과 순서를 꼭 지키는 방식을 같은 자료에서 비교한다. node(tsx) strict.mts <자료폴더>
import { load, turns, labels, q, mean } from "./common.mjs";

const stocks = load(process.argv[2]);
const { trace, actionFor } = await import("../lib/engine.ts");
const { loadStrategy } = await import("../lib/strategy.ts");
const c = loadStrategy().config;
const SPLIT = "20190101";
const NAMES = ["A1", "A2", "A3", "B1", "B2", "B3"];

type Step = { up: boolean; stage: number; now: number } | null;
const name = (up: boolean, stage: number) => `${up ? "A" : "B"}${stage}`;

const METHODS: Record<string, (steps: Step[]) => (string | null)[]> = {
  "지금 방식": (steps) => steps.map((x) => x && name(x.up, x.stage)),
  // A1→A2→A3→B1→B2→B3→A1 로만, 한 주에 한 칸. 2·3 은 방향이 맞고 거래량이 되어야, 방향 넘기기는 3 을 거친 뒤에만
  "순서 고정": (steps) => {
    let at = -1;
    return steps.map((x) => {
      if (!x) return null;
      if (at < 0) at = NAMES.indexOf(name(x.up, x.stage));
      else {
        const up = at < 3, step = (at % 3) + 1;
        if (step < 3 ? x.up === up && x.now >= step + 1 : x.up !== up) at = (at + 1) % 6;
      }
      return NAMES[at];
    });
  },
  // 절충: 방향이 바뀌면 1 부터, 같은 방향에서는 한 칸씩. 방향은 3 을 안 거쳐도 넘어간다
  절충: (steps) => {
    let up: boolean | null = null, step = 1;
    return steps.map((x) => {
      if (!x) return null;
      if (up === null) { up = x.up; step = x.stage; }
      else if (x.up !== up) { up = x.up; step = 1; }
      else if (x.now > step) step++;
      return name(up, step);
    });
  },
};

const data = stocks.map((s: any) => {
  const steps = trace(s.w.map((w: string, i: number) => ({ w, c: s.c[i], v: s.v[i], u: 0, d: 0 })), c) as Step[];
  const real = turns(s.c, 0.2) as { at: number; up: boolean }[];
  return { ...s, steps, real, label: labels(s.c.length, real) as (boolean | null)[] };
});

const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const share = (a: boolean[]) => pct(mean(a.map(Number)));
const periods = [["2019~", true], ["~2018", false]] as const;

for (const [period, test] of periods) {
  console.log(`\n===== ${period} · 종목 ${data.length} =====`);
  const inside = (s: any, k: number) => (s.w[k] >= SPLIT) === test;

  // 아무 때나(기준)
  const up26: boolean[] = [], nearTop: boolean[] = [], nearBottom: boolean[] = [];
  const near = (s: any, k: number, up: boolean) => s.real.some((t: any) => t.up === up && Math.abs(t.at - k) <= 8);
  for (const s of data) for (let k = 60; k < s.c.length; k++) {
    if (!inside(s, k)) continue;
    if (k + 26 < s.c.length) up26.push(s.c[k + 26] > s.c[k]);
    nearTop.push(near(s, k, false));
    nearBottom.push(near(s, k, true));
  }
  console.log(`기준(아무 주): 26주 뒤 오름 ${share(up26)} · 진짜 꼭대기 ±8주 ${share(nearTop)} · 진짜 바닥 ±8주 ${share(nearBottom)}`);

  // 진짜 흐름이 지침의 순서를 밟았나 (거래량·방향만으로 본 지금 방식)
  const flip: Record<string, number[]> = { A: [0, 0, 0], B: [0, 0, 0] };
  for (const s of data) for (let k = 61; k < s.c.length; k++) {
    const a = s.steps[k - 1], b = s.steps[k];
    if (a && b && a.up !== b.up && inside(s, k)) flip[a.up ? "A" : "B"][a.stage - 1]++;
  }
  for (const d of ["A", "B"]) {
    const n = flip[d].reduce((x, y) => x + y, 0);
    console.log(`${d}→${d === "A" ? "B" : "A"} 로 넘어간 ${n}번 가운데 직전이 ${d}1 ${pct(flip[d][0] / n)} · ${d}2 ${pct(flip[d][1] / n)} · ${d}3 ${pct(flip[d][2] / n)}`);
  }

  for (const [method, phasesOf] of Object.entries(METHODS)) {
    const entries: Record<string, { up: boolean[]; top: boolean[]; bottom: boolean[] }> = Object.fromEntries(NAMES.map((x) => [x, { up: [], top: [], bottom: [] }]));
    const weeksOf: Record<string, number> = Object.fromEntries(NAMES.map((x) => [x, 0]));
    let total = 0, holdInFall = 0, fallWeeks = 0;
    const buys: boolean[] = [], sells: boolean[] = [];
    const sellAt: number[] = [], noSell: boolean[] = [], buyAt: number[] = [], noBuy: boolean[] = [];
    const cagr: number[] = [], mdd: number[] = [], hcagr: number[] = [], hmdd: number[] = [], exposure: number[] = [], beat: boolean[] = [], flips: number[] = [];

    for (const s of data) {
      const p = phasesOf(s.steps);
      const act: (string | null)[] = [];
      let weeksIn = 0, side: string | null = null, held = false;
      let eq = 1, hold = 1, peak = 1, hpeak = 1, dd = 0, hdd = 0, n = 0, inMarket = 0, f = 0;
      for (let k = 60; k < s.c.length; k++) {
        const fresh = p[k] !== p[k - 1];
        weeksIn = fresh ? 1 : weeksIn + 1;
        const a = actionFor(p[k] as any, weeksIn, c);
        act[k] = a;
        if (inside(s, k)) {
          const r = s.c[k] / s.c[k - 1];
          eq *= held ? r : 1; hold *= r; n++; inMarket += held ? 1 : 0;
          peak = Math.max(peak, eq); hpeak = Math.max(hpeak, hold);
          dd = Math.max(dd, 1 - eq / peak); hdd = Math.max(hdd, 1 - hold / hpeak);
          total++; weeksOf[p[k]!]++;
          if (s.label[k] === false) { fallWeeks++; if (p[k] === "A1" || p[k] === "A2") holdInFall++; }
          if (fresh) {
            const e = entries[p[k]!];
            if (k + 26 < s.c.length) e.up.push(s.c[k + 26] > s.c[k]);
            e.top.push(near(s, k, false)); e.bottom.push(near(s, k, true));
          }
        }
        if ((a === "매수" || a === "매도") && a !== side) {
          if (side && inside(s, k)) f++;
          side = a;
          if (inside(s, k) && k + 26 < s.c.length) (a === "매수" ? buys : sells).push(s.c[k + 26] > s.c[k]);
        }
        if (a === "매수") held = true;
        if (a === "매도") held = false;
      }
      // 진짜 내림(오름)마다 처음 매도(매수) 신호가 나온 곳
      s.real.forEach((t: any, i: number) => {
        const end = s.real[i + 1]?.at;
        if (end === undefined || t.at < 60 || !inside(s, t.at)) return; // 아직 안 끝난 흐름은 뺀다
        const want = t.up ? "매수" : "매도";
        let k = t.at;
        while (k <= end && act[k] !== want) k++;
        const found = k <= end;
        (t.up ? noBuy : noSell).push(!found);
        if (found) (t.up ? buyAt : sellAt).push(s.c[k] / s.c[t.at] - 1);
      });
      if (n >= 156) {
        const yr = n / 52;
        cagr.push(eq ** (1 / yr) - 1); hcagr.push(hold ** (1 / yr) - 1); mdd.push(dd); hmdd.push(hdd);
        exposure.push(inMarket / n); beat.push(eq > hold); flips.push(f / yr);
      }
    }
    console.log(`\n[${method}] 매수↔매도 연 ${mean(flips).toFixed(2)}번`);
    console.log(`  단계에 있던 시간: ${NAMES.map((x) => `${x} ${pct(weeksOf[x] / total)}`).join(" ")}`);
    console.log(`  단계에 들어선 26주 뒤 오름: ${NAMES.map((x) => `${x} ${share(entries[x].up)}(${entries[x].up.length})`).join(" ")}`);
    console.log(`  A3 시작이 진짜 꼭대기 ±8주 ${share(entries.A3.top)} · B3 시작이 진짜 바닥 ±8주 ${share(entries.B3.bottom)}`);
    console.log(`  신호 26주 뒤 오름: 매수 ${share(buys)}(${buys.length}) · 매도 ${share(sells)}(${sells.length})`);
    console.log(`  20% 넘는 내림 ${noSell.length}번: 매도 신호 없이 지나감 ${share(noSell)} · 첫 매도 신호는 꼭대기보다 중간값 ${pct(q(sellAt, 0.5))} (가장 나쁜 10%: ${pct(q(sellAt, 0.1))})`);
    console.log(`  25% 넘는 오름 ${noBuy.length}번: 매수 신호 없이 지나감 ${share(noBuy)} · 첫 매수 신호는 바닥보다 중간값 +${pct(q(buyAt, 0.5))}`);
    console.log(`  내림 중인데 A1·A2(매수·보유)였던 주 ${pct(holdInFall / fallWeeks)}`);
    console.log(`  신호대로 샀다 팔았다(${cagr.length}종목): 연 수익 중간값 ${(100 * q(cagr, 0.5)).toFixed(1)}% · 최대 낙폭 ${pct(q(mdd, 0.5))} · 갖고 있던 시간 ${pct(mean(exposure))} · 그냥 보유보다 나은 종목 ${beat.filter(Boolean).length}/${beat.length}`);
    console.log(`  그냥 계속 보유: 연 ${(100 * q(hcagr, 0.5)).toFixed(1)}% · 최대 낙폭 ${pct(q(hmdd, 0.5))}`);
  }
}
