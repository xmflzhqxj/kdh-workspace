import { fetchNews } from "./news";
import type { Config } from "./strategy";
import type { MarketEvent, News } from "./types";

/**
 * 단계보다 앞서는 세상일(STRATEGY.md 3-1장): 금리 결정과 중대한 변수.
 * 제목의 단어로 읽으므로, 추측·과거 회고 기사를 빼고 같은 내용의 제목이 여러 개일 때만 인정한다.
 */
const QUERIES = ["연준 기준금리", "한국은행 기준금리 금통위", "일본은행 기준금리", "전쟁 발발 선전포고 전면전", "비상계엄 탄핵안 가결 쿠데타", "관세 폭탄 전면 제재 발표", "미국 공습 단행", "미군 군사작전 폭격"];

/** 아직 일어나지 않은 일 */
const GUESS = /기대|전망|가능성|예상|관측|시사|압박|요구|주장|논의|검토|앞두|해야|할까|될까|않|동결|불발|우려|속도\s?조절|베팅|확률|신중|미리보기|주목|관전|단서|딜레마|고민|후보|예고|시점|듯|추진|위협|경고|엄포|내년|나설|(할|올릴|내릴)\s?것|\?/;
/** 금리 결정을 사실로 전하는 제목에 있는 말 */
const DONE = /\d(\.\d+)?\s?%|\d+bp|결정|단행|만장일치|연속|빅컷|전격|내렸|올렸|낮췄/;
/** 지난 일을 다시 말하는 기사 */
const PAST = /주년|당시|재판|특검|수사|판결|선고|혐의|내란|사태|년\s?전|영화|드라마|게임|책|역사/;
const CALM = /휴전|종전|평화|협상|합의|철회|유예|ceasefire|peace/i;
const MAJOR = /전쟁\s?(발발|선포)|선전\s?포고|개전|전면전|(전격|전면)\s?(침공|공습)|침공\s?개시|계엄\s?(선포|령)|비상계엄|(대통령|尹|총리).{0,10}탄핵(안|소추안)?.{0,6}가결|쿠데타\s?(발생|선언|일으)|관세\s?폭탄|전면\s?제재/;
/** 우리 주식 시장이 아닌 곳에서 벌어진 일: 대상 나라가 따로 있다 */
const ELSEWHERE = /우크라|러시아|러,|이란|이스라엘|가자|레바논|시리아|예멘|대만|중국|中|인도|파키스탄|베네수|멕시코|캐나다|유럽|EU|프랑스|독일|태국|캄보디아|수단|미얀마|쿠바|콜롬비아|니카라과|그린란드|이라크|리비아/;
const WAR = /전쟁\s?(발발|선포)|선전\s?포고|개전|전면전|(전격|전면)\s?(침공|공습)|침공\s?개시/;
/**
 * 미국이 다른 나라를 친 군사 행동(공습·폭격·침공). 전쟁을 선포하지 않아도 알려야 한다.
 * 맞은 나라를 따로 적을 뿐, 우리 시장의 나라(KR·US·JP)가 대상인 것으로는 읽지 않는다.
 * 우크라이나·가자처럼 날마다 이어지는 공습이 새 사건이 되지 않게 미국이 한 일만 본다.
 */
