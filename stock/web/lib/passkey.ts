import { createHmac } from "node:crypto";
import type { AuthenticatorTransport } from "@simplewebauthn/server";
import { sameSecret } from "./auth";
import { db } from "./db";

/** Face ID(패스키). 얼굴 정보는 휴대폰 밖으로 나오지 않고, 서버에는 공개키만 저장한다. */
export interface Passkey {
  id: string;
  publicKey: string; // base64url
  counter: number;
  transports?: AuthenticatorTransport[];
}

export const CHALLENGE = "stock_challenge";

export const passkeys = async () => (await db.get<Passkey[]>("passkeys")) ?? [];

/** 접속한 주소가 곧 패스키의 주인 (배포 주소와 localhost 모두에서 동작) */
export function relyingParty(req: Request) {
  const host = req.headers.get("host") ?? new URL(req.url).host;
  const id = host.split(":")[0];
  return { rpID: id, origin: `${id === "localhost" ? "http" : "https"}://${host}` };
}

const mac = (text: string) => createHmac("sha256", process.env.APP_KEY!).update(`passkey:${text}`).digest("hex");

/** 서버에 상태를 두지 않고, 서명한 쿠키에 2분짜리 challenge 를 담는다. */
export function sealChallenge(challenge: string) {
  const body = `${challenge}.${Date.now() + 120e3}`;
  return { name: CHALLENGE, value: `${body}.${mac(body)}`, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/passkey", maxAge: 120 } as const;
}

export function openChallenge(value: string | undefined) {
  const [challenge, expires, sign] = (value ?? "").split(".");
  return sign && sameSecret(sign, mac(`${challenge}.${expires}`)) && Number(expires) > Date.now() ? challenge : null;
}
