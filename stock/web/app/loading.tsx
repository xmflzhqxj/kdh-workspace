import SlidePage from "./SlidePage";
/** 화면을 만드는 동안의 자리 표시. 진행률은 앱을 켤 때의 대기 화면(Splash)에만 둔다 */
export default function Loading() {
  const bar = "rounded-full bg-line motion-safe:animate-pulse";
  return (
    <SlidePage>
    <main className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))]" aria-busy="true">
      <div className="flex items-center justify-between gap-3">
        <h1 className="flex min-h-11 items-center text-[2rem] font-bold tracking-tight">주식 알리미</h1>
        <div aria-hidden="true" className="flex gap-2"><span className="h-11 w-11 rounded-full bg-card" /><span className="h-11 w-11 rounded-full bg-card" /></div>
      </div>
      <div className={`${bar} mt-6 h-8 w-52`} />
      <div className="panel mt-6 space-y-5 p-4">
        {["w-2/3", "w-1/2", "w-3/5", "w-2/5"].map((w) => (
          <div key={w} className="space-y-2">
            <div className={`${bar} h-4 ${w}`} />
            <div className={`${bar} h-3 w-1/4`} />
          </div>
        ))}
      </div>
    </main>
    </SlidePage>
  );
}
