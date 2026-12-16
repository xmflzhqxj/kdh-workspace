/**
 * 예측과 실제의 기록 (STRATEGY.md 13장). 분석이 끝난 뒤 조금씩 한다(서버 제한 60초).
 * - 주마다: 과거 전체로 다시 채점하고(섞는 비율을 고른다) 지금 예측을 만든다. 새 주의 예측은 pred:주 에 한 번만 적고 고치지 않는다.
 * - 분석마다: 실적발표·금리 변경 뒤의 움직임을 몇 종목씩 읽는다 (30일마다 새로).
 * KB 값(수량·금액·시세)은 쓰지 않는다. 가격은 모두 Yahoo 다.
 */
import { db } from "./db";
import { completeWeeks, RULE } from "./engine";
import { backtest, forecasts, grade, paper, series, type Forecast, type Live, type Paper, type Point, type Prediction, type Score } from "./forecast";
import { fedDates, react, type Reaction } from "./reaction";
import type { Config } from "./strategy";
import type { Item, MarketEvent, WeekBar } from "./types";
import { isCompany } from "./universe";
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
}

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

async function weekly(items: Item[], c: Config, week: string) {
  const loaded = await load(items, c);
  const symbols = [...loaded.keys()];
  const all = symbols.map((s) => loaded.get(s)!.points);
  const test = backtest(all);
  const now = forecasts(all, test.weight);
  const weeks = (await db.get<string[]>("pred_weeks")) ?? [];
  // 판정 기준이 바뀌기 전의 예측은 지금 기준의 단계와 견줄 수 없어 채점에서 뺀다
  const rows = (await Promise.all(weeks.map((w) => db.get<Prediction[]>(`pred:${w}`)))).flatMap((r) => r ?? []).filter((r) => (r.rule ?? 4) === RULE);
  const learned: Learned = {
    week,
    at: new Date().toISOString(),
    weight: test.weight,
    from: test.from,
    scores: test.scores,
    paper: paper(all),
    live: grade(rows, new Map(symbols.map((s, k) => [s, all[k]]))),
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
    odds: learned.now[i.symbol].odds.map((o) => {
      const p = Math.max(...o.probs);
      return { h: o.h, top: (["A1", "A2", "A3", "B1", "B2", "B3"] as const)[o.probs.indexOf(p)], p: Math.round(p * 100) / 100, up: Math.round(o.up * 100) / 100 };
    }),
  }));
  await db.add(`pred:${learned.week}`, rows);
  await db.set("pred_weeks", [...weeks, learned.week]);
}

async function reactions(items: Item[]) {
  const saved = (await db.get<Record<string, Reaction>>("react")) ?? {};
  const due = items.filter((i) => (i.kind === "stock" || isCompany(i.name)) && (!saved[i.symbol] || Date.now() - Date.parse(saved[i.symbol].at) > STALE)).slice(0, BATCH);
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
        saved[i.symbol] = { earnings: old?.earnings ?? {}, lastEarnings: old?.lastEarnings ?? null, fed: old?.fed ?? {}, at: new Date(Date.now() - STALE + 86400e3).toISOString() };
      }
    }),
  );
  await db.set("react", saved);
}

export async function learn(items: Item[], c: Config) {
  const week = items.reduce((max, i) => (i.signal && i.signal.week > max ? i.signal.week : max), "");
  if (week) {
    let learned = await db.get<Learned>("learn");
    // 새 주가 되었거나, 그 사이 새 종목이 생겼으면 다시 계산한다
    if (learned?.week !== week || items.some((i) => i.signal && !learned!.now[i.symbol] && Date.now() - Date.parse(learned!.at) > 6 * 3600e3)) learned = await weekly(items, c, week);
    await record(items, learned);
  }
  await reactions(items);
}
