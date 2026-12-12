import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { MarketEvent, Snapshot } from "@/lib/types";

/** 뉴스를 잘못 읽은 사건을 무시한다. 다음 분석부터 타이밍에 반영하지 않는다. */
export async function POST(req: Request) {
  const { type, country } = await req.json();
  const same = (e: MarketEvent) => e.type === type && e.country === country;
  const events = (await db.get<MarketEvent[]>("events")) ?? [];
  await db.set("events", events.map((e) => (same(e) ? { ...e, ignored: true } : e)));
  const snapshot = await db.get<Snapshot>("snapshot");
  if (snapshot) await db.set("snapshot", { ...snapshot, events: snapshot.events?.filter((e) => !same(e)) });
  return NextResponse.json({ ok: true });
}
