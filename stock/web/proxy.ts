import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, getPassword, validSession, type PasswordRecord } from "./lib/auth";

/** 잔고가 보이는 앱이므로 잠근다. 비밀번호가 아직 없으면 설정 화면만 열린다. /api/readonly/summary 는 라우트가 읽기 키를 확인한다. */
const ALWAYS = ["/api/cron/scan", "/sw.js", "/manifest.webmanifest", "/launch.html", "/api/push/ack", "/api/readonly/summary"];

// 모든 요청이 DB 를 기다리지 않게 1분 동안 기억한다. 맞지 않으면 다시 읽는다
let cached: { record: PasswordRecord; at: number } | null = null;
async function password(fresh = false) {
  if (!fresh && cached && Date.now() - cached.at < 60e3) return cached.record;
  const record = await getPassword();
  cached = record ? { record, at: Date.now() } : null;
  return record;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (ALWAYS.includes(pathname)) return NextResponse.next();
  let record = await password();
  const api = pathname.startsWith("/api/");
  if (!record) {
    if (pathname === "/setup" || pathname === "/api/setup") return NextResponse.next();
    return api ? NextResponse.json({ error: "unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL("/setup", req.url));
  }
  if (pathname === "/api/login" || pathname === "/api/passkey/login") return NextResponse.next();
  const cookie = req.cookies.get(COOKIE)?.value;
  let ok = validSession(cookie, record);
  if (!ok && cookie) {
    record = await password(true); // 방금 비밀번호를 바꿨을 수 있다
    ok = !!record && validSession(cookie, record);
  }
  if (pathname === "/login") return ok ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  if (ok) return NextResponse.next();
  return api ? NextResponse.json({ error: "unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)"] };
