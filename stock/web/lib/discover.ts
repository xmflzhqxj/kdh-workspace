/**
 * 상담 채팅의 '기업 찾기'("방산주에서 뛰어난 기업이 뭐야"): KB 에는 업종·테마 검색이 없어 AI 가 후보를 대고,
 * 앱이 그 코드를 KB 에서 조회해 시세를 붙인다. 조회한 값은 AI 에게 보내지 않는다.
 */
export interface Candidate {
  market: "KR" | "US";
  code: string;
  name: string;
}

/** KB 에서 확인한 후보 (화면으로만 간다) */
export interface Found {
  symbol: string;
  market: "KR" | "US";
  name: string;
  price: number;
  day: number;
  cap: number | null; // 시가총액 (원 또는 달러)
}

const SECTORS = /방산|방위산업|조선|원전|원자력|반도체|배터리|2차\s?전지|바이오|로봇|전력|우주|항공|양자|보안|게임|자동차|해운|철강|은행|보험|증권|제약|화장품|식품|통신|에너지|정유|건설|금융|데이터\s?센터|AI|인공지능/gi;

export const sectors = (text: string) => [...new Set(text.match(SECTORS) ?? [])].slice(0, 3);

/** 새 종목을 찾아 달라는 물음인가 (내 종목에 대한 물음은 아니다) */
export function asksDiscovery(text: string) {
  if (/(^|\s)내\s|보유|갖고|팔\s?(것|까)/.test(text)) return false;
  const about = /(기업|회사|업체|종목|대장주|관련주|수혜주)/.test(text) || (sectors(text).length > 0 && /주(에서|는|가|를|중|\s|$)/.test(text));
  return about && /(뛰어|좋은|유망|대표|최고|1위|대장|추천|어디|어떤|뭐|무엇|알려|찾아|있|관련주|수혜|강자|잘하)/.test(text);
}

const CODE = { KR: /^\d[0-9A-Z]{5}$/, US: /^[A-Z]{1,5}(\.[A-Z])?$/ };

/** AI 답의 마지막 "후보: KR|012450|한화에어로스페이스; US|LMT|Lockheed Martin" 줄을 떼어 낸다 */
export function candidates(answer: string): { text: string; list: Candidate[] } {
  // AI 가 "후보:" 머리말을 빼먹거나 여러 줄로 나눠 적어도 읽는다
  const LINE = /^[ \t]*(?:후보[ \t]*[:：].*|(?:KR|US)[ \t]*\|.*)$/gm;
  const lines = answer.match(LINE) ?? [];
  const list = lines.flatMap((l) => l.replace(/^[ \t]*후보[ \t]*[:：]/, "").split(";")).flatMap((part): Candidate[] => {
    const [market, code, name] = part.split("|").map((v) => v.trim());
    return (market === "KR" || market === "US") && name && CODE[market].test(code ?? "") ? [{ market, code, name }] : [];
  });
  return { text: answer.replace(LINE, "").trim(), list: [...new Map(list.map((c) => [c.code, c])).values()].slice(0, 8) };
}

const core = (name: string) => name.toLowerCase().replace(/\b(the|inc|incorporated|corp|corporation|co|company|ltd|limited|plc|holdings?|group|class [a-c])\b/g, "").replace(/[^0-9a-z가-힣]/g, "");

/** 국내 후보는 답 글에 이름이 있는 것만. 말하지 않은 회사의 시세가 붙지 않게 한다 (미국은 글이 한글 표기라 견줄 수 없다) */
export const mentionedIn = (text: string, list: Candidate[]) => list.filter((c) => c.market === "US" || text.replace(/\s/g, "").includes(c.name.replace(/\s/g, "")));

/** 코드가 가리키는 회사가 AI 가 말한 그 회사인가. 틀린 코드로 남의 시세를 보여주지 않기 위해 본다 */
export function sameCompany(said: string, real: string) {
  const [a, b] = [core(said), core(real)];
  if (!a || !b) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.startsWith(short) || (short.length >= 5 && long.includes(short));
}
