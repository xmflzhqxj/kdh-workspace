import { db } from "./db";
import { classify, completeWeeks, toWeeks, urgency } from "./engine";
import { fetchSeries, type Series } from "./market";
import type { Config } from "./strategy";
import type { Market, Signal, WeekBar } from "./types";

/**
 * 종목마다 10년치 주봉을 한 번 받아 DB(hist:코드)에 쌓고, 이후에는 최근 3개월만 읽어 덧붙인다.
 * 같은 출처끼리 이어야 거래량 비교가 맞으므로 차트는 Yahoo 하나만 쓴다.
 */
interface Stored {
  ticker: string;
  weeks: WeekBar[];
}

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

export async function readSignal(symbol: string, market: Market, c: Config): Promise<Signal> {
  const key = `hist:${symbol}`;
  const stored = await db.get<Stored>(key);
  let { ticker, data } = await firstOf(stored ? [stored.ticker] : tickers(symbol, market), stored ? "3mo" : "10y");
  let weeks = toWeeks(data.bars);
  if (stored) {
    // 첫 주는 잘려 있을 수 있어 버리고, 겹치는 주의 종가가 달라졌으면(액면분할 등) 전체를 다시 받는다
    const fresh = weeks.slice(1);
    const overlap = stored.weeks.find((w) => w.w === fresh[0]?.w);
    if (fresh.length && overlap && Math.abs(overlap.c / fresh[0].c - 1) < 0.02) {
      weeks = [...stored.weeks.filter((w) => w.w < fresh[0].w), ...fresh];
    } else {
      data = await fetchSeries(ticker, "10y");
      weeks = toWeeks(data.bars);
    }
  }
  await db.set(key, { ticker, weeks });

  const result = classify(completeWeeks(weeks, market), c);
  if (!result) throw new Error("차트 기간이 12주보다 짧아 아직 단계를 정할 수 없습니다");
  return {
    ...result,
    price: data.price,
    day: ((data.price - data.prevClose) / data.prevClose) * 100,
    spark: [...weeks.slice(-52).map((w) => w.c), data.price],
    urgent: urgency(data.bars, c),
  };
}
