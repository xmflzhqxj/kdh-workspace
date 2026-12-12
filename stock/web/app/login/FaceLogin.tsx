"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { useState } from "react";

export default function FaceLogin() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function enter() {
    setBusy(true);
    setMessage("");
    try {
      const optionsJSON = await (await fetch("/api/passkey/login")).json();
      const answer = await startAuthentication({ optionsJSON });
      const res = await fetch("/api/passkey/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(answer) });
      if (!res.ok) throw new Error((await res.json()).error);
      location.href = "/";
      return;
    } catch (e) {
      setMessage((e as Error).name === "NotAllowedError" ? "취소되었습니다. 다시 누르거나 비밀번호로 들어가 주세요." : (e as Error).message);
    }
    setBusy(false);
  }
  return (
    <div className="mt-3">
      <button type="button" className="btn w-full" onClick={enter} disabled={busy}>Face ID로 들어가기</button>
      <p role="status" className="mt-2 min-h-5 text-center text-sm text-muted">{message}</p>
    </div>
  );
}
