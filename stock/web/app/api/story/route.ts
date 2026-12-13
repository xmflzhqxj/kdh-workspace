import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { story } from "@/lib/story";
import type { WeekBar } from "@/lib/types";

/** 저장해 둔 주봉으로 종목의 변천사를 만든다. 분석이 덧붙인 만큼 늘 최신이다. */
export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol") ?? "";
  const stored = await db.get<{ weeks: WeekBar[] }>(`hist:${symbol}`);
  const result = stored && story(stored.weeks);
  return result ? NextResponse.json(result) : NextResponse.json({ error: "아직 쌓인 과거 주가가 없습니다. 분석이 끝난 뒤 다시 열어 주세요." }, { status: 404 });
}
