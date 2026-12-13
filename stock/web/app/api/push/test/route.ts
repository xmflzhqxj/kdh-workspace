import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { actionOf, headline } from "@/lib/brief";
import { sendPush } from "@/lib/push";
import type { Snapshot } from "@/lib/types";

export const maxDuration = 60;

/** 알림을 켜면 지금 타이밍인 종목을 바로 보내 준다 (이미 지나간 첫 알림을 놓치지 않게). */
export async function POST(req: Request) {
  const items = (await db.get<Snapshot>("snapshot"))?.items ?? [];
  const todo = items
    .filter((i) => actionOf(i) === "매도" || actionOf(i) === "매수")
    .sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || Number(actionOf(b) === "매도") - Number(actionOf(a) === "매도"));
  const lines = todo.slice(0, 8).map((i) => `${headline(i, items)}${i.qty > 0 ? "" : " (관심)"}`);
  if (todo.length > 8) lines.push(`외 ${todo.length - 8}개는 앱에서`);
  const count = (a: string) => todo.filter((i) => actionOf(i) === a).length;
  const origin = new URL(req.url).origin;
  const msg = { title: todo.length ? `지금 매도 ${count("매도")} · 매수 ${count("매수")}` : "알림이 켜졌습니다", body: lines.join("\n") || "지금 매수·매도 타이밍인 종목은 없습니다.", url: "/" };
  // ?later=1: 휴대폰을 잠그고 확인할 수 있게 20초 뒤에 보낸다
  if (new URL(req.url).searchParams.has("later")) {
    const devices = (await db.subs()).length;
    if (devices) after(async () => { await new Promise((r) => setTimeout(r, 20000)); await sendPush(origin, msg); });
    return NextResponse.json({ devices, sent: 0 });
  }
  return NextResponse.json(await sendPush(origin, msg));
}
