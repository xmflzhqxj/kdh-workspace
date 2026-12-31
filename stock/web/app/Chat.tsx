"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as Touch } from "react";
import type { Holding } from "@/lib/chat";
import type { Found } from "@/lib/discover";
import { money, send, signed, tone, when, won } from "./shared";

interface Msg {
  role: "user" | "ai";
  text: string;
  source?: "app" | "ai" | "fallback" | "error";
  holdings?: Holding[];
  found?: Found[];
  news?: { title: string; link: string; date: string }[];
}

const SIZE = 52;
const SPOT = "stock_chat_spot";
const LOG = "stock_chat_log";

/** 말풍선 안에 오르는 선: 작아도 '주식 상담'으로 읽히게 */
const Bubble = () => (
  <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
    <path d="M15 3C8.100 3 2.800 7.500 2.800 13.300c0 3.200 1.600 6 4.200 7.900L6 26.200l5.600-2.900c1.100.2 2.200.3 3.400.3 6.900 0 12.200-4.500 12.200-10.300S21.900 3 15 3Z" fill="#fff" />
    <path d="m8.500 16.500 4.200-4.200 3.200 2.800 5.400-5.600" fill="none" stroke="#d70015" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="21.300" cy="9.500" r="2" fill="#d70015" />
  </svg>
);

/**
 * 떠 있는 상담 버튼. 엄지가 닿는 아래쪽 옆에 두고, 화면을 넘기는 동안은 흐려지며,
 * 차트를 가리면 끌어서 옮길 수 있다(왼쪽·오른쪽에 붙고 자리를 기억한다).
 */
