import type { Usage } from "@/lib/ai";
import { db } from "@/lib/db";
import { daysLeft } from "@/lib/expiry";
import { passkeys } from "@/lib/passkey";
import type { Snapshot } from "@/lib/types";
import SettingsView from "./SettingsView";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [snapshot, alerts, expiry, calls, keys, usage] = await Promise.all([
    db.get<Snapshot>("snapshot"),
    db.alerts(),
    daysLeft(),
    db.get<{ date: string; n: number }>("kb_calls"),
    passkeys(),
    db.get<Usage>("ai_usage"),
  ]);
  return <SettingsView snapshot={snapshot} alerts={alerts} expiry={expiry} calls={calls} passkeyCount={keys.length} ai={!!process.env.GEMINI_API_KEY} usage={usage} />;
}
