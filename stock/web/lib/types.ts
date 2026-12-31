export type Market = "KR" | "US" | "JP" | "FUND";
export type Phase = "A1" | "A2" | "A3" | "B1" | "B2" | "B3";
export type Action = "매수" | "매도" | "보유" | "기다림";
export type Kind = "stock" | "etf";

/** KB 잔고에서 읽은 보유 종목 */
export interface Position {
  symbol: string; // 국내 6자리 코드, 미국 티커, 일본 4자리
  name: string;
  market: Market;
  exch?: string; // 미국 거래소 (NAS/NYS/AMX)
  qty: number;
  avgPrice: number | null;
  price: number | null;
  valueKrw: number;
  costKrw: number;
}

/** 앱에 저장하는 관심 종목 (KB 에는 관심 종목 API 가 없다) */
export interface Watch {
  symbol: string;
  name: string;
  market: "KR" | "US" | "JP";
  exch?: string;
  group?: string;
}

/** 한 주(월~금). DB 에 종목마다 쌓아 둔다. */
export interface WeekBar {
  w: string; // 그 주 월요일 YYYYMMDD
  c: number; // 주말 종가
  v: number; // 하루 평균 거래량
  u: number; // 오른 날 수
  d: number; // 내린 날 수
}

export interface Trade {
  date: string; // YYYYMMDD
  name: string;
  side: "매수" | "매도";
  qty: number;
  price: number | null;
  currency: "KRW" | "USD";
  profit?: number; // 국내 매도의 실현손익(원)
}

export interface News {
  title: string;
  link: string;
  date: string;
  tone: -1 | 0 | 1;
  major: boolean;
  schedule?: string; // 이 뉴스가 기대하는 실적발표 예정일 YYYY-MM-DD
}

/** 핵심 일정은 실적발표 하나만 본다 (STRATEGY.md 11장) */
export interface Schedule {
  date: string; // YYYY-MM-DD, 거래소 현지 날짜
  estimate: boolean; // 확정 전 예정일
  growth: number | null; // 증권사 예상 이익의 전년 같은 분기 대비 (0.2 = +20%)
}

/** 단계를 덮지 않는 근거. buy/sell 은 어느 쪽을 거드는지, note 는 주의, check 는 사고팔기 전 확인 */
export interface Factor {
  rule: string; // STRATEGY.md 규칙 ID
  side: "buy" | "sell" | "note" | "check";
  text: string;
}

export interface Turnaround {
  symbol: string;
  name: string;
  sector: string;
  market: "KR" | "US" | "JP";
  margin: number; // 순이익률 (음수 = 적자)
  revenue: number | null; // 매출 증가율
  cashflow: number | null; // 영업현금흐름
  debt: number | null; // 부채비율 %
}

export interface WeekSummary {
  w: string;
  change: number; // 전주 대비 %
  up: number;
  down: number;
  vol: number; // 평소(1년 중앙값) 대비 배수
}

/** 끝난 4주(한 달)와 그 전 4주의 비교. 날짜는 YYYYMMDD */
export interface Month {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  change: number; // 최근 한 달 가격 %
  prevChange: number; // 전 달 가격 %
  vol: number; // 하루 평균 거래량: 최근 한 달 ÷ 전 달
}

/** 단계를 정하는 숫자들이 기준선까지 얼마나 왔나 */
export interface Gauge {
  up: boolean;
  stage: 1 | 2 | 3;
  now: 1 | 2 | 3; // 최근 4주 거래량만 본 숫자
  side: number; // 주말 종가가 20주 평균 위(+)·아래(-)에 연속으로 있은 주
  gap: number; // 20주 평균과의 차이 %
  vol: number; // 4주 평균 거래량 / 평소
  busy: number; // 최근 4주 중 거래량이 늘어난 주
  need: { weeks: number; vol: number; busy: number };
}

