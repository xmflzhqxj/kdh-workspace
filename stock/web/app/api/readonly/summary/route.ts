import { NextResponse } from "next/server";
import { sameSecret } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysLeft } from "@/lib/expiry";
import { buildReadonlySummary, type Stored } from "@/lib/readonly";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/readonly/summary[?detail=1]  외부 비서가 읽기만 한다.
 * 헤더 Authorization: Bearer <PICKLE_READ_KEY>. 주소(쿼리)로는 키를 받지 않는다. 키·잔고·오류 원문은 로그에 남기지 않는다.
 */
export async function GET(req: Request) {
  const expected = process.env.PICKLE_READ_KEY;
  const given = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  // 환경변수가 없거나 너무 짧으면 아무도 못 읽는다
  if (!given || !expected || expected.length < 32 || !sameSecret(given, expected)) return reply({ error: "unauthorized" }, 401);
  try {
    const [kv, alerts, expiry] = await Promise.all([db.getMany(["snapshot", "live", "positions", "learn", "push_log"]), db.alerts(), daysLeft()]);
    return reply(buildReadonlySummary(kv as Stored, alerts, expiry, new URL(req.url).searchParams.get("detail") === "1"));
  } catch {
    console.error("readonly summary failed");
    return reply({ error: "server_error" }, 500);
  }
}
