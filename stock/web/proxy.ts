import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, cookieOptions, getPassword, sessionAt, sessionValue } from "./lib/auth";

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
  const at = sessionAt(req.cookies.get(COOKIE)?.value, record);
  if (at) {
    const res = NextResponse.next();
    // 쓰는 동안에는 시각을 새로 적는다. 비밀번호 변경처럼 라우트가 쿠키를 주는 요청은 그쪽 값이 남는다
    if (Date.now() - at > 60e3 && pathname !== "/api/password") res.cookies.set(COOKIE, sessionValue(record), cookieOptions);
    return res;
  }
  return api ? NextResponse.json({ error: "unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)"] };
