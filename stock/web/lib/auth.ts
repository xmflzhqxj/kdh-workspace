import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { db } from "./db";

export const COOKIE = "stock_session";

export interface PasswordRecord {
  salt: string;
  hash: string;
}

export function sameSecret(a: string, b: string | undefined) {
  if (!b) return false;
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export function makePassword(password: string): PasswordRecord {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: scryptSync(password, salt, 32).toString("hex") };
}

export const checkPassword = (password: string, r: PasswordRecord) => sameSecret(scryptSync(password, r.salt, 32).toString("hex"), r.hash);
export const getPassword = () => db.get<PasswordRecord>("password");

/** 비밀번호를 바꾸면 기존 로그인은 모두 풀린다. APP_KEY 는 서버 비밀값이라 화면에 입력하지 않는다. */
export function sessionValue(r: PasswordRecord) {
  if (!process.env.APP_KEY) throw new Error("APP_KEY 환경변수가 없습니다.");
  return createHmac("sha256", process.env.APP_KEY).update(`stock-session:${r.hash}`).digest("hex");
}

export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 } as const;
