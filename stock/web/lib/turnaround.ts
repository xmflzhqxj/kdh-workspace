/**
 * [E-TURN] 앞으로 뜰 분야에서 턴어라운드 후보 찾기: 지금 적자인데, 매출이 늘거나 영업에서 현금이 들어오는 회사.
 * 분야와 후보는 여기서 고친다. 관심 종목도 같은 기준으로 함께 본다. 하루 한 번.
 */
import { db } from "./db";
import { kstDay } from "./insight";
import type { Turnaround } from "./types";
import { fetchProfile } from "./yahoo";

type Candidate = [ticker: string, name: string];
const SECTORS: Record<string, Candidate[]> = {
  "AI·반도체": [["INTC", "인텔"], ["WOLF", "울프스피드"], ["042700.KS", "한미반도체"], ["000990.KS", "DB하이텍"]],
  로봇: [["277810.KQ", "레인보우로보틱스"], ["454910.KS", "두산로보틱스"], ["108490.KQ", "로보티즈"], ["SYM", "심보틱"]],
  "2차전지·전기차": [["006400.KS", "삼성SDI"], ["373220.KS", "LG에너지솔루션"], ["247540.KQ", "에코프로비엠"], ["096770.KS", "SK이노베이션"], ["RIVN", "리비안"], ["ALB", "앨버말"]],
  "원전·전력·수소": [["SMR", "뉴스케일 파워"], ["OKLO", "오클로"], ["PLUG", "플러그 파워"], ["336260.KS", "두산퓨얼셀"], ["009830.KS", "한화솔루션"]],
  "우주·방산": [["RKLB", "로켓랩"], ["LUNR", "인튜이티브 머신스"]],
  바이오: [["302440.KS", "SK바이오사이언스"], ["326030.KS", "SK바이오팜"], ["MRNA", "모더나"], ["CRSP", "크리스퍼"]],
};

const symbolOf = (ticker: string) => ticker.replace(/\.(KS|KQ|T)$/, "");
const marketOf = (ticker: string): Turnaround["market"] => (/\.(KS|KQ)$/.test(ticker) ? "KR" : ticker.endsWith(".T") ? "JP" : "US");

export async function screen(watch: { symbol: string; name: string; group: string }[], tickerOf: (symbol: string) => Promise<string | null>): Promise<Turnaround[]> {
  const saved = await db.get<{ day: string; list: Turnaround[] }>("turnaround");
  if (saved?.day === kstDay()) return saved.list;

  const all = new Map<string, { ticker: string; name: string; sector: string }>();
  for (const [sector, list] of Object.entries(SECTORS)) for (const [ticker, name] of list) all.set(symbolOf(ticker), { ticker, name, sector });
  for (const w of watch) {
    if (all.has(w.symbol)) continue;
    const ticker = await tickerOf(w.symbol);
    if (ticker) all.set(w.symbol, { ticker, name: w.name, sector: w.group });
  }

  const found: Turnaround[] = [];
  const list = [...all.values()];
  let read = 0;
  for (let at = 0; at < list.length; at += 8) {
    await Promise.all(
      list.slice(at, at + 8).map(async (c) => {
        const p = await fetchProfile(c.ticker).catch(() => null);
        if (!p) return;
        read++;
        if (p.margin == null || p.margin >= 0) return;
        if (!((p.revenue ?? 0) > 0 || (p.cashflow ?? 0) > 0)) return;
        found.push({ symbol: symbolOf(c.ticker), name: c.name, sector: c.sector, market: marketOf(c.ticker), margin: p.margin, revenue: p.revenue, cashflow: p.cashflow, debt: p.debt });
      }),
    );
  }
  if (!read) return saved?.list ?? []; // 모두 실패하면 어제 것
  found.sort((a, b) => a.sector.localeCompare(b.sector) || (b.revenue ?? 0) - (a.revenue ?? 0));
  await db.set("turnaround", { day: kstDay(), list: found });
  return found;
}
