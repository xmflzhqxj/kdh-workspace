import { createECDH, createHash } from "node:crypto";
import * as webpush from "web-push";
import { db } from "./db";

const b64url = (b: Buffer) => b.toString("base64url");

/** 가계부와 같은 방식: VAPID 키를 APP_KEY 에서 만들어 환경변수를 늘리지 않는다. */
export function vapidKeys() {
  const priv = createHash("sha256").update(`stock-vapid:${process.env.APP_KEY}`).digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(priv);
  return { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(priv) };
}

export async function sendPush(origin: string, msg: { title: string; body: string; url: string; id?: string }) {
  const subs = await db.subs();
  if (!subs.length) return { devices: 0, sent: 0, codes: [] as string[] };
  const { publicKey, privateKey } = vapidKeys();
  webpush.setVapidDetails(origin.startsWith("https:") ? origin : "https://localhost", publicKey, privateKey);
  let sent = 0;
  const codes: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 86400, urgency: "high" });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        codes.push(String(status ?? "연결 실패"));
        if (status === 404 || status === 410) await db.deleteSub(s.endpoint).catch(() => {});
      }
    }),
  );
  return { devices: subs.length, sent, codes };
}
