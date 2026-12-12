import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  const b = await req.json();
  const endpoint = String(b.endpoint ?? "");
  if (!endpoint.startsWith("https://") || !b.keys?.p256dh || !b.keys?.auth) return NextResponse.json({ error: "잘못된 구독" }, { status: 400 });
  await db.saveSub(endpoint, String(b.keys.p256dh), String(b.keys.auth));
  return NextResponse.json({ ok: true });
}
