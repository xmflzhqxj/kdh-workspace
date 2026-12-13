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
  let stageNow: 1 | 2 | 3 = 1;
  let since: Signal["since"] = { week: weeks[0].w, vol: 1 };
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
    const now = avg(r);
    // 늘었다·줄었다는 전 달(그 전 4주)과 견줘서 본다
    const mom = avg(vol.slice(k - 3, k + 1)) / (avg(vol.slice(k - 7, k - 3)) || 1);
    // 폭발한 주가 하나뿐이고 나머지가 평소 수준이면 3이 아니라 2로 본다 (쌓인 거래량만 인정)
    const burst = Math.max(...r) >= c.volBurst;
    // 어떤 조건으로 올랐는지와 그 숫자를 남긴다. 이유 문장은 그 숫자를 그대로 말한다
    const burst3 = burst && r.filter((x) => x >= c.volUp).length >= 2;
    const mom3 = mom >= c.volBurst && now >= c.volUp;
    stageNow = burst3 || mom3 ? 3 : burst || now >= c.volUp || (mom >= c.volRising && now >= c.volLow) ? 2 : 1;
    // B3(매수)는 4주 평균이 평소의 b3Avg 배가 될 때까지 B2 에 둔다
    const b3 = !up && now >= c.b3Avg;
    if (!up && stageNow === 3 && !b3) stageNow = 2;
    else if (b3) stageNow = 3;
    if (up !== wasUp || stageNow > stage) {
      const peak = r.indexOf(Math.max(...r));
      since = b3
        ? { week: weeks[k].w, vol: now, by: "level" }
        : burst3 || (burst && !mom3)
          ? { week: weeks[k - 3 + peak].w, vol: r[peak], by: "burst" }
          : mom3 || now < c.volUp
            ? { week: weeks[k].w, vol: mom, by: "mom" }
            : { week: weeks[k].w, vol: now, by: "level" };
    }
    stage = up === wasUp ? Math.max(stage, stageNow) : stageNow;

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
  return { phase, prevPhase, weeksIn, week: weeks[k].w, weeks: recent, flow, stageNow, since, month, action: actionFor(phase, weeksIn, c) };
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
    const volume = !m ? "거래량이 적은" : m.vol >= c.volRising ? "로 늘었지만 평소보다 적은" : m.vol <= 1 / c.volRising ? "로 줄어든" : "로 늘지 않은";
    if (still) return `${head}. ${still} ${tail}.`;
    return `${head}${m ? "" : "이 "}${volume} ${flow} 흐름이라 ${tail}.`;
  }
  // 숫자는 내려오지 않으므로, 지금이 아니라 그 숫자가 된 주를 근거로 말한다
  const { by, vol, week } = s.since;
  const x = vol.toFixed(by === "mom" ? 2 : 1);
  const rose = level === 3 ? "폭발한" : "늘어난";
  const cause =
    by === "mom"
      ? `${md(week)} 주까지 4주 거래량이 그 전 4주의 ${x}배로 ${rose}`
      : by === "level"
        ? `${md(week)} 주까지 4주 거래량이 평소의 ${x}배로 ${rose}`
        : `${md(week)} 주에 거래량이 평소의 ${x}배로 ${rose}`;
  return `${head}이며, ${cause} 뒤 ${still ? `${still} ` : `${flow} 흐름이 이어져 `}${tail}.`;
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
  const make = (action: Action, rule: string, why: string): Call => ({ action, rule, why, week: s.week });
  const major = events.filter((e) => e.type === "major");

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

  if (s.ai && s.math && s.phase !== s.math) {
    return make(s.action, `AI-${s.phase}`, `${measured(s)}${s.ai.reason} (수학 계산 ${s.math}, AI 판단 ${s.phase}: AI 판단을 따릅니다)`);
  }
  return make(s.action, `C-${s.phase}`, phaseWhy(s, c));
}
