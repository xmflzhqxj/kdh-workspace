/** 예측과 실제를 나란히 볼 종목: 보유했거나 관심에 담은 개별 회사 주식 */
import { db } from "./db";
import type { Learned } from "./learn";
import type { Snapshot, Watch } from "./types";
import { isCompany } from "./universe";

export async function mine(learned: Learned | null | undefined) {
  const [snapshot, watch] = await Promise.all([db.get<Snapshot>("snapshot"), db.get<Watch[]>("watch")]);
  const liked = new Set((watch ?? []).map((w) => w.symbol));
  return (snapshot?.items ?? [])
    .filter((i) => (i.kind === "stock" || isCompany(i.name)) && (i.qty > 0 || liked.has(i.symbol)))
    .sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || a.name.localeCompare(b.name, "ko"))
    // 보유 수량·금액(KB 값)은 화면으로 넘기지 않는다
    .map((i) => ({ symbol: i.symbol, name: i.name, owned: i.qty > 0, shown: i.signal?.phase, past: learned?.past?.[i.symbol] ?? [] }));
}
