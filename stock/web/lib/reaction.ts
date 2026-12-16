/**
 * 실적발표와 연준 금리 변경 뒤에 주가가 시장보다 얼마나, 며칠 동안 더 움직였나 (STRATEGY.md 13장).
 * 값은 시장 지수의 움직임을 뺀 것이고, 발표 전날 종가가 기준이다.
 */
import { fetchSeries } from "./market";
import { fetchEarnings, type Earning } from "./yahoo";
type Market = "KR" | "US" | "JP";

/** 발표일(1)부터 며칠째까지 볼 것인가 (거래일) */
export const DAYS = [1, 5, 10, 20] as const;
type Bars = { date: string; close: number }[];

export interface Group {
  n: number;
  sum: number[]; // DAYS 순서, 시장 대비 수익률(%) 합
  up: number[]; // 시장보다 더 오른 횟수
}
export type Groups = Record<string, Group>;

export function addTo(groups: Groups, name: string, moves: number[]) {
  const g = (groups[name] ??= { n: 0, sum: DAYS.map(() => 0), up: DAYS.map(() => 0) });
  g.n++;
  moves.forEach((m, i) => {
    g.sum[i] += m;
    if (m > 0) g.up[i]++;
  });
}

export function merge(list: Groups[]) {
  const out: Groups = {};
  for (const groups of list)
    for (const [name, g] of Object.entries(groups)) {
      const t = (out[name] ??= { n: 0, sum: DAYS.map(() => 0), up: DAYS.map(() => 0) });
      t.n += g.n;
      g.sum.forEach((v, i) => (t.sum[i] += v));
      g.up.forEach((v, i) => (t.up[i] += v));
    }
  return out;
}

/** day: 반응이 처음 나타날 수 있는 날(YYYYMMDD). 그날부터의 시장 대비 수익률 */
export function moves(bars: Bars, index: Bars, day: string): number[] | null {
  const i = bars.findIndex((b) => b.date >= day);
  if (i < 1 || i + DAYS[DAYS.length - 1] > bars.length) return null;
  // 발표일 근처에 자료가 비어 있으면(상장 전, 거래정지) 세지 않는다
  if (Date.parse(iso(bars[i].date)) - Date.parse(iso(day)) > 7 * 86400e3) return null;
  const at = (list: Bars, date: string) => list[list.findIndex((b) => b.date > date) - 1] ?? list[list.length - 1];
  const base = bars[i - 1];
  const market = at(index, base.date);
  return DAYS.map((d) => {
    const end = bars[i + d - 1];
    return ((end.close / base.close - 1) - (at(index, end.date).close / market.close - 1)) * 100;
  });
}
const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

const ZONE: Record<Market, [string, number]> = { KR: ["Asia/Seoul", 15 * 60 + 30], JP: ["Asia/Tokyo", 15 * 60 + 30], US: ["America/New_York", 16 * 60] };

/** 장이 끝난 뒤의 발표는 다음 날부터 반응한다 */
export function firstDay(at: string, market: Market) {
  const [timeZone, close] = ZONE[market];
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(Date.parse(at))
      .map((x) => [x.type, x.value]),
  );
  const after = Number(p.hour) * 60 + Number(p.minute) >= close;
  const day = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + (after ? 1 : 0)));
  return day.toISOString().slice(0, 10).replace(/-/g, "");
}

/** 한 종목의 실적발표 반응. past: 앱이 일정에서 지켜본 발표일(Yahoo 목록이 끊긴 뒤를 잇는다) */
export function earningsGroups(rows: Earning[], past: string[], market: Market, bars: Bars, index: Bars) {
  const groups: Groups = {};
  const seen: number[] = [];
  const dates: string[] = [];
  const count = (day: string, names: string[]) => {
    const t = Date.parse(iso(day));
    if (seen.some((s) => Math.abs(s - t) < 20 * 86400e3)) return;
    const m = moves(bars, index, day);
    if (!m) return;
    seen.push(t);
    dates.push(day);
    for (const name of ["all", ...names]) addTo(groups, name, m);
  };
  const sorted = [...rows].sort((a, b) => a.at.localeCompare(b.at));
  sorted.forEach((r, i) => {
    const names: string[] = [];
    if (r.estimate != null) {
      if (r.actual !== r.estimate) names.push(r.actual > r.estimate ? "beat" : "miss");
      const year = sorted[i - 4]; // 네 번 전 발표 = 1년 전 같은 분기
      if (year && r.estimate !== year.actual) names.push(r.estimate > year.actual ? "grow" : "shrink");
    }
    count(firstDay(r.at, market), names);
  });
  // 시각을 모르는 발표일: 미국은 대개 장 마감 뒤라 다음 날부터 본다
  for (const date of past) count(market === "US" ? firstDay(`${date}T23:00:00Z`, market) : date.replace(/-/g, ""), []);
  return { groups, dates, last: sorted[sorted.length - 1]?.at.slice(0, 10) ?? null };
}

