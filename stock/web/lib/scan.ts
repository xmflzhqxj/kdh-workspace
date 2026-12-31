import { opinion } from "./ai";
import { chanceLine, headline } from "./brief";
import { readCalendar } from "./calendar";
import { db } from "./db";
import { exchangeOf, type Pending } from "./digest";
import { flush } from "./notify";
import { countryOf, decide, RULE, severeNews, shown } from "./engine";
import type { Called, Learned } from "./learn";
import { active, readEvents } from "./events";
import { closesCache, readSignal } from "./history";
import { openNow } from "./clock";
import { urgentOf, sendUrgent } from "./urgent";
import { readHolders } from "./holders";
import { crossCheck } from "./judge";
import type { Reaction } from "./reaction";
import { kbSession, type KbSession } from "./kb";
import { factorsFor, listed, prune } from "./insight";
import { fetchSeries } from "./market";
import { fetchNews } from "./news";
import { loadStrategy, type Config } from "./strategy";
import type { Action, Item, MarketEvent, News, Position, Signal, Snapshot, Trend, Watch } from "./types";
import { moveSold } from "./sold";
import { screen } from "./turnaround";
import { isCompany, kindOf, top10 } from "./universe";

const INDICES = [["^KS11", "코스피"], ["^GSPC", "S&P500"], ["^IXIC", "나스닥"]] as const;
const MACRO = ["기준금리 결정", "전쟁 휴전 증시", "정부 정책 발표 증시", "국제 유가 증시"];
const HOUR = 3600e3;
const BUDGET = 20; // 한 번에 차트를 새로 읽는 관심·Top10 종목 수
const NEWS_BUDGET = 6;

/** "12월 14일(월) 10:30 기준" */
const stamp = () =>
  `${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} 기준`;
const bars = (phase: string) => "■".repeat(Number(phase[1])) + "□".repeat(3 - Number(phase[1]));
const NATION = { KR: "한국", US: "미국", JP: "일본", OTHER: "해외" } as const;
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
const age = (iso: string | undefined) => (iso ? Date.now() - Date.parse(iso) : Infinity);
const today = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10);

/** 알림을 어디까지 보냈는지. 종목마다 하나. */
interface Told {
  action: Action;
  owned: boolean;
  week: string;
  price: number;
  followed?: boolean;
  call?: string; // 가진 것과 상관없는 판단. 실제로 낸 신호를 적는 데 쓴다
}

/** 동시에 몇 개씩만 (Yahoo 요청 제한) */
async function pool<T>(list: T[], size: number, task: (x: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < list.length) await task(list[next++]); }));
}

const blank = (w: Watch): Position => ({ symbol: w.symbol, name: w.name, market: w.market, exch: w.exch, qty: 0, avgPrice: null, price: null, valueKrw: 0, costKrw: 0 });

/** STRATEGY.md 5-1장: 지속되는 상승장·하락장에서 인내할지 팔지 */
function judgeTrend(item: Item, dir: "up" | "down", c: Config, since: string): Trend {
  const bad = !!severeNews(item, c);
  const verdict = dir === "down" ? (bad ? "바로 팔지 검토" : "인내") : bad ? "팔지 검토" : "보유 유지";
  return { dir, verdict, since, rule: `T-${dir === "down" ? "DOWN" : "UP"}-${bad ? "SELL" : "HOLD"}` };
}

