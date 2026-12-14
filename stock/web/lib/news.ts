import type { Config } from "./strategy";
import type { News } from "./types";

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");

/** 영어 단어는 단어 경계로 비교한다 ("war" 가 "software" 에 걸리지 않게). */
const has = (title: string, word: string) =>
  /^[a-z ]+$/i.test(word) ? new RegExp(`\\b${word}\\b`, "i").test(title) : title.includes(word);

const FEEDS = [
  (q: string, days: number) => `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${days}d`)}&hl=ko&gl=KR&ceid=KR:ko`,
  // Google 이 요청 제한(429)을 걸면 Bing 으로 대신한다
  (q: string) => `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=ko&cc=KR`,
];

/** 뉴스 제목 RSS. 모든 출처가 실패하면 null (뉴스가 없는 것과 구분). 증권플러스는 공개 API 가 없어 링크로만 연결한다. */
export async function fetchNews(query: string, config: Config, limit = 6, days = 3): Promise<News[] | null> {
  for (const feed of FEEDS) {
    try {
      const res = await fetch(feed(query, days), { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const xml = await res.text();
      return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
        .map((m) => {
          const pick = (tag: string) => decode(m[1].match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "");
          const title = pick("title");
          const good = config.goodWords.filter((w) => has(title, w)).length;
          const bad = config.badWords.filter((w) => has(title, w)).length;
          return {
            title,
            link: pick("link").replace(/^http:/, "https:"),
            date: new Date(pick("pubDate") || Date.now()).toISOString(),
            tone: (Math.sign(good - bad) || 0) as News["tone"],
            // 휴전·평화 기사는 "전쟁"이 들어 있어도 악재 변수로 보지 않는다
            major: config.majorWords.some((w) => has(title, w)) && !/휴전|종전|평화|합의|ceasefire|peace/i.test(title),
          };
        })
        .filter((n) => n.title && n.link.startsWith("https://") && Date.now() - Date.parse(n.date) < (days + 1) * 86400e3)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, limit);
    } catch {
      /* 다음 출처 시도 */
    }
  }
  return null;
}
