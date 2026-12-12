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

/** 로그인은 1년에 한 번. 그동안은 앱을 열면 바로 첫 화면이다. */
export const SESSION_MS = 365 * 86400e3;

const sign = (r: PasswordRecord, at: number) => {
  if (!process.env.APP_KEY) throw new Error("APP_KEY 환경변수가 없습니다.");
  return createHmac("sha256", process.env.APP_KEY).update(`stock-session:${r.hash}:${at}`).digest("hex");
};

/** 쿠키 값 = 로그인한 시각 + 서명. 비밀번호를 바꾸면 기존 로그인은 모두 풀린다. */
export const sessionValue = (r: PasswordRecord, at = Date.now()) => `${at}.${sign(r, at)}`;

/** 서명이 맞고 로그인한 지 1년이 안 됐으면 true */
export function validSession(value: string | undefined, r: PasswordRecord) {
  const [at, mac] = (value ?? "").split(".");
  return !!mac && sameSecret(mac, sign(r, Number(at))) && Date.now() - Number(at) <= SESSION_MS;
}

export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MS / 1000 } as const;
