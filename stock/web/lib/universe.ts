import type { Kind, Watch } from "./types";

const ETF = /^(KODEX|TIGER|ACE|SOL|RISE|PLUS|HANARO|KOSEF|KBSTAR|ARIRANG|TIMEFOLIO|KIWOOM|1Q|GLOBAL X|ROUNDHILL|INVESCO|SPDR|ISHARES|VANGUARD)(\s|$)|ETF/i;
/** 데이터(Yahoo)로는 회사 주식이지만 내가 ETF 탭에서 보는 종목. 회사의 중대 뉴스 규칙은 그대로 적용한다. */
const AS_ETF = /^모빌리티 글로벌/;
export const isCompany = (name: string) => AS_ETF.test(name);
export const kindOf = (name: string): Kind => (ETF.test(name) || AS_ETF.test(name) ? "etf" : "stock");

export interface Ranked {
  symbol: string;
  name: string;
  eng: string;
  exch: string;
  cap: number;
}

/** 시가총액 상위 10개 미국 기업. 외국 기업(ADR)·ETF 는 빼고, 같은 회사의 다른 주식은 하나만 남긴다. */
export function top10(list: Ranked[]): Watch[] {
  const seen = new Set<string>();
  return [...list]
    .sort((a, b) => b.cap - a.cap)
    .filter((r) => !/\bADR\b|SPON ADS|TRUST|\bETF\b|\bFUND\b/i.test(`${r.eng} ${r.name}`))
    .filter((r) => !seen.has(r.eng) && !!seen.add(r.eng))
    .slice(0, 10)
    .map((r) => ({ symbol: r.symbol, name: r.name, market: "US", exch: r.exch }));
}
