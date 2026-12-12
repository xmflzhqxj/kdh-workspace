import type { Action, Phase } from "@/lib/types";

/** 단계 배터리: 글자(A/B) + 3칸. A(상승 쪽)는 빨강, B(하락 쪽)는 파랑, 숫자만큼 채운다. */
export function PhaseBar({ phase }: { phase: Phase }) {
  const up = phase[0] === "A";
  const level = Number(phase[1]);
  return (
    <span className="inline-flex shrink-0 items-center gap-1" role="img" aria-label={`${up ? "상승" : "하락"} 쪽 ${phase} 단계, 3칸 중 ${level}칸`}>
      <span className={`num w-5 text-xs font-bold ${up ? "text-up" : "text-down"}`}>{phase}</span>
      <span className="flex gap-0.5 rounded-[5px] border border-ink/20 p-0.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-3 w-2 rounded-[2px] ${i <= level ? (up ? "bg-up" : "bg-down") : "bg-line"}`} />
        ))}
      </span>
    </span>
  );
}

/** 매수는 빨강, 매도는 파랑으로 칠하고, 그 밖은 글자만. 색만으로 구분하지 않게 항상 글자를 쓴다. */
export function Timing({ action }: { action: Action }) {
  const [text, style] =
    action === "매수" ? ["매수타이밍", "bg-up text-white"] : action === "매도" ? ["매도타이밍", "bg-down text-white"] : [action, "bg-soft text-muted"];
  return <span className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-bold ${style}`}>{text}</span>;
}
