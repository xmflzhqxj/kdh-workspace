/**
 * 예측과 실제의 기록 (STRATEGY.md 13장). 분석이 끝난 뒤 조금씩 한다(서버 제한 60초).
 * - 주마다: 과거 전체로 다시 채점하고(섞는 비율을 고른다) 지금 예측을 만든다. 새 주의 예측은 pred:주 에 한 번만 적고 고치지 않는다.
 * - 분석마다: 실적발표·금리 변경 뒤의 움직임을 몇 종목씩 읽는다 (30일마다 새로).
 * KB 값(수량·금액·시세)은 쓰지 않는다. 가격은 모두 Yahoo 다.
 */
import { advance, causeWeeks, estimator, phaseOf, runsOf, signalStates, tune, addWeeks, type Open, type Outcome, type Profile, type Run, type Tuning } from "./agent";
import { db } from "./db";
import { completeWeeks, countryOf, RULE } from "./engine";
import { backtest, forecasts, grade, lookback, paper, series, type Forecast, type Live, type Paper, type Past, type Point, type Prediction, type Score } from "./forecast";
import { kstDay, daysUntil } from "./insight";
import { fetchSeries } from "./market";
import { fedDates, indexOf, react, type Reaction } from "./reaction";
import { addMajors, addRates, measure, surprise, trackEarnings, trackRates, type RateEntry, type Tracked, type Watch as RateWatch } from "./track";
import type { Config } from "./strategy";
import type { Item, MarketEvent, News, Phase, WeekBar } from "./types";
import { isCompany, kindOf } from "./universe";
import type { Entry } from "./calendar";

export interface Learned {
  week: string;
  at: string;
  weight: number;
  from: string; // 과거 채점에 쓴 가장 이른 주
  scores: Score[];
  paper: Paper;
  live: Live;
  now: Record<string, Forecast>;
  past?: Record<string, Past[]>; // 지난 시점의 예측을 다시 계산한 것
  tuning?: Tuning;
  rule?: number; // 계산에 쓴 판정 기준
  score?: Scorecard;
  seen?: string[]; // 계산을 시도한 종목 (자료가 짧아 예측이 없는 것 포함)
}

/** 앱이 실제로 낸 매수·매도타이밍. 시장 때문에 바뀐 것만 (판정 기준을 고쳐 바뀐 것은 뺀다) */
export interface Called {
  symbol: string;
  week: string; // 판단에 쓴 마지막 완료 주
  action: "매수" | "매도";
  phase: Phase;
  rule: string;
}
/** 신호 종류(단계 또는 특수 상황) → 기간별 [건수, 맞은 수, 전체 종목 평균보다 더 움직인 %의 합] */
export type Scorecard = Record<string, [number, number, number][]>;

export const SCORE_WEEKS = [4, 13, 26] as const;

/** 매수는 그 뒤 전체 종목 평균보다 더 올랐으면, 매도는 덜 올랐으면 맞은 것으로 센다 */
function scorecard(calls: Called[], points: Map<string, Point[]>): Scorecard {
  const at = new Map([...points].map(([s, p]) => [s, new Map(p.map((x, k) => [x.w, k]))]));
  const usual = new Map<string, number | null>();
  const average = (week: string, h: number) => {
    const key = `${week}:${h}`;
    if (!usual.has(key)) {
      const moves = [...points].flatMap(([s, p]) => {
        const k = at.get(s)!.get(week);
        return k != null && p[k + h] ? [p[k + h].c / p[k].c - 1] : [];
      });
      usual.set(key, moves.length ? moves.reduce((a, b) => a + b, 0) / moves.length : null);
    }
    return usual.get(key)!;
  };
  const out: Scorecard = {};
  for (const call of calls) {
    const name = call.rule.startsWith("X-") ? `특수 ${call.action}` : `${call.phase} ${call.action}`;
    const row = (out[name] ??= SCORE_WEEKS.map(() => [0, 0, 0] as [number, number, number]));
    const p = points.get(call.symbol);
    const k = at.get(call.symbol)?.get(call.week);
    SCORE_WEEKS.forEach((h, n) => {
      const base = k == null ? null : average(call.week, h);
      if (!p || k == null || base == null || !p[k + h]) return; // 아직 그 날이 오지 않았다
      const excess = p[k + h].c / p[k].c - 1 - base;
      row[n][0]++;
      row[n][1] += Number(call.action === "매수" ? excess > 0 : excess < 0);
      row[n][2] += excess * 100;
    });
  }
  return out;
}

