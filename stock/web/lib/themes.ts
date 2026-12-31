/**
 * 네이버 증권의 테마·업종 목록 (공개 JSON). KB 에는 업종·테마로 종목을 찾는 기능이 없어,
 * 어떤 분야에 어떤 국내 종목이 있는지는 여기서 읽는다. 시세는 읽은 코드를 KB 에서 다시 조회한다.
 */
import { db } from "./db";

export interface Group {
  kind: "theme" | "industry";
  no: number;
  name: string;
}
export interface Member {
  code: string;
  name: string;
  cap: number;
}

const get = async (path: string) => {
  const res = await fetch(`https://m.stock.naver.com/api/stocks/${path}`, { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`네이버 증권 ${res.status}`);
  return res.json();
};

/** 분야 이름은 자주 바뀌지 않아 일주일 저장해 둔다. 새로 못 읽으면 지난 것을 쓴다 */
export async function groups(): Promise<Group[]> {
  const saved = await db.get<{ at: number; list: Group[] }>("themes");
  if (saved && Date.now() - saved.at < 7 * 86400e3) return saved.list;
  try {
    const list: Group[] = [];
    for (const kind of ["industry", "theme"] as const) {
      // 한 번에 100개까지라 쪽을 넘긴다 (테마 260여 개)
      for (let page = 1, seen = 0; page <= 6; page++) {
        const j = await get(`${kind}?page=${page}&pageSize=100`);
        for (const g of j.groups ?? []) list.push({ kind, no: g.no, name: g.name });
        seen += j.groups?.length ?? 0;
        if (!j.groups?.length || seen >= j.totalCount) break;
      }
    }
    if (!list.length) throw new Error("분야 목록이 비었습니다");
    await db.set("themes", { at: Date.now(), list });
    return list;
  } catch {
    return saved?.list ?? [];
  }
}

/** 네이버 응답에서 종목만 골라 시가총액 큰 순으로 (순수 함수). ETF·우선주는 뺀다 */
export function largest(stocks: { itemCode?: string; stockName?: string; marketValueRaw?: string; stockEndType?: string }[], n: number): Member[] {
  return stocks
    .filter((s) => s.stockEndType === "stock" && /^\d[0-9A-Z]{4}0$/.test(s.itemCode ?? "") && s.stockName)
    .map((s) => ({ code: s.itemCode!, name: s.stockName!, cap: Number(s.marketValueRaw) || 0 }))
    .sort((a, b) => b.cap - a.cap)
    .slice(0, n);
}

export async function members(g: Group, n = 5): Promise<Member[]> {
  const j = await get(`${g.kind}/${g.no}?page=1&pageSize=100`).catch(() => null);
  return largest(j?.stocks ?? [], n);
}
