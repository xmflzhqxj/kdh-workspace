/**
 * 누가 사고파는지: KB IVU10430 (국내 종목·ETF 의 개인·외국인·기관 일별 순매수, 2016-12 부터).
 * 종목마다 주 단위로 DB(flow:코드)에 쌓고, 새 주가 끝날 때만 그 뒤를 더 읽는다. KB 값이라 AI 에게는 보내지 않는다.
 */
import { db } from "./db";
import { monday } from "./engine";
import type { KbSession } from "./kb";
import type { Holders } from "./types";

export interface FlowWeek {
  w: string;
  p: number; // 개인 순매수 수량
  f: number; // 외국인
  o: number; // 기관
  t: number; // 거래량 (대체거래소 포함)
}
const VERSION = 2; // 1 은 금액을 수량으로 잘못 읽은 값이라 버린다
interface Stored {
  v: number;
  week: string; // 여기까지 읽은 완료 주
  weeks: FlowWeek[];
}

const BUDGET = 6; // 한 번의 분석에서 새로 읽는 종목 수 (처음에는 10년치라 느리다)
const day = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");

/** 종목마다 지난 4주의 순매수를 거래량 대비 %로. 새 주가 끝난 종목은 KB 에서 이어 읽는다 */
export async function readHolders(kb: KbSession | null, list: { symbol: string; week: string }[]) {
  const out = new Map<string, Holders>();
  let left = BUDGET;
  for (const { symbol, week } of list) {
    let stored = await db.get<Stored>(`flow:${symbol}`);
    if (stored && stored.v !== VERSION) stored = null;
    if (kb && left > 0 && stored?.week !== week) {
      left--;
      try {
        // 마지막으로 저장한 주는 통째로 다시 읽는다
        const from = stored?.weeks.at(-1)?.w ?? "20161201";
        const added = new Map<string, FlowWeek>();
        for (const r of await kb.investors(symbol, from, day())) {
          const w = monday(r.date);
          const x = added.get(w) ?? { w, p: 0, f: 0, o: 0, t: 0 };
          added.set(w, { w, p: x.p + r.person, f: x.f + r.foreign, o: x.o + r.organ, t: x.t + r.volume });
        }
        const weeks = [...(stored?.weeks.filter((x) => x.w < from) ?? []), ...[...added.values()].sort((a, b) => a.w.localeCompare(b.w))];
        stored = { v: VERSION, week, weeks };
        await db.set(`flow:${symbol}`, stored);
      } catch {
        /* 다음 분석 때 다시 */
      }
    }
    const four = stored?.weeks.filter((x) => x.w <= week).slice(-4) ?? [];
    const sum = (k: "p" | "f" | "o" | "t") => four.reduce((a, x) => a + x[k], 0);
    const total = sum("t");
    if (four.length === 4 && total) out.set(symbol, { from: four[0].w, to: four[3].w, person: (sum("p") / total) * 100, foreign: (sum("f") / total) * 100, organ: (sum("o") / total) * 100 });
  }
  return out;
}