/** 종목마다 하나. 목록에서 빠지면 active 만 끄고 남겨 둔다 (다시 들어오면 이어 쓴다) */
export interface Agent {
  name: string;
  active: boolean;
  profile: Profile | null;
  open: Open | null;
  log: Outcome[];
  events: Tracked[];
}
export type Agents = Record<string, Agent>;

/** 개별 회사 주식만 (ETF 제외) */
const single = (i: Item) => i.kind === "stock" || isCompany(i.name);

const BATCH = 4;
const STALE = 30 * 86400e3;

async function load(items: Item[], c: Config) {
  const out = new Map<string, { ticker: string; points: Point[] }>();
  for (let at = 0; at < items.length; at += 8) {
    await Promise.all(
      items.slice(at, at + 8).map(async (i) => {
        const stored = await db.get<{ ticker: string; weeks: WeekBar[] }>(`hist:${i.symbol}`);
        if (stored) out.set(i.symbol, { ticker: stored.ticker, points: series(completeWeeks(stored.weeks, i.market), c) });
      }),
    );
  }
  return out;
}

/** 지난 예측을 채점할 때는 목록에서 빠진 종목도 읽는다 (남은 것만 세면 결과가 좋아 보인다) */
const marketOf = (symbol: string) => (/^\d{4}$/.test(symbol) ? "JP" : /^\d[0-9A-Z]{5}$/.test(symbol) ? "KR" : "US");

/** 종목별 기록을 갱신한다: 기간 추측을 다시 만들고, 바뀐 단계는 맞았는지 적는다 */
async function profiles(items: Item[], loaded: Map<string, { ticker: string; points: Point[] }>, reset: boolean) {
  const react = (await db.get<Record<string, Reaction>>("react")) ?? {};
  const fed = ((await db.get<{ date: string }[]>("fed_dates")) ?? []).map((f) => f.date);
  const symbols = items.filter((i) => single(i) && loaded.get(i.symbol)?.points.length).map((i) => i.symbol);
  const phase: Run[] = [];
  const signal: Run[] = [];
  symbols.forEach((s, k) => {
    const points = loaded.get(s)!.points;
    phase.push(...runsOf(points, points.map(phaseOf), k, causeWeeks([...(react[s]?.dates ?? []), ...fed])));
    signal.push(...runsOf(points, signalStates(points), k));
  });
  const tuning = tune(phase);
  const guessPhase = estimator(phase, tuning);
  const guessSignal = estimator(signal, { weight: tuning.weight, censor: false });

  const agents = (await db.get<Agents>("agents")) ?? {};
  for (const a of Object.values(agents)) a.active = false;
  symbols.forEach((s, k) => {
    const points = loaded.get(s)!.points;
    const now = points[points.length - 1];
    const g = guessPhase(k, now.phase, now.age);
    const mine = phase.filter((r) => r.stock === k && r.state === now.phase && r.next);
    const states = signalStates(points);
    const last = states[states.length - 1];
    let since = points.length - 1;
    while (since > 0 && states[since - 1] === last) since--;
    const other = last ? guessSignal(k, last, points.length - since) : null;
    const at = (weeks: number) => addWeeks(now.w, weeks);
    const profile: Profile | null = g && {
      phase: now.phase,
      since: points[points.length - now.age]?.w ?? now.w,
      age: now.age,
      next: g.next.slice(0, 3),
      from: at(g.from),
      mid: at(g.mid),
      to: at(g.to),
      runs: mine.length,
      excused: mine.filter((r) => r.cause).length,
      signal: other && { last, from: at(other.from), mid: at(other.mid), to: at(other.to) },
    };
    const agent = (agents[s] ??= { name: "", active: true, profile: null, open: null, log: [], events: [] });
    agent.name = items.find((i) => i.symbol === s)!.name;
    agent.active = true;
    agent.profile = profile;
    if (reset) agent.open = null; // 기준이 바뀌어 달라진 단계를 지난 추측의 결과로 적지 않는다
    if (profile) {
      const step = advance(agent.open, profile, points);
      agent.open = step.open;
      if (step.done) agent.log.push(step.done);
    }
  });
  await db.set("agents", agents);
  return tuning;
}

