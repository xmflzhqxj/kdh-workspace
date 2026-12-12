"use client";

import { startRegistration } from "@simplewebauthn/browser";
import { useState } from "react";
import { PhaseBar, Timing } from "./PhaseBar";

export { PhaseBar, Timing };

export const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
export const money = (v: number, market: string) =>
  market === "US" ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : market === "JP" ? `¥${Math.round(v).toLocaleString("ja-JP")}` : won(v);
export const signed = (v: number, digits = 2) => `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
export const tone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
export const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const monthDay = (w: string) => `${Number(w.slice(4, 6))}/${Number(w.slice(6, 8))}`;

export async function send(url: string, body?: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) location.href = "/login";
  if (!res.ok) throw new Error(json.error || `요청 실패 (${res.status})`);
  return json;
}

/** 버튼 하나를 누른 동안의 상태와 결과 문구 */
export function useTask() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    setMessage("처리 중");
    try {
      setMessage((await task()) || "");
    } catch (e) {
      setMessage((e as Error).message);
    }
    setBusy(false);
  }
  return { message, busy, run };
}

export async function subscribePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("이 화면에서는 알림을 켤 수 없습니다. 아이폰은 Safari 공유 버튼 → '홈 화면에 추가' 후, 그 아이콘으로 열어 눌러 주세요.");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("알림이 차단되어 있습니다. 휴대폰 설정 → 알림에서 허용해 주세요.");
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const { key } = await send("/api/push/key", undefined, "GET");
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  await send("/api/push/subscribe", sub.toJSON());
  const r = await send("/api/push/test");
  return r.sent ? "알림을 켰습니다. 확인용 알림을 보냈습니다." : "알림을 켰습니다.";
}

export async function registerFace() {
  if (!window.PublicKeyCredential) throw new Error("이 브라우저에서는 Face ID를 쓸 수 없습니다.");
  const optionsJSON = await send("/api/passkey/register", undefined, "GET");
  try {
    await send("/api/passkey/register", await startRegistration({ optionsJSON }));
  } catch (e) {
    const name = (e as Error).name;
    if (name === "InvalidStateError") return "이 기기는 이미 등록되어 있습니다.";
    if (name === "NotAllowedError") return "등록이 취소되었습니다.";
    throw e;
  }
  localStorage.removeItem("faceFails");
  return "Face ID를 등록했습니다. 다음부터 앱을 열면 Face ID로 확인합니다.";
}
