import SlidePage from "../SlidePage";
import { ChevronLeft } from "../icons";

/** 설정 화면의 모양대로 자리부터. 머리는 SettingsView 와 같아야 도착할 때 밀리지 않는다 (UI_UX.md 16) */
export default function Loading() {
  const bar = "rounded-full bg-line motion-safe:animate-pulse";
  return (
    <SlidePage>
    <main className="mx-auto max-w-2xl px-4 pb-16" aria-busy="true">
      <header className="-mx-4 flex items-center gap-1 px-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full"><ChevronLeft /></span>
        <h1 className="text-xl font-bold">설정</h1>
      </header>
      <div className="space-y-3">
        <div className="panel min-h-16 space-y-2 px-4 py-3">
          <div className={`${bar} h-4 w-24`} />
          <div className={`${bar} h-3.5 w-48`} />
        </div>
        <div className="panel space-y-3 p-4">
          <div className={`${bar} h-4 w-28`} />
          <div className={`${bar} h-3 w-full`} />
          <div className="h-12 rounded-xl bg-soft" />
          <div className="h-12 rounded-xl bg-soft" />
          <div className="h-12 rounded-xl bg-soft" />
        </div>
        <div className="panel space-y-3 p-4">
          <div className={`${bar} h-4 w-20`} />
          {["w-full", "w-full", "w-2/3"].map((w, i) => <div key={i} className={`${bar} h-3.5 ${w}`} />)}
        </div>
      </div>
    </main>
    </SlidePage>
  );
}
