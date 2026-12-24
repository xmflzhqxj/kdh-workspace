import { db } from "./db";
import { classify, completeWeeks, monday, toWeeks, urgency } from "./engine";
import { fetchSeries, type Series } from "./market";
import type { Config } from "./strategy";
import type { Market, Signal, WeekBar } from "./types";

/**
 * 종목마다 구할 수 있는 가장 과거부터의 일봉을 한 번 받아 DB(stock_bars)에 넣고, 이후에는 최근 3개월만 읽어 새 날짜만 덧붙인다.
 * 판단에 쓰는 주봉(hist:코드)은 거기서 만든 것이다. 같은 출처끼리 이어야 거래량 비교가 맞으므로 차트는 Yahoo 하나만 쓴다.
 */
interface Stored {
  v?: number;
  ticker: string;
  weeks: WeekBar[];
  last?: string; // DB 에 넣은 마지막 거래일
}
/** 이번 실행에서 읽은 종목의 최근 2년 주간 종가. 같은 값을 DB 에서 다시 읽지 않게 한다 */
export const closesCache = new Map<string, number[]>();
const VERSION = 2; // 1 은 10년치 주봉만 있던 때

const tickers = (symbol: string, market: Market) =>
  market === "KR" ? [`${symbol}.KS`, `${symbol}.KQ`] : market === "JP" ? [`${symbol}.T`] : [symbol.replace(".", "-")];

async function firstOf(list: string[], range: string): Promise<{ ticker: string; data: Series }> {
  let failure: unknown;
  for (const ticker of list) {
    try {
      return { ticker, data: await fetchSeries(ticker, range) };
    } catch (e) {
      failure = e;
    }
  }
  throw failure;
}

/** 차트로 확인할 때 쓰는 값과, 전주·이번 주 일봉 */
function recent({ bars, price }: Series) {
  const last20 = bars.slice(-20);
  const before = bars[Math.max(0, bars.length - 6)].close;
  const mondays = [...new Set(bars.slice(-15).map((b) => monday(b.date)))].slice(-2);
  return {
    move5: (price / before - 1) * 100,
    below20: price < last20.reduce((s, b) => s + b.close, 0) / last20.length,
    days: bars.slice(-12).filter((b) => mondays.includes(monday(b.date))).map((b) => ({ d: b.date, c: b.close, v: b.volume })),
  };
}

/** 새 종목이면 전체를, 아니면 새로 생긴 날만 DB 에 넣고 주봉을 맞춘다 */
async function update(symbol: string, market: Market) {
  const key = `hist:${symbol}`;
  const saved = await db.get<Stored>(key);
  const stored = saved?.v === VERSION ? saved : null;
  let { ticker, data } = await firstOf(saved ? [saved.ticker] : tickers(symbol, market), stored ? "3mo" : "max");
  let weeks = toWeeks(data.bars);
  let full = !stored;
  if (stored) {
    // 첫 주는 잘려 있을 수 있어 버리고, 겹치는 주의 종가가 달라졌으면(액면분할 등) 전체를 다시 받는다
    const fresh = weeks.slice(1);
    const overlap = stored.weeks.find((w) => w.w === fresh[0]?.w);
    if (fresh.length && overlap && Math.abs(overlap.c / fresh[0].c - 1) < 0.02) {
      weeks = [...stored.weeks.filter((w) => w.w < fresh[0].w), ...fresh];
    } else {
      data = await fetchSeries(ticker, "max");
      weeks = toWeeks(data.bars);
      full = true;
    }
  }
  const added = full ? data.bars : data.bars.filter((b) => b.date > stored!.last!);
  if (added.length) {
    await db.putBars(symbol, added, full);
    await db.set(key, { v: VERSION, ticker, weeks, last: added[added.length - 1].date } satisfies Stored);
  }
  return { ticker, data, weeks };
}

export async function readSignal(symbol: string, market: Market, c: Config): Promise<Signal> {
  const { data, weeks } = await update(symbol, market);
  closesCache.set(symbol, weeks.slice(-104).map((w) => w.c));
  const result = classify(completeWeeks(weeks, market), c);
  if (!result) throw new Error("차트 기간이 12주보다 짧아 아직 단계를 정할 수 없습니다");
  return {
    ...result,
    price: data.price,
    day: ((data.price - data.prevClose) / data.prevClose) * 100,
    spark: [...weeks.slice(-52).map((w) => w.c), data.price],
    urgent: urgency(data.bars, c),
    ...recent(data),
  };
}
