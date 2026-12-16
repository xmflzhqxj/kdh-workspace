/**
 * 과거 기록으로 "몇 주 뒤 몇 단계"를 예측하고, 실제와 비교한다 (STRATEGY.md 13장). 모두 순수 함수.
 * 단계 판정(engine.ts)은 건드리지 않는다. 여기서 나온 값은 타이밍을 바꾸지 않는다.
 */
import { actionFor, trace } from "./engine";
import type { Config } from "./strategy";
import type { Action, Phase, WeekBar } from "./types";

export const HORIZONS = [4, 13, 26] as const;
export const PHASES: Phase[] = ["A1", "A2", "A3", "B1", "B2", "B3"];
/** 이 단계에 머문 주 수를 세 구간으로: 1~4주, 5~12주, 13주 이상 */
const bucket = (age: number) => (age <= 4 ? 0 : age <= 12 ? 1 : 2);
/** 종목 자신의 기록을 전체 평균 쪽으로 당기는 세기 후보. 과거 채점이 가장 좋은 것을 고른다 */
export const WEIGHTS = [0, 30, 100, 300, 1000];

export interface Point {
  w: string; // 그 주의 월요일 YYYYMMDD
  c: number;
  phase: Phase;
  age: number; // 이 단계가 된 지 몇 주째
  action: Action;
}

/** 주마다의 단계. 각 주의 값은 그 주까지의 자료만 쓴다 (classify 와 같은 결과) */
export function series(weeks: WeekBar[], c: Config): Point[] {
  const out: Point[] = [];
  trace(weeks, c).forEach((step, k) => {
    if (!step) return;
    const phase = `${step.up ? "A" : "B"}${step.stage}` as Phase;
    const prev = out[out.length - 1];
    const age = prev?.phase === phase ? prev.age + 1 : 1;
    out.push({ w: weeks[k].w, c: weeks[k].c, phase, age, action: actionFor(phase, age, c) });
  });
  return out;
}

/** n: 사례 수, next: 그때의 단계별 횟수, up: 그때까지 오른 횟수, ret: 수익률(%) 합 */
export interface Cell {
  n: number;
  next: number[];
  up: number;
  ret: number;
}
export type Cells = Record<string, Cell>;

interface Sample {
  stock: number;
  key: string;
  h: number;
  w: string;
  target: string;
  phase: Phase;
  next: Phase;
  ret: number;
}

function samples(all: Point[][]) {
  const out: Sample[] = [];
  all.forEach((points, stock) =>
    points.forEach((p, i) => {
      for (const h of HORIZONS) {
        const later = points[i + h];
        if (later) out.push({ stock, key: `${h}:${p.phase}:${bucket(p.age)}`, h, w: p.w, target: later.w, phase: p.phase, next: later.phase, ret: (later.c / p.c - 1) * 100 });
      }
    }),
  );
  return out;
}

function add(cells: Cells, s: Sample) {
  const cell = (cells[s.key] ??= { n: 0, next: [0, 0, 0, 0, 0, 0], up: 0, ret: 0 });
  cell.n++;
  cell.next[PHASES.indexOf(s.next)]++;
  if (s.ret > 0) cell.up++;
  cell.ret += s.ret;
}

export interface Odds {
  n: number; // 근거가 된 사례 수 (전체)
  own: number; // 그중 이 종목의 사례 수
  probs: number[]; // PHASES 순서
  up: number; // 그때 값이 올라 있던 비율
  ret: number; // 평균 수익률(%)
}

/** 이 종목의 기록(own)을 weight 만큼의 전체 기록(pool)과 섞는다 */
export function blend(own: Cell | undefined, pool: Cell | undefined, weight: number): Odds | null {
  if (!pool?.n) return null;
  const m = own?.n ?? 0;
  const k = m ? weight : 1; // 이 종목 사례가 없으면 전체 그대로
  const mix = (o: number, p: number) => (o + k * (p / pool.n)) / (m + k);
  return {
    n: pool.n,
    own: m,
    probs: pool.next.map((p, i) => mix(own?.next[i] ?? 0, p)),
    up: mix(own?.up ?? 0, pool.up),
    ret: mix(own?.ret ?? 0, pool.ret),
  };
}

