"use client";

import useEmblaCarousel from "embla-carousel-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export interface Tab {
  name: string;
  sell: number;
  buy: number;
  content: ReactNode;
}

/**
 * 손가락을 따라 옆으로 밀리는 탭 (Embla Carousel). 위의 선택 표시도 같이 미끄러진다.
 * data-noswipe 안(가로로 넘기는 칩)에서는 탭을 넘기지 않는다.
 */
export default function Tabs({ tabs, tab, onTab }: { tabs: Tab[]; tab: number; onTab: (i: number) => void }) {
  const [viewport, api] = useEmblaCarousel({
    align: "start",
    containScroll: "trimSnaps",
    duration: 22,
    watchDrag: (_, e) => !(e.target as HTMLElement).closest("[data-noswipe]"),
  });
  const pill = useRef<HTMLSpanElement>(null);
  const slides = useRef<(HTMLElement | null)[]>([]);
  const [height, setHeight] = useState<number>();
  const [near, setNear] = useState(tab); // 선택 표시가 지금 걸쳐 있는 탭 (밀 때 글자색이 따라가게)
  const bar = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false); // 탭 줄이 위에 붙었을 때만 아래 경계선을 긋는다
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 0 && !!bar.current && bar.current.getBoundingClientRect().top <= 0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const move = useCallback(() => {
    if (!api || !pill.current) return;
    const at = Math.min(1, Math.max(0, api.scrollProgress())) * (tabs.length - 1);
    pill.current.style.transform = `translateX(${at * 100}%)`;
    setNear(Math.round(at));
  }, [api, tabs.length]);

  useEffect(() => {
    if (!api) return;
    const select = () => onTab(api.selectedScrollSnap());
    api.on("select", select).on("scroll", move).on("reInit", move);
    move();
    return () => void api.off("select", select).off("scroll", move).off("reInit", move);
  }, [api, move, onTab]);

  // 밖에서 탭을 바꾸면(알림 칩) 그리로 민다
  useEffect(() => {
    if (api && api.selectedScrollSnap() !== tab) api.scrollTo(tab, calm());
  }, [api, tab]);

  // 높이는 지금 보이는 탭에 맞춘다
  useEffect(() => {
    const el = slides.current[tab];
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab]);

  const select = (i: number) => {
    onTab(i);
    api?.scrollTo(i, calm());
  };

  return (
    <>
      <div ref={bar} className={`sticky top-0 z-10 -mx-4 mt-4 bg-canvas px-4 py-2 transition-shadow duration-200 ${stuck ? "shadow-[0_1px_0_var(--color-line)]" : ""}`}>
        <div role="tablist" aria-label="종목 구분" className="relative grid rounded-2xl bg-card p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          <span ref={pill} aria-hidden="true" className="absolute inset-y-1 left-1 rounded-xl bg-white shadow-[0_1px_2px_rgb(0_0_0/10%),0_3px_10px_-2px_rgb(0_0_0/14%)]" style={{ width: `calc((100% - 0.5rem) / ${tabs.length})` }} />
          {tabs.map((t, i) => (
            <button
              key={t.name}
              role="tab"
              type="button"
              id={`tab-${i}`}
              aria-selected={tab === i}
              aria-controls={`panel-${i}`}
              tabIndex={tab === i ? 0 : -1}
              onClick={() => select(i)}
              onKeyDown={(e) => {
                const next = tab + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0);
                if (next === tab || !tabs[next]) return;
                select(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
              className={`flex min-h-12 flex-col items-center justify-center rounded-xl text-sm font-semibold transition-colors duration-150 ${near === i ? "text-ink" : "text-muted"}`}
            >
              <span className="relative whitespace-nowrap">{t.name}</span>
              <span className="num relative flex h-4 gap-1 whitespace-nowrap text-[0.6875rem] font-bold leading-4">
                {t.sell > 0 && <span className="text-down">매도 {t.sell}</span>}
                {t.buy > 0 && <span className="text-up">매수 {t.buy}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div ref={viewport} className="-mx-4 overflow-hidden transition-[height] duration-200 ease-out" style={{ height }}>
        <div className="flex touch-pan-y items-start">
          {tabs.map((t, i) => (
            <section
              key={t.name}
              ref={(el) => void (slides.current[i] = el)}
              role="tabpanel"
              id={`panel-${i}`}
              aria-labelledby={`tab-${i}`}
              inert={tab !== i}
              className="min-h-[50dvh] min-w-0 flex-[0_0_100%] px-4 pb-4"
            >
              {t.content}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
