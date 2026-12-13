import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { eventKey } from "@/lib/events";
import type { MarketEvent, Snapshot } from "@/lib/types";

/** 뉴스를 잘못 읽었거나 이미 끝난 사건을 지운다. 다음 분석부터 타이밍에 반영하지 않는다. */
export async function POST(req: Request) {
  const { key } = await req.json();
  const same = (e: MarketEvent) => eventKey(e) === key;
  const events = (await db.get<MarketEvent[]>("events")) ?? [];
  await db.set("events", events.map((e) => (same(e) ? { ...e, ignored: true } : e)));
  const snapshot = await db.get<Snapshot>("snapshot");
  if (snapshot) await db.set("snapshot", { ...snapshot, events: snapshot.events?.filter((e) => !same(e)) });
  return NextResponse.json({ ok: true });
}