export interface Score {
  h: number;
  n: number;
  hit: number; // 가장 높게 본 단계가 맞은 비율
  same: number; // 비교 기준: "지금 단계 그대로"라고만 말해도 맞는 비율
  brier: number; // 확률의 오차 (작을수록 좋음)
  upHit: number; // 오를지 내릴지 맞힌 비율
  upBase: number; // 비교 기준: 늘 "오른다"고 말해도 맞는 비율
}

/**
 * 과거 채점: 해마다, 그 해 1월 1일 전에 결과가 나온 기록만으로 그 해를 예측해 실제와 견준다(앞날을 훔쳐보지 않는다).
 * weights 마다 따로 채점해 가장 오차가 작은 것을 고른다.
 */
export function backtest(all: Point[][], weights = WEIGHTS) {
  const list = samples(all);
  const byTarget = [...list].sort((a, b) => a.target.localeCompare(b.target));
  const byWeek = [...list].sort((a, b) => a.w.localeCompare(b.w));
  const pool: Cells = {};
  const own: Cells[] = all.map(() => ({}));
  const sums = weights.map(() => HORIZONS.map((h) => ({ h, n: 0, hit: 0, same: 0, brier: 0, upHit: 0, upBase: 0 })));
  let at = 0;
  let year = "";
  for (const s of byWeek) {
    if (s.w.slice(0, 4) !== year) {
      year = s.w.slice(0, 4);
      for (; at < byTarget.length && byTarget[at].target < `${year}0101`; at++) {
        add(pool, byTarget[at]);
        add(own[byTarget[at].stock], byTarget[at]);
      }
    }
    if ((pool[s.key]?.n ?? 0) < 50) continue; // 근거가 너무 적던 초기는 채점하지 않는다
    weights.forEach((k, i) => {
      const odds = blend(own[s.stock][s.key], pool[s.key], k)!;
      const sum = sums[i][HORIZONS.indexOf(s.h as 4)];
      sum.n++;
      if (PHASES[odds.probs.indexOf(Math.max(...odds.probs))] === s.next) sum.hit++;
      if (s.phase === s.next) sum.same++;
      sum.brier += odds.probs.reduce((t, p, j) => t + (p - (PHASES[j] === s.next ? 1 : 0)) ** 2, 0);
      if (odds.up >= 0.5 === s.ret > 0) sum.upHit++;
      if (s.ret > 0) sum.upBase++;
    });
  }
  const error = (i: number) => sums[i].reduce((t, s) => t + (s.n ? s.brier / s.n : 0), 0);
  const best = weights.map((_, i) => i).sort((a, b) => error(a) - error(b))[0];
  const scores: Score[] = sums[best].map((s) => {
    const r = (v: number) => (s.n ? v / s.n : 0);
    return { h: s.h, n: s.n, hit: r(s.hit), same: r(s.same), brier: r(s.brier), upHit: r(s.upHit), upBase: r(s.upBase) };
  });
  return { weight: weights[best], scores, from: byWeek[0]?.w ?? "" };
}

export interface Forecast {
  phase: Phase; // 수학 계산 단계
  age: number;
  /** 이 단계가 앞으로 몇 주 더 갔나: 아래 25%, 가운데, 위 25% */
  left: { n: number; q1: number; mid: number; q3: number } | null;
  odds: ({ h: number } & Odds)[];
}

/** 끝난 구간들에서, 같은 단계·비슷한 나이였을 때 남아 있던 주 수 */
function remaining(all: Point[][]) {
  const out: Record<string, number[]> = {};
  for (const points of all) {
    let start = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i].phase === points[start].phase) continue;
      for (let j = start; j < i; j++) (out[`${points[j].phase}:${bucket(points[j].age)}`] ??= []).push(i - j);
      start = i;
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => a - b);
  return out;
}

