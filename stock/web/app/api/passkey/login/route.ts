import { generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE, cookieOptions, getPassword, sessionValue } from "@/lib/auth";
import { db } from "@/lib/db";
import { CHALLENGE, openChallenge, passkeys, relyingParty, sealChallenge } from "@/lib/passkey";

export async function GET(req: Request) {
  // 등록해 둔 이 기기의 패스키만 찾게 한다
  const allowCredentials = (await passkeys()).map((k) => ({ id: k.id, transports: k.transports }));
  const options = await generateAuthenticationOptions({ rpID: relyingParty(req).rpID, userVerification: "required", allowCredentials });
  const res = NextResponse.json(options);
  res.cookies.set(sealChallenge(options.challenge));
  return res;
}

export async function POST(req: Request) {
  const expectedChallenge = openChallenge((await cookies()).get(CHALLENGE)?.value);
  const record = await getPassword();
  const body = await req.json().catch(() => null);
  const keys = await passkeys();
  const key = keys.find((k) => k.id === body?.id);
  if (!expectedChallenge || !record || !key) return NextResponse.json({ error: "Face ID로 확인하지 못했습니다. 비밀번호로 들어가 주세요." }, { status: 401 });
  const { rpID, origin } = relyingParty(req);
  try {
    const result = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, "base64url")), counter: key.counter, transports: key.transports },
    });
    if (!result.verified) throw new Error("unverified");
    await db.set("passkeys", keys.map((k) => (k.id === key.id ? { ...k, counter: result.authenticationInfo.newCounter } : k)));
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE, sessionValue(record), cookieOptions);
    return res;
  } catch {
    return NextResponse.json({ error: "Face ID로 확인하지 못했습니다. 비밀번호로 들어가 주세요." }, { status: 401 });
  }
}