/** 분석 때마다: 특별한 이유와 일정 뉴스를 적고, 일정의 움직임을 몇 건씩 잰다 */
async function observe(items: Item[], macro: News[]) {
  const agents = (await db.get<Agents>("agents")) ?? {};
  const before = JSON.stringify(agents);
  const today = kstDay();
  const events = (await db.get<MarketEvent[]>("events")) ?? [];
  const watch = (await db.get<RateWatch>("rate_watch")) ?? {};
  const log = (await db.get<RateEntry[]>("rate_log")) ?? [];
  const seen = JSON.stringify(watch);
  const added = trackRates(watch, log, macro, events);
  if (JSON.stringify(watch) !== seen) await db.set("rate_watch", watch);
  if (added.length) await db.set("rate_log", [...log, ...added]);

  for (const i of items) {
    const a = agents[i.symbol];
    if (!a?.active) continue;
    const country = countryOf(i.name, i.market);
    trackEarnings(a.events, i, today);
    addRates(a.events, added, country);
    addMajors(a.events, events, country, today);
    a.events = a.events.filter((e) => !e.date || daysUntil(today, e.date) < 1100); // 3년까지만 둔다
    if (!a.open) continue;
    const reasons = [
      i.call?.rule.startsWith("X-") && i.call.rule !== "X-SPIKE" ? i.call.rule : "",
      i.schedule && Math.abs(daysUntil(i.schedule.date, today)) <= 7 ? `실적발표 ${i.schedule.date}` : "",
      ...added.filter((e) => e.type !== "hold" && (e.country === country || e.country === "US")).map((e) => `금리 변경 ${e.since.slice(0, 10)}`),
    ].filter(Boolean);
    a.open.reasons = [...new Set([...a.open.reasons, ...reasons])];
  }

  // 일정의 움직임은 하루 한 번, 한 번의 분석에 다섯 종목까지
  const due = Object.entries(agents)
    .filter(([, a]) => a.events.some((e) => !e.done && e.date && e.checked !== today))
    .slice(0, 5);
  if (due.length) {
    const calendar = (await db.get<Record<string, Entry>>("calendar")) ?? {};
    const indexes = new Map<string, Promise<{ date: string; close: number }[]>>();
    await Promise.all(
      due.map(async ([symbol, a]) => {
        const open = a.events.filter((e) => !e.done && e.date && e.checked !== today);
        try {
          const stored = await db.get<{ ticker: string }>(`hist:${symbol}`);
          if (!stored) return;
          const market = marketOf(symbol);
          const name = indexOf(stored.ticker, market);
          if (!indexes.has(name)) indexes.set(name, fetchSeries(name, "1y").then((s) => s.bars));
          const [data, index] = await Promise.all([fetchSeries(stored.ticker, "1y"), indexes.get(name)!]);
          for (const e of open) {
            measure(e, data.bars, index, market, today);
            if (e.date! < today) surprise(e, calendar[symbol]?.history);
          }
        } catch {
          for (const e of open) e.checked = today; // 내일 다시
        }
      }),
    );
  }
  if (JSON.stringify(agents) !== before) await db.set("agents", agents);
}

