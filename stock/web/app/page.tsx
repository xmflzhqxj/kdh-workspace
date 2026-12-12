import { db } from "@/lib/db";
import { daysLeft } from "@/lib/expiry";
import { kbSession } from "@/lib/kb";
import { passkeys } from "@/lib/passkey";
import { loadStrategy } from "@/lib/strategy";
import type { Position, Snapshot, Watch } from "@/lib/types";
import Dashboard from "./Dashboard";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** 화면을 열 때마다 KB 잔고를 새로 읽는다. 실패하면 마지막 값을 보여준다. */
async function livePositions() {
  try {
    const kb = await kbSession();
    const positions = await kb.positions();
    await kb.saveCount();
    return { positions, live: new Date().toISOString() };
  } catch (e) {
    return { positions: ((await db.get<Position[]>("positions")) ?? []).filter((p) => p.market !== "FUND"), live: null, error: (e as Error).message };
  }
}

export default async function Page() {
  const account = await livePositions();
  const [snapshot, watch, top, expiry, keys] = await Promise.all([
    db.get<Snapshot>("snapshot"),
    db.get<Watch[]>("watch"),
    db.get<{ list: Watch[] }>("top10"),
    daysLeft(),
    passkeys(),
  ]);
  const { oilMovePct: oil, rateMovePoint: rate } = loadStrategy().config;
  return <Dashboard account={account} snapshot={snapshot} watch={watch ?? []} top={top?.list ?? []} expiry={expiry} passkeyCount={keys.length} thresholds={{ oil, rate }} />;
}
