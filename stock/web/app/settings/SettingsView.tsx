"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { Usage } from "@/lib/ai";
import type { Alert, Snapshot, Trade } from "@/lib/types";
import { Bell, ChevronLeft, ScanFace, Send, Spinner } from "../icons";
import type { PushLog } from "@/lib/notify";
import { actionOf } from "@/lib/brief";
import { enabled, SECTIONS, sectionOf, type Prefs } from "@/lib/sections";
import { money, monthDay, PhaseBar, registerFace, send, signed, subscribePush, tone, usePush, useTask, when, won } from "../shared";

interface Props {
  prefs: Prefs;
  pushes: { market: "KR" | "US"; last: PushLog | null; got: string | null }[];
  snapshot: Snapshot | null;
  alerts: Alert[];
  expiry: { date: string; days: number };
  passkeyCount: number;
  ai: boolean;
  usage: Usage | null;
  chat: { date: string; n: number } | null;
  record: string; // 예측과 실제의 결론 한 줄
}

const wide = "btn flex min-h-12 w-full items-center justify-center gap-2";

function BackIcon() {
  return useLinkStatus().pending ? <Spinner /> : <ChevronLeft />;
}

/** 아이폰 설정 앱의 묶음: 작은 제목 + 둥근 묶음 + 아래 설명 (UI_UX.md 17) */
function Group({ head, foot, icons, children }: { head?: string; foot?: string; icons?: boolean; children: ReactNode }) {
  return (
    <section>
      {head && <h2 className="ios-head">{head}</h2>}
      <div className={`ios-group${icons ? " icons" : ""}`}>{children}</div>
      {foot && <p className="ios-foot">{foot}</p>}
    </section>
  );
}

function Row({ label, value, sub }: { label: ReactNode; value?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="ios-row">
      <span className="ios-label">{label}{sub && <span className="ios-sub">{sub}</span>}</span>
      {value != null && <span className="ios-value num">{value}</span>}
    </div>
  );
}