/** 타이밍은 바꾸지 않고, 눌렀을 때 함께 확인할 것만 모은다 (STRATEGY.md 5장) */
function cautionsFor(item: Item, c: Config, snap: Pick<Snapshot, "macroNews" | "oil" | "rate">, events: MarketEvent[], total: number) {
  const out: string[] = [];
  const severe = severeNews(item, c);
  if (severe) out.push(`중대한 뉴스: ${severe.title}`);
  const country = countryOf(item.name, item.market);
  for (const e of events) {
    if (e.type === "hike" && (e.country === country || (country === "KR" && e.country === "US"))) out.push(`${NATION[e.country]}이 금리를 올렸습니다. 부담이지만 예상된 인상은 주가가 먼저 오를 수 있어 이것만 보고 팔지는 않습니다`);
    if (e.type === "major") out.push(`중대한 변수 뉴스: ${e.title}`);
  }
  if (snap.oil && Math.abs(snap.oil.change) >= c.oilMovePct) out.push(`국제 유가가 4주 동안 ${signed(snap.oil.change)} 움직였습니다`);
  const usExposed = item.market === "US" || (item.kind === "etf" && /미국|S&P|나스닥|다우/.test(item.name));
  if (usExposed && snap.rate && Math.abs(snap.rate.change) >= c.rateMovePoint) {
    out.push(`미국 10년물 금리가 3개월 동안 ${snap.rate.change > 0 ? "+" : ""}${snap.rate.change.toFixed(2)}%p ${snap.rate.change > 0 ? "올랐습니다" : "내렸습니다"}`);
  }
  if (total && item.valueKrw / total > c.maxWeight) out.push(`자산의 ${Math.round((item.valueKrw / total) * 100)}%가 이 종목에 있습니다 (분산)`);
  return out;
}

type ScanResult = { alerts: number; failed: number; total: number; kbError?: string; busy?: boolean };

/** 분석은 한 번에 하나만 돈다 (크론·새로고침·앱 복귀가 겹치면 알림 기록을 서로 덮어쓴다). 잠금은 서버 제한(60초)보다 길게 잡아 죽은 잠금도 저절로 풀린다 */
export async function runScan(origin: string): Promise<ScanResult> {
  if (!(await db.lock("scan_lock", 70e3))) return { alerts: 0, failed: 0, total: 0, busy: true };
  try {
    return await scanOnce(origin);
  } finally {
    await db.unlock("scan_lock").catch(() => {});
  }
}

