import { db } from "@/lib/db";
import { daysLeft } from "@/lib/expiry";
import { passkeys } from "@/lib/passkey";
import { loadStrategy } from "@/lib/strategy";
import type { Position, Snapshot, Watch } from "@/lib/types";
import Dashboard from "./Dashboard";

export const dynamic = "force-dynamic";

/** 저장해 둔 값으로 바로 그린다. KB 잔고는 화면이 뜬 뒤에 새로 읽는다 (api/positions). */
export default async function Page() {
  const [live, saved, snapshot, watch, top, expiry, keys] = await Promise.all([
    db.get<{ positions: Position[]; at: string }>("live"),
    db.get<Position[]>("positions"),
    db.get<Snapshot>("snapshot"),
    db.get<Watch[]>("watch"),
    db.get<{ list: Watch[] }>("top10"),
    daysLeft(),
    passkeys(),
  ]);
  const account = { positions: (live?.positions ?? saved ?? []).filter((p) => p.market !== "FUND"), live: live?.at ?? null };
  const { oilMovePct: oil, rateMovePoint: rate } = loadStrategy().config;
  return <Dashboard account={account} snapshot={snapshot} watch={watch ?? []} top={top?.list ?? []} expiry={expiry} passkeyCount={keys.length} thresholds={{ oil, rate }} />;
}
