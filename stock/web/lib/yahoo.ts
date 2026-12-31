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
  history?: { quarter: string; actual: number; estimate: number }[]; // 최근 분기의 실제·예상 주당이익
}

type Num = { raw?: number } | undefined;

export async function fetchProfile(ticker: string): Promise<Profile> {
  session ??= open();
  const { cookie, crumb } = await session.catch((e) => {
    session = null;
    throw e;
  });
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(ticker)}?modules=calendarEvents,earningsTrend,earningsHistory,financialData&crumb=${encodeURIComponent(crumb)}`;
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
    history: (r.earningsHistory?.history ?? []).flatMap((h: { quarter?: { fmt?: string }; epsActual?: Num; epsEstimate?: Num }) =>
      h.quarter?.fmt && h.epsActual?.raw != null && h.epsEstimate?.raw != null ? [{ quarter: h.quarter.fmt, actual: h.epsActual.raw, estimate: h.epsEstimate.raw }] : [],
    ),
  };
}

/** Yahoo 의 업종 구분. 분야를 물으면 여기서 해외(미국 상장) 기업을 찾는다 */
export const INDUSTRIES = "aerospace-defense airlines apparel-manufacturing auto-manufacturers auto-parts banks-diversified beverages-non-alcoholic beverages-wineries-distilleries biotechnology building-materials chemicals communication-equipment computer-hardware confectioners consumer-electronics copper credit-services drug-manufacturers-general electrical-equipment-parts electronic-components electronic-gaming-multimedia engineering-construction entertainment farm-heavy-construction-machinery footwear-accessories furnishings-fixtures-appliances gambling gold household-personal-products information-technology-services insurance-diversified integrated-freight-logistics internet-content-information internet-retail leisure lodging luxury-goods marine-shipping medical-devices oil-gas-integrated other-industrial-metals-mining packaged-foods publishing railroads recreational-vehicles residential-construction restaurants security-protection-services semiconductor-equipment-materials semiconductors software-application software-infrastructure solar specialty-industrial-machinery specialty-retail steel telecom-services tobacco travel-services uranium utilities-independent-power-producers utilities-regulated-electric utilities-renewable waste-management".split(" ");

/** 업종의 큰 회사들 (미국 상장, 시가총액 순) */
export async function fetchIndustry(key: string): Promise<{ symbol: string; name: string }[]> {
  session ??= open();
  const { cookie, crumb } = await session.catch((e) => {
    session = null;
    throw e;
  });
  const res = await fetch(`https://query1.finance.yahoo.com/v1/finance/industries/${key}?formatted=false&region=US&lang=en-US&crumb=${encodeURIComponent(crumb)}`, { headers: { ...UA, cookie }, cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (res.status === 401) session = null;
  if (!res.ok) return [];
  const list: { symbol?: string; name?: string }[] = (await res.json())?.data?.topCompanies ?? [];
  return list.flatMap((c) => (c.symbol && c.name && /^[A-Z]{1,5}$/.test(c.symbol) ? [{ symbol: c.symbol, name: c.name }] : [])).slice(0, 15);
}

export interface Earning {
  at: string; // 발표 시각 (ISO)
  estimate: number | null; // 증권사 예상 주당이익
  actual: number;
}

/** 지난 실적발표 목록. Yahoo 의 이 목록은 2025년 중반까지만 있어, 그 뒤는 일정에서 지켜본 날짜로 잇는다 */
export async function fetchEarnings(ticker: string): Promise<Earning[]> {
  session ??= open();
  const { cookie, crumb } = await session.catch((e) => {
    session = null;
    throw e;
  });
  const res = await fetch(`https://query1.finance.yahoo.com/v1/finance/visualization?lang=en-US&region=US&crumb=${encodeURIComponent(crumb)}`, {
    method: "POST",
    headers: { ...UA, cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ offset: 0, size: 100, sortField: "startdatetime", sortType: "DESC", entityIdType: "earnings", includeFields: ["startdatetime", "epsestimate", "epsactual", "eventtype"], query: { operator: "eq", operands: ["ticker", ticker] } }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 401) session = null;
  if (!res.ok) throw new Error(`실적 기록 조회 실패 (${ticker}, ${res.status})`);
  const doc = (await res.json())?.finance?.result?.[0]?.documents?.[0];
  const col = (name: string) => doc.columns.findIndex((c: { id: string }) => c.id === name);
  if (!doc?.columns) return [];
  const [at, estimate, actual, type] = ["startdatetime", "epsestimate", "epsactual", "eventtype"].map(col);
  // eventtype 1 은 설명회, 11 은 주주총회. 실제 이익이 적힌 발표만 남긴다
  return (doc.rows as (string | number | null)[][])
    .filter((r) => r[actual] != null && r[type] !== "1" && r[type] !== "11")
    .map((r) => ({ at: String(r[at]), estimate: r[estimate] as number | null, actual: r[actual] as number }));
}
