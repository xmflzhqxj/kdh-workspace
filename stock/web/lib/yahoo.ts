/** Yahoo 의 기업 정보(실적발표일·증권사 예상·재무). 차트와 달리 쿠키와 crumb 이 필요하다. */
const UA = { "User-Agent": "Mozilla/5.0" };
let session: Promise<{ cookie: string; crumb: string }> | null = null;

async function open() {
  const r = await fetch("https://fc.yahoo.com", { headers: UA, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const res = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { ...UA, cookie }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const crumb = await res.text();
  if (!res.ok || !crumb || crumb.includes("<")) throw new Error("Yahoo 접속 실패");
  return { cookie, crumb };
}

export interface Profile {
  next: string | null; // 실적발표 예정일 YYYY-MM-DD (거래소 현지)
  estimate: boolean;
  call: string | null; // 지난 실적발표 설명회 날
  growth: number | null;
  margin: number | null;
  revenue: number | null;
  cashflow: number | null;
  debt: number | null;
}

type Num = { raw?: number } | undefined;

export async function fetchProfile(ticker: string): Promise<Profile> {
  session ??= open();
  const { cookie, crumb } = await session.catch((e) => {
    session = null;
    throw e;
  });
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(ticker)}?modules=calendarEvents,earningsTrend,financialData&crumb=${encodeURIComponent(crumb)}`;
  const res = await fetch(url, { headers: { ...UA, cookie }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (res.status === 401) session = null;
  if (!res.ok) throw new Error(`기업 정보 조회 실패 (${ticker}, ${res.status})`);
  const r = (await res.json())?.quoteSummary?.result?.[0];
  if (!r) throw new Error(`기업 정보 없음 (${ticker})`);
  const zone = /\.(KS|KQ|T)$/.test(ticker) ? "Asia/Seoul" : "America/New_York";
  const date = (v: Num) => (v?.raw ? new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(v.raw * 1000) : null);
  const e = r.calendarEvents?.earnings;
  const f = r.financialData;
  const num = (v: Num) => v?.raw ?? null;
  return {
    next: date(e?.earningsDate?.[0]),
    estimate: !!e?.isEarningsDateEstimate,
    call: date(e?.earningsCallDate?.[0]),
    growth: num(r.earningsTrend?.trend?.find((t: { period: string }) => t.period === "0q")?.growth),
    margin: num(f?.profitMargins),
    revenue: num(f?.revenueGrowth),
    cashflow: num(f?.operatingCashflow),
    debt: num(f?.debtToEquity),
  };
}
