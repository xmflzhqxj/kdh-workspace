import type { Action, Phase, Signal, WeekBar, WeekSummary } from "./types";
import type { Config } from "./strategy";

export interface Bar {
  date: string; // YYYYMMDD
  close: number;
  volume: number;
}

const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
const pct = (from: number, to: number) => (from ? ((to - from) / from) * 100 : 0);

export function monday(date: string) {
  const d = new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

/** 일봉(오래된 것부터)을 주 단위로 묶는다. */
export function toWeeks(bars: Bar[]): WeekBar[] {
  const weeks: (WeekBar & { total: number; n: number })[] = [];
  bars.forEach((b, i) => {
    const w = monday(b.date);
    let last = weeks[weeks.length - 1];
    if (!last || last.w !== w) weeks.push((last = { w, c: 0, v: 0, u: 0, d: 0, total: 0, n: 0 }));
    last.c = b.close;
    last.total += b.volume;
    last.n++;
    if (i > 0 && b.close > bars[i - 1].close) last.u++;
    if (i > 0 && b.close < bars[i - 1].close) last.d++;
  });
  return weeks.map(({ total, n, ...w }) => ({ ...w, v: Math.round(total / n) }));
}

/** 아직 끝나지 않은 이번 주는 판단에서 뺀다 (하루 이틀의 움직임으로 단계가 바뀌지 않게). */
export function completeWeeks(weeks: WeekBar[], market = "KR", now = Date.now()) {
  const kst = new Date(now + 9 * 3600e3);
  // 미국 금요일 장은 한국시간 토요일 새벽에 끝난다
  const weekday = (kst.getUTCDay() >= 1 && kst.getUTCDay() <= 5) || (market === "US" && kst.getUTCDay() === 6 && kst.getUTCHours() < 7);
  const thisWeek = monday(kst.toISOString().slice(0, 10).replace(/-/g, ""));
  return weekday && weeks[weeks.length - 1]?.w === thisWeek ? weeks.slice(0, -1) : weeks;
}

/** 단계별 타이밍 (STRATEGY.md 3장). 거래량·뉴스는 여기에 끼어들지 않는다. */
export function actionFor(phase: Phase, weeksIn: number, c: Config): Action {
  if (phase === "B3") return "매수";
  if (phase === "A1") return weeksIn >= c.a1Weeks ? "매수" : "기다림"; // 초입은 확인하고 들어간다
  if (phase === "A3" || phase === "B1") return "매도";
  return phase === "A2" ? "보유" : "기다림";
}

/** 화면과 알림에 보이는 타이밍. 안 가진 종목은 팔 것도 지킬 것도 없으므로 매도·보유는 기다림이다. */
export const shown = (action: Action, owned: boolean): Action => (!owned && (action === "매도" || action === "보유") ? "기다림" : action);

/** 저장해 둔 전체 주봉을 처음부터 따라가며 지금 단계를 정한다. */
export function classify(weeks: WeekBar[], c: Config) {
  if (weeks.length < 12) return null;
  const close = weeks.map((w) => w.c);
  const vol = weeks.map((w) => w.v);
  let up: boolean | null = null;
  let phase: Phase = "A1";
  let prevPhase: Phase | null = null;
  let weeksIn = 0;
  let usual = 1;
  let stage = 1; // 한 방향 안에서는 지침의 순서대로 1→2→3 으로만 간다

  for (let k = 8; k < weeks.length; k++) {
    const wasUp: boolean | null = up;
    // 방향: 최근 4주의 오른 주/내린 주, 4주 등락, 그 전 4주와의 평균 비교 중 2표 이상 바뀔 때만 바꾼다
    let ups = 0;
    for (let i = k - 3; i <= k; i++) ups += Math.sign(close[i] - close[i - 1]);
    const votes = Math.sign(ups) + Math.sign(close[k] - close[k - 4]) + Math.sign(avg(close.slice(k - 3, k + 1)) - avg(close.slice(k - 7, k - 3)));
    if (up === null) up = votes ? votes > 0 : close[k] >= close[0];
    else if (votes >= 2) up = true;
    else if (votes <= -2) up = false;

    // 1·2·3: 최근 4주 거래량이 평소(1년 중앙값)에 비해 조용한지, 느는지, 폭발했는지
    usual = median(vol.slice(Math.max(0, k - 51), k + 1).filter((v) => v > 0)) || 1;
    const r = vol.slice(k - 3, k + 1).map((v) => v / usual);
    const early = avg(r.slice(0, 2));
    const late = avg(r.slice(2));
    // 폭발한 주가 하나뿐이고 나머지가 평소 수준이면 3이 아니라 2로 본다 (쌓인 거래량만 인정)
    const burst = Math.max(...r) >= c.volBurst;
    const now = burst && r.filter((x) => x >= c.volUp).length >= 2 ? 3 : burst || late >= c.volUp || (late >= early * c.volRising && late >= c.volLow) ? 2 : 1;
    stage = up === wasUp ? Math.max(stage, now) : now;

    const next = `${up ? "A" : "B"}${stage}` as Phase;
    if (next === phase && weeksIn) weeksIn++;
    else {
      prevPhase = weeksIn ? phase : null;
      phase = next;
      weeksIn = 1;
    }
  }

  const k = weeks.length - 1;
  const recent: WeekSummary[] = weeks.slice(k - 3).map((w, i) => ({ w: w.w, change: pct(close[k - 4 + i], w.c), up: w.u, down: w.d, vol: w.v / usual }));
  const same = recent.filter((w) => (up ? w.change > 0 : w.change < 0)).length;
  const flow: Signal["flow"] = same >= 3 ? (up ? "up" : "down") : null;
  return { phase, prevPhase, weeksIn, week: weeks[k].w, weeks: recent, flow, action: actionFor(phase, weeksIn, c) };
}

/** [LAW] 최근 10일 거래량 중 오른 날의 비중 */
export function urgency(bars: Bar[], c: Config) {
  let up = 0;
  let total = 0;
  for (let i = Math.max(1, bars.length - 10); i < bars.length; i++) {
    total += bars[i].volume;
    if (bars[i].close > bars[i - 1].close) up += bars[i].volume;
  }
  const share = total ? up / total : 0.5;
  return share < c.urgentSell ? "파는 쪽이 더 급합니다" : share > c.urgentBuy ? "사는 쪽이 더 급합니다" : "어느 쪽도 뚜렷하게 급하지 않습니다";
}
