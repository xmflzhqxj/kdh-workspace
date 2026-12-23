"use client";

import { startRegistration } from "@simplewebauthn/browser";
import { useEffect, useState } from "react";
import { outlook } from "@/lib/insight";
import { PhaseBar, Timing } from "./PhaseBar";

export { PhaseBar, Timing };

/**
 * 실시간으로 바뀌는 숫자 (UI_UX.md 9장·부록 페이드). 값이 바뀌면 새 값이 0.45초 동안 흐리게 떠올라
 * "방금 새로 읽은 값"임을 알린다. 처음 그릴 때와 같은 값을 다시 받을 때는 아무 일도 없다.
 */
export function Live({ children }: { children: string }) {
  const [seen, setSeen] = useState(children);
  const [n, setN] = useState(0);
  if (seen !== children) {
    setSeen(children);
    setN(n + 1);
  }
  return <span key={n} className={n ? "live-swap" : undefined}>{children}</span>;
}

export const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
export const money = (v: number, market: string) =>
  market === "US" ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : market === "JP" ? `¥${Math.round(v).toLocaleString("ja-JP")}` : won(v);
export const signed = (v: number, digits = 2) => `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
export const tone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
export const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const monthDay = (w: string) => `${Number(w.slice(4, 6))}/${Number(w.slice(6, 8))}`;

/** 실적발표 예상: 긍정은 빨강, 부정은 파랑. 색만으로 구분하지 않게 글자를 함께 쓴다 */
export function Outlook({ growth, detail, side }: { growth: number | null | undefined; detail?: boolean; side?: number }) {
  const o = outlook(growth);
  const s = side || o.side; // 기사 제목에 호재·악재가 뚜렷하면 그것이 먼저다
  const label = side ? (side > 0 ? "긍정" : "부정") : o.label;
  return (
    <span className={`num inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-bold ${s > 0 ? "bg-up-soft text-up" : s < 0 ? "bg-down-soft text-down" : "bg-soft text-muted ring-1 ring-line"}`}>
      {label}
      {detail && o.detail && ` · ${o.detail}`}
    </span>
  );
}

/** 내용이 올 자리를 미리 잡는 회색 줄 (UI_UX.md 16) */
export function Bones({ label, widths = ["w-full", "w-5/6", "w-2/3"] }: { label: string; widths?: string[] }) {
  return (
    <div role="status" aria-label={label} className="space-y-2.5 py-2">
      {widths.map((w, i) => <div key={i} className={`h-3.5 rounded-full bg-line motion-safe:animate-pulse ${w}`} />)}
    </div>
  );
}

export async function send(url: string, body?: unknown, method = "POST", timeout?: number) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: timeout ? AbortSignal.timeout(timeout) : undefined });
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

const PUSH = "push-changed";
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscribe(reg: ServiceWorkerRegistration) {
  const { key } = await send("/api/push/key", undefined, "GET");
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
}

async function ready() {
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

/** 이 기기가 지금 알림을 받는 상태인가. 허용돼 있는데 주소가 사라졌으면 다시 만들고, 서버의 주소록도 맞춘다 */
async function pushState() {
  if (!canPush() || Notification.permission !== "granted") return false;
  const reg = await ready();
  const sub = (await reg.pushManager.getSubscription()) ?? (await subscribe(reg));
  send("/api/push/subscribe", sub.toJSON()).catch(() => {});
  return true;
}

/** null: 확인 중. 화면으로 돌아오거나 알림을 켜면 다시 확인한다 */
export function usePush() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") pushState().then(setOn, () => setOn(false));
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener(PUSH, check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener(PUSH, check);
    };
  }, []);
  return on;
}

export async function subscribePush() {
  if (!canPush()) throw new Error("이 화면에서는 알림을 켤 수 없습니다. 아이폰은 Safari 공유 버튼 → '홈 화면에 추가' 후, 그 아이콘으로 열어 눌러 주세요.");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("알림이 차단되어 있습니다. 휴대폰 설정 → 알림에서 허용해 주세요.");
  const reg = await ready();
  const sub = await subscribe(reg);
  await send("/api/push/subscribe", sub.toJSON());
  window.dispatchEvent(new Event(PUSH));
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
  return "Face ID를 등록했습니다. 로그인할 때 Face ID로 확인합니다.";
}
