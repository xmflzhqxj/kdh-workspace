import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, getPassword, sameSecret, sessionValue } from "./lib/auth";

/** 잔고가 보이는 앱이므로 잠근다. 비밀번호가 아직 없으면 설정 화면만 열린다. */
const ALWAYS = ["/api/cron/scan", "/sw.js", "/manifest.webmanifest"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (ALWAYS.includes(pathname)) return NextResponse.next();
  const record = await getPassword();
  const api = pathname.startsWith("/api/");
  if (!record) {
    if (pathname === "/setup" || pathname === "/api/setup") return NextResponse.next();
    return api ? NextResponse.json({ error: "unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL("/setup", req.url));
  }
  if (pathname === "/login" || pathname === "/api/login" || pathname === "/api/passkey/login") return NextResponse.next();
  const cookie = req.cookies.get(COOKIE)?.value;
  if (cookie && sameSecret(cookie, sessionValue(record))) return NextResponse.next();
  return api ? NextResponse.json({ error: "unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)"] };
