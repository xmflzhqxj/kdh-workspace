import { NextResponse } from "next/server";
import { kbToken } from "@/lib/kb";

export async function POST() {
  try {
    const t = await kbToken();
    return NextResponse.json({ ok: true, reused: t.reused, expiresAt: t.expiresAt });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
