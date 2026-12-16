/**
 * 종목별 기록(STRATEGY.md 13장의 "종목 에이전트"): 이 단계가 몇 주 더 갈지, 다음이 무엇일지를 그 종목의 기록으로 추측하고
 * 날이 오면 맞았는지 적는다. AI 를 부르지 않는 계산이다. 모두 순수 함수이며 타이밍을 바꾸지 않는다.
 *
 * - 학습: 일봉 전체로 매주 다시 계산하므로, 기간이 길어지는 종목은 저절로 길게 추측한다. 새 종목도 과거 전체로 바로 쓴다.
 * - 특별한 이유(실적발표, 금리 변경)와 겹쳐 끝난 구간은 "적어도 그만큼 갔다"로만 센다(짧게 끝난 것으로 배우지 않는다).
 *   이렇게 하는 것과 안 하는 것, 종목 자신의 비중을 과거에 견줘 오차가 작은 쪽을 고른다.
 */
import { monday } from "./engine";
import type { Point } from "./forecast";
import type { Phase } from "./types";

export interface Run {
  stock: number;
  state: string; // 단계(B2) 또는 마지막 신호(매수·매도)
  start: string;
  change: string; // 바뀐 주. 진행 중이면 마지막 주
  len: number;
  next: string | null; // 진행 중이면 null
  cause: boolean; // 바뀐 주나 그 전 주에 특별한 이유가 있었다
}

export const addWeeks = (w: string, n: number) => {
  const d = new Date(Date.UTC(Number(w.slice(0, 4)), Number(w.slice(4, 6)) - 1, Number(w.slice(6, 8)) + 7 * n));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
};

/** 날짜들이 든 주 (특별한 이유가 있던 주) */
export const causeWeeks = (dates: string[]) => new Set(dates.map(monday));

export const phaseOf = (p: Point): string => p.phase;
/** 마지막으로 나온 매수·매도 신호. 다음 반대 신호까지가 한 구간이다 */
export function signalStates(points: Point[]) {
  let last = "";
  return points.map((p) => (last = p.action === "매수" || p.action === "매도" ? p.action : last));
}

export function runsOf(points: Point[], states: string[], stock: number, causes = new Set<string>()): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (let i = 1; i <= points.length; i++) {
    if (i < points.length && states[i] === states[at]) continue;
    const ended = i < points.length;
    if (states[at]) {
      out.push({
        stock,
        state: states[at],
        start: points[at].w,
        change: points[ended ? i : i - 1].w,
        len: i - at,
        next: ended ? states[i] : null,
        cause: ended && (causes.has(points[i].w) || causes.has(points[i - 1].w)),
      });
    }
    at = i;
  }
  return out;
}

/** 끝난 길이(end)와 중간까지만 아는 길이(cut)의 도수, 다음 상태 횟수 */
interface Tally {
  n: number;
  end: number[];
  cut: number[];
  next: Record<string, number>;
}
const tally = (): Tally => ({ n: 0, end: [], cut: [], next: {} });

function count(t: Tally, run: Run, censor: boolean) {
  t.n++;
  const asCut = run.next == null || (censor && run.cause);
  const list = asCut ? t.cut : t.end;
  list[run.len] = (list[run.len] ?? 0) + 1;
  if (!asCut) t.next[run.next!] = (t.next[run.next!] ?? 0) + 1;
}

/** S[t] = 구간이 t 주보다 오래 갈 확률 (카플란-마이어) */
function survival(t: Tally) {
  const max = Math.max(t.end.length, t.cut.length);
  let atRisk = t.n;
  let s = 1;
  const out = [1];
  for (let week = 1; week < max; week++) {
    if (atRisk > 0) s *= 1 - (t.end[week] ?? 0) / atRisk;
    out[week] = s;
    atRisk -= (t.end[week] ?? 0) + (t.cut[week] ?? 0);
  }
  return out;
}

export interface Guess {
  from: number; // 앞으로 몇 주 뒤에 바뀔지: 25%, 가운데, 75%
  mid: number;
  to: number;
  next: { state: string; p: number }[];
}

/** 지금 상태가 age 주째일 때. weight: 이 종목의 기록을 전체 쪽으로 당기는 세기 */
function guess(own: Tally | undefined, pool: Tally | undefined, age: number, weight: number): Guess | null {
  if (!pool?.n) return null;
  const a = survival(pool);
  const b = own?.n ? survival(own) : null;
  const n = own?.n ?? 0;
  const share = b && Number.isFinite(weight) ? n / (n + weight) : 0;
  const at = (list: number[], week: number) => list[Math.min(week, list.length - 1)];
  const s = (week: number) => (b ? share * at(b, week) : 0) + (1 - share) * at(a, week);
  const base = s(age - 1) || 1e-9;
  const max = Math.max(a.length, b?.length ?? 0) + 1;
  const quantile = (q: number) => {
    let week = age;
    while (week < max && s(week) / base > 1 - q) week++;
    return week - age + 1;
  };
  const states = [...new Set([...Object.keys(pool.next), ...Object.keys(own?.next ?? {})])];
  const total = (t?: Tally) => Object.values(t?.next ?? {}).reduce((x, y) => x + y, 0);
  const next = states
    .map((state) => ({ state, p: (total(own) ? share * ((own!.next[state] ?? 0) / total(own)) : 0) + (total(own) ? 1 - share : 1) * ((pool.next[state] ?? 0) / (total(pool) || 1)) }))
    .sort((x, y) => y.p - x.p);
  return { from: quantile(0.25), mid: quantile(0.5), to: quantile(0.75), next };
}

