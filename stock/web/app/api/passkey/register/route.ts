import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { CHALLENGE, openChallenge, passkeys, relyingParty, sealChallenge } from "@/lib/passkey";
import { db } from "@/lib/db";

/** 로그인한 상태에서만 열린다 (proxy.ts). */
export async function GET(req: Request) {
  const options = await generateRegistrationOptions({
    rpName: "주식 알리미",
    rpID: relyingParty(req).rpID,
    userName: "주식 알리미",
    attestationType: "none",
    excludeCredentials: (await passkeys()).map((k) => ({ id: k.id, transports: k.transports })),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
  });
  const res = NextResponse.json(options);
  res.cookies.set(sealChallenge(options.challenge));
  return res;
}

export async function POST(req: Request) {
  const expectedChallenge = openChallenge((await cookies()).get(CHALLENGE)?.value);
  if (!expectedChallenge) return NextResponse.json({ error: "시간이 지났습니다. 다시 눌러 주세요." }, { status: 400 });
  const { rpID, origin } = relyingParty(req);
  try {
    const result = await verifyRegistrationResponse({ response: await req.json(), expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!result.verified) throw new Error("확인하지 못했습니다.");
    const c = result.registrationInfo.credential;
    const rest = (await passkeys()).filter((k) => k.id !== c.id);
    await db.set("passkeys", [...rest, { id: c.id, publicKey: Buffer.from(c.publicKey).toString("base64url"), counter: c.counter, transports: c.transports }]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