/** 모든 종목의 지금 단계에서의 예측 */
export function forecasts(all: Point[][], weight: number): (Forecast | null)[] {
  const pool: Cells = {};
  const own: Cells[] = all.map(() => ({}));
  for (const s of samples(all)) {
    add(pool, s);
    add(own[s.stock], s);
  }
  const rest = remaining(all);
  return all.map((points, i) => {
    const now = points[points.length - 1];
    if (!now) return null;
    const key = `${now.phase}:${bucket(now.age)}`;
    const list = rest[key];
    const q = (p: number) => list![Math.floor((list!.length - 1) * p)];
    return {
      phase: now.phase,
      age: now.age,
      left: list?.length ? { n: list.length, q1: q(0.25), mid: q(0.5), q3: q(0.75) } : null,
      odds: HORIZONS.flatMap((h) => {
        const o = blend(own[i][`${h}:${key}`], pool[`${h}:${key}`], weight);
        return o ? [{ h, ...o }] : [];
      }),
    };
  });
}

/** h주 전까지의 자료만으로 그때 다시 계산한 예측과, 지금 실제 */
export interface Past {
  h: number;
  from: string; // 예측한 시점의 주
  was: Phase;
  top: Phase; // h주 뒤(지금) 가장 높게 본 단계
  p: number;
  to: string; // 지금 주
  now: Phase;
  move: number; // 그 사이 주가 %
}

/** 종목 순서는 all 과 같다. 뒤의 h주를 잘라내고 계산해 앞날을 훔쳐보지 않는다 */
export function lookback(all: Point[][], weight: number): Past[][] {
  const out: Past[][] = all.map(() => []);
  for (const h of HORIZONS) {
    const cut = all.map((points) => points.slice(0, -h));
    forecasts(cut, weight).forEach((f, i) => {
      const odds = f?.odds.find((o) => o.h === h);
      if (!odds) return;
      const then = cut[i][cut[i].length - 1];
      const now = all[i][all[i].length - 1];
      const p = Math.max(...odds.probs);
      out[i].push({ h, from: then.w, was: then.phase, top: PHASES[odds.probs.indexOf(p)], p, to: now.w, now: now.phase, move: (now.c / then.c - 1) * 100 });
    });
  }
  return out;
}

export interface Paper {
  stocks: number;
  follow: number; // 신호대로 했을 때 연평균 수익률(%) 가운데 값
  hold: number; // 그냥 들고 있었을 때
  followDrop: number; // 가장 크게 내려간 폭(%) 가운데 값
  holdDrop: number;
  better: number; // 신호가 그냥 보유보다 나았던 종목 수
}

/** 모의 투자: 매수타이밍에 사서 매도타이밍에 판다. 신호를 본 다음 주부터의 가격을 쓰고, 세금·수수료는 뺐다 */
export function paper(all: Point[][]): Paper {
  const runs = all
    .filter((p) => p.length >= 104)
    .map((points) => {
      let held = false;
      let follow = 1;
      let hold = 1;
      let top = [1, 1];
      const drop = [0, 0];
      for (let i = 0; i < points.length - 1; i++) {
        if (points[i].action === "매수") held = true;
        if (points[i].action === "매도") held = false;
        const r = points[i + 1].c / points[i].c;
        if (held) follow *= r;
        hold *= r;
        top = [Math.max(top[0], follow), Math.max(top[1], hold)];
        drop[0] = Math.max(drop[0], 1 - follow / top[0]);
        drop[1] = Math.max(drop[1], 1 - hold / top[1]);
      }
      const yearly = (total: number) => (total ** (52 / (points.length - 1)) - 1) * 100;
      return { follow: yearly(follow), hold: yearly(hold), followDrop: drop[0] * 100, holdDrop: drop[1] * 100 };
    });
  const mid = (key: "follow" | "hold" | "followDrop" | "holdDrop") => runs.map((r) => r[key]).sort((a, b) => a - b)[Math.floor(runs.length / 2)] ?? 0;
  return { stocks: runs.length, follow: mid("follow"), hold: mid("hold"), followDrop: mid("followDrop"), holdDrop: mid("holdDrop"), better: runs.filter((r) => r.follow > r.hold).length };
}

