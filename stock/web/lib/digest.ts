/**
 * 푸시는 장이 닫히기 1시간 전에 국내·미국 한 번씩만 보낸다. 분석은 그 사이에도 계속 돌고 바뀐 것은 모아 둔다.
 * 국내장(일본 종목 포함) 15:30 마감 → 14:30, 미국장 뉴욕 16:00 마감 → 15:00(한국 새벽 5시, 서머타임에는 4시).
 */
import { outlook } from "./insight";
import { actionOf, headline, shortName } from "./brief";
import type { Item } from "./types";

export type Exchange = "KR" | "US";

export interface Pending {
  market: Exchange | null; // null: 시장과 무관(금리 등). 먼저 오는 알림에 싣는다
  title: string;
  symbol?: string; // 종목 알림이면 보낼 때 그 종목의 지금 상태로 줄을 만든다
}

const ZONE = {
  KR: { timeZone: "Asia/Seoul", from: 14 * 60 + 30, label: "국내장" },
  US: { timeZone: "America/New_York", from: 15 * 60, label: "미국장" },
} as const;

export const exchangeOf = (market: string): Exchange => (market === "US" ? "US" : "KR");

function local(timeZone: string, at: number) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}${p.month}${p.day}`, weekend: p.weekday === "Sat" || p.weekday === "Sun", minute: Number(p.hour) * 60 + Number(p.minute) };
}

/** 지금이 마감 1시간 전(30분 동안)인 시장과 그곳의 날짜 */
export function due(at = Date.now()) {
  for (const market of ["KR", "US"] as const) {
    const t = local(ZONE[market].timeZone, at);
    if (!t.weekend && t.minute >= ZONE[market].from && t.minute < ZONE[market].from + 30) return { market, date: t.date };
  }
  return null;
}

const LINES = 8; // 펼치지 않아도 중요한 것부터 보이게

/** 그 시장의 알림 한 건. 제목은 할 일 개수, 본문은 보유 종목 전부(매도 → 매수 → 보유 → 기다림), 그다음 관심 종목 중 새로 바뀐 것 */
export function compose(market: Exchange, pending: Pending[], items: Item[]) {
  const mine = pending.filter((p) => p.market === market || p.market === null);
  const changed = new Set(mine.map((p) => p.symbol));
  const rank = (i: Item) => (i.qty > 0 ? 0 : 10) + { 매도: 0, 매수: 1, 보유: 2, 기다림: 3 }[actionOf(i)!];
  const list = items
    .filter((i) => actionOf(i) && exchangeOf(i.market) === market)
    .filter((i) => i.qty > 0 || changed.has(i.symbol))
    .sort((a, b) => rank(a) - rank(b));
  const lines = list.map((i) => {
    const warn = i.trend?.verdict.includes("팔지") ? " · ⚠팔지 검토" : "";
    return `${headline(i, items)}${warn}${i.qty > 0 ? "" : " (관심)"}${changed.has(i.symbol) ? " · 새로" : ""}`;
  });
  lines.push(...mine.filter((p) => !p.symbol).map((p) => p.title));
  lines.unshift(...tomorrow(market, items));
  const todo = (a: string) => list.filter((i) => actionOf(i) === a).length;
  const body = lines.slice(0, LINES);
  if (lines.length > LINES) body.push(`외 ${lines.length - LINES}건은 앱에서`);
  const count = [todo("매도") && `매도 ${todo("매도")}`, todo("매수") && `매수 ${todo("매수")}`].filter(Boolean).join(" · ");
  if (!count) body.unshift("오늘은 사거나 팔 종목이 없습니다.");
  return { title: `${count || "사고팔 것 없음"} | ${ZONE[market].label} 1시간 전`, body: body.join("\n") };
}

/** 평일 휴장일에도 알림은 간다. 조용하면 알림이 고장 난 것과 구별되지 않는다 */
export const holiday = (market: Exchange) => ({ title: `휴장 | ${ZONE[market].label}`, body: "오늘은 장이 열리지 않아 사거나 팔 것이 없습니다." });

/** [E-UP] [E-DOWN] 다음 거래일(주말만 건너뜀)에 실적발표가 있는 보유·관심 종목 */
export function tomorrow(market: Exchange, items: Item[], at = Date.now()) {
  let next = at;
  do next += 86400e3;
  while (local(ZONE[market].timeZone, next).weekend);
  const day = local(ZONE[market].timeZone, next).date;
  return items
    .filter((i) => (i.qty > 0 || i.group) && exchangeOf(i.market) === market && i.schedule?.date.replace(/-/g, "") === day)
    .map((i) => {
      const { side } = outlook(i.schedule!.growth);
      const tip = side > 0 ? " · 긍정(이익 증가 예상): 발표를 보고 매도" : side < 0 ? " · 부정(이익 감소 예상): 오늘 마감 직전이 매수 자리" : "";
      return `📅 다음 거래일 실적발표 ${shortName(i)}${tip}`;
    });
}

/** 평일 휴장일인지: 지수의 마지막 체결 날짜가 오늘인지 본다. 못 읽으면 열린 날로 본다 */
export async function openToday(market: Exchange, date: string) {
  try {
    const symbol = market === "KR" ? "^KS11" : "^GSPC";
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`, { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    const meta = (await res.json()).chart.result[0].meta;
    return new Date((meta.regularMarketTime + meta.gmtoffset) * 1000).toISOString().slice(0, 10).replace(/-/g, "") === date;
  } catch {
    return true;
  }
}
