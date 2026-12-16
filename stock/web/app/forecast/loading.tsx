import SlidePage from "../SlidePage";
import { ChevronLeft } from "../icons";

/** 예측과 실제의 모양대로 자리부터 (UI_UX.md 16) */
export default function Loading() {
  const bar = "rounded-full bg-line motion-safe:animate-pulse";
  return (
    <SlidePage>
    <main className="mx-auto max-w-2xl px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))]" aria-busy="true">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-card"><ChevronLeft /></span>
        <h1 className="text-2xl font-extrabold">예측과 실제</h1>
      </div>
      <div className="mt-3 h-[3.25rem] rounded-xl bg-card" />
      <div className={`${bar} mt-5 h-6 w-64`} />
      <div className={`${bar} mt-3 h-3.5 w-full`} />
      <div className="panel mt-3 space-y-6 p-4">
        {["w-1/3", "w-1/4", "w-2/5"].map((w) => (
          <div key={w} className="space-y-2">
            <div className={`${bar} h-4 ${w}`} />
            <div className={`${bar} h-14 w-full !rounded-lg`} />
          </div>
        ))}
      </div>
    </main>
    </SlidePage>
  );
}