async function scanOnce(origin: string): Promise<ScanResult> {
  const strategy = loadStrategy();
  const c = strategy.config;
  const prev = await db.get<Snapshot>("snapshot");
  const old = new Map(prev?.items?.map((i) => [i.symbol, i]));

  // 1) 보유 종목은 KB 에서. 실패하면 마지막으로 읽은 목록을 유지한다.
  const cached = (await db.get<Position[]>("positions")) ?? [];
  let kb: KbSession | null = null;
  let positions = cached.filter((p) => p.market !== "FUND");
  let kbError: string | undefined;
  try {
    kb = await kbSession();
    positions = await kb.positions();
    // live 는 화면이 켜자마자 그리는 값이다. 분석 때 읽은 잔고도 남겨 두어야 덜 묵는다
    await Promise.all([db.set("positions", positions), db.set("live", { positions, at: new Date().toISOString() })]);
  } catch (e) {
    kbError = (e as Error).message;
  }
  const has = (symbol: string) => positions.some((p) => p.symbol === symbol);

  // 2) 관심 종목. 다 판 종목은 관심으로 옮겨 매수 타이밍을 계속 본다.
  let watch = (await db.get<Watch[]>("watch")) ?? [];
  if (!kbError) {
    const live = await db.get<{ positions: Position[] }>("live"); // 홈에서 마지막으로 읽은 잔고에만 있던 종목도 챙긴다
    watch = (await moveSold(positions, [cached, live?.positions])) ?? watch;
  }

  // 3) 미국 시가총액 Top 10 은 하루 한 번
  let top = await db.get<{ day: string; list: Watch[] }>("top10");
  if (kb && top?.day !== today()) {
    try {
      const list = top10(await kb.ranking());
      if (list.length) await db.set("top10", (top = { day: today(), list }));
    } catch {
      /* 어제 목록을 그대로 쓴다 */
    }
  }

  const targets = new Map<string, Position>();
  for (const p of positions) targets.set(p.symbol, p);
  for (const w of [...watch, ...(top?.list ?? [])]) if (!targets.has(w.symbol)) targets.set(w.symbol, blank(w));

  const items: Item[] = [...targets.values()].map((p) => {
    const before = old.get(p.symbol);
    const rank = top?.list.findIndex((w) => w.symbol === p.symbol) ?? -1;
    return {
      ...p,
      kind: kindOf(p.name),
      rank: rank >= 0 ? rank + 1 : undefined,
      group: watch.find((w) => w.symbol === p.symbol)?.group,
      signal: before?.asOf ? before.signal : null,
      call: before?.call,
      asOf: before?.signal && !before.signal.since?.by ? undefined : before?.asOf,
      news: before?.news ?? [],
      newsAt: before?.newsAt,
      newsFailed: before?.newsFailed,
      cautions: [],
      error: before?.error,
    };
  });

  const corrected = (await db.get<number>("rule")) !== RULE;

  // 4) 차트: 보유 종목은 장이 열린 동안 매번(닫힌 시장은 12시간에 한 번), 나머지는 6시간이 지난 것부터
  const owned = items.filter((i) => i.qty > 0);
  const now = Date.now();
  const toRead = owned.filter((i) => corrected || !i.signal?.since || i.error || openNow(i.market, now, 20) || age(i.asOf) > 12 * HOUR);
  const stale = items.filter((i) => i.qty <= 0 && (corrected || !i.signal?.gauge || age(i.asOf) > 6 * HOUR)).sort((a, b) => (a.asOf ?? "").localeCompare(b.asOf ?? "")).slice(0, corrected ? items.length : BUDGET);
  await pool([...toRead, ...stale], 5, async (i) => {
    try {
      i.signal = await readSignal(i.symbol, i.market as Watch["market"], c);
      i.asOf = new Date().toISOString();
      i.error = undefined;
    } catch (e) {
      i.error = (e as Error).message;
      // 못 읽은 종목이 자리를 계속 차지하지 않게 시각은 남긴다
      i.asOf = new Date().toISOString();
    }
  });
  for (const i of items) {
    if (i.signal && i.price) i.signal = { ...i.signal, price: i.price }; // 보유 종목 현재가는 KB 값
    else if (i.signal) i.price = i.signal.price;
  }

  // 4-1) AI 판단: 수학 계산·과거 통계·뉴스·세계 이슈를 함께 주고 단계별 확률을 묻는다. 뉴스와 사건은 직전 분석까지의 것을 쓴다
  const judged = items.filter((i) => i.signal?.since);
  const [learnedBefore, reactions, eventsBefore] = await Promise.all([db.get<Learned>("learn"), db.get<Record<string, Reaction>>("react"), db.get<MarketEvent[]>("events")]);
  const issues = (eventsBefore ?? []).filter((e) => active(e) && !e.strike); // 공습은 단계 판정에 넣지 않는다
  const world = {
    sig: issues.map((e) => `${e.type}:${e.country}:${e.since.slice(0, 10)}`).sort().join(),
    data: {
      세계이슈: issues.map((e) => `${e.type === "major" ? "중대한 변수" : e.type === "cut" ? "금리 인하" : "금리 인상"}(${e.country}) ${e.title}`),
      시장뉴스: (prev?.macroNews ?? []).slice(0, 10).map((n) => n.title),
      미국10년물: prev?.rate,
      국제유가_4주변화pct: prev?.oil?.change,
      지수단계: prev?.markets?.map((m) => `${m.name} ${m.signal.phase}`),
    },
  };
  const targetsForAi = judged.map((i) => {
    const s = i.signal!;
    const before = old.get(i.symbol);
    return {
      symbol: i.symbol,
      name: i.name,
      market: i.market,
      signal: s,
      // 잔고·시세(KB 값)는 넣지 않는다
      context: {
        수학계산: { 단계: s.math ?? s.phase, 단계근접: s.gauge },
        과거통계: learnedBefore?.now[i.symbol]?.odds.filter((o) => o.h <= 13).map((o) => ({ 주뒤: o.h, 확률: o.probs.map((p) => Math.round(p * 100)) })),
        뉴스: i.news.slice(0, 5).map((n) => `${n.tone > 0 ? "호재 " : n.tone < 0 ? "악재 " : ""}${n.title}`),
        실적발표: before?.schedule,
        지난실적때_시장대비: reactions?.[i.symbol]?.earnings.all,
      },
    };
  });
  const cross = await crossCheck(targetsForAi, strategy.text, c, (t) => has(t.symbol), world);
  // 알림 문구에 "4주 뒤" 확률을 쓴다 (AI 답이 없는 종목은 과거 통계)
  for (const i of items) i.forecast = learnedBefore?.now[i.symbol];
  targetsForAi.forEach((t, n) => (judged[n].signal = t.signal));

  // 4-2) 누가 사고파는지 (국내). 보유 종목부터
  const domestic = [...items].filter((i) => i.market === "KR" && i.signal?.since).sort((a, b) => b.qty - a.qty);
  const holders = await readHolders(kb, domestic.map((i) => ({ symbol: i.symbol, week: i.signal!.week })));
  for (const i of domestic) i.signal = { ...i.signal!, holders: holders.get(i.symbol) };

  // 5) 뉴스: 보유는 newsMinutes 마다, 나머지는 오래된 것부터 조금씩
  const queries = (await db.get<Record<string, string>>("news_query")) ?? {};
  const newsTargets = [
    ...owned.filter((i) => age(i.newsAt) >= c.newsMinutes * 60e3),
    ...items.filter((i) => i.qty <= 0 && age(i.newsAt) > 6 * HOUR).sort((a, b) => (a.newsAt ?? "").localeCompare(b.newsAt ?? "")).slice(0, NEWS_BUDGET),
  ];
  await pool(newsTargets, 4, async (i) => {
    const list = await fetchNews(queries[i.symbol] || i.name, c);
    i.newsFailed = list === null;
    i.news = list ?? i.news;
    i.newsAt = new Date().toISOString();
  });

  // 6) 바깥 사정
  const freshMacro = age(prev?.macroAt) >= c.newsMinutes * 60e3;
  const [fx, tnx, oilSeries, macroLists] = await Promise.all([
    fetchSeries("KRW=X").catch(() => null),
    fetchSeries("^TNX").catch(() => null),
    fetchSeries("CL=F").catch(() => null),
    freshMacro ? Promise.all(MACRO.map((q) => fetchNews(q, c, 5))) : null,
  ]);
  const ago = (s: Awaited<ReturnType<typeof fetchSeries>>, days: number) => s.bars[Math.max(0, s.bars.length - days)].close;
  const rate = tnx ? { value: tnx.price, change: tnx.price - ago(tnx, 63) } : null;
  const oil = oilSeries ? { value: oilSeries.price, change: (oilSeries.price / ago(oilSeries, 20) - 1) * 100 } : null;
  const fetched = macroLists?.flatMap((l) => l ?? []) ?? [];
  const macroNews: News[] = fetched.length ? [...new Map(fetched.map((n) => [n.title, n])).values()] : (prev?.macroNews ?? []);
  const markets: Snapshot["markets"] = [];
  for (const [symbol, name] of INDICES) {
    const signal = await readSignal(symbol, "US", c).catch((): Signal | null => null);
    if (signal) markets.push({ symbol, name, signal });
  }

  // 금리 결정·중대한 변수는 30분마다 확인하고, 단계보다 앞서는 상황인지 종목마다 판단한다
  let events = (await db.get<MarketEvent[]>("events")) ?? [];
  if (freshMacro) {
    events = await readEvents(events, c);
    await db.set("events", events);
  }
  const live = events.filter((e) => active(e));

  // 6-1) 핵심 일정(실적발표): 보유 → 관심 → Top 10 순서로 하루 한 번. 못 읽어도 분석은 계속한다
  const firms = items.filter((i) => i.kind === "stock" || isCompany(i.name)).sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || Number(!!b.group) - Number(!!a.group));
  const calendar = await readCalendar(firms).catch((): Awaited<ReturnType<typeof readCalendar>> => ({}));

  const total = items.reduce((sum, i) => sum + i.valueKrw, 0);
  const closes = new Map<string, number[]>();
  await pool(items, 8, async (i) => {
    const fresh = closesCache.get(i.symbol);
    if (fresh) {
      closes.set(i.symbol, fresh);
      return;
    }
    const stored = await db.get<{ weeks: { c: number }[] }>(`hist:${i.symbol}`);
    closes.set(i.symbol, stored?.weeks.slice(-104).map((w) => w.c) ?? []);
  });
  for (const i of items) {
    i.cautions = cautionsFor(i, c, { macroNews, oil, rate }, live.filter((e) => listed(e)), total);
    i.call = i.signal?.since ? decide(i, i.signal, live, c, i.call) : null;
    const entry = calendar[i.symbol];
    i.schedule = entry?.next ? { date: entry.next, estimate: entry.estimate, growth: entry.growth } : undefined;
    i.news = prune(i.news, entry?.next ?? null, entry?.last ?? null);
    if (!i.signal?.since || !i.call) {
      i.factors = [];
      continue;
    }
    i.factors = factorsFor({
      closes: closes.get(i.symbol) ?? [],
      schedule: i.schedule,
      events: live,
      rateChange: rate?.change ?? null,
      country: countryOf(i.name, i.market),
      action: shown(i.call.action, i.qty > 0),
    });
  }

  const turnaround = await screen(
    watch.map((w) => ({ symbol: w.symbol, name: w.name, group: w.group ?? "기타" })).filter((w) => kindOf(w.name) === "stock"),
    async (symbol) => (await db.get<{ ticker: string }>(`hist:${symbol}`))?.ticker ?? null,
  ).catch(() => prev?.turnaround ?? []);

  // 7) 매매 내역은 6시간마다
  let trades = prev?.trades ?? [];
  let tradesAt = prev?.tradesAt ?? "";
  if (kb && age(tradesAt || undefined) > 6 * HOUR) {
    try {
      trades = await kb.trades();
      tradesAt = new Date().toISOString();
    } catch {
      /* 다음 분석 때 다시 */
    }
  }
  // 증시 주변자금은 하루 한 번
  let funds = prev?.funds;
  if (kb && (await db.get<string>("funds_day")) !== today()) {
    try {
      funds = await kb.funds();
      await db.set("funds_day", today());
    } catch {
      /* 다음 분석 때 다시 */
    }
  }
  await kb?.saveCount();

  // 8) 알림 기록: 처음 들어설 때 한 번, 다음 주에 한 번 더, 풀리면 "지켜보기"
  const time = stamp();
  const told = (await db.get<Record<string, Told>>("signals")) ?? {};
  const fixed: string[] = [];
  const alerts: { item: Item; key: string; note?: string; line: string }[] = [];
  const first: Item[] = [];
  const switched: string[] = []; // AI 판단이 처음 붙어 타이밍이 달라진 종목
  const calls: Called[] = [];
  for (const i of items) {
    const s = i.signal;
    if (!s || !i.call || i.error) continue;
    const mine = i.qty > 0;
    const action = shown(i.call.action, mine);
    const timing = action === "매수" || action === "매도";
    if (cross.pending.has(i.symbol)) continue; // 이번 주 AI 판단을 받은 뒤에 알린다
    const before = told[i.symbol];
    const next: Told = { action, owned: mine, week: s.week, price: s.price };
    const now = i.call.action;
    const was = before?.call;
    if (!before) {
      told[i.symbol] = next;
      if (timing) first.push(i);
    } else if (before.owned && !mine) {
      told[i.symbol] = next; // 다 판 종목: 조용히 새로 시작
    } else if (corrected && before.action !== action) {
      told[i.symbol] = next;
      fixed.push(`${i.name} ${before.action} → ${action}`);
    } else if (cross.first.has(i.symbol) && before.action !== action) {
      told[i.symbol] = next; // 시장이 아니라 판정 방식이 바뀐 것: 종목마다 알리지 않고 한 번에 묶는다
      switched.push(`${i.name} ${before.action} → ${action}`);
    } else if (timing && before.action !== action) {
      told[i.symbol] = next;
      alerts.push({ item: i, key: `${i.symbol}:${action}:${s.week}`, line: i.call.why });
    } else if (timing && s.week > before.week && !before.followed) {
      told[i.symbol] = { ...before, owned: mine, followed: true };
      const move = (s.price / before.price - 1) * 100;
      const note =
        action === "매도"
          ? move < 0 ? "더 내렸고 단계도 그대로라 매도타이밍이 이어집니다" : "가격은 버텼지만 단계는 아직 매도 쪽입니다"
          : move > 0 ? "오르기 시작했고 판단은 그대로입니다" : "아직 싸지만 판단은 그대로 매수입니다";
      alerts.push({ item: i, key: `${i.symbol}:follow:${s.week}`, note: "한 주 뒤에도", line: `첫 알림 뒤 ${signed(move)}. ${note}` });
    } else if (!timing && (before.action === "매수" || before.action === "매도")) {
      told[i.symbol] = next;
      alerts.push({ item: i, key: `${i.symbol}:watch:${s.week}`, note: `${before.action} 끝`, line: `${before.action}타이밍이 끝났습니다. ${i.call.why}` });
    } else {
      told[i.symbol] = { ...before, owned: mine, action };
    }
    told[i.symbol] = { ...told[i.symbol], call: now };
    const market = !corrected && !cross.first.has(i.symbol); // 판정 방식이 바뀐 것은 신호로 세지 않는다
    if (market && was && was !== now && (now === "매수" || now === "매도")) calls.push({ symbol: i.symbol, week: s.week, action: now, phase: s.phase, rule: i.call.rule });
  }
  if (calls.length) await db.set("calls", [...((await db.get<Called[]>("calls")) ?? []), ...calls]); // db.add 는 없을 때만 저장한다

  const detail = (i: Item) => {
    const s = i.signal!;
    const week = s.weeks[s.weeks.length - 1];
    return [
      `${s.phase} ${bars(s.phase)} · 최근 1주 ${signed(week.change)}, 거래량 평소의 ${week.vol.toFixed(1)}배`,
      chanceLine(i),
      i.call!.why,
      strategy.rules[i.call!.rule],
      ...(i.factors ?? []).filter((f) => f.side !== "check").map((f) => `근거: ${f.text}`),
      ...i.cautions.map((t) => `확인: ${t}`),
    ].filter(Boolean).join("\n");
  };

  const sent: Pending[] = []; // 이번 분석에서 새로 생긴 것. 푸시는 마감 1시간 전에 모아 보낸다
  if (first.length) {
    const lines = first.map((i) => headline(i, items));
    const { added } = await db.addAlert(`first:${first.map((i) => i.symbol).join(",")}`, `지금 타이밍인 종목 ${first.length}개`, `${time}\n${lines.join("\n")}`);
    if (added) sent.push(...first.map((i) => ({ market: exchangeOf(i.market), title: headline(i, items), symbol: i.symbol })));
  }
  for (const e of alerts) {
    const title = `${headline(e.item, items)}${e.note ? ` (${e.note})` : ""}`;
    const { added } = await db.addAlert(e.key, title, `${time} · ${e.line}\n${detail(e.item)}`);
    if (added) sent.push({ market: exchangeOf(e.item.market), title, symbol: e.item.symbol });
  }

  if (switched.length) {
    const title = `AI 판단 방식이 바뀌어 타이밍이 달라진 종목 ${switched.length}개`;
    const { added } = await db.addAlert(`ai-on:${today()}:${switched.length}`, title, `${time} · 시장이 움직인 것이 아니라 AI 판단을 새로 적용한 결과입니다\n${switched.join("\n")}`);
    if (added) sent.push({ market: null, title });
  }

  if (fixed.length) {
    const title = `판단을 바로잡아 타이밍이 바뀐 종목 ${fixed.length}개`;
    const { added } = await db.addAlert(`rule:${RULE}`, title, `${time} · 시장이 움직인 것이 아니라, 판정 기준을 바꾼 결과입니다\n${fixed.join("\n")}`);
    if (added) sent.push({ market: null, title });
  }

  // 9) 금리 인하는 따로 (한 달에 한 번)
  if (rate && rate.change <= -c.rateMovePoint) {
    const title = "금리 하락 · 매수 검토";
    const line = `미국 10년물이 3개월 동안 ${Math.abs(rate.change).toFixed(2)}%p 내렸습니다`;
    const { added } = await db.addAlert(`rate-cut:${today().slice(0, 7)}`, title, `${time} · ${line}\n${strategy.rules["M-RATE-DOWN"] ?? ""}`);
    if (added) sent.push({ market: null, title });
  }

  // 10) 상승장·하락장 판정 (보유 종목만)
  const trends = (await db.get<Record<string, Trend>>("trend")) ?? {};
  const nextTrends: Record<string, Trend> = {};
  for (const i of items) {
    const before = trends[i.symbol];
    if (i.qty <= 0 || !i.signal) continue;
    const dir = i.signal.flow ?? (before && before.dir === (i.signal.phase[0] === "A" ? "up" : "down") ? before.dir : null);
    if (!dir) continue;
    const t = judgeTrend(i, dir, c, before?.dir === dir ? before.since : today());
    nextTrends[i.symbol] = t;
    const timing = i.call?.action === "매수" || i.call?.action === "매도";
    if (timing && !t.verdict.includes("팔지")) continue; // 단계가 먼저다
    i.trend = t;
    if (corrected) continue; // 판정 기준이 바뀐 것은 종목마다 알리지 않는다 (위의 정정 한 건으로 묶는다)
    if (before && before.dir === t.dir && before.verdict === t.verdict) continue;
    if (!before && !t.verdict.includes("팔지")) continue; // 처음 보는 종목의 인내·유지는 화면에만
    const title = `${headline(i, items)} · ${dir === "down" ? "하락장" : "상승장"} ${t.verdict}`;
    const { added } = await db.addAlert(`trend:${i.symbol}:${t.dir}:${t.verdict}:${t.since}`, title, `${time}\n${detail(i)}\n${strategy.rules[t.rule] ?? ""}`);
    if (added) sent.push({ market: exchangeOf(i.market), title, symbol: i.symbol });
  }

  const snapshot: Snapshot = {
    scannedAt: new Date().toISOString(),
    items,
    markets: markets.length ? markets : (prev?.markets ?? []),
    fx: fx?.price ?? prev?.fx ?? 0,
    rate,
    oil,
    macroNews: macroNews.slice(0, 10),
    macroAt: freshMacro ? new Date().toISOString() : prev!.macroAt,
    trades,
    tradesAt,
    events: live.filter((e) => listed(e)),
    funds,
    turnaround,
    kbError,
  };
  const changed = alerts.filter((a) => shown(a.item.call!.action, a.item.qty > 0) !== "기다림").map((a) => a.item);
  snapshot.opinion = changed.length ? ((await opinion(strategy.text, snapshot, changed)) ?? undefined) : prev?.opinion;

  await db.set("snapshot", snapshot);
  await db.set("scanned_at", snapshot.scannedAt); // 화면이 바뀐 때만 다시 가져오게
  await db.set("trend", nextTrends);
  await db.set("signals", told);
  await db.set("rule", RULE);

  // 11) 급한 것은 바로(장중 급락·중대한 뉴스), 나머지는 모아 두었다가 정해진 시각에 한 번 (STRATEGY.md N-URGENT, 5번)
  await sendUrgent(origin, urgentOf(items, c), c, today(), time).catch(() => 0);
  await db.set("outbox", [...((await db.get<Pending[]>("outbox")) ?? []), ...sent].slice(-50));
  // 정해진 시각의 푸시는 크론이 분석과 따로 먼저 보낸다(api/cron/scan). 여기는 같은 시각에 분석이 먼저 끝났을 때를 위한 한 번 더이며, 이미 보냈으면 아무 일도 없다
  await flush(origin, items).catch(() => null);
  return { alerts: sent.length, failed: items.filter((i) => i.error).length, total: items.length, kbError };
}