async function weekly(items: Item[], c: Config, week: string) {
  const loaded = await load(items, c);
  const symbols = [...loaded.keys()];
  const all = symbols.map((s) => loaded.get(s)!.points);
  const test = backtest(all);
  const now = forecasts(all, test.weight);
  const reset = (await db.get<Learned>("learn"))?.rule !== RULE;
  // 기준이 바뀌면 이번 주 예측을 새 기준으로 다시 적는다 (옛 기준의 것은 어차피 채점에서 빠진다)
  if (reset) await db.set("pred_weeks", []);
  const weeks = (await db.get<string[]>("pred_weeks")) ?? [];
  // 판정 기준이 바뀌기 전의 예측은 지금 기준의 단계와 견줄 수 없어 채점에서 뺀다
  const rows = (await Promise.all(weeks.map((w) => db.get<Prediction[]>(`pred:${w}`)))).flatMap((r) => r ?? []).filter((r) => (r.rule ?? 4) === RULE);
  const gone = [...new Set(rows.map((r) => r.symbol))].filter((s) => !loaded.has(s));
  const rest = await load(gone.map((symbol) => ({ symbol, market: marketOf(symbol) }) as Item), c);
  const tuning = await profiles(items, loaded, reset);
  const calls = (await db.get<Called[]>("calls")) ?? [];
  const lost = [...new Set(calls.map((x) => x.symbol))].filter((s) => !loaded.has(s) && !rest.has(s));
  const more = await load(lost.map((symbol) => ({ symbol, market: marketOf(symbol) }) as Item), c);
  const score = scorecard(calls, new Map([...loaded, ...rest, ...more].map(([s, v]) => [s, v.points])));
  const past = lookback(all, test.weight);
  const learned: Learned = {
    past: Object.fromEntries(symbols.map((s, k) => [s, past[k]])),
    tuning,
    rule: RULE,
    score,
    seen: items.map((i) => i.symbol),
    week,
    at: new Date().toISOString(),
    weight: test.weight,
    from: test.from,
    scores: test.scores,
    paper: paper(all),
    live: grade(rows, new Map([...loaded, ...rest].map(([s, v]) => [s, v.points]))),
    now: Object.fromEntries(symbols.flatMap((s, k) => (now[k] ? [[s, now[k]]] : []))),
  };
  await db.set("learn", learned);
  return learned;
}

/** 이번 주 예측을 남긴다. AI 판단이 대부분 붙을 때까지(늦어도 그 주 수요일까지) 기다린다 */
async function record(items: Item[], learned: Learned) {
  const weeks = (await db.get<string[]>("pred_weeks")) ?? [];
  if (weeks.includes(learned.week)) return;
  const fresh = items.filter((i) => i.signal?.week === learned.week && learned.now[i.symbol]);
  if (fresh.length < items.length * 0.8) return;
  const monday = Date.parse(`${learned.week.slice(0, 4)}-${learned.week.slice(4, 6)}-${learned.week.slice(6, 8)}T00:00:00Z`);
  if (process.env.GEMINI_API_KEY && fresh.filter((i) => i.signal!.ai).length < fresh.length * 0.8 && Date.now() < monday + 9 * 86400e3) return;
  const rows: Prediction[] = fresh.map((i) => ({
    symbol: i.symbol,
    week: learned.week,
    rule: RULE,
    phase: i.signal!.phase,
    math: i.signal!.math ?? i.signal!.phase,
    action: i.call?.action ?? i.signal!.action,
    price: i.signal!.price,
    ai: i.signal!.ai?.w4 && i.signal!.ai.w13 ? { w4: i.signal!.ai.w4, w13: i.signal!.ai.w13 } : undefined,
    odds: learned.now[i.symbol].odds.map((o) => {
      const p = Math.max(...o.probs);
      return { h: o.h, top: (["A1", "A2", "A3", "B1", "B2", "B3"] as const)[o.probs.indexOf(p)], p: Math.round(p * 100) / 100, up: Math.round(o.up * 100) / 100 };
    }),
  }));
  await db.set(`pred:${learned.week}`, rows);
  await db.set("pred_weeks", [...weeks, learned.week]);
}

