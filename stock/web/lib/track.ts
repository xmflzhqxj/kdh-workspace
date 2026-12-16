/**
 * 지금부터 쌓는 일정 기록: 실적발표와 금리 결정이 뉴스에 처음 뜬 날부터, 그날까지와 그 뒤의 움직임 (STRATEGY.md 13장).
 * 지난 일은 다시 구할 수 없어 지우지 않는다.
 */
import { daysUntil, kstDay, outlook } from "./insight";
import type { Item, MarketEvent, News } from "./types";

export interface Tracked {
  kind: "earnings" | "rate" | "major";
  date: string | null; // 발표·결정일 YYYY-MM-DD
  label: string; // 긍정·부정·예상치 없음 / 금리 인하·인상·동결
  growth?: number | null;
  seenAt: string; // 처음 알게 된 날
  newsAt?: string; // 기대 뉴스가 처음 뜬 날
  title?: string;
  // 시장 지수의 움직임을 뺀 수익률(%). before: 처음 뉴스부터 전날까지(아직이면 지금까지)
  before?: number;
  n1?: number; // 처음 뉴스가 뜬 날
  n5?: number; // 그날부터 5거래일
  day?: number;
  d5?: number;
  d20?: number;
  result?: "예상보다 좋음" | "예상보다 나쁨";
  checked?: string;
  done?: boolean;
}

/** 날마다: 일정에 뜬 실적발표를 적고, 발표 전까지의 예상과 첫 기대 뉴스를 남긴다 */
export function trackEarnings(events: Tracked[], item: Pick<Item, "schedule" | "news">, today = kstDay()) {
  const s = item.schedule;
  if (!s || s.date < today) return events;
  // 예정일은 옮겨지기도 하므로 40일 안이면 같은 발표로 본다
  let e = events.find((x) => x.kind === "earnings" && !x.done && x.date && Math.abs(daysUntil(x.date, s.date)) < 40);
  if (!e) events.push((e = { kind: "earnings", date: s.date, label: "", seenAt: today }));
  e.date = s.date;
  e.growth = s.growth;
  e.label = outlook(s.growth).label;
  const first = item.news.filter((n) => n.schedule).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (first && (!e.newsAt || kstDay(first.date) < e.newsAt)) {
    e.newsAt = kstDay(first.date);
    e.title = first.title;
  }
  return events;
}

export interface RateEntry {
  key: string;
  type: "cut" | "hike" | "hold";
  country: "KR" | "US" | "JP";
  since: string;
  title: string;
  expectedAt?: string; // 결정 전 기대 뉴스가 처음 뜬 날
}
export type Watch = Partial<Record<"KR" | "US" | "JP", { at: string; title: string }>>;

const BANKS = { US: /연준|FOMC|파월|美\s?(기준)?금리|미국?\s?(기준)?금리/, KR: /한은|한국은행|금통위/, JP: /일본은행|日銀|BOJ/ } as const;
/** 결정을 앞둔 기사 (금리 때문에 생긴 다른 일의 기사는 뺀다) */
const COMING = /전망|예상|관측|주목|앞두|결정|회의|FOMC|금통위|가능성/;
const HELD = /금리.{0,10}동결(했|하기로|\s?결정|$)|(만장일치|연속).{0,8}동결/;

/**
 * 금리 뉴스를 지켜본다: 결정 전의 첫 기사를 적어 두었다가, 결정(인하·인상은 events, 동결은 제목 3개)이 나오면 기록에 옮긴다.
 */
export function trackRates(watch: Watch, log: RateEntry[], headlines: News[], events: MarketEvent[], now = Date.now()) {
  const today = kstDay(now);
  const added: RateEntry[] = [];
  for (const country of ["KR", "US", "JP"] as const) {
    const mine = headlines.filter((n) => BANKS[country].test(n.title) && /금리/.test(n.title) && COMING.test(n.title) && now - Date.parse(n.date) < 72 * 3600e3);
    const decided = events.find((e) => e.type !== "major" && e.country === country && now - Date.parse(e.since) < 4 * 86400e3);
    const held = !decided && mine.filter((n) => HELD.test(n.title.replace(/\s[-|]\s[^-|]+$/, ""))).length >= 3;
    const recent = log.some((l) => l.country === country && daysUntil(today, kstDay(l.since)) < 20);
    if ((decided || held) && !recent) {
      const since = decided?.since ?? new Date(now).toISOString();
      const type = decided ? (decided.type as "cut" | "hike") : "hold";
      added.push({ key: `${type}:${country}:${kstDay(since)}`, type, country, since, title: decided?.title ?? mine[0].title, expectedAt: watch[country]?.at });
      delete watch[country];
    } else if (!recent && mine.length && (!watch[country] || daysUntil(today, watch[country]!.at) > 60)) {
      const first = [...mine].sort((a, b) => a.date.localeCompare(b.date))[0];
      watch[country] = { at: kstDay(first.date), title: first.title };
    }
  }
  return added;
}

