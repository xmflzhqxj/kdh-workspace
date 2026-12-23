import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/** 휴대폰의 서비스 워커가 "알림을 받았다"고 알리는 곳. 로그인 없이 열려 있어, 등록된 기기 주소일 때만 적는다. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const id = String(b.id ?? "");
  if (!/^(KR|US):\d{8}(:open|:close)?$/.test(id) || !(await db.subs()).some((s) => s.endpoint === b.endpoint)) return NextResponse.json({ error: "잘못된 요청" }, { status: 400 });
  await db.add(`ack:${id}`, new Date().toISOString());
  return NextResponse.json({ ok: true });
}
