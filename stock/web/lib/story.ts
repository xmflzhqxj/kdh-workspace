/**
 * 종목의 변천사: 구할 수 있는 가장 과거부터의 주봉으로 큰 상승장·하락장을 지나고 나서 나눈다.
 * 지금 타이밍을 정하는 규칙(engine.ts)과 달리 뒤의 가격까지 알고 나누므로, 과거를 설명할 때만 쓴다.
 */
import type { WeekBar } from "./types";

const SWING = 0.3; // 고점에서 30% 내리면 하락장, 저점에서 43% 오르면(=30% 하락의 반대) 상승장

export interface Era {
  up: boolean;
  from: string; // 시작 주 (저점 또는 고점)
  to: string;
  weeks: number;
  change: number; // %
  volume: number; // 시작점 앞뒤 8주에서 가장 컸던 4주 평균 거래량 (평소 대비)
  counterWeeks: number | null; // 그 안에서 반대로 가장 오래 움직인 주 수
}

export interface Story {
  since: string;
  until: string;
  times: number; // 첫 가격의 몇 배
  worst: number; // 가장 크게 빠진 %
  eras: Era[]; // 오래된 것부터
  /** 큰 흐름 속 반대 움직임의 90%가 이 주 수 안에 끝났다 */
  counter: { down: number | null; up: number | null };
  line: { w: string; c: number }[]; // 그림용으로 줄인 주가
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
const q90 = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.9))] : null);

/** 방향이 바뀐 지점들. up 은 그 지점부터의 방향 */
function turns(c: number[]) {
  const out: { at: number; up: boolean }[] = [];
  let up: boolean | null = null;
  let hi = 0;
  let lo = 0;
  for (let k = 1; k < c.length; k++) {
    if (c[k] > c[hi]) hi = k;
    if (c[k] < c[lo]) lo = k;
    if (up !== false && c[k] <= c[hi] * (1 - SWING)) {
      out.push({ at: hi, up: false });
      up = false;
      lo = k;
    } else if (up !== true && c[k] >= c[lo] / (1 - SWING)) {
      out.push({ at: lo, up: true });
      up = true;
      hi = k;
    }
  }
  return out;
}

/** 큰 흐름 [from, to] 안에서 반대로 3% 넘게 움직인 구간들의 길이(주) */
function counters(c: number[], from: number, to: number, up: boolean) {
  const out: number[] = [];
  let ext = from;
  let end: number | null = null;
  const close = () => {
    if (end !== null) out.push(end - ext);
    end = null;
  };
  for (let k = from + 1; k < to; k++) {
    if (up ? c[k] > c[ext] : c[k] < c[ext]) {
      close();
      ext = k;
    } else if (Math.abs(c[k] / c[ext] - 1) >= 0.03 && (end === null || (up ? c[k] < c[end] : c[k] > c[end]))) end = k;
  }
  close();
  return out;
}

export function story(weeks: WeekBar[]): Story | null {
  if (weeks.length < 26) return null;
  const c = weeks.map((w) => w.c);
  const v = weeks.map((w) => w.v);
  // 그 주까지 4주 평균 거래량 ÷ 그때의 평소(1년 중앙값)
  const ratio = (k: number) => {
    const usual = median(v.slice(Math.max(0, k - 51), k + 1).filter((x) => x > 0));
    return usual && k >= 3 ? (v[k] + v[k - 1] + v[k - 2] + v[k - 3]) / 4 / usual : 0;
  };
  const list = turns(c);
  const all: { down: number[]; up: number[] } = { down: [], up: [] };
  const eras = list.map((t, i): Era => {
    const end = list[i + 1]?.at ?? c.length - 1;
    const against = counters(c, t.at, end, t.up);
    all[t.up ? "up" : "down"].push(...against);
    let volume = 0;
    for (let k = Math.max(0, t.at - 8); k <= Math.min(c.length - 1, t.at + 8); k++) volume = Math.max(volume, ratio(k));
    return { up: t.up, from: weeks[t.at].w, to: weeks[end].w, weeks: end - t.at, change: (c[end] / c[t.at] - 1) * 100, volume, counterWeeks: against.length ? Math.max(...against) : null };
  });
  let peak = c[0];
  let worst = 0;
  for (const x of c) {
    peak = Math.max(peak, x);
    worst = Math.min(worst, (x / peak - 1) * 100);
  }
  const step = Math.max(1, Math.ceil(c.length / 240));
  // 줄여 그려도 고점·저점이 사라지지 않게 전환점은 꼭 넣는다
  const keep = new Set([...list.map((t) => t.at), c.length - 1]);
  const line = weeks.filter((_, k) => k % step === 0 || keep.has(k)).map((w) => ({ w: w.w, c: w.c }));
  return { since: weeks[0].w, until: weeks[weeks.length - 1].w, times: c[c.length - 1] / c[0], worst, eras, counter: { down: q90(all.down), up: q90(all.up) }, line };
}
