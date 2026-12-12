import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  const { date } = await req.json();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return NextResponse.json({ error: "날짜 형식이 아닙니다." }, { status: 400 });
  await db.set("api_expiry", date);
  return NextResponse.json({ ok: true });
}
