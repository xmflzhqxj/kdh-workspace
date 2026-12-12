import { NextResponse } from "next/server";
import { runScan } from "@/lib/scan";

export const maxDuration = 60;

/** 화면의 "지금 분석" */
export async function POST(req: Request) {
  try {
    return NextResponse.json(await runScan(new URL(req.url).origin));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
