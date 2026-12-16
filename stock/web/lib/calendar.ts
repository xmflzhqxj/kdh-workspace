import { db } from "./db";
import { kstDay } from "./insight";
import { fetchProfile, type Profile } from "./yahoo";

/** 종목마다 하루 한 번 읽어 둔다. last: 이미 지난 실적발표일 */
export type Entry = Profile & { at: string; last: string | null; past?: string[] }; // past: 지켜본 실적발표일(지우지 않고 쌓는다)

const BUDGET = 20; // 한 번의 분석에서 새로 읽는 수 (서버 제한 60초)

export async function readCalendar(symbols: { symbol: string; market: string }[]): Promise<Record<string, Entry>> {
  const saved = (await db.get<Record<string, Entry>>("calendar")) ?? {};
  const today = kstDay();
  const due = symbols
    .filter((s) => {
      const e = saved[s.symbol];
      return !e || Date.now() - Date.parse(e.at) > 24 * 3600e3 || (!!e.next && e.next < today);
    })
    .slice(0, BUDGET);
  if (!due.length) return saved;
  for (let at = 0; at < due.length; at += 5) {
    await Promise.all(
      due.slice(at, at + 5).map(async (s) => {
        const old = saved[s.symbol];
        const stored = await db.get<{ ticker: string }>(`hist:${s.symbol}`);
        const ticker = stored?.ticker ?? (s.market === "KR" ? `${s.symbol}.KS` : s.market === "JP" ? `${s.symbol}.T` : s.symbol.replace(".", "-"));
        const p = await fetchProfile(ticker).catch(() => null);
        const passed = [old?.last, old?.next, p?.next, p?.call].filter((d): d is string => !!d && d < today).sort();
        const base = p ?? old ?? { next: null, estimate: false, call: null, growth: null, margin: null, revenue: null, cashflow: null, debt: null };
        const past = [...new Set([...(old?.past ?? []), ...[old?.call, p?.call, old?.estimate === false ? old.next : null].filter((d): d is string => !!d && d < today)])].sort();
        saved[s.symbol] = { ...base, past, next: base.next && base.next >= today ? base.next : null, last: passed.pop() ?? null, at: new Date().toISOString() };
      }),
    );
  }
  await db.set("calendar", saved);
  return saved;
}
