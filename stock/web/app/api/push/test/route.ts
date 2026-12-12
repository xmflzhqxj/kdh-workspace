import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { shown } from "@/lib/engine";
import { sendPush } from "@/lib/push";
import type { Snapshot } from "@/lib/types";

/** 알림을 켜면 지금 타이밍인 종목을 바로 보내 준다 (이미 지나간 첫 알림을 놓치지 않게). */
export async function POST(req: Request) {
  const items = (await db.get<Snapshot>("snapshot"))?.items ?? [];
  const lines = items
    .flatMap((i) => {
      const action = i.signal && shown(i.call?.action ?? i.signal.action, i.qty > 0);
      return action === "매수" || action === "매도" ? [{ owned: i.qty > 0, text: `${i.name} ${action}타이밍 (${i.signal!.phase})` }] : [];
    })
    .sort((a, b) => Number(b.owned) - Number(a.owned));
  const more = lines.length > 8 ? `\n외 ${lines.length - 8}개` : "";
  const body = lines.length ? lines.slice(0, 8).map((l) => l.text).join("\n") + more : "알림이 켜졌습니다. 지금 매수·매도 타이밍인 종목은 없습니다.";
  return NextResponse.json(await sendPush(new URL(req.url).origin, { title: lines.length ? `지금 타이밍인 종목 ${lines.length}개` : "주식 알림", body, url: "/" }));
}
