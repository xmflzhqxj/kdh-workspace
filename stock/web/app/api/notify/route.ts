import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPrefs, SECTIONS } from "@/lib/sections";

/** 알림에 넣을 묶음을 켜고 끈다. 로그인한 사람만 (proxy.ts) */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const id = String(b.id ?? "");
  if (!SECTIONS.some((s) => s.id === id) || typeof b.on !== "boolean") return NextResponse.json({ error: "잘못된 요청" }, { status: 400 });
  const prefs = { ...(await loadPrefs()), [id]: b.on };
  await db.set("notify_sections", prefs);
  return NextResponse.json({ ok: true, prefs });
}
