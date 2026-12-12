"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "../icons";

const LIMIT = 5;
const fails = () => Number(localStorage.getItem("faceFails")) || 0;

/**
 * 아이폰 앱들의 방식: Face ID 를 먼저 띄우고, 아래에 늘 "비밀번호 입력"을 둔다.
 * Face ID 를 5번 실패하면 비밀번호만 받는다. (웹은 취소와 실패를 구분할 수 없어 취소도 1번으로 센다)
 */
export default function LoginBox({ hasKey, error }: { hasKey: boolean; error?: string }) {
  const [mode, setMode] = useState<"face" | "password">(hasKey && !error ? "face" : "password");
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const started = useRef(false);
  const blocked = count >= LIMIT;

  async function face(auto = false) {
    if (fails() >= LIMIT) return;
    setBusy(true);
    setMessage("");
    const from = Date.now();
    try {
      const optionsJSON = await (await fetch("/api/passkey/login")).json();
      const answer = await startAuthentication({ optionsJSON });
      const res = await fetch("/api/passkey/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(answer) });
      if (!res.ok) throw new Error((await res.json()).error);
      localStorage.removeItem("faceFails");
      sessionStorage.setItem("unlocked", "1");
      location.replace("/");
      return;
    } catch (e) {
      // 자동으로 띄운 창이 뜨지도 못하고 막힌 것은 세지 않는다
      if (!auto || Date.now() - from > 1500) {
        const n = fails() + 1;
        localStorage.setItem("faceFails", String(n));
        setCount(n);
        if (n >= LIMIT) setMode("password");
        setMessage(n >= LIMIT ? "" : `Face ID를 확인하지 못했습니다. ${LIMIT - n}번 남았습니다.`);
      }
    }
    setBusy(false);
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    sessionStorage.removeItem("unlocked");
    sessionStorage.removeItem("hiddenAt");
    setCount(fails());
    if (fails() >= LIMIT) setMode("password");
    // 잠긴 동안에는 이전 로그인을 지운 뒤에 Face ID 를 띄운다
    fetch("/api/login", { method: "DELETE" }).then(() => {
      if (hasKey && !error && fails() < LIMIT && document.visibilityState === "visible") face(true);
    });
  }, []);

  return (
    <div className="panel flex flex-col gap-3 p-6">
      <h1 className="text-xl font-bold">주식 알리미</h1>
      {mode === "face" ? (
        <>
          <button type="button" className="btn flex min-h-12 items-center justify-center gap-2 !bg-primary text-white" onClick={() => face()} disabled={busy}>
            {busy && <Spinner />}
            {busy ? "Face ID 확인 중" : "Face ID로 로그인"}
          </button>
          <button type="button" className="btn min-h-12 !bg-transparent" onClick={() => setMode("password")}>
            비밀번호 입력
          </button>
        </>
      ) : (
        <form method="post" action="/api/login" className="flex flex-col gap-3" onSubmit={() => { sessionStorage.setItem("unlocked", "1"); setBusy(true); }}>
          <input type="text" name="username" autoComplete="username" value="주식 알리미" readOnly hidden />
          <label className="text-sm text-muted" htmlFor="password">비밀번호</label>
          <input className="field" id="password" name="password" type="password" autoComplete="current-password" autoFocus required />
          {blocked && <p role="alert" className="text-sm text-up">Face ID를 {LIMIT}번 확인하지 못했습니다. 비밀번호를 입력해 주세요.</p>}
          {error && <p role="alert" className="text-sm text-up">{error === "locked" ? "여러 번 틀려서 10분 동안 잠겼습니다. 잠시 뒤 다시 해 주세요." : "비밀번호가 맞지 않습니다. 다시 입력해 주세요."}</p>}
          <button className="btn min-h-12 !bg-primary text-white">들어가기</button>
          {hasKey && !blocked && (
            <button type="button" className="btn min-h-12 !bg-transparent" onClick={() => { setMode("face"); face(); }}>
              Face ID로 로그인
            </button>
          )}
        </form>
      )}
      <p role="status" className="min-h-5 text-center text-sm text-muted">{message}</p>
    </div>
  );
}