/** 그때그때 남긴 예측 한 줄. 한 번 쓰면 고치지 않는다 */
export interface Prediction {
  symbol: string;
  week: string;
  rule?: number; // 판정 기준 번호 (engine.ts RULE)
  phase: Phase; // 화면에 보인 단계 (AI 판단 포함)
  math: Phase;
  action: Action;
  price: number; // Yahoo 값 (KB 값이 아니다)
  odds: { h: number; top: Phase; p: number; up: number }[];
  ai?: { w4: number[]; w13: number[] }; // AI 가 그때 말한 단계별 확률 (PHASES 순서)
}

export interface Live {
  weeks: number; // 기록한 주 수
  rows: number;
  scores: { h: number; n: number; hit: number; same: number; upHit: number }[];
  /** 4주 뒤 가격으로 본 매수·매도타이밍의 적중 */
  calls: { n: number; hit: number };
  /** 수학과 AI 의 단계가 갈린 경우, 4주 뒤 가격 방향을 맞힌 횟수 */
  split: { n: number; ai: number; math: number };
  /** AI 가 가장 높게 본 단계가 4·13주 뒤 수학 계산 단계와 같았던 횟수 */
  aiOdds?: { h: number; n: number; hit: number }[];
}

/** 남겨 둔 예측을 실제 주봉과 견준다 */
export function grade(rows: Prediction[], actual: Map<string, Point[]>): Live {
  const scores = HORIZONS.map((h) => ({ h, n: 0, hit: 0, same: 0, upHit: 0 }));
  const calls = { n: 0, hit: 0 };
  const split = { n: 0, ai: 0, math: 0 };
  const aiOdds = [4, 13].map((h) => ({ h, n: 0, hit: 0 }));
  for (const r of rows) {
    const points = actual.get(r.symbol);
    const at = points?.findIndex((p) => p.w === r.week) ?? -1;
    if (at < 0) continue;
    for (const a of aiOdds) {
      const probs = a.h === 4 ? r.ai?.w4 : r.ai?.w13;
      const later = points![at + a.h];
      if (!probs || !later) continue;
      a.n++;
      if (PHASES[probs.indexOf(Math.max(...probs))] === later.phase) a.hit++;
    }
    for (const o of r.odds) {
      const later = points![at + o.h];
      if (!later) continue;
      const s = scores[HORIZONS.indexOf(o.h as 4)];
      const rose = later.c > points![at].c;
      s.n++;
      if (later.phase === o.top) s.hit++;
      if (later.phase === r.math) s.same++;
      if (o.up >= 0.5 === rose) s.upHit++;
    }
    const month = points![at + 4];
    if (!month) continue;
    const rose = month.c > points![at].c;
    if (r.action === "매수" || r.action === "매도") {
      calls.n++;
      if ((r.action === "매수") === rose) calls.hit++;
    }
    if (r.phase !== r.math) {
      // A 는 오른다, B 는 내린다고 본 것. 3 은 반대(A3 은 매도, B3 은 매수)
      const says = (p: Phase) => (p === "A3" ? false : p === "B3" ? true : p[0] === "A");
      split.n++;
      if (says(r.phase) === rose) split.ai++;
      if (says(r.math) === rose) split.math++;
    }
  }
  return { weeks: new Set(rows.map((r) => r.week)).size, rows: rows.length, scores, calls, split, aiOdds };
}
