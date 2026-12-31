/**
 * 단계를 덮지 않는 근거들 (STRATEGY.md 11·12장). 모두 순수 함수이고, 여기 들어오는 값은 Yahoo 와 뉴스 제목에서 온 것이다.
 * 보유 수량·금액 같은 KB 값은 받지 않는다 (AI 채팅에도 그대로 넘기기 때문).
 */
import type { Factor, MarketEvent, News, Schedule } from "./types";

const DAY = 86400e3;
export const kstDay = (at: number | string = Date.now()) => new Date(new Date(at).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
export const daysUntil = (date: string, today = kstDay()) => Math.round((Date.parse(date) - Date.parse(today)) / DAY);
export const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 세계 이슈에 보여줄 것. 전쟁은 끝날 때까지, 미국의 공습·침공은 마지막 보도 뒤 일주일, 나머지(금리 결정·돌발 사건)는 그날과 다음 날만 */
export function listed(e: MarketEvent, today = kstDay()) {
  if (e.ignored) return false;
  if (e.war) return !e.ended;
  // 공습은 보도가 이어지는 동안과 그 뒤 일주일 (길어도 active 의 4주)
  return e.strike ? kstDay(e.last || e.since) >= kstDay(Date.parse(today) - 6 * DAY) : kstDay(e.since) >= kstDay(Date.parse(today) - DAY);
}

/** 실적발표 예상이 좋은 쪽인지. growth: 증권사 예상 이익의 전년 같은 분기 대비. 2% 안쪽은 비슷한 것으로 본다 */
export function outlook(growth: number | null | undefined) {
  if (growth == null) return { side: 0, label: "예상치 없음", detail: "" };
  const side = Math.abs(growth) < 0.02 ? 0 : Math.sign(growth);
  const pct = Math.round(growth * 100);
  return { side, label: side > 0 ? "긍정" : side < 0 ? "부정" : "비슷", detail: `이익 ${pct > 0 ? "+" : ""}${pct}% 예상` };
}

/** 주간 종가에서 swing 이상 꺾인 곳을 고점·저점으로 잡는다. 지금 값이 직전 고점(저점)을 넘었으면 그것도 센다 */
export function pivots(closes: number[], swing = 0.1) {
  const highs: number[] = [];
  const lows: number[] = [];
  let hi = closes[0];
  let lo = closes[0];
  let dir = 0;
  for (const c of closes) {
    if (dir >= 0 && c > hi) hi = c;
    if (dir <= 0 && c < lo) lo = c;
    if (dir >= 0 && c <= hi * (1 - swing)) {
      highs.push(hi);
      dir = -1;
      lo = c;
    } else if (dir <= 0 && c >= lo * (1 + swing)) {
      if (dir < 0) lows.push(lo);
      dir = 1;
      hi = c;
    }
  }
  if (dir > 0 && highs.length && hi > highs[highs.length - 1]) highs.push(hi);
  if (dir < 0 && lows.length && lo < lows[lows.length - 1]) lows.push(lo);
  return { highs, lows };
}

/** [R-W] [R-M] 고점이 연달아 2번 이상 높아지면 W, 2번 이상 못 넘고 저점도 낮아지면 M */
export function pattern(closes: number[]): { kind: "W" | "M"; times: number } | null {
  if (closes.length < 20) return null;
  const { highs, lows } = pivots(closes);
  const tail = (ok: (prev: number, next: number) => boolean) => {
    let n = 0;
    for (let i = highs.length - 1; i > 0 && ok(highs[i - 1], highs[i]); i--) n++;
    return n;
  };
  const up = tail((a, b) => b > a);
  if (up >= 2 && closes[closes.length - 1] > (lows[lows.length - 1] ?? 0)) return { kind: "W", times: up };
  const down = tail((a, b) => b <= a);
  if (down >= 2 && lows.length >= 2 && lows[lows.length - 1] < lows[lows.length - 2]) return { kind: "M", times: down };
  return null;
}

const EARNINGS = /실적|영업이익|매출|순이익|어닝|분기|earnings|revenue|profit/i;
const AHEAD = /전망|예상|기대|앞두|관측|컨센서스|예정|preview|expect|forecast/i;

/** [E-PRICED] 날짜가 온 일정의 기대 뉴스는 내린다. 남은 실적 기대 뉴스에는 공시날을 적는다 */
export function prune(news: News[], next: string | null, last: string | null, today = kstDay()): News[] {
  return news
    .filter((n) => {
      const published = kstDay(n.date);
      if (last && published <= last && EARNINGS.test(n.title) && AHEAD.test(n.title)) return false;
      // 제목에 적힌 날짜가 지난 예고 기사
      const m = n.title.match(/(\d{1,2})월\s?(\d{1,2})일/);
      if (m && /예정|앞두|발표한다|공개한다|개최한다/.test(n.title)) {
        const date = `${published.slice(0, 4)}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
        if (date >= published && date < today) return false;
      }
      return true;
    })
    .map((n) => ({ ...n, schedule: next && EARNINGS.test(n.title) && AHEAD.test(n.title) ? next : undefined }));
}

export interface Ground {
  closes: number[]; // 주간 종가, 오래된 것부터 (2년 안팎)
  schedule?: Schedule;
  events: MarketEvent[];
  rateChange: number | null; // 미국 10년물 3개월 변화 %p
  country: "KR" | "US" | "JP";
  action: "매수" | "매도" | "보유" | "기다림";
}

export function factorsFor(g: Ground, today = kstDay()): Factor[] {
  const out: Factor[] = [];
  const add = (rule: string, side: Factor["side"], text: string) => out.push({ rule, side, text });

  const s = g.schedule;
  const left = s ? daysUntil(s.date, today) : null;
  if (s && left != null && left >= 0 && left <= 60) {
    const when = `${md(s.date)} 실적발표${s.estimate ? " 예정" : ""}(${left === 0 ? "오늘" : `${left}일 뒤`})`;
    if (s.growth == null) add("E-PRICED", "note", `${when}. 기대는 발표 전에 주가에 먼저 들어갑니다`);
    else if (outlook(s.growth).side === 0) add("E-PRICED", "note", `${when}. 증권사는 1년 전과 비슷한 이익을 예상합니다`);
    else if (s.growth > 0) add("E-UP", left <= 1 ? "sell" : "note", `${when}. 증권사는 1년 전보다 이익 증가를 예상합니다. 지침: 공시날까지 보고 매도`);
    else add("E-DOWN", left <= 1 ? "buy" : "note", `${when}. 증권사는 1년 전보다 이익 감소를 예상합니다. 지침: 발표 하루 전 마감 직전이 매수 자리`);
  }

  const recent = g.closes.slice(-104);
  const shape = pattern(recent);
  if (shape?.kind === "W") add("R-W", "buy", `직전 고점을 ${shape.times}번 연달아 넘었습니다(이중상승 W). 보조 수단입니다`);
  if (shape?.kind === "M") add("R-M", "sell", `직전 고점을 ${shape.times}번 연달아 못 넘고 저점이 낮아졌습니다(이중하락 M). 보조 수단입니다`);

  const year = g.closes.slice(-52);
  const gain = year.length > 40 ? (year[year.length - 1] / year[0] - 1) * 100 : 0;
  if (gain >= 80) add("E-KNOWN", "note", `1년 새 ${Math.round(gain)}% 올랐습니다. 몇 년 뒤의 기대까지 반영됐을 수 있습니다`);

  // "금리가 올랐다고 바로 팔지 않는다"는 말이라 매도타이밍일 때만 보여준다
  const hike = g.events.some((e) => e.type === "hike" && listed(e, today) && (e.country === g.country || (g.country === "KR" && e.country === "US")));
  if (g.action === "매도" && (hike || (g.rateChange != null && g.rateChange >= 0.25 && g.country === "US"))) {
    add("E-RATE", "note", "금리가 올랐습니다. 예상된 인상은 주가가 먼저 오를 수 있어 금리만 보고 팔지는 않습니다");
  }
  if (g.events.some((e) => e.type === "cut" && (e.country === g.country || (g.country === "KR" && e.country === "US")))) add("M-RATE-DOWN", "buy", "중앙은행이 금리를 내렸습니다");

  if (g.action === "매수") {
    add("K-DO-2", "check", "돈을 충분히 확보했나요? 압박감 없이 살 수 있어야 합니다 (권고 2)");
    add("K-DO-8", "check", "대단한 상상이 가능한 회사인가요? (권고 8)");
  }
  if (g.action === "매도") {
    add("K-DO-6", "check", "새 국면이 보이면 바로 팝니다. 옛 시세에 연연하지 않습니다 (권고 6, 금기 4)");
    add("K-NO-8", "check", "단기 수익만 얻으려고 파는 것은 아닌가요? (금기 8)");
  }
  return out;
}
