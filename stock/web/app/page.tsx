import { db } from "@/lib/db";
import { slimItem } from "@/lib/slim";
import { daysLeft } from "@/lib/expiry";
import { passkeys } from "@/lib/passkey";
import type { Position, Snapshot, Watch } from "@/lib/types";
import Dashboard from "./Dashboard";
import SlidePage from "./SlidePage";

export const dynamic = "force-dynamic";

/** 저장해 둔 값으로 바로 그린다. KB 잔고·현재가는 화면이 뜬 뒤에 새로 읽는다 (api/live). */
export default async function Page() {
  // 저장값은 한 번의 요청으로 읽는다 (여러 번 왕복하지 않는다)
  const [kv, expiry, keys] = await Promise.all([db.getMany(["live", "positions", "snapshot", "watch", "top10"]), daysLeft(), passkeys()]);
  const live = kv.live as { positions: Position[]; at: string } | null | undefined;
  const saved = kv.positions as Position[] | null | undefined;
  const snapshot = (kv.snapshot ?? null) as Snapshot | null;
  const watch = kv.watch as Watch[] | null | undefined;
  const top = kv.top10 as { list: Watch[] } | null | undefined;
  // 큰 자료(뉴스·주별 표·예측·과거 반응)는 보내지 않는다. 종목을 펼치면 /api/detail 에서 받는다
  if (snapshot) snapshot.items = snapshot.items.map(slimItem);
  const account = { positions: (live?.positions ?? saved ?? []).filter((p) => p.market !== "FUND"), live: live?.at ?? null };
  return <SlidePage><Dashboard account={account} snapshot={snapshot} watch={watch ?? []} top={top?.list ?? []} expiry={expiry} passkeyCount={keys.length} /></SlidePage>;
}
