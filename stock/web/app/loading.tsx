import LoadBar from "./LoadBar";

/** 서버가 KB 잔고를 읽는 동안: 빈 화면 대신 진행률과 자리 표시 */
export default function Loading() {
  const bar = "rounded-full bg-line motion-safe:animate-pulse";
  return (
    <main className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))]" aria-busy="true">
      <h1 className="flex min-h-11 items-center text-lg font-bold">주식 알리미</h1>
      <div className="mt-2">
        <LoadBar kind="page" label="KB 잔고를 가져오는 중" fallback={3000} />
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
  );
}