export interface Signal {
  phase: Phase;
  action: Action;
  weeksIn: number; // 지금 단계가 이어진 주 수
  week: string; // 판단에 쓴 마지막 완료 주
  prevPhase: Phase | null;
  price: number;
  day: number; // 전일 대비 %
  spark: number[]; // 최근 52주 종가 + 현재가
  weeks: WeekSummary[]; // 최근 4주, 오래된 것부터
  urgent: string; // 최근 10일 누가 더 급한가
  /** 지금 숫자가 된 근거. vol 은 그 주까지 4주 평균/평소. level: 평균이 폭발, weeks: 늘어난 주가 여럿 */
  since: { week: string; vol: number; by?: "level" | "weeks" };
  stageNow: 1 | 2 | 3; // 최근 4주 거래량만 본 숫자 (단계 숫자는 내려오지 않으므로 다를 수 있다)
  move5: number; // 최근 5거래일 등락 %
  below20: boolean; // 20일 평균 가격 아래
  days: Day[]; // 전주와 이번 주의 일봉
  flow: "up" | "down" | null; // 4주 중 3주 이상 같은 방향
  month?: Month;
  math?: Phase; // 수학 계산 단계 (AI 판단을 적용해도 남긴다)
  gauge?: Gauge;
  ai?: { before?: Phase; phase: Phase; reason: string; now?: number[]; w4?: number[]; w13?: number[]; events?: string[] };
  holders?: Holders;
}

/** 4주 동안 누가 사고팔았나: 거래량 대비 순매수 % (국내 종목만, KB) */
export interface Holders {
  from: string; // 첫 주 월요일
  to: string; // 마지막 주 월요일
  person: number;
  foreign: number;
  organ: number;
}

/** 단계보다 앞서는 세상일 */
export interface MarketEvent {
  type: "cut" | "hike" | "major";
  country: "KR" | "US" | "JP" | "OTHER";
  title: string;
  link: string;
  since: string;
  last: string;
  ignored?: boolean;
  war?: boolean; // 전쟁은 날짜가 지나도 종전·휴전까지 남는다
  strike?: boolean; // 미국의 공습·침공. 화면에는 마지막 보도 뒤 일주일 남고 타이밍은 바꾸지 않는다
  place?: string; // 우리 시장이 아닌 곳(OTHER)에서 어디의 일인지
  ended?: string; // 종전·휴전을 확인한 때
}

/** 화면과 알림에 쓰는 최종 타이밍. 단계에서 나왔거나, 특정 상황이 단계를 덮었다. */
export interface Call {
  action: Action;
  rule: string; // STRATEGY.md 규칙 ID
  why: string; // 이유 전체 문장
  short?: string; // 상세 화면 맨 위의 핵심 1~2문장
  week: string;
}

export interface Day {
  d: string; // YYYYMMDD
  c: number;
  v: number;
}

export interface Trend {
  dir: "up" | "down";
  verdict: string;
  since: string;
  rule: string;
}

export interface Item extends Position {
  kind: Kind;
  rank?: number; // 미국 시가총액 순위 (Top 10)
  group?: string; // 관심 그룹
  signal: Signal | null;
  call?: Call | null;
  asOf?: string; // 차트를 읽은 시각
  trend?: Trend;
  news: News[];
  newsAt?: string;
  newsFailed?: boolean;
  cautions: string[];
  schedule?: Schedule;
  factors?: Factor[];
  forecast?: import("./forecast").Forecast; // 화면을 그릴 때 붙인다 (snapshot 에는 저장하지 않는다)
  reaction?: import("./reaction").Reaction;
  agent?: import("./learn").Agent;
  error?: string;
  slim?: boolean; // 화면으로 보낼 때 큰 자료를 뺀 것 (lib/slim.ts). 펼치면 /api/detail 에서 채운다
}

export interface Snapshot {
  scannedAt: string;
  items: Item[];
  markets: { symbol: string; name: string; signal: Signal }[];
  fx: number;
  rate: { value: number; change: number } | null; // 미국 10년물, 3개월 변화
  oil: { value: number; change: number } | null; // WTI, 4주 변화 %
  macroNews: News[];
  macroAt: string;
  trades: Trade[];
  tradesAt: string;
  events?: MarketEvent[];
  funds?: { date: string; deposit: number; depositDiff: number; credit: number; creditDiff: number }; // 10억원
  opinion?: string;
  turnaround?: Turnaround[];
  kbError?: string;
}

export interface Alert {
  id: number;
  title: string;
  body: string;
  created_at: string;
}