const WORD = { cut: "금리 인하", hike: "금리 인상", hold: "금리 동결" } as const;

/** 그 종목의 시장에 걸리는 금리 결정을 종목 기록에 붙인다. 미국 결정은 모두에게 간다 */
export function addRates(events: Tracked[], log: RateEntry[], country: "KR" | "US" | "JP") {
  for (const l of log) {
    const date = kstDay(l.since);
    if ((l.country !== country && l.country !== "US") || events.some((e) => e.kind === "rate" && e.date === date && e.title === l.title)) continue;
    const label = `${l.country === "US" ? "미국" : l.country === "KR" ? "한국" : "일본"} ${WORD[l.type]}`;
    events.push({ kind: "rate", date, label, seenAt: l.expectedAt ?? date, newsAt: l.expectedAt, title: l.title });
  }
  return events;
}

/** 전쟁·정책·돌발 사건(뉴스에서 감지한 중대한 변수). 다른 나라 일도 모두에게 걸린다 */
export function addMajors(events: Tracked[], found: MarketEvent[], country: "KR" | "US" | "JP", today = kstDay()) {
  for (const e of found) {
    if (e.type !== "major" || e.ignored || (e.country !== country && e.country !== "US" && e.country !== "OTHER")) continue;
    const date = kstDay(e.since);
    const label = e.war ? "전쟁" : /관세|제재/.test(e.title) ? "정책" : "돌발";
    if (daysUntil(today, date) > 30 || events.some((x) => x.kind === "major" && x.label === label && x.date && Math.abs(daysUntil(x.date, date)) < 30)) continue;
    events.push({ kind: "major", date, label, seenAt: date, newsAt: date, title: e.title });
  }
  return events;
}

type Bars = { date: string; close: number }[];
const plain = (d: string) => d.replace(/-/g, "");

/** 지금까지의 움직임. 발표일(1)부터 20거래일이 지나면 끝낸다 */
export function measure(e: Tracked, bars: Bars, index: Bars, market: "KR" | "US" | "JP", today = kstDay()) {
  if (!e.date) return;
  const at = (list: Bars, date: string) => list.filter((b) => b.date <= date).pop();
  const rel = (a: { date: string; close: number }, b: { date: string; close: number }) => ((b.close / a.close - 1) - (at(index, b.date)!.close / at(index, a.date)!.close - 1)) * 100;
  // 미국 주식의 실적발표는 대개 장 마감 뒤라 다음 날부터가 반응이다
  const first = bars.findIndex((b) => (market === "US" && e.kind === "earnings" ? b.date > plain(e.date!) : b.date >= plain(e.date!)));
  const start = at(bars, plain(e.newsAt ?? e.seenAt));
  const pre = first > 0 ? bars[first - 1] : bars[bars.length - 1];
  if (start && pre && start.date < pre.date) e.before = rel(start, pre);
  const told = e.newsAt ? bars.findIndex((b) => b.date >= plain(e.newsAt!)) : -1;
  if (told > 0) {
    if (bars[told]) e.n1 = rel(bars[told - 1], bars[told]);
    if (bars[told + 4]) e.n5 = rel(bars[told - 1], bars[told + 4]);
  }
  if (first > 0) {
    const base = bars[first - 1];
    for (const [key, d] of [["day", 1], ["d5", 5], ["d20", 20]] as const) if (bars[first + d - 1]) e[key] = rel(base, bars[first + d - 1]);
  }
  e.checked = today;
  if (e.d20 != null || daysUntil(today, e.date) > 60) e.done = true;
}

/** 발표 뒤 실제 이익이 예상보다 좋았는지. history: Yahoo 의 최근 분기 (quarter 는 분기 마지막 날) */
export function surprise(e: Tracked, history: { quarter: string; actual: number; estimate: number }[] | undefined) {
  if (e.kind !== "earnings" || !e.date || e.result) return;
  const q = [...(history ?? [])].reverse().find((h) => h.quarter < e.date! && daysUntil(e.date!, h.quarter) < 130);
  if (q && q.actual !== q.estimate) e.result = q.actual > q.estimate ? "예상보다 좋음" : "예상보다 나쁨";
}