export const WEIGHTS = [3, 10, 30, 100, 1000, Infinity]; // Infinity: 전체 기록만

export interface Tuning {
  weight: number;
  censor: boolean; // 특별한 이유로 끝난 구간을 따로 세는가
  n: number; // 채점한 구간 수
  error: number; // 단계가 시작될 때 본 기간의 평균 오차(주)
  pooled: number; // 종목을 가리지 않고 전체 기록만 썼을 때의 오차
  inside: number; // 실제로 바뀐 때가 25~75% 사이였던 비율
}

/** 과거 채점: 구간마다, 그 구간이 시작되기 전에 끝난 기록만으로 기간을 맞혀 본다 */
export function tune(runs: Run[]): Tuning {
  const test = runs.filter((r) => r.next != null).sort((a, b) => a.start.localeCompare(b.start));
  const train = [...test].sort((a, b) => a.change.localeCompare(b.change));
  const score = (weight: number, censor: boolean) => {
    const pool: Record<string, Tally> = {};
    const own: Record<string, Tally> = {};
    let at = 0;
    let n = 0;
    let error = 0;
    let inside = 0;
    for (const run of test) {
      for (; at < train.length && train[at].change <= run.start; at++) {
        count((pool[train[at].state] ??= tally()), train[at], censor);
        count((own[`${train[at].stock}:${train[at].state}`] ??= tally()), train[at], censor);
      }
      if ((pool[run.state]?.n ?? 0) < 30) continue;
      const g = guess(own[`${run.stock}:${run.state}`], pool[run.state], 1, weight)!;
      n++;
      error += Math.abs(g.mid - run.len);
      if (run.len >= g.from && run.len <= g.to) inside++;
    }
    return { weight, censor, n, error: n ? error / n : 0, inside: n ? inside / n : 0 };
  };
  const results = [false, true].flatMap((censor) => WEIGHTS.map((w) => score(w, censor)));
  const best = results.reduce((a, b) => (b.error < a.error ? b : a));
  return { ...best, pooled: results.find((r) => r.weight === Infinity && r.censor === best.censor)!.error };
}

/** 모든 종목의 기록에서, stock 의 지금 상태를 추측한다 */
export function estimator(runs: Run[], tuning: Pick<Tuning, "weight" | "censor">) {
  const pool: Record<string, Tally> = {};
  const own: Record<string, Tally> = {};
  for (const run of runs) {
    count((pool[run.state] ??= tally()), run, tuning.censor);
    count((own[`${run.stock}:${run.state}`] ??= tally()), run, tuning.censor);
  }
  return (stock: number, state: string, age: number) => guess(own[`${stock}:${state}`], pool[state], age, tuning.weight);
}

export interface Profile {
  phase: Phase;
  since: string; // 이 단계가 시작된 주
  age: number;
  next: { state: string; p: number }[];
  from: string; // 바뀔 것으로 보는 주 (월요일)
  mid: string;
  to: string;
  runs: number; // 이 종목의 이 단계 기록 수
  excused: number; // 그중 특별한 이유와 겹친 수
  signal: { last: string; from: string; mid: string; to: string } | null; // 다음 반대 신호
}

export interface Window {
  from: string;
  mid: string;
  to: string;
}

export interface Open extends Window {
  phase: Phase;
  since: string;
  madeAt: string;
  next: string;
  p: number;
  reasons: string[]; // 그 사이 본 특별한 이유
  revisions: (Window & { at: string; reasons: string[] })[]; // 지나도 안 바뀌어 다시 잡은 기록
}

export interface Outcome extends Window {
  phase: Phase;
  since: string;
  madeAt: string;
  next: string; // 추측한 다음 단계
  actual: string; // 바뀐 주
  became: string; // 실제 다음 단계
  result: "빨랐음" | "맞음" | "늦었음";
  reasons: string[];
  revisions: number;
}

const windowOf = (p: Profile): Window => ({ from: p.from, mid: p.mid, to: p.to });

/** 주마다: 바뀌었으면 맞았는지 적고, 예상 기간이 지나도 그대로면 지금까지 간 기간을 넣어 다시 잡는다 */
export function advance(open: Open | null, profile: Profile, points: Point[]): { open: Open; done: Outcome | null } {
  let done: Outcome | null = null;
  if (open && open.since !== profile.since) {
    const i = points.findIndex((p) => p.w === open!.since);
    const changed = i < 0 ? undefined : points.slice(i).find((p) => p.phase !== open!.phase);
    if (changed) {
      const { phase, since, madeAt, next, from, mid, to, reasons, revisions } = open;
      // 처음 추측한 기간으로 채점한다
      const first = revisions[0] ?? { from, mid, to };
      const result = changed.w < first.from ? "빨랐음" : changed.w > first.to ? "늦었음" : "맞음";
      done = { phase, since, madeAt, next, from: first.from, mid: first.mid, to: first.to, actual: changed.w, became: changed.phase, result, reasons, revisions: revisions.length };
    }
    open = null;
  }
  const now = points[points.length - 1];
  if (!open) {
    open = { phase: profile.phase, since: profile.since, madeAt: now.w, next: profile.next[0]?.state ?? "", p: profile.next[0]?.p ?? 0, ...windowOf(profile), reasons: [], revisions: [] };
  } else if (now.w >= open.to) {
    open = {
      ...open,
      revisions: [...open.revisions, { at: now.w, from: open.from, mid: open.mid, to: open.to, reasons: open.reasons }],
      next: profile.next[0]?.state ?? open.next,
      p: profile.next[0]?.p ?? open.p,
      ...windowOf(profile),
    };
  }
  return { open, done };
}
