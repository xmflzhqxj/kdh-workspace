import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 배포된 빌드와 마지막 분석 시각. 달라진 것이 있을 때만 화면이 다시 가져온다. */
export async function GET() {
  const scannedAt = await db.get<string>("scanned_at");
  return NextResponse.json({ build: process.env.NEXT_PUBLIC_BUILD, scannedAt }, { headers: { "Cache-Control": "no-store" } });
}
