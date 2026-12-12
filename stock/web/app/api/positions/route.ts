import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kbSession } from "@/lib/kb";

export const maxDuration = 60;

/**
 * KB 잔고만 새로 읽는다. 화면은 저장해 둔 값을 먼저 그리고 이 값으로 바꾼다.
 * 분석이 "다 판 종목"을 알아보는 positions 와 섞이지 않게 live 에 따로 저장한다.
 */
export async function POST() {
  try {
    const kb = await kbSession();
    const positions = await kb.positions();
    const live = new Date().toISOString();
    await Promise.all([db.set("live", { positions, at: live }), kb.saveCount()]);
    return NextResponse.json({ positions, live });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
