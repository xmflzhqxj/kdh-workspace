import type { Usage } from "@/lib/ai";
import { db } from "@/lib/db";
import type { Learned } from "@/lib/learn";
import { mine } from "@/lib/mine";
import type { PushLog } from "@/lib/notify";
import { loadPrefs } from "@/lib/sections";
import { daysLeft } from "@/lib/expiry";
import { passkeys } from "@/lib/passkey";
import type { Snapshot } from "@/lib/types";
import SlidePage from "../SlidePage";
import SettingsView from "./SettingsView";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [snapshot, alerts, expiry, keys, usage, chat, prefs] = await Promise.all([
    db.get<Snapshot>("snapshot"),
    db.alerts(),
    daysLeft(),
    passkeys(),
    db.get<Usage>("ai_usage"),
    db.get<{ date: string; n: number }>("ai_chat"),
    loadPrefs(),
  ]);
  // 국내장·미국장의 마지막 알림과, 휴대폰이 받았다고 회신한 시각
  const log = (await db.get<PushLog[]>("push_log")) ?? [];
  const pushes = await Promise.all(
    (["KR", "US"] as const).map(async (market) => {
      const last = log.find((l) => l.id.startsWith(market));
      return { market, last: last ?? null, got: last ? await db.get<string>(`ack:${last.id}`) : null };
    }),
  );
  const past = (await mine(await db.get<Learned>("learn"))).flatMap((s) => s.past.filter((x) => x.h === 4));
  const record = past.length ? `4주 전 예측, ${past.length}종목 중 ${past.filter((x) => x.top === x.now).length}종목 맞음` : "다음 분석 뒤에 나타납니다";
  return <SlidePage><SettingsView prefs={prefs} record={record} pushes={pushes} snapshot={snapshot} alerts={alerts} expiry={expiry} passkeyCount={keys.length} ai={!!process.env.GEMINI_API_KEY} usage={usage} chat={chat} /></SlidePage>;
}
