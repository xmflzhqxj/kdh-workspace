import { NextResponse } from "next/server";
import { sameSecret } from "@/lib/auth";
import { db } from "@/lib/db";
import { learn } from "@/lib/learn";
import { flush } from "@/lib/notify";
import { loadStrategy } from "@/lib/strategy";
import type { Snapshot } from "@/lib/types";
import { remindExpiry } from "@/lib/expiry";
import { sendPush } from "@/lib/push";
import { runScan } from "@/lib/scan";

export const maxDuration = 60;

/**
 * Supabase pg_cron 이 호출한다. 토큰은 DB 가 만들어 DB 안에만 보관한다 (supabase/cron.sql).
 * ?job=learn 은 예측 기록만 (장이 끝난 뒤 하루 두 번). 분석이 바쁘거나 느려도 거기에 막히지 않게 따로 돈다.
 * 정해진 시각의 푸시는 분석보다 먼저, 분석과 따로 보낸다: 분석이 늦거나 실패해도 약속한 알림은 마지막 분석으로 간다.
 */
export async function POST(req: Request) {
  const sent = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!sameSecret(sent, (await db.get<string>("cron_token")) ?? undefined)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const origin = url.origin;

  if (url.searchParams.get("job") === "learn") {
    try {
      const snapshot = await db.get<Snapshot>("snapshot");
      await learn(snapshot?.items ?? [], loadStrategy().config, snapshot?.macroNews);
      return NextResponse.json({ ok: true, job: "learn" });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
  }

  await remindExpiry(origin).catch(() => {});
  const digest = await flush(origin).catch((e: Error) => {
    void warn(origin, `정해진 시각의 알림을 보내지 못했습니다: ${e.message}`);
    return null;
  });
  const started = Date.now();
  try {
    const result = await runScan(origin);
    if (result.total && result.failed * 2 >= result.total) await warn(origin, `${result.total}개 중 ${result.failed}개 종목의 시세를 못 받았습니다.`);
    // 예측 기록은 시간이 남을 때만 (장이 끝난 뒤의 ?job=learn 이 확실히 돌린다). 실패해도 알림에는 영향이 없다
    let learned: string | undefined;
    if (!result.busy && Date.now() - started < 30e3) {
      const snapshot = await db.get<Snapshot>("snapshot");
      await learn(snapshot?.items ?? [], loadStrategy().config, snapshot?.macroNews).catch((e: Error) => (learned = e.message));
    }
    return NextResponse.json({ ok: true, ...result, learned, digest: digest?.sent ?? null });
  } catch (e) {
    await warn(origin, (e as Error).message);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/** 분석이 조용히 멈추지 않도록 하루 한 번 알린다. */
async function warn(origin: string, reason: string) {
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const title = "주식 분석에 문제가 있습니다";
  const body = `${reason} 이 상태에서는 매매 신호를 놓칠 수 있습니다.`;
  const { added } = await db.addAlert(`health:${day}`, title, body);
  if (added) await sendPush(origin, { title, body, url: "/" });
}
