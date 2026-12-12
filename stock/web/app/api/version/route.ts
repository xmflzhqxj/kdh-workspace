import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** 지금 배포된 빌드. 화면이 들고 있는 값과 다르면 새로고침을 권한다. */
export function GET() {
  return NextResponse.json({ build: process.env.NEXT_PUBLIC_BUILD }, { headers: { "Cache-Control": "no-store" } });
}