/** 2008년 이후 연준이 기준금리를 바꾼 날 (발표 다음 날이 값에 찍힌다) */
export async function fedDates(): Promise<{ type: "cut" | "hike"; date: string }[]> {
  const res = await fetch("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU&cosd=2008-12-01", { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`FRED ${res.status}`);
  const rows = (await res.text()).trim().split("\n").slice(1).map((l) => l.split(","));
  return rows.flatMap(([date, v], i) => (i && Number(v) !== Number(rows[i - 1][1]) ? [{ type: Number(v) < Number(rows[i - 1][1]) ? ("cut" as const) : ("hike" as const), date: date.replace(/-/g, "") }] : []));
}

export const indexOf = (ticker: string, market: Market) => (market === "US" ? "^GSPC" : market === "JP" ? "^N225" : ticker.endsWith(".KQ") ? "^KQ11" : "^KS11");

/** 날짜를 확인한 큰 사건. day: 그 나라 장에서 처음 반응할 수 있는 날 */
export const SHOCKS: { date: string; label: string; kind: "전쟁" | "정책" | "돌발"; day: Record<Market, string> }[] = [
  { date: "2025-04-02", label: "미국 상호관세 발표", kind: "정책", day: { US: "20250403", KR: "20250403", JP: "20250403" } },
  { date: "2024-12-03", label: "국내 비상계엄", kind: "돌발", day: { US: "20241204", KR: "20241204", JP: "20241204" } },
  { date: "2023-10-07", label: "이스라엘·하마스 전쟁", kind: "전쟁", day: { US: "20231009", KR: "20231010", JP: "20231010" } },
  { date: "2022-02-24", label: "러시아의 우크라이나 침공", kind: "전쟁", day: { US: "20220224", KR: "20220224", JP: "20220224" } },
  { date: "2020-03-11", label: "코로나 팬데믹 선언", kind: "돌발", day: { US: "20200311", KR: "20200312", JP: "20200312" } },
  { date: "2019-07-01", label: "일본의 대한국 수출 규제", kind: "정책", day: { US: "20190701", KR: "20190701", JP: "20190701" } },
  { date: "2018-03-22", label: "미국의 대중국 관세", kind: "정책", day: { US: "20180322", KR: "20180323", JP: "20180323" } },
];
export interface Shock {
  date: string;
  label: string;
  kind: string;
  stock: number[]; // 당일·5일·20일 주가 %
  market: number[]; // 같은 동안 시장 %
}

/** 사건 때의 주가와 시장의 움직임 (시장을 빼지 않는다. 모두가 함께 내린 것도 보여야 한다) */
export function shockMoves(bars: Bars, index: Bars, market: Market): Shock[] {
  const flat = [{ date: "0", close: 1 }];
  return SHOCKS.flatMap((s) => {
    const own = moves(bars, flat, s.day[market]);
    const all = moves(index, flat, s.day[market]);
    return own && all ? [{ date: s.date, label: s.label, kind: s.kind, stock: [own[0], own[1], own[3]], market: [all[0], all[1], all[3]] }] : [];
  });
}

export interface Reaction {
  at: string; // 계산한 때
  earnings: Groups;
  lastEarnings: string | null; // Yahoo 목록의 가장 최근 발표일
  fed: Groups; // hike / cut
  shocks?: Shock[];
  dates?: string[]; // 지난 실적발표 반응일 (단계가 바뀐 이유를 가릴 때)
}

export async function react(symbol: string, ticker: string, market: Market, past: string[], fed: { type: "cut" | "hike"; date: string }[], indexes: Map<string, Promise<Bars>>): Promise<Reaction> {
  const name = indexOf(ticker, market);
  if (!indexes.has(name)) indexes.set(name, fetchSeries(name, "max").then((s) => s.bars));
  const [data, index, rows] = await Promise.all([fetchSeries(ticker, "max"), indexes.get(name)!, fetchEarnings(ticker)]);
  const earnings = earningsGroups(rows, past, market, data.bars, index);
  const groups: Groups = {};
  // FRED 의 날짜는 미국 발표 다음 날이다. 미국 주식은 발표 당일 장중부터, 한국·일본은 다음 날부터 반응한다
  for (const f of fed) {
    const day = market === "US" ? new Date(Date.parse(iso(f.date)) - 86400e3).toISOString().slice(0, 10).replace(/-/g, "") : f.date;
    const m = moves(data.bars, index, day);
    if (m) addTo(groups, f.type, m);
  }
  return { at: new Date().toISOString(), earnings: earnings.groups, lastEarnings: earnings.last, fed: groups, dates: earnings.dates, shocks: shockMoves(data.bars, index, market) };
}
