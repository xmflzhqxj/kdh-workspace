import type { Bar } from "./engine";

/** Yahoo Finance 일봉 (키 불필요, 지연 시세). */
export interface Series {
  bars: Bar[];
  price: number;
  prevClose: number;
}

/** Yahoo 가 아는 회사 이름. 티커가 맞는지 확인할 때 쓴다 */
export async function fetchName(symbol: string): Promise<string> {
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol.replace(".", "-"))}?range=1d&interval=1d`, { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
  const meta = res.ok ? (await res.json())?.chart?.result?.[0]?.meta : null;
  return meta?.longName ?? meta?.shortName ?? "";
}

export async function fetchSeries(symbol: string, range = "1y"): Promise<Series> {
  // "max" 를 range 로 주면 월봉이 오므로 기간을 직접 준다
  const span = range === "max" ? `period1=-2000000000&period2=${Math.floor(Date.now() / 1000)}` : `range=${range}`;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${span}&interval=1d`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`시세 조회 실패 (${symbol}, ${res.status})`);
  const r = (await res.json())?.chart?.result?.[0];
  if (!r?.timestamp) throw new Error(`시세 없음 (${symbol})`);
  const q = r.indicators.quote[0];
  const rows: (Bar & { t: number })[] = [];
  r.timestamp.forEach((t: number, i: number) => {
    if (q.close[i] > 0) rows.push({ t, date: new Date((t + (r.meta.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10).replace(/-/g, ""), close: q.close[i], volume: q.volume?.[i] ?? 0 });
  });
  if (rows.length < 2) throw new Error(`시세 부족 (${symbol})`);
  const price: number = r.meta.regularMarketPrice ?? rows[rows.length - 1].close;
  const prevClose = rows[rows.length - 2].close;
  // 장중의 미완성 일봉은 거래량 비교를 왜곡하므로 제외한다
  const session = r.meta.currentTradingPeriod?.regular;
  const open = session && Date.now() / 1000 < session.end && rows[rows.length - 1].t >= session.start;
  return { bars: (open ? rows.slice(0, -1) : rows).map(({ date, close, volume }) => ({ date, close, volume })), price, prevClose };
}
