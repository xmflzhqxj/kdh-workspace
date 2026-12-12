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

/** 화면을 1시간 넘게 떠나 있으면 다시 로그인한다 (Face ID 또는 비밀번호). */
export const IDLE_MS = 3600e3;

const sign = (r: PasswordRecord, at: number) => {
  if (!process.env.APP_KEY) throw new Error("APP_KEY 환경변수가 없습니다.");
  return createHmac("sha256", process.env.APP_KEY).update(`stock-session:${r.hash}:${at}`).digest("hex");
};

/** 쿠키 값 = 마지막 사용 시각 + 서명. 비밀번호를 바꾸면 기존 로그인은 모두 풀린다. */
export const sessionValue = (r: PasswordRecord, at = Date.now()) => `${at}.${sign(r, at)}`;

/** 맞고 1시간이 안 지났으면 마지막 사용 시각, 아니면 null */
export function sessionAt(value: string | undefined, r: PasswordRecord) {
  const [at, mac] = (value ?? "").split(".");
  if (!mac || !sameSecret(mac, sign(r, Number(at))) || Date.now() - Number(at) > IDLE_MS) return null;
  return Number(at);
}

/** maxAge 를 두지 않는다: 브라우저를 끝내면 사라지는 쿠키 */
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" } as const;
