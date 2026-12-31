import type { Action, Call, MarketEvent, Month, Phase, Signal, WeekBar, WeekSummary } from "./types";
import type { Config } from "./strategy";
import { isCompany, kindOf } from "./universe";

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

function friday(week: string) {
  const d = new Date(`${week.slice(0, 4)}-${week.slice(4, 6)}-${week.slice(6, 8)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

/** 판정 규칙을 바꾸면 올린다. 그때 달라진 타이밍은 시장 알림이 아니라 정정 한 건으로 묶고, 예전 예측은 채점에서 뺀다 */
export const RULE = 6;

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

export interface Step {
  up: boolean; // A(true) / B
  stage: 1 | 2 | 3; // 단계 숫자 (방향이 바뀌면 1부터, 한 방향 안에서는 내려오지 않는다)
  now: 1 | 2 | 3; // 그 주의 최근 4주 거래량만 본 숫자
  usual: number; // 평소 = 최근 1년 주간 거래량의 중앙값
  side: number; // 평균선 위(+)·아래(-)에 연속으로 있은 주
}

/**
 * 주마다 처음부터 따라가며 방향과 단계를 정한다. 첫 8주는 비워 둔다.
 * 숫자의 근거는 research/ (170종목의 상장 이후 전체 주가)와 STRATEGY.md 3장.
 */
export function trace(weeks: WeekBar[], c: Config) {
  const close = weeks.map((w) => w.c);
  const vol = weeks.map((w) => w.v);
  const out: (Step | null)[] = weeks.map(() => null);
  let up: boolean | null = null;
  let side = 0;
  let run = 0;
  let stage: 1 | 2 | 3 = 1;

  for (let k = 8; k < weeks.length; k++) {
    const wasUp: boolean | null = up;
    // 방향: 주말 종가가 평균선(trendWeeks 주) 위·아래에 confirmWeeks 주 연속 있어야 바꾼다. 하락장 속 반등에는 바뀌지 않는다
    const s = Math.sign(close[k] - avg(close.slice(Math.max(0, k - c.trendWeeks + 1), k + 1)));
    run = s && s === side ? run + 1 : s ? 1 : 0;
    side = s;
    if (up === null) up = s ? s > 0 : close[k] >= close[0];
    else if (run >= c.confirmWeeks) up = s > 0;

    // 1·2·3: 최근 4주 평균이 평소의 volBurst 배면 폭발(3), 4주 중 upWeeks 주 이상이 volUp 배면 늘어남(2)
    const usual = median(vol.slice(Math.max(0, k - 51), k + 1).filter((v) => v > 0)) || 1;
    const r = vol.slice(k - 3, k + 1).map((v) => v / usual);
    const now = avg(r) >= c.volBurst ? 3 : r.filter((x) => x >= c.volUp).length >= c.upWeeks ? 2 : 1;
    // 지침의 순서: 방향이 바뀌면 거래량이 많아도 1(초입)부터, 같은 방향에서는 한 주에 한 칸씩 오르고 내려오지 않는다
    stage = wasUp === null ? now : up !== wasUp ? 1 : now > stage ? ((stage + 1) as 2 | 3) : stage;
    out[k] = { up, stage, now, usual, side: side * run };
  }
  return out;
}

/** 저장해 둔 전체 주봉에서 지금 단계를 정한다. */
export function classify(weeks: WeekBar[], c: Config) {
  if (weeks.length < 12) return null;
  const close = weeks.map((w) => w.c);
  const vol = weeks.map((w) => w.v);
  let phase: Phase = "A1";
  let prevPhase: Phase | null = null;
  let weeksIn = 0;
  let since: Signal["since"] = { week: weeks[0].w, vol: 1 };
  const steps = trace(weeks, c);

  steps.forEach((step, k) => {
    if (!step) return;
    const before = steps[k - 1];
    if (!before || step.up !== before.up || step.stage > before.stage) {
      since = { week: weeks[k].w, vol: avg(vol.slice(k - 3, k + 1)) / step.usual, by: step.now === 3 ? "level" : "weeks" };
    }
    const next = `${step.up ? "A" : "B"}${step.stage}` as Phase;
    if (next === phase && weeksIn) weeksIn++;
    else {
      prevPhase = weeksIn ? phase : null;
      phase = next;
      weeksIn = 1;
    }
  });

  const { up, usual, now: stageNow, stage, side } = steps[weeks.length - 1]!;
  const k = weeks.length - 1;
  const recent: WeekSummary[] = weeks.slice(k - 3).map((w, i) => ({ w: w.w, change: pct(close[k - 4 + i], w.c), up: w.u, down: w.d, vol: w.v / usual }));
  const flow: Signal["flow"] = up ? "up" : "down"; // 방향 자체가 4주 이상 확인된 상승장·하락장이다
  const mean = (from: number) => avg(vol.slice(from, from + 4));
  const month: Month = {
    from: weeks[k - 3].w,
    to: friday(weeks[k].w),
    prevFrom: weeks[k - 7].w,
    prevTo: friday(weeks[k - 4].w),
    change: pct(close[k - 4], close[k]),
    prevChange: pct(close[k - 8], close[k - 4]),
    vol: mean(k - 3) / (mean(k - 7) || 1),
  };
  const last4 = vol.slice(k - 3, k + 1).map((v) => v / usual);
  const gauge = {
    up,
    stage,
    now: stageNow,
    side,
    gap: pct(avg(close.slice(Math.max(0, k - c.trendWeeks + 1), k + 1)), close[k]),
    vol: avg(last4),
    busy: last4.filter((x) => x >= c.volUp).length,
    need: { weeks: c.confirmWeeks, vol: c.volBurst, busy: c.upWeeks },
  };
  return { gauge, phase, prevPhase, weeksIn, week: weeks[k].w, weeks: recent, flow, stageNow, since, month, action: actionFor(phase, weeksIn, c) };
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

/** 그 종목이 어느 나라 경제에 걸려 있는지. 한국에 상장한 미국 지수 ETF 는 미국이다. */
export const countryOf = (name: string, market: string): "KR" | "US" | "JP" =>
  market === "JP" ? "JP" : market === "US" || /미국|S&P|나스닥|다우|필라델피아/.test(name) ? "US" : "KR";

const NATION = { KR: "한국", US: "미국", JP: "일본", OTHER: "해외" } as const;
const monthDay = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

export interface Facts {
  name: string;
  market: string;
  news: { title: string; tone: number }[];
}

const md = (d: string) => `${Number(d.slice(4, 6))}/${Number(d.slice(6, 8))}`;
const rate = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;

/** 단계 이유 한 문장. 최근 한 달과 전 달의 가격·거래량을 먼저 말한다. */
function phaseWhy(s: Signal, c: Config) {
  const flow = s.phase[0] === "A" ? "상승" : "하락";
  const level = Number(s.phase[1]);
  const tail = {
    A1: s.action === "매수" ? "매수타이밍입니다" : "한 주 더 확인한 뒤 들어갑니다",
    A2: "갖고 있으면 그대로 둡니다",
    A3: "상승 중 거래량이 폭발한 국면이라 매도타이밍입니다",
    B1: "매도타이밍입니다",
    B2: "현금을 들고 기다립니다",
    B3: "하락 중 거래량이 폭발한 국면이라 매수타이밍입니다",
  }[s.phase];
  const m = s.month;
  const head = m ? `최근 한 달(${md(m.from)}~${md(m.to)}) 주가 ${rate(m.change)}(전 달 ${rate(m.prevChange)}), 거래량 전 달의 ${m.vol.toFixed(2)}배` : "최근 한 달";
  // 방향은 셋 중 둘이 바뀔 때만 바꾸므로 이번 한 달 가격과 다를 수 있다
  const against = !!m && (s.phase[0] === "A" ? m.change < 0 : m.change > 0);
  const still = against ? `이번 달은 ${m.change < 0 ? "내렸지만" : "올랐지만"} 아직 ${flow} 흐름으로 보아` : "";
  if (level === 1) {
    // 1인데 거래량이 많을 수 있는 것은 방향이 막 바뀐 주뿐이다
    if ((s.stageNow ?? 1) > 1) return `${head}. ${flow} 흐름으로 막 바뀐 주라 거래량과 상관없이 1단계부터 다시 셉니다. ${tail}.`;
    if (still) return `${head}. ${still} ${tail}.`;
    return `${head}${m ? "" : "이 "}이며, 거래량이 늘었다고 볼 정도는 아닌 ${flow} 흐름이라 ${tail}.`;
  }
  // 숫자는 내려오지 않으므로, 지금이 아니라 그 숫자가 된 주를 근거로 말한다
  const { by, vol, week } = s.since;
  const cause =
    by === "level"
      ? `${md(week)} 주까지 4주 평균 거래량이 평소의 ${vol.toFixed(1)}배로 폭발한`
      : by === "weeks"
        ? `${md(week)} 주까지 4주 중 ${c.upWeeks}주 이상 거래량이 평소의 ${c.volUp}배를 넘어 늘어난`
        : `${md(week)} 주에 거래량이 늘어난`;
  return `${head}이며, ${cause} 뒤 ${still ? `${still} ` : `${flow} 흐름이 이어져 `}${tail}.`;
}

/** 상세 화면 맨 위에 보이는 핵심: 왜 이 단계인지 한 문장 + 최근 한 달 수치 한 문장. 타이밍 뜻은 제목에 있으므로 뺀다 */
function phaseShort(s: Signal, c: Config) {
  const flow = s.phase[0] === "A" ? "상승" : "하락";
  const m = s.month;
  const month = m ? ` 최근 한 달 주가 ${rate(m.change)}, 거래량 전 달의 ${m.vol.toFixed(2)}배.` : "";
  if (Number(s.phase[1]) === 1) {
    const cause = (s.stageNow ?? 1) > 1 ? `${flow} 흐름으로 막 바뀐 주라 1단계부터 다시 셉니다.` : `거래량이 크게 늘지 않은 ${flow} 흐름입니다.`;
    return `${cause}${month}`;
  }
  const { by, vol, week } = s.since;
  const cause =
    by === "level"
      ? `4주 평균 거래량이 평소의 ${vol.toFixed(1)}배로 폭발`
      : by === "weeks"
        ? `거래량이 평소의 ${c.volUp}배를 넘는 주가 ${c.upWeeks}번 이상`
        : "거래량 증가";
  return `${md(week)} 주까지 ${cause}한 뒤 ${flow} 흐름이 이어지고 있습니다.${month}`.replace("번 이상한 뒤", "번 이상 나온 뒤");
}

/** AI 의 문장 앞에 붙이는 실제 수치 (지침 5번) */
const measured = (s: Signal) => (s.month ? `최근 한 달(${md(s.month.from)}~${md(s.month.to)}) 주가 ${rate(s.month.change)}, 거래량 전 달의 ${s.month.vol.toFixed(2)}배. ` : "");

/** 그 회사의 중대한 문제. ETF 의 뉴스는 시장 전체 검색이라 남의 회사 일이 섞이므로 보지 않는다. */
export function severeNews(item: Facts, c: Config) {
  if (kindOf(item.name) === "etf" && !isCompany(item.name)) return undefined;
  const key = item.name.replace(/\(.*?\)|\s[A-C]$/g, "").replace(/\s/g, "");
  const hits = item.news.filter((n) => n.title.replace(/\s/g, "").includes(key) && c.severeWords.some((w) => n.title.includes(w)));
  return hits.length >= 2 ? hits[0] : undefined;
}

/** STRATEGY.md 3-1장. 위에 있는 상황이 먼저이고, 해당이 없으면 단계를 따른다. */
export function decide(item: Facts, s: Signal, events: MarketEvent[], c: Config, before?: Call | null): Call {
  const country = countryOf(item.name, item.market);
  const up = s.phase[0] === "A";
  const make = (action: Action, rule: string, why: string, short = why): Call => ({ action, rule, why, short, week: s.week });
  // 미국의 공습(strike)은 알리기만 하고 타이밍은 바꾸지 않는다 (STRATEGY.md)
  const major = events.filter((e) => e.type === "major" && !e.strike);

  const hit = major.find((e) => e.country === country);
  if (hit) return make("매도", "X-MAJOR", `${NATION[country]}에 중대한 변수(${monthDay(hit.since)}부터)가 생겨 단계(${s.phase})보다 앞서 매도타이밍입니다.`);

  if (severeNews(item, c)) return make("매도", "X-SEVERE", `회사에 중대한 문제를 알리는 뉴스가 나와 단계(${s.phase})보다 앞서 매도타이밍입니다.`);

  // 한 번 확인된 영향은 사건이 끝날 때까지 유지해 하루하루 뒤집히지 않게 한다
  // 다른 나라로 번지는 영향은 일어난 뒤 4주까지만 본다 (전쟁이 길어져도 계속 팔라고 하지 않는다)
  const shock = major.filter((e) => Date.now() - Date.parse(e.since) < 28 * 86400e3);
  if (shock.length && (before?.rule === "X-SPILL" || (s.move5 <= -c.spillDrop && s.below20))) {
    return make("매도", "X-SPILL", `${NATION[shock[0].country]}의 중대한 변수 뒤에 이 종목도 꺾여(20일 평균 아래) 매도타이밍입니다.`);
  }

  // 미국의 금리 결정은 한국에도 미친다. 자기 나라 결정이 있으면 그것이 먼저다
  const rate = events.find((e) => e.type !== "major" && e.country === country) ?? (country === "KR" ? events.find((e) => e.type !== "major" && e.country === "US") : undefined);
  if (rate?.type === "cut") return make("매수", "X-RATE-CUT", `${NATION[rate.country]}이 금리를 내려(${monthDay(rate.since)}) 단계(${s.phase})보다 앞서 매수타이밍입니다.`);

  const week = s.weeks[s.weeks.length - 1];
  if (up && week && week.vol >= c.volBurst && week.change >= c.spikeMove) {
    return make("매도", "X-SPIKE", `한 주 만에 거래량이 평소의 ${week.vol.toFixed(1)}배로 터지며 ${week.change.toFixed(0)}% 올라 좋지 않은 징조라 매도타이밍입니다.`);
  }

  // 뉴스 반응 규칙은 한 번 켜지면 그 주 동안 유지한다
  const keep = (rule: string) => before?.rule === rule && before.week === s.week;
  const count = (words: string[]) => item.news.filter((n) => words.some((w) => n.title.toLowerCase().includes(w))).length;
  const good = count(c.eventGood);
  const bad = count(c.eventBad);
  if ((s.phase === "A2" || s.phase === "A3") && (keep("X-GOOD-FLAT") || (good >= c.reactionNews && bad === 0 && s.move5 <= -c.reactionDrop))) {
    return make("매도", "X-GOOD-FLAT", `호재가 여럿인데도 주가가 내려 단계(${s.phase})보다 앞서 매도타이밍입니다.`);
  }

  if ((s.phase === "B1" || s.phase === "B2") && (keep("X-BAD-HOLD") || (bad >= c.reactionNews && s.move5 >= 0))) {
    return s.phase === "B2"
      ? make("매수", "X-BAD-HOLD", "악재가 여럿인데도 내리지 않아 바닥이 가깝다고 보고 매수타이밍입니다.")
      : make("기다림", "X-BAD-HOLD", "단계(B1)는 매도지만 악재에도 내리지 않아 팔지 않고 기다립니다.");
  }

  // AI 가 확률까지 답했으면 AI 의 근거 문장을 보여준다. 지침의 순서 때문에 단계를 달리 두었으면 그 사실을 말한다
  const byAi = !s.ai?.now ? undefined : s.ai.phase === s.phase ? s.ai.reason : `AI는 ${s.ai.phase}로 봤지만 지침의 순서에 맞춰 ${s.phase}로 둡니다. ${measured(s)}`.trim();

  if (s.ai && s.math && s.phase !== s.math) {
    return make(s.action, `AI-${s.phase}`, `${measured(s)}${s.ai.reason} (수학 계산 ${s.math}, AI 판단 ${s.phase}: AI 판단을 따릅니다)`, byAi ?? `수학 계산은 ${s.math}, AI 판단은 ${s.phase}라 AI를 따랐습니다. ${measured(s)}`.trim());
  }
  return make(s.action, `C-${s.phase}`, phaseWhy(s, c), byAi ?? phaseShort(s, c));
}
