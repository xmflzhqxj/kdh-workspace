import { NextResponse } from "next/server";
import { COOKIE, cookieOptions, makePassword, sessionValue } from "@/lib/auth";
import { db } from "@/lib/db";

/** 비밀번호가 없을 때 딱 한 번만 설정된다 (DB 에서 없을 때만 저장). */
export async function POST(req: Request) {
  const form = await req.formData();
  const password = String(form.get("password") ?? "");
  if (password.length < 6 || password !== String(form.get("confirm") ?? "")) return NextResponse.redirect(new URL("/setup?error=1", req.url), 303);
  const record = makePassword(password);
  const { added } = await db.add("password", record);
  if (!added) return NextResponse.redirect(new URL("/login", req.url), 303);
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set(COOKIE, sessionValue(record), cookieOptions);
  return res;
}
