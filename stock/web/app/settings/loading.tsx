import SlidePage from "../SlidePage";
import { ChevronLeft } from "../icons";

/** 설정 화면의 모양대로 자리부터. 머리는 SettingsView 와 같아야 도착할 때 밀리지 않는다 (UI_UX.md 16) */
export default function Loading() {
  const bar = "rounded-full bg-line motion-safe:animate-pulse";
  return (
    <SlidePage>
    <main className="mx-auto max-w-2xl px-4 pb-16" aria-busy="true">
      <header className="ios-bar -mx-4 flex items-center gap-1 px-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full"><ChevronLeft /></span>
        <h1 className="text-xl font-bold">설정</h1>
      </header>
      <div className="space-y-6 pt-2">
        <div className="ios-group">
          <div className="ios-row min-h-16"><div className={`${bar} h-4 w-24`} /></div>
        </div>
        {[3, 2, 3].map((n, g) => (
          <div key={g}>
            <div className="ios-head"><div className={`${bar} h-3 w-20`} /></div>
            <div className={`ios-group${g === 0 ? " icons" : ""}`}>
              {Array.from({ length: n }, (_, i) => (
                <div key={i} className="ios-row">
                  {g === 0 && <span className="ios-icon !bg-line" />}
                  <div className={`${bar} h-3.5 flex-1`} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </main>
    </SlidePage>
  );
}