/** 한 달에 한 번, 채점된 신호가 있으면 성적을 알림 목록에 적는다. 규칙은 스스로 바꾸지 않는다 */
async function review(learned: Learned) {
  const lines = Object.entries(learned.score ?? {}).flatMap(([name, rows]) => {
    const [n, hit] = rows[1][0] ? rows[1] : rows[0];
    return n ? [`${name}: ${rows[1][0] ? 13 : 4}주 뒤 ${n}건 중 ${hit}건 맞음`] : [];
  });
  if (lines.length) await db.addAlert(`review:${kstDay().slice(0, 7)}`, "이번 달 신호 성적", lines.join("\n"));
}

async function reactions(items: Item[]) {
  const saved = (await db.get<Record<string, Reaction>>("react")) ?? {};
  // 처음 보는 종목부터. 발표일이 빠진 예전 기록도 다시 읽는다
  const due = items
    .filter((i) => single(i) && (!saved[i.symbol]?.dates || !saved[i.symbol].shocks || Date.now() - Date.parse(saved[i.symbol].at) > STALE))
    .sort((a, b) => Number(!!saved[a.symbol]) - Number(!!saved[b.symbol]))
    .slice(0, BATCH);
  if (!due.length) return;
  // FRED 가 안 닿을 때가 있다. 저장해 둔 날짜를 쓰고, 그것도 없으면 금리 쪽만 비워 두고 내일 다시 읽는다
  const fetched = await fedDates().catch(() => null);
  if (fetched) await db.set("fed_dates", fetched);
  const fed = fetched ?? (await db.get<Awaited<ReturnType<typeof fedDates>>>("fed_dates")) ?? [];
  // 저장해 둔 날짜 뒤의 변경은 앱이 뉴스로 알아챈 것으로 잇는다
  if (!fetched) {
    let added = false;
    for (const e of (await db.get<MarketEvent[]>("events")) ?? []) {
      if (e.country !== "US" || e.type === "major" || e.ignored) continue;
      const date = e.since.slice(0, 10).replace(/-/g, "");
      if (fed.length && date > String(Number(fed[fed.length - 1].date) + 7)) {
        fed.push({ type: e.type, date });
        added = true;
      }
    }
    if (added) await db.set("fed_dates", fed);
  }
  const calendar = (await db.get<Record<string, Entry>>("calendar")) ?? {};
  const indexes = new Map<string, Promise<{ date: string; close: number }[]>>();
  await Promise.all(
    due.map(async (i) => {
      const stored = await db.get<{ ticker: string }>(`hist:${i.symbol}`);
      if (!stored) return;
      try {
        saved[i.symbol] = await react(i.symbol, stored.ticker, i.market as "KR" | "US" | "JP", calendar[i.symbol]?.past ?? [], fed, indexes);
        if (!fed.length) saved[i.symbol].at = new Date(Date.now() - STALE + 86400e3).toISOString();
      } catch {
        // 못 읽으면 내일 다시 (한 종목이 계속 앞자리를 막지 않게)
        const old = saved[i.symbol];
        saved[i.symbol] = { earnings: old?.earnings ?? {}, lastEarnings: old?.lastEarnings ?? null, fed: old?.fed ?? {}, dates: old?.dates ?? [], shocks: old?.shocks ?? [], at: new Date(Date.now() - STALE + 86400e3).toISOString() };
      }
    }),
  );
  await db.set("react", saved);
}

export async function learn(items: Item[], c: Config, macro: News[] = []) {
  const week = items.reduce((max, i) => (i.signal && i.signal.week > max ? i.signal.week : max), "");
  if (week) {
    let learned = await db.get<Learned>("learn");
    // 새 주가 되었거나 처음 보는 종목(Top 10 교체, 새 관심)이 있으면 과거 전체로 바로 계산한다
    if (learned?.week !== week || learned.rule !== RULE || !learned.seen || !learned.past || items.some((i) => i.signal && !learned!.seen!.includes(i.symbol))) learned = await weekly(items, c, week);
    await record(items, learned);
    await review(learned);
  }
  await observe(items, macro);
  await reactions(items);
}
