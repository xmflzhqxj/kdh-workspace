import SlidePage from "../SlidePage";
import LoadBar from "../LoadBar";

export default function Loading() {
  return (
    <SlidePage>
    <main className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))]" aria-busy="true">
      <h1 className="flex min-h-11 items-center text-xl font-bold">설정</h1>
      <div className="mt-2">
        <LoadBar kind="settings" label="설정을 여는 중" fallback={1500} />
      </div>
    </main>
    </SlidePage>
  );
}
