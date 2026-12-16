import { db } from "@/lib/db";
import type { Agents, Learned } from "@/lib/learn";
import type { Reaction } from "@/lib/reaction";
import { daysLeft } from "@/lib/expiry";
import { passkeys } from "@/lib/passkey";
import type { Position, Snapshot, Watch } from "@/lib/types";
import Dashboard from "./Dashboard";
import SlidePage from "./SlidePage";

export const dynamic = "force-dynamic";

/** 저장해 둔 값으로 바로 그린다. KB 잔고는 화면이 뜬 뒤에 새로 읽는다 (api/positions). */
export default async function Page() {
  const [live, saved, snapshot, watch, top, expiry, keys, learned, react, agents] = await Promise.all([
    db.get<{ positions: Position[]; at: string }>("live"),
    db.get<Position[]>("positions"),
    db.get<Snapshot>("snapshot"),
    db.get<Watch[]>("watch"),
    db.get<{ list: Watch[] }>("top10"),
    daysLeft(),
    passkeys(),
    db.get<Learned>("learn"),
    db.get<Record<string, Reaction>>("react"),
    db.get<Agents>("agents"),
  ]);
  // 예측과 과거 반응은 종목에 붙여 보낸다
  for (const i of snapshot?.items ?? []) {
    i.forecast = learned?.now[i.symbol];
    i.reaction = react?.[i.symbol];
    i.agent = agents?.[i.symbol];
  }
  const account = { positions: (live?.positions ?? saved ?? []).filter((p) => p.market !== "FUND"), live: live?.at ?? null };
  return <SlidePage><Dashboard account={account} snapshot={snapshot} watch={watch ?? []} top={top?.list ?? []} expiry={expiry} passkeyCount={keys.length} /></SlidePage>;
}
