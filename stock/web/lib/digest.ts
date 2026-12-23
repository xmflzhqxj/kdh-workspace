/**
 * 푸시는 시장마다 하루 두 번, 장이 열린 지 1시간 뒤와 닫히기 1시간 전에 보낸다. 분석은 그 사이에도 계속 돌고 바뀐 것은 모아 둔다.
 * 국내장(일본 종목 포함) 09:00~15:30 → 10:00, 14:30. 미국장 뉴욕 09:30~16:00 → 10:30, 15:00(한국 밤 0:30·새벽 5시, 서머타임에는 23:30·새벽 4시).
 * 무엇을 실을지는 설정에서 고른 묶음(lib/sections.ts)만 따른다.
 */
import { outlook } from "./insight";
import { actionOf, headline, shortName } from "./brief";
import { enabled, SECTIONS, sectionOf, type Prefs } from "./sections";
import type { Item } from "./types";

export type Exchange = "KR" | "US";

export interface Pending {
  market: Exchange | null; // null: 시장과 무관(금리 등). 먼저 오는 알림에 싣는다
  title: string;
  symbol?: string; // 종목 알림이면 보낼 때 그 종목의 지금 상태로 줄을 만든다
}

export type Slot = "open" | "close";
export const SLOTS: Record<Slot, string> = { open: "개장 1시간 뒤", close: "마감 1시간 전" };

const ZONE = {
  KR: { timeZone: "Asia/Seoul", at: { open: 10 * 60, close: 14 * 60 + 30 }, label: "국내장" },
  US: { timeZone: "America/New_York", at: { open: 10 * 60 + 30, close: 15 * 60 }, label: "미국장" },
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

/** 지금이 알림 시각(그때부터 30분 동안)인 시장과 시각, 그곳의 날짜 */
export function due(at = Date.now()) {
  for (const market of ["KR", "US"] as const) {
    const t = local(ZONE[market].timeZone, at);
    if (t.weekend) continue;
    for (const slot of ["open", "close"] as const) {
      const from = ZONE[market].at[slot];
      if (t.minute >= from && t.minute < from + 30) return { market, slot, date: t.date };
    }
  }
  return null;
}

const LINES = 8; // 펼치지 않아도 중요한 것부터 보이게

/** 고른 묶음 안에서 지금 알릴 종목. 가진 종목은 매수·매도(팔지 검토 포함), 안 가진 종목은 매수만 */
export function picks(market: Exchange, items: Item[], prefs: Prefs) {
  const on = new Set(SECTIONS.filter((s) => enabled(prefs, s)).map((s) => s.id));
  const held = new Set(SECTIONS.filter((s) => s.held).map((s) => s.id));
  const rank = (i: Item) => (i.qty > 0 ? 0 : 10) + (actionOf(i) === "매도" ? 0 : 1);
  return items
    .filter((i) => exchangeOf(i.market) === market && on.has(sectionOf(i)) && actionOf(i))
    .filter((i) => {
      const a = actionOf(i);
      return held.has(sectionOf(i)) ? a === "매도" || a === "매수" || !!i.trend?.verdict.includes("팔지") : a === "매수";
    })
    .sort((a, b) => rank(a) - rank(b));
}

/** 그 시장의 알림 한 건. 제목은 할 일 개수, 본문은 고른 묶음의 종목(매도 → 매수, 보유 종목 먼저) */
export function compose(market: Exchange, slot: Slot, pending: Pending[], items: Item[], prefs: Prefs) {
  const changed = new Set(pending.filter((p) => p.market === market).map((p) => p.symbol));
  const list = picks(market, items, prefs);
  const lines = list.map((i) => {
    const warn = i.trend?.verdict.includes("팔지") ? " · ⚠팔지 검토" : "";
    return `${headline(i, items)}${warn}${i.qty > 0 ? "" : ` (${SECTIONS.find((s) => s.id === sectionOf(i))!.name})`}${changed.has(i.symbol) ? " · 새로" : ""}`;
  });
  if (slot === "close") lines.unshift(...tomorrow(market, items, prefs));
  const todo = (a: string) => list.filter((i) => actionOf(i) === a).length;
  const body = lines.slice(0, LINES);
  if (lines.length > LINES) body.push(`외 ${lines.length - LINES}건은 앱에서`);
  const count = [todo("매도") && `매도 ${todo("매도")}`, todo("매수") && `매수 ${todo("매수")}`].filter(Boolean).join(" · ");
  if (!list.length) body.unshift("고른 항목에는 지금 사거나 팔 종목이 없습니다.");
  return { title: `${count || "사고팔 것 없음"} | ${ZONE[market].label} ${SLOTS[slot]}`, body: body.join("\n") };
}

/** 평일 휴장일에도 알림은 간다. 조용하면 알림이 고장 난 것과 구별되지 않는다 */
export const holiday = (market: Exchange) => ({ title: `휴장 | ${ZONE[market].label}`, body: "오늘은 장이 열리지 않아 사거나 팔 것이 없습니다." });

/** [E-UP] [E-DOWN] 다음 거래일(주말만 건너뜀)에 실적발표가 있는 보유·관심 종목 */
export function tomorrow(market: Exchange, items: Item[], prefs: Prefs, at = Date.now()) {
  let next = at;
  do next += 86400e3;
  while (local(ZONE[market].timeZone, next).weekend);
  const day = local(ZONE[market].timeZone, next).date;
  return items
    .filter((i) => (i.qty > 0 || i.group) && enabled(prefs, SECTIONS.find((s) => s.id === sectionOf(i))!) && exchangeOf(i.market) === market && i.schedule?.date.replace(/-/g, "") === day)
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
