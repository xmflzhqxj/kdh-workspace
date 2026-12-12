import { NextResponse } from "next/server";
import { checkPassword, COOKIE, cookieOptions, getPassword, sessionValue } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  const password = String((await req.formData()).get("password") ?? "");
  const record = await getPassword();
  const fail = (await db.get<{ n: number; until: number }>("login_fail")) ?? { n: 0, until: 0 };
  const back = (q: string) => NextResponse.redirect(new URL(`/login?error=${q}`, req.url), 303);
  if (fail.until > Date.now()) return back("locked");
  if (!record || !checkPassword(password, record)) {
    const n = fail.n + 1;
    await db.set("login_fail", { n: n >= 8 ? 0 : n, until: n >= 8 ? Date.now() + 10 * 60e3 : 0 });
    return back("1");
  }
  await db.set("login_fail", { n: 0, until: 0 });
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set(COOKIE, sessionValue(record), cookieOptions);
  return res;
}

/** 잠글 때: 이 기기의 로그인을 지운다 */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(COOKIE);
  return res;
}