function Fab({ onOpen }: { onOpen: () => void }) {
  const [spot, setSpot] = useState<{ left: boolean; bottom: number }>({ left: false, bottom: 32 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const from = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SPOT) ?? "null");
      if (saved) setSpot(saved);
    } catch {
      /* 저장을 못 쓰는 환경 */
    }
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      setScrolling(true);
      clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), 500);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const down = (e: Touch<HTMLButtonElement>) => {
    from.current = { x: e.clientX, y: e.clientY, moved: false };
    dragged.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: Touch) => {
    const start = from.current;
    if (!start) return;
    const x = e.clientX - start.x;
    const y = e.clientY - start.y;
    if (!start.moved && Math.hypot(x, y) < 8) return;
    start.moved = dragged.current = true;
    setDrag({ x, y });
  };
  const up = (e: Touch) => {
    if (from.current?.moved) {
      const bottom = Math.min(Math.max(window.innerHeight - e.clientY - SIZE / 2, 16), window.innerHeight - 160);
      const next = { left: e.clientX < window.innerWidth / 2, bottom };
      setSpot(next);
      try {
        localStorage.setItem(SPOT, JSON.stringify(next));
      } catch {
        /* 저장을 못 쓰는 환경 */
      }
    }
    from.current = null;
    setDrag(null);
  };

  return (
    <button
      type="button"
      data-chat
      aria-label="주식 상담 채팅 열기 (끌어서 옮길 수 있음)"
      className={`!fixed z-20 flex items-center justify-center rounded-full bg-primary shadow-float ${drag ? "" : "transition-[opacity,transform] duration-300"} ${scrolling && !drag ? "scale-90 opacity-40" : ""}`}
      style={{
        width: SIZE,
        height: SIZE,
        touchAction: "none",
        bottom: `calc(${spot.bottom}px + env(safe-area-inset-bottom))`,
        ...(spot.left ? { left: 16 } : { right: "max(16px, calc((100vw - 42rem) / 2 - 72px))" }),
        ...(drag && { transform: `translate(${drag.x}px, ${drag.y}px)` }),
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={() => !dragged.current && onOpen()}
    >
      <Bubble />
    </button>
  );
}

function Holdings({ list }: { list: Holding[] }) {
  const value = list.reduce((s, h) => s + h.valueKrw, 0);
  const cost = list.reduce((s, h) => s + h.costKrw, 0);
  return (
    <ul className="num mt-2 divide-y divide-line rounded-2xl bg-white px-3 text-sm">
      {list.length > 1 && (
        <li className="flex justify-between gap-3 py-2 font-bold">
          <span>합계</span>
          <span className="text-right">{won(value)}{cost > 0 && <span className={`block text-xs ${tone(value - cost)}`}>{value >= cost ? "+" : ""}{won(value - cost)} ({signed((value / cost - 1) * 100, 1)})</span>}</span>
        </li>
      )}
      {list.map((h) => {
        const gain = h.valueKrw - h.costKrw;
        return (
          <li key={h.symbol} className="py-2">
            <p className="flex justify-between gap-3"><b className="min-w-0 truncate">{h.name}</b><b className="shrink-0">{won(h.valueKrw)}</b></p>
            <p className="flex justify-between gap-3 text-xs text-muted">
              <span>{h.qty.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}주{h.price != null && ` · 현재 ${money(h.price, h.market)}`}</span>
              {h.costKrw > 0 && <span className={`shrink-0 font-semibold ${tone(gain)}`}>{gain > 0 ? "+" : ""}{won(gain)} ({signed((gain / h.costKrw) * 100, 1)})</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** 시가총액을 조·억 단위로 */
const size = (cap: number, market: Found["market"]) => {
  const [unit, big, small] = market === "KR" ? ["원", 1e12, 1e8] : ["달러", 1e12, 1e8];
  return cap >= big ? `${(cap / big).toFixed(1)}조 ${unit}` : `${Math.round(cap / small).toLocaleString("ko-KR")}억 ${unit}`;
};

function Companies({ list }: { list: Found[] }) {
  // 국내는 검색한 테마·업종마다, 해외는 한데 묶는다
  const titleOf = (f: Found) => f.group ?? (f.market === "US" ? "미국 상장" : "국내 상장");
  return (
    <div className="mt-2 space-y-2">
      {[...new Set(list.map(titleOf))].map((title) => (
        <section key={title}>
          <h3 className="mb-1 text-xs font-semibold text-muted">{title}</h3>
          <ul className="num divide-y divide-line rounded-lg bg-white px-3 text-sm">
            {list.filter((f) => titleOf(f) === title).map((f) => (
              <li key={f.symbol} className="py-2">
                <p className="flex justify-between gap-3"><b className="min-w-0 truncate">{f.name}</b><b className="shrink-0">{money(f.price, f.market)}</b></p>
                <p className="flex justify-between gap-3 text-xs text-muted">
                  <span className="min-w-0 truncate">{f.symbol}{f.cap != null && ` · 시가총액 ${size(f.cap, f.market)}`}</span>
                  <span className={`shrink-0 font-semibold ${tone(f.day)}`}>{signed(f.day, 1)}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-xs text-muted">네이버 증권·Yahoo 의 업종 목록에서 골랐고, 시세는 KB 에서 방금 읽은 값입니다. 장이 닫혀 있으면 마지막 값입니다</p>
    </div>
  );
}

function Message({ m }: { m: Msg }) {
  if (m.role === "user") return <li className="ml-auto w-fit max-w-[82%] whitespace-pre-wrap rounded-[1.25rem] rounded-br-md bg-primary px-3.5 py-2.5 text-white">{m.text}</li>;
  return (
    <li className="mr-auto w-fit max-w-[92%] rounded-[1.25rem] rounded-bl-md bg-card px-3.5 py-2.5">
      <p className={`whitespace-pre-wrap ${m.source === "error" ? "text-up" : ""}`}>{m.text}</p>
      {!!m.holdings?.length && <Holdings list={m.holdings} />}
      {!!m.found?.length && <Companies list={m.found} />}
      {!!m.news?.length && (
        <details className="mt-1">
          <summary className="min-h-11 rounded-lg py-3 text-sm font-semibold text-muted">확인한 뉴스 {m.news.length}개</summary>
          <ul className="space-y-2 pb-1 text-sm leading-5">
            {m.news.map((n) => (
              <li key={n.link}><a href={n.link} target="_blank" rel="noreferrer" className="press block rounded-lg">{n.title} <span className="num text-xs text-muted">{when(n.date)}</span></a></li>
            ))}
          </ul>
        </details>
      )}
      {m.source === "app" && <p className="mt-1 text-xs text-muted">앱이 KB 잔고로 바로 답했습니다 (AI 사용 안 함)</p>}
    </li>
  );
}

export default function Chat({ example }: { example?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false); // 올라온 상태 (내려가는 애니메이션이 끝나고 닫는다)
  const [log, setLog] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [view, setView] = useState<{ top: number; height: number } | null>(null);
  const pull = useRef<number | null>(null);

  useEffect(() => {
    try {
      setLog(JSON.parse(sessionStorage.getItem(LOG) ?? "[]"));
    } catch {
      /* 없으면 새로 */
    }
  }, []);
  useEffect(() => {
    if (log.length) sessionStorage.setItem(LOG, JSON.stringify(log.slice(-30)));
  }, [log]);

  const close = useCallback(() => {
    setUp(false);
    setTimeout(() => {
      dialog.current?.close();
      setOpen(false);
    }, 320);
  }, []);

  // 열려 있는 동안: 뒤 화면은 고정하고, 아이폰 키보드가 올라오면 보이는 높이에 맞춘다
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    const timer = setTimeout(() => setUp(true), 20);
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const vv = window.visualViewport;
    const fit = () => vv && setView({ top: vv.offsetTop, height: vv.height });
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      clearTimeout(timer);
      root.style.overflow = before;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, [open]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [log, busy, open, view?.height]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const next: Msg[] = [...log, { role: "user", text: q }];
    setLog(next);
    setText("");
    setBusy(true);
    try {
      // 앱이 KB 잔고로 답한 말은 빼고 보낸다 (서버가 대화 기록을 AI 에게 넘긴다)
      const r = await send("/api/chat", { messages: next.filter((m) => m.source !== "error" && m.source !== "app").slice(-7).map((m) => ({ role: m.role, text: m.text })) });
      if (typeof r.left === "number") setLeft(r.left);
      setLog((l) => [...l, { role: "ai", text: r.text, source: r.source, holdings: r.holdings, found: r.found, news: r.news }]);
    } catch (e) {
      setLog((l) => [...l, { role: "ai", text: `답을 받지 못했습니다. ${(e as Error).message}`, source: "error" }]);
    }
    setBusy(false);
  }

  // 손잡이·제목을 아래로 끌면 닫힌다
  const grab = (e: Touch) => {
    if ((e.target as Element).closest("button")) return;
    pull.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const dragTo = (e: Touch) => {
    if (pull.current == null || !sheet.current) return;
    sheet.current.style.transition = "none";
    sheet.current.style.translate = `0 ${Math.max(0, e.clientY - pull.current)}px`;
  };
  const release = (e: Touch) => {
    if (pull.current == null || !sheet.current) return;
    const far = e.clientY - pull.current > 90;
    pull.current = null;
    sheet.current.style.transition = "";
    sheet.current.style.translate = "";
    if (far) close();
  };

  const stock = example ?? "SK하이닉스";
  const suggestions = [`내 ${stock} 지금 얼마야?`, "지금 사거나 팔 것이 있어?", `${stock} 최근 뉴스가 주가에 반영됐어?`, "다음 실적발표는 언제야?"];

  return (
    <>
      <Fab onOpen={() => setOpen(true)} />
      <dialog
        ref={dialog}
        data-chat
        aria-label="주식 상담"
        className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-transparent"
        style={view ? { top: view.top, height: view.height } : undefined}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className={`flex h-full flex-col justify-end transition-colors duration-300 ${up ? "bg-black/30" : "bg-black/0"}`} onClick={(e) => e.target === e.currentTarget && close()}>
          <div
            ref={sheet}
            className={`mx-auto flex h-[calc(100%-max(2.5rem,env(safe-area-inset-top)))] w-full max-w-2xl flex-col rounded-t-[1.75rem] bg-white shadow-float transition-[translate] ease-[cubic-bezier(0.32,0.72,0,1)] ${up ? "translate-y-0 duration-[420ms]" : "translate-y-full duration-[300ms]"}`}
          >
            <header className="touch-none border-b border-line px-4 pb-2 pt-2" onPointerDown={grab} onPointerMove={dragTo} onPointerUp={release} onPointerCancel={release}>
              <span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-past" />
              <div className="mt-1 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[1.0625rem] font-semibold">주식 상담</h2>
                  <p className="truncate text-xs text-muted">투자 지침 기준{left != null && ` · 오늘 AI 답변 ${left}번 남음`}</p>
                </div>
                <button type="button" aria-label="닫기" onClick={close} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card">
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
              {log.length === 0 && (
                <div className="pt-4">
                  <p className="text-[1.375rem] font-bold leading-8">무엇이 궁금하세요?</p>
                  <p className="mt-1 text-sm leading-6 text-muted">보유·관심 종목의 단계, 뉴스, 일정을 투자 지침에 맞춰 답합니다.</p>
                  <ul className="mt-4 space-y-2">
                    {suggestions.map((s) => (
                      <li key={s}><button type="button" className="btn min-h-12 w-full !bg-card py-2 text-left" onClick={() => ask(s)}>{s}</button></li>
                    ))}
                  </ul>
                </div>
              )}
              <ul className="space-y-2 text-base leading-6" aria-live="polite">
                {log.map((m, i) => <Message key={i} m={m} />)}
                {busy && (
                  <li className="mr-auto flex w-fit gap-1 rounded-[1.25rem] rounded-bl-md bg-card px-4 py-3.5" role="status" aria-label="답을 쓰는 중">
                    {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 rounded-full bg-muted motion-safe:animate-pulse" style={{ animationDelay: `${i * 200}ms` }} />)}
                  </li>
                )}
              </ul>
              <div ref={end} />
            </div>

            <form
              className="flex items-end gap-2 border-t border-line px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(text);
              }}
            >
              <textarea
                aria-label="질문"
                rows={Math.min(4, text.split("\n").length)}
                value={text}
                maxLength={600}
                placeholder="종목이나 소식을 물어보세요"
                className="min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] bg-card px-4 py-2.5 text-base leading-6"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
                  e.preventDefault();
                  ask(text);
                }}
              />
              <button type="submit" aria-label="보내기" disabled={busy || !text.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 15V3M3.500 8.500 9 3l5.500 5.500" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </>
  );
}
