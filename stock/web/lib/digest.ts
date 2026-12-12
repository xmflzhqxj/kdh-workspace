/**
 * 푸시는 장이 닫히기 1시간 전에 국내·미국 한 번씩만 보낸다. 분석은 그 사이에도 계속 돌고 바뀐 것은 모아 둔다.
 * 국내장(일본 종목 포함) 15:30 마감 → 14:30, 미국장 뉴욕 16:00 마감 → 15:00(한국 새벽 5시, 서머타임에는 4시).
 */
import { shown } from "./engine";
import type { Item } from "./types";

export type Exchange = "KR" | "US";

export interface Pending {
  market: Exchange | null; // null: 시장과 무관(금리 등). 먼저 오는 알림에 싣는다
  title: string;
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

/** 그 시장의 알림 한 건. 바뀐 것을 먼저, 그다음 보유 종목의 지금 타이밍 */
export function compose(market: Exchange, pending: Pending[], items: Item[]) {
  const changed = pending.filter((p) => p.market === market || p.market === null).map((p) => p.title);
  const held = items.filter((i) => i.qty > 0 && i.call && exchangeOf(i.market) === market);
  const names = (a: string) => held.filter((i) => shown(i.call!.action, true) === a).map((i) => i.name);
  const lines = [changed.length ? `바뀐 것 ${changed.length}건` : "바뀐 타이밍 없음", ...changed.slice(0, 5)];
  if (changed.length > 5) lines.push(`그 밖 ${changed.length - 5}건은 앱에서 확인하세요`);
  for (const a of ["매도", "매수"]) if (names(a).length) lines.push(`보유 ${a}: ${names(a).join(", ")}`);
  const rest = held.length - names("매도").length - names("매수").length;
  if (rest) lines.push(`보유 그대로 ${rest}개`);
  return { title: `${ZONE[market].label} 마감 1시간 전`, body: lines.join("\n") };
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