function Fold({ title, count, children }: { title: ReactNode; count?: ReactNode; children: ReactNode }) {
  return (
    <details className="ios-group">
      <summary className="ios-row">
        <span className="ios-label">{title}</span>
        {count != null && <span className="ios-value num">{count}</span>}
        <span className="ios-chev" aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

function Trades({ trades }: { trades: Trade[] }) {
  if (!trades.length) return <p className="px-4 pb-4 text-sm text-muted">새로고침하면 KB의 최근 1년 매매 내역이 들어옵니다.</p>;
  return (
    <ul className="max-h-96 divide-y divide-line overflow-y-auto px-4 pb-3">
      {trades.map((t, i) => (
        <li key={i} className="flex justify-between gap-3 py-2.5 text-sm">
          <span className="min-w-0">
            <b className={t.side === "매수" ? "text-up" : "text-down"}>{t.side}</b> {t.name}
            <span className="num block text-xs text-muted">{t.date.slice(0, 4)}.{t.date.slice(4, 6)}.{t.date.slice(6, 8)}</span>
          </span>
          <span className="num shrink-0 text-right">
            {t.qty.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}주
            {t.price != null && <span className="block text-xs text-muted">{money(t.price, t.currency === "USD" ? "US" : "KR")}</span>}
            {t.profit ? <span className={`block text-xs ${tone(t.profit)}`}>실현 {t.profit > 0 ? "+" : ""}{won(t.profit)}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function SettingsView({ prefs: saved, pushes, snapshot, alerts, expiry, passkeyCount, ai, usage, chat, record }: Props) {
  const router = useRouter();
  const task = useTask();
  const push = usePush();
  const { busy, run, message } = task;
  // 누른 버튼 안에서 바로 돌게 한다 (UI_UX.md 2·16). 위의 안내는 화면 밖일 수 있다
  const [pressed, setPressed] = useState("");
  const act = (id: string, job: () => Promise<string | void>) => {
    setPressed(id);
    run(job);
  };
  const spin = (id: string) => busy && pressed === id && <Spinner />;
  // 알림에 넣을 묶음: 누르는 순간 바뀌고, 저장이 실패하면 되돌린다 (UI_UX.md 16·20)
  const [prefs, setPrefs] = useState(saved);
  const [failed, setFailed] = useState("");
  const toggle = async (id: string, on: boolean) => {
    setFailed("");
    setPrefs((p) => ({ ...p, [id]: on }));
    try {
      await send("/api/notify", { id, on });
    } catch (e) {
      setPrefs((p) => ({ ...p, [id]: !on }));
      setFailed((e as Error).message);
    }
  };
  const now = (id: string) => (snapshot?.items ?? []).filter((i) => sectionOf(i) === id && (actionOf(i) === "매수" || actionOf(i) === "매도")).length;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="sticky top-0 z-10 -mx-4 flex items-center gap-1 ios-bar px-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/" prefetch transitionTypes={["nav-back"]} aria-label="뒤로" className="press relative flex h-11 w-11 items-center justify-center rounded-full">
          <BackIcon />
        </Link>
        <h1 className="text-xl font-bold">설정</h1>
      </header>

      <div className="space-y-6 pt-2">
        {(busy || message) && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-card px-4 py-3 text-sm font-medium shadow-card">{busy && <Spinner />}{message}</p>
        )}

        <Group>
          <Link href="/forecast" transitionTypes={["nav-forward"]} className="ios-row press min-h-16">
            <span className="ios-label">
              예측과 실제
              <span className="ios-sub num">{record}</span>
            </span>
            <span className="ios-value">종목별 보기</span>
            <span className="ios-chev" aria-hidden="true" />
          </Link>
        </Group>

        <Group
          icons
          head="로그인과 알림"
          foot="알림은 평일에만, 시장마다 하루 두 번 옵니다. 국내장은 오전 10:00(개장 1시간 뒤)과 오후 2:30(마감 1시간 전), 미국장은 밤 12:30과 새벽 5:00(서머타임에는 11:30과 4:00). 로그인은 1년에 한 번입니다."
        >
          <button className="ios-row" disabled={busy} onClick={() => act("face", async () => { const r = await registerFace(); router.refresh(); return r; })}>
            <span className="ios-icon"><ScanFace /></span>
            <span className="ios-label">Face ID 등록</span>
            <span className="ios-value">{spin("face") || (passkeyCount ? `${passkeyCount}개 등록됨` : "")}</span>
          </button>
          {push ? (
            <div role="status" className="ios-row">
              <span className="ios-icon"><Bell /></span>
              <span className="ios-label">이 기기의 알림</span>
              <span className="ios-value">켜짐</span>
            </div>
          ) : (
            <button className="ios-row" disabled={busy || push === null} onClick={() => act("push", subscribePush)}>
              <span className="ios-icon"><Bell /></span>
              <span className="ios-label">이 기기에서 알림 받기</span>
              <span className="ios-value">{spin("push")}</span>
            </button>
          )}
          <button
            className="ios-row"
            disabled={busy}
            onClick={() => act("test", async () => {
              const r = await send("/api/push/test");
              return r.devices ? `${r.sent}대의 기기로 보냈습니다.` : "알림을 받는 기기가 없습니다. 먼저 '알림 받기'를 눌러 주세요.";
            })}
          >
            <span className="ios-icon"><Send /></span>
            <span className="ios-label">테스트 알림</span>
            <span className="ios-value">{spin("test")}</span>
          </button>
        </Group>

        <Group head="알림에 넣을 것" foot={failed || "홈 화면의 묶음과 같습니다. 보유 종목은 매수·매도, 보유하지 않은 종목(Top 10·관심)은 살 만한 것만 알립니다."}>
          {SECTIONS.map((s) => {
            const on = enabled(prefs, s);
            return (
              <button key={s.id} type="button" role="switch" aria-checked={on} className="ios-row" onClick={() => toggle(s.id, !on)}>
                <span className="ios-label">
                  {s.name}
                  <span className="ios-sub">{s.hint}</span>
                </span>
                <span className="ios-value num">{now(s.id) ? `지금 ${now(s.id)}건` : ""}</span>
                <span className="switch" aria-hidden="true" />
              </button>
            );
          })}
        </Group>

        <Group head="보낸 알림">
          {pushes.map((p) => (
            <Row
              key={p.market}
              label={`${p.market === "KR" ? "국내장" : "미국장"} ${p.last?.id.endsWith(":open") ? "개장 후" : "마감 전"} 알림`}
              sub={p.got ? "휴대폰이 받았습니다" : undefined}
              value={p.last ? `${when(p.last.at)} · ${p.last.devices}대 중 ${p.last.sent}대` : "다음 알림부터 기록"}
            />
          ))}
        </Group>

        {snapshot && (
          <Group head="지금 시장">
            {snapshot.markets.filter((m) => m.signal.weeks).map((m) => (
              <Row
                key={m.symbol}
                label={<>{m.name} <span className={`text-xs ${tone(m.signal.day)}`}>{signed(m.signal.day)}</span></>}
                value={<PhaseBar phase={m.signal.phase} />}
              />
            ))}
            {snapshot.rate && (
              <Row
                label="미국 10년물 금리 (3개월)"
                value={<>{snapshot.rate.value.toFixed(2)}% <span className={tone(snapshot.rate.change)}>{snapshot.rate.change >= 0 ? "+" : ""}{snapshot.rate.change.toFixed(2)}%p</span></>}
              />
            )}
            {snapshot.oil && (
              <Row label="국제 유가 WTI (4주)" value={<>${snapshot.oil.value.toFixed(1)} <span className={tone(snapshot.oil.change)}>{signed(snapshot.oil.change, 1)}</span></>} />
            )}
            {snapshot.funds && (
              <>
                <Row
                  label={`고객예탁금 (${monthDay(snapshot.funds.date)})`}
                  value={<>{(snapshot.funds.deposit / 1000).toFixed(1)}조 <span className={tone(snapshot.funds.depositDiff)}>{signed(snapshot.funds.depositDiff / 1000, 1).replace("%", "조")}</span></>}
                />
                <Row
                  label="신용잔고"
                  value={<>{(snapshot.funds.credit / 1000).toFixed(1)}조 <span className={tone(snapshot.funds.creditDiff)}>{signed(snapshot.funds.creditDiff / 1000, 1).replace("%", "조")}</span></>}
                />
              </>
            )}
            {snapshot.fx > 0 && <Row label="원/달러" value={won(snapshot.fx)} />}
          </Group>
        )}

        <Group head="AI 판단">
          <Row label="AI 판단" value={ai ? "켜져 있습니다" : "꺼져 있습니다"} />
          {(usage || chat) && <Row label="사용" value={[usage ? `분석 ${usage.n}번` : "", chat ? `상담 ${chat.n}번` : ""].filter(Boolean).join(" · ")} />}
          {snapshot?.opinion && (
            <div className="ios-row">
              <p className="ios-label whitespace-pre-line text-sm leading-6"><b>AI 의견</b> {snapshot.opinion}</p>
            </div>
          )}
        </Group>

        <Fold title="알림 기록" count={alerts.length}>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto px-4 pb-3">
            {alerts.length === 0 && <li className="py-2 text-sm text-muted">아직 보낸 알림이 없습니다.</li>}
            {alerts.map((a) => (
              <li key={a.id} className="py-3">
                <p className="text-sm font-semibold">{a.title} <span className="num text-xs font-normal text-muted">{when(a.created_at)}</span></p>
                <p className="whitespace-pre-line text-xs leading-5 text-muted">{a.body}</p>
              </li>
            ))}
          </ul>
        </Fold>
        <Fold title="매매 내역"><Trades trades={snapshot?.trades ?? []} /></Fold>

        <Fold title="비밀번호 변경">
          <form
            className="grid gap-2 px-4 pb-4 pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              act("password", async () => {
                await send("/api/password", Object.fromEntries(new FormData(form)));
                form.reset();
                router.refresh();
                return "비밀번호를 바꿨습니다. Face ID는 다시 등록해 주세요.";
              });
            }}
          >
            <input type="text" name="username" autoComplete="username" value="주식 알리미" readOnly hidden />
            <label className="text-xs text-muted">지금 비밀번호<input name="current" type="password" autoComplete="current-password" className="field mt-1" required /></label>
            <label className="text-xs text-muted">새 비밀번호 (6자 이상)<input name="next" type="password" autoComplete="new-password" minLength={6} className="field mt-1" required /></label>
            <button className={wide} disabled={busy}>{spin("password")}비밀번호 바꾸기</button>
          </form>
        </Fold>

        {/* 만료 7일 전부터만 보인다. 갱신한 날짜를 적어야 경고와 알림이 멈춘다 */}
        {expiry.days <= 7 && (
          <Group head="KB Open API 만료일" foot="KB증권에서 갱신한 뒤 새 만료일을 적어 주세요.">
          <div className="ios-pad pt-4">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const date = new FormData(e.currentTarget).get("date");
                act("expiry", async () => {
                  await send("/api/expiry", { date });
                  router.refresh();
                  return "만료일을 저장했습니다.";
                });
              }}
            >
              <label className="text-xs text-muted">새 만료일<input name="date" type="date" className="field mt-1" defaultValue={expiry.date} required /></label>
              <button className="btn flex items-center gap-2" disabled={busy}>{spin("expiry")}만료일 저장</button>
            </form>
          </div>
          </Group>
        )}

        <p className="num px-1 text-xs text-muted">버전 {process.env.NEXT_PUBLIC_VERSION} · {when(process.env.NEXT_PUBLIC_BUILD!)} 배포</p>
      </div>
    </main>
  );
}
