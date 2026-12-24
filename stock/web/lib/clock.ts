/**
 * 시장 시각. 서버(알림 시각·휴장 건너뛰기)와 화면(장이 닫혔을 때 시세 읽기 늦추기)이 같이 쓴다.
 * 다른 파일을 가져오지 않는다: 화면 묶음에 서버 코드가 들어가지 않고, 시험에서 바로 불러올 수 있다.
 */
export type Exchange = "KR" | "US";
export type Slot = "open" | "close";

/** 국내장(일본 종목 포함) 09:00~15:30. 미국장 뉴욕 09:30~16:00. 알림은 개장 1시간 뒤·마감 1시간 전 */
export const ZONE = {
  KR: { timeZone: "Asia/Seoul", session: [9 * 60, 15 * 60 + 30], at: { open: 10 * 60, close: 14 * 60 + 30 }, label: "국내장" },
  US: { timeZone: "America/New_York", session: [9 * 60 + 30, 16 * 60], at: { open: 10 * 60 + 30, close: 15 * 60 }, label: "미국장" },
} as const;

export function local(timeZone: string, at: number) {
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

/** 지금 정규장 시간인가 (평일 시각만 본다. 공휴일은 모른다). graceMin: 장이 닫힌 뒤에도 열린 것으로 치는 분 */
export function isOpen(market: Exchange, at = Date.now(), graceMin = 0) {
  const t = local(ZONE[market].timeZone, at);
  const [from, to] = ZONE[market].session;
  return !t.weekend && t.minute >= from && t.minute < to + graceMin;
}

/** 종목의 시장(KR·US·JP·OTHER)이 속한 거래소. 일본·해외는 국내와 같이 센다 */
export const exchangeOf = (market: string): Exchange => (market === "US" ? "US" : "KR");

/** 이 종목의 시장이 지금 열려 있나 */
export const openNow = (market: string, at = Date.now(), graceMin = 0) => isOpen(exchangeOf(market), at, graceMin);