const ACTOR = /미국|美|미군|트럼프/;
const STRIKE = /(쿠바|이란|베네수엘라|베네수|예멘|시리아|레바논|이라크|리비아|멕시코|콜롬비아|니카라과|그린란드)[^,·…\-"'‘’“”]{0,10}?(공습|폭격|침공|(?<!사이버\s?)공격)/;
/** 전쟁(발발·선전포고·전면 침공)은 여기서 빼고 아래 MAJOR 로 읽어 종전·휴전까지 남긴다 */
const DECLARED = /전쟁\s?(발발|선포)|선전\s?포고|개전|전면전|(전격|전면)\s?침공|전면\s?공습|침공\s?개시/;
/** 미국이 함께하지 않는 다른 나라의 공격 */
const OTHERS = /이스라엘|사우디|튀르키예|터키|후티|헤즈볼라/;
const JOINT = /(미국|美)\s?([·ㆍ‧∙]|과|와)\s?이스라엘|이스라엘\s?([·ㆍ‧∙]|과|와)\s?(미국|美)/;

/** 제목이 "미국이 어느 나라를 쳤다"고 말하면 맞은 나라를 돌려준다 */
function struck(t: string): string | null {
  const m = ACTOR.test(t) && !DECLARED.test(t) && (!OTHERS.test(t) || JOINT.test(t)) ? STRIKE.exec(t) : null;
  if (!m) return null;
  const between = t.slice(m.index + m[1].length, m.index + m[0].length - m[2].length);
  // 그 나라가 때린 쪽이거나("이란이 … 공격"), 맞은 것이 그 나라 안의 미군인 것은 뺀다
  if (/^(군)?(이|가)(\s|$)/.test(between) || /미군|미국|美|기지|함정|대사관/.test(between)) return null;
  if (new RegExp(`(러시아|러)(군)?[,가이]?\\s?${m[1]}`).test(t)) return null;
  return m[1] === "베네수" ? "베네수엘라" : m[1];
}
/** 전쟁이 끝났다고 전하는 말 */
const END = /(종전|휴전|정전)\s?(협정\s?)?(에\s?)?(전격\s?)?(합의|타결|발효|선언|서명|체결)|전쟁\s?(종료|종식)\s?(선언|합의)/;
const PLACES: [RegExp, string][] = [[/우크라|러시아|러,/, "우크라이나·러시아"], [/이란|이스라엘|가자|레바논|시리아|예멘/, "중동"], [/대만|중국|中/, "중국·대만"], [/인도|파키스탄/, "인도·파키스탄"], [/쿠바/, "쿠바"], [/베네수/, "베네수엘라"]];
const placeOf = (t: string) => PLACES.find(([re]) => re.test(t))?.[1] ?? "해외";
const COUNTRIES = { KR: /한국|韓|국내|서울|북한|北|코스피/, US: /미국|美|뉴욕|워싱턴/, JP: /일본|日|도쿄/ } as const;
const BANKS = { US: /연준|FOMC|Fed\b|파월|美\s?(기준)?금리|미국?\s?(기준)?금리|美\s?중앙은행/, KR: /한은|한국은행|금통위/, JP: /일본은행|日銀|BOJ|일은\b/ } as const;

const same = (a: string) => a.replace(/\s|[-–|].*$|[^0-9가-힣a-zA-Z]/g, "").slice(0, 24);
const unique = (list: News[]) => [...new Map(list.map((n) => [same(n.title), n])).values()];
const recent = (n: News) => Date.now() - Date.parse(n.date) < 72 * 3600e3;

const bare = (title: string) => title.replace(/\s[-|]\s[^-|]+$/, ""); // 끝의 언론사 이름 제거
const targetsOf = (t: string) => (ELSEWHERE.test(t) ? [] : (Object.keys(COUNTRIES) as (keyof typeof COUNTRIES)[]).filter((k) => COUNTRIES[k].test(t)));
export const eventKey = (e: Pick<MarketEvent, "type" | "country" | "war" | "strike" | "place">) => `${e.type}:${e.country}:${e.war ? "war" : e.strike ? "strike" : ""}:${e.place ?? ""}`;

/** 끝났다는 기사가 여럿인 전쟁 (순수 함수) */
export function ended(headlines: News[], need: number, war: Pick<MarketEvent, "country" | "place">) {
  return (
    unique(headlines).filter(recent).filter((n) => {
      const t = bare(n.title);
      if (!END.test(t) || GUESS.test(t) || PAST.test(t)) return false;
      return war.country === "OTHER" ? placeOf(t) === war.place : targetsOf(t).includes(war.country);
    }).length >= need
  );
}

/** 제목들에서 사건을 찾는다 (순수 함수) */
export function detect(headlines: News[], need: number): Omit<MarketEvent, "last">[] {
  const found = new Map<string, News[]>();
  const add = (key: string, n: News) => found.set(key, [...(found.get(key) ?? []), n]);
  for (const n of unique(headlines).filter(recent)) {
    const t = bare(n.title);
    const cut = /금리.{0,14}(인하|내렸|내려|낮췄|낮춰)|빅컷/.test(t);
    const hike = /금리.{0,14}(인상|올렸|올려)/.test(t);
    if ((cut || hike) && DONE.test(t) && !GUESS.test(t)) {
      // 여러 중앙은행이 함께 나오면 먼저 나온 쪽이 주어다
      const bank = (Object.keys(BANKS) as (keyof typeof BANKS)[])
        .map((k) => ({ k, at: t.search(BANKS[k]) }))
        .filter((x) => x.at >= 0)
        .sort((a, b) => a.at - b.at)[0];
      if (bank && cut !== hike) add(`${cut ? "cut" : "hike"}:${bank.k}`, n);
    }
    const strike = struck(t);
    if (strike && !CALM.test(t) && !PAST.test(t) && !GUESS.test(t)) {
      add(`major:OTHER:strike:${strike}`, n);
      continue;
    }
    if (MAJOR.test(t) && !CALM.test(t) && !PAST.test(t) && !GUESS.test(t)) {
      const targets: string[] = targetsOf(t);
      // 계엄·탄핵은 나라 이름이 없으면 국내 일이다
      if (!targets.length && !ELSEWHERE.test(t) && /계엄|(대통령|尹|총리).{0,10}탄핵/.test(t)) targets.push("KR");
      const war = WAR.test(t) ? "war" : "";
      for (const c of targets.length ? targets : ["OTHER"]) add(`major:${c}:${war}:${c === "OTHER" ? placeOf(t) : ""}`, n);
    }
  }
  return [...found]
    .filter(([, list]) => list.length >= need)
    .map(([key, list]) => {
      const [type, country, kind, place] = key.split(":") as [MarketEvent["type"], MarketEvent["country"], string?, string?];
      return { type, country, ...(kind === "war" && { war: true }), ...(kind === "strike" && { strike: true }), ...(place && { place }), title: list[0].title, link: list[0].link, since: list.map((n) => n.date).sort()[0] };
    });
}

/** 미국 기준금리는 뉴스 대신 연준 공표값(FRED)으로 확인한다. 최근 28일 안에 바뀐 적이 있으면 그 날짜를 돌려준다. */
export async function fedMove(): Promise<{ type: "cut" | "hike"; date: string } | "none" | null> {
  try {
    const from = new Date(Date.now() - 45 * 86400e3).toISOString().slice(0, 10);
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU&cosd=${from}`, { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const rows = (await res.text()).trim().split("\n").slice(1).map((l) => l.split(",")).map(([date, v]) => ({ date, v: Number(v) })).filter((r) => r.v > 0);
    if (rows.length < 2) return null;
    for (let i = rows.length - 1; i > 0; i--) {
      if (rows[i].v === rows[i - 1].v) continue;
      if (Date.now() - Date.parse(rows[i].date) > 28 * 86400e3) break;
      return { type: rows[i].v < rows[i - 1].v ? "cut" : "hike", date: rows[i].date };
    }
    return "none";
  } catch {
    return null;
  }
}

const LIFE = 28 * 86400e3; // 금리·정책·돌발 사건은 일어난 날부터 4주. 전쟁은 종전·휴전까지

export const active = (e: MarketEvent, now = Date.now()) => !e.ignored && (e.war ? !e.ended : now - Date.parse(e.since) < LIFE);

/** 저장해 둔 사건에 새로 찾은 것을 합친다 (순수 함수). dated: 공표값으로 확인한 날짜 */
export function merge(stored: MarketEvent[], fresh: Omit<MarketEvent, "last">[], dated: Partial<Record<string, string>> = {}, now = Date.now()): MarketEvent[] {
  const at = new Date(now).toISOString();
  // 끝난 사건은 60일 남겨 같은 일이 다시 새 사건이 되지 않게 한다. 진행 중인 전쟁은 기사가 끊겨도 남긴다
  const map = new Map(stored.filter((e) => (e.war && active(e, now)) || now - Date.parse(e.last) < 60 * 86400e3).map((e) => [eventKey(e), e]));
  for (const e of fresh) {
    const old = map.get(eventKey(e));
    const since = dated[`${e.type}:${e.country}`];
    // 같은 사건이 이어지면 처음 날짜를 지킨다. 연준 발표일이 바뀌었거나 오래 끊겼다가 다시 나오면 새 사건이다
    const again = old && (since ? old.since === since : (old.war && active(old, now)) || now - Date.parse(old.last) < 14 * 86400e3) && !old.ended;
    map.set(eventKey(e), again ? { ...old, title: e.title, link: e.link, last: at } : { ...e, since: since ?? e.since, last: at });
  }
  return [...map.values()];
}

/** 새로 읽은 뉴스를 저장해 둔 사건에 합친다. 끝난 사건은 60일 남겨 같은 일이 다시 새 사건이 되지 않게 한다. */
export async function readEvents(stored: MarketEvent[], c: Config): Promise<MarketEvent[]> {
  const wars = stored.filter((e) => e.war && active(e));
  const queries = wars.length ? [...QUERIES, "종전 합의 휴전 타결 발효"] : QUERIES;
  const [lists, fed] = await Promise.all([Promise.all(queries.map((q) => fetchNews(q, c, 25))), fedMove()]);
  const headlines = lists.flatMap((l) => l ?? []);
  let fresh = detect(headlines, c.eventHeadlines);
  const dated: Partial<Record<string, string>> = {};
  if (fed !== null) {
    const news = fresh.find((e) => e.country === "US" && e.type !== "major");
    fresh = fresh.filter((e) => !(e.country === "US" && e.type !== "major"));
    if (fed !== "none") {
      fresh.push({ type: fed.type, country: "US", since: new Date(fed.date).toISOString(), title: news?.title ?? `미국 연준이 기준금리를 ${fed.type === "cut" ? "내렸습니다" : "올렸습니다"} (${fed.date})`, link: news?.link ?? "https://fred.stlouisfed.org/series/DFEDTARU" });
      dated["cut:US"] = dated["hike:US"] = new Date(fed.date).toISOString();
    }
  }
  const over = new Set(wars.filter((w) => ended(headlines, c.eventHeadlines, w)).map(eventKey));
  return merge(stored.map((e) => (over.has(eventKey(e)) ? { ...e, ended: new Date().toISOString() } : e)), fresh.filter((e) => !over.has(eventKey(e))), dated);
}
