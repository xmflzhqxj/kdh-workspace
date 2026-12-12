import type { Day } from "@/lib/types";

/**
 * 전주와 이번 주를 요일끼리 겹쳐 본다. 가격은 흐름이라 꺾은선, 거래량은 하루치 양이라 막대.
 * 전주는 회색, 이번 주는 오르면 빨강 내리면 파랑.
 */
const W = 320;
const SLOT = W / 5;
const NAMES = ["월", "화", "수", "목", "금"];

const weekday = (d: string) => (new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T00:00:00Z`).getUTCDay() + 6) % 7;
const monday = (d: string) => new Date(Date.parse(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T00:00:00Z`) - weekday(d) * 86400e3).toISOString().slice(0, 10);
const short = (v: number) => new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: v >= 1e6 ? 0 : 1 }).format(v);
const price = (v: number) => v.toLocaleString("ko-KR", { maximumFractionDigits: v < 1000 ? 2 : 0 });
const pct = (a: number, b: number) => (a ? (b / a - 1) * 100 : 0);
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
const tone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");

export default function WeekCompare({ days }: { days: Day[] }) {
  const weeks = [...new Set(days.map((d) => monday(d.d)))].slice(-2);
  if (weeks.length < 2) return null;
  const [last, now] = weeks.map((w) => days.filter((d) => monday(d.d) === w));
  const close = [last[last.length - 1].c, now[now.length - 1].c];
  const volume = [last, now].map((l) => l.reduce((s, d) => s + d.v, 0) / l.length);
  const change = pct(close[0], close[1]);
  const volChange = pct(volume[0], volume[1]);
  const color = change >= 0 ? "text-up" : "text-down";

  const all = [...last, ...now].map((d) => d.c);
  const lo = Math.min(...all);
  const span = Math.max(...all) - lo || 1;
  const x = (d: Day) => weekday(d.d) * SLOT + SLOT / 2;
  const y = (v: number) => 92 - ((v - lo) / span) * 70;
  const line = (l: Day[]) => l.map((d) => `${x(d)},${y(d.c)}`).join(" ");
  const top = Math.max(...last.map((d) => d.v), ...now.map((d) => d.v), 1);
  const h = (v: number) => (v / top) * 62;
  /** 바닥은 평평하고 위만 둥근 막대 */
  const bar = (left: number, v: number) => {
    const r = Math.min(4, h(v));
    return `M${left},80v${-(h(v) - r)}q0,${-r} ${r},${-r}h${18 - 2 * r}q${r},0 ${r},${r}v${h(v) - r}z`;
  };

  return (
    <section aria-label="전주와 이번 주 비교" className="mx-auto max-w-md space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold">전주 vs 이번 주</h3>
        <p className="flex gap-3 text-xs text-muted" aria-hidden="true">
          <span className="flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-past" />전주</span>
          <span className="flex items-center gap-1"><i className={`h-2 w-3 rounded-sm ${change >= 0 ? "bg-up" : "bg-down"}`} />이번 주</span>
        </p>
      </div>
      <figure>
        <figcaption className="num text-sm">
          주 마지막 가격 {price(close[0])} → <b>{price(close[1])}</b> <b className={tone(change)}>{signed(change)}</b>
        </figcaption>
        <svg viewBox={`0 0 ${W} 112`} className="w-full" role="img" aria-label={`가격 꺾은선. 전주 ${price(close[0])}, 이번 주 ${price(close[1])}`}>
          <polyline points={line(last)} fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-past" />
          <polyline points={line(now)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={color} />
          {last.map((d) => <circle key={d.d} cx={x(d)} cy={y(d.c)} r="3" className="fill-past" />)}
          {now.map((d) => (
            <g key={d.d}>
              <circle cx={x(d)} cy={y(d.c)} r="4" fill="currentColor" className={color} />
              <text x={x(d)} y={y(d.c) - 9} textAnchor="middle" className="num fill-ink text-[11px] font-semibold">{price(d.c)}</text>
            </g>
          ))}
          {NAMES.map((n, i) => <text key={n} x={i * SLOT + SLOT / 2} y="109" textAnchor="middle" className="fill-muted text-[11px]">{n}</text>)}
        </svg>
      </figure>
      <figure>
        <figcaption className="num text-sm">
          하루 평균 거래량 {short(volume[0])} → <b>{short(volume[1])}</b> <b className={tone(volChange)}>{signed(volChange)}</b>
        </figcaption>
        <svg viewBox={`0 0 ${W} 96`} className="w-full" role="img" aria-label={`거래량 막대. 전주 하루 평균 ${short(volume[0])}, 이번 주 ${short(volume[1])}`}>
          {last.map((d) => <path key={d.d} d={bar(x(d) - 19, d.v)} className="fill-past"><title>{`전주 ${NAMES[weekday(d.d)]} ${short(d.v)}`}</title></path>)}
          {now.map((d) => (
            <g key={d.d}>
              <path d={bar(x(d) + 1, d.v)} fill="currentColor" className={color}><title>{`이번 주 ${NAMES[weekday(d.d)]} ${short(d.v)}`}</title></path>
              <text x={x(d) + 10} y={76 - h(d.v)} textAnchor="middle" className="num fill-ink text-[10px]">{short(d.v)}</text>
            </g>
          ))}
          <line x1="0" x2={W} y1="80" y2="80" className="stroke-line" />
          {NAMES.map((n, i) => <text key={n} x={i * SLOT + SLOT / 2} y="93" textAnchor="middle" className="fill-muted text-[11px]">{n}</text>)}
        </svg>
      </figure>
    </section>
  );
}
