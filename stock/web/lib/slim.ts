/**
 * 홈을 열 때 보내는 종목 자료는 목록에 필요한 것만 담는다. 펼쳤을 때만 보는 큰 자료(뉴스·주별 표·요인·예측·과거 반응)는
 * 종목을 펼칠 때 /api/detail 에서 그 종목 것만 받는다. 저장값(snapshot)은 그대로 두므로 다른 화면과 알림은 영향이 없다.
 */
import type { Agent } from "./learn";
import type { Reaction } from "./reaction";
import type { Forecast } from "./forecast";
import type { Item } from "./types";

export function slimItem(i: Item): Item {
  const s = i.signal;
  return {
    ...i,
    slim: true,
    news: [],
    factors: [],
    // weeks 는 "분석이 끝난 종목"의 표시로도 쓰이므로 마지막 한 주만 남긴다
    signal: s ? { ...s, weeks: s.weeks.slice(-1), days: [], month: undefined, holders: undefined, spark: s.spark.slice(-14) } : s,
  };
}

/** 펼칠 때 받는 것. 화면이 이미 가진 실시간 값(현재가·전일 대비)은 덮어쓰지 않는다 */
export interface Detail {
  signal: Item["signal"];
  news: Item["news"];
  factors?: Item["factors"];
  forecast?: Forecast;
  reaction?: Reaction;
  agent?: Agent;
}
