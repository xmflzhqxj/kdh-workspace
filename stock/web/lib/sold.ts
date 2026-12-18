import { db } from "./db";
import type { Position, Watch } from "./types";

/**
 * 다 판 종목은 보유에서 빠지고 관심으로 옮겨 매수 타이밍을 계속 본다.
 * 직전에 알던 보유 목록(분석 때 저장한 것과 마지막 잔고 조회)에 있었는데 지금 잔고에 없는 종목이 대상이다.
 * 바뀌었으면 새 관심 목록을, 아니면 null 을 돌려준다.
 */
export async function moveSold(now: Position[], before: (Position[] | null | undefined)[]): Promise<Watch[] | null> {
  const held = new Set(now.map((p) => p.symbol));
  const watch = (await db.get<Watch[]>("watch")) ?? [];
  const seen = new Set(watch.map((w) => w.symbol));
  const sold: Watch[] = [];
  for (const p of before.flatMap((l) => l ?? [])) {
    if (p.market === "FUND" || held.has(p.symbol) || seen.has(p.symbol)) continue;
    seen.add(p.symbol);
    sold.push({ symbol: p.symbol, name: p.name, market: p.market as Watch["market"], exch: p.exch });
  }
  if (!sold.length) return null;
  const next = [...watch, ...sold];
  await db.set("watch", next);
  return next;
}
