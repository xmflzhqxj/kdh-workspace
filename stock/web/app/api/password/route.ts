import { NextResponse } from "next/server";
import { checkPassword, COOKIE, cookieOptions, getPassword, makePassword, sessionValue } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  const { current, next } = await req.json();
  const record = await getPassword();
  if (!record || !checkPassword(String(current ?? ""), record)) return NextResponse.json({ error: "지금 비밀번호가 맞지 않습니다." }, { status: 400 });
  if (String(next ?? "").length < 6) return NextResponse.json({ error: "새 비밀번호는 6자 이상이어야 합니다." }, { status: 400 });
  const updated = makePassword(String(next));
  await db.set("password", updated);
  await db.set("passkeys", []); // Face ID 는 새 비밀번호로 다시 등록
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, sessionValue(updated), cookieOptions);
  return res;
}
