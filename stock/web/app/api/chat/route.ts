import { NextResponse } from "next/server";
import { asksHolding, brief, chatGuide, holdingAnswer, holdingOf, keywords, market, mentioned, plain, prompt, roster, type Turn } from "@/lib/chat";
import { db } from "@/lib/db";
import { asksDiscovery, candidates, discoverPrompt, domestic, mentionedIn, route, routePrompt, sameCompany, sectors, type Candidate, type Found } from "@/lib/discover";
import { groups, members } from "@/lib/themes";
import { kbSession } from "@/lib/kb";
import type { Reaction } from "@/lib/reaction";
import type { Agents, Learned } from "@/lib/learn";
import { kstDay } from "@/lib/insight";
import { fetchName, fetchSeries } from "@/lib/market";
import { fetchNews } from "@/lib/news";
import { chatGenerate } from "@/lib/quota";
import { loadStrategy } from "@/lib/strategy";
import type { News, Position, Snapshot } from "@/lib/types";

export const maxDuration = 60;

/** 후보를 KB 에서 조회한다. 코드와 이름이 맞지 않는 것은 뺀다. KB 가 안 되면 글만 답한다 */
async function lookup(list: (Candidate & { group?: string })[]): Promise<Found[]> {
  if (!list.length) return [];
  try {
    const kb = await kbSession({ fast: true, timeout: 5000 });
    const found = await Promise.all(
      list.map(async (c): Promise<Found | null> => {
        const [q, known] = await Promise.all([kb.company(c), c.market === "US" ? fetchName(c.code).catch(() => "") : ""]);
        const real = c.market === "US" ? known : (q?.name ?? "");
        return q && sameCompany(c.name, real) ? { symbol: c.code, market: c.market, name: c.market === "KR" ? q.name : c.name, price: q.price, day: q.day, cap: q.cap, group: c.group } : null;
      }),
    );
    await kb.saveCount().catch(() => {});
    return found.filter((f): f is Found => !!f);
  } catch {
    return [];
  }
}

/** 분야를 묻는 말이면 그 분야와 국내 종목을 찾는다. AI 를 못 쓰면 흔한 업종 이름만 알아본다 */
async function discover(history: Turn[], question: string) {
  const all = await groups();
  const names = all.map((g) => g.name);
  const asked = await chatGenerate(routePrompt(history.filter((h) => h.role === "user").slice(-2).map((h) => h.text), question, names), true);
  const known = asksDiscovery(question) ? sectors(question) : [];
  const picked =
    asked.text !== null
      ? route(asked.text, names)
      : known.length
        ? { topics: known, groups: names.filter((n) => known.some((k) => n.includes(k))).slice(0, 4) }
        : null;
  if (!picked) return null;
  const lists = await Promise.all(picked.groups.map(async (name) => ({ name, list: await members(all.find((g) => g.name === name)!, 15) })));
  const seen = new Set<string>();
  const stocks = lists.flatMap((g) => g.list.filter((m) => !seen.has(m.code) && !!seen.add(m.code)).map((m) => ({ market: "KR" as const, code: m.code, name: m.name, group: g.name })));
  return { topics: picked.topics, stocks, themes: Object.fromEntries(lists.filter((g) => g.list.length).map((g) => [g.name, g.list.map((m) => m.name)])) };
}

/** 상담 채팅 (proxy.ts 가 로그인을 확인한다) */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const turns: Turn[] = (Array.isArray(body?.messages) ? body.messages : [])
    .filter((m: Turn) => (m?.role === "user" || m?.role === "ai") && typeof m.text === "string")
    .slice(-7)
    .map((m: Turn) => ({ role: m.role, text: m.text.slice(0, 600) }));
  const last = turns.pop();
  if (last?.role !== "user" || !last.text.trim()) return NextResponse.json({ error: "질문을 적어 주세요." }, { status: 400 });

  try {
    const [snapshot, live, saved] = await Promise.all([db.get<Snapshot>("snapshot"), db.get<{ positions: Position[]; at: string }>("live"), db.get<Position[]>("positions")]);
    const items = snapshot?.items ?? [];
    const learned = await db.get<Learned>("learn");
    const agents = await db.get<Agents>("agents");
    const react = await db.get<Record<string, Reaction>>("react");
    for (const i of items) {
      i.reaction = react?.[i.symbol];
      i.forecast = learned?.now[i.symbol];
      i.agent = agents?.[i.symbol];
    }
    const positions = (live?.positions ?? saved ?? []).filter((p) => p.market !== "FUND");
    const owned = new Set(positions.filter((p) => p.qty > 0).map((p) => p.symbol));
    const known = [...items, ...positions.filter((p) => !items.some((i) => i.symbol === p.symbol)).map((p) => ({ symbol: p.symbol, name: p.name, kind: "stock" as const }))];

    let found = mentioned(last.text, known);
    if (asksHolding(last.text, !!found.length)) return NextResponse.json({ ...holdingAnswer(found, positions), source: "app" });
    // "그럼 그건?" 처럼 이름이 없으면 앞 질문의 종목을 잇는다
    // 종목 이름이 없거나 "같은 업종의 다른 회사"처럼 물으면 분야를 찾는 말인지 본다
    const discovery = !found.length || asksDiscovery(last.text) ? await discover(turns, last.text).catch(() => null) : null;
    for (let i = turns.length - 1; i >= 0 && !found.length && !discovery; i--) if (turns[i].role === "user") found = mentioned(turns[i].text, known);

    const strategy = loadStrategy();
    const focus = items.filter((i) => found.some((f) => f.symbol === i.symbol));
    const words = keywords(last.text, [...found.flatMap((f) => [f.name, f.name.replace(/\s/g, "")]), "sk하이닉스", "하이닉스", "삼성전자", "삼전"]);
    const searches = discovery
      ? discovery.topics.flatMap((t) => [fetchNews(`${t} 관련주`, strategy.config, 6, 30), fetchNews(`${t} 세계 1위 기업`, strategy.config, 4, 365)])
      : found.length
      ? found.flatMap((f) => [fetchNews(f.name, strategy.config, 8, 7), ...(words ? [fetchNews(`${f.name} ${words}`, strategy.config, 6, 30)] : [])])
      : words
        ? [fetchNews(words, strategy.config, 8, 14)]
        : [];
    const [lists, moves] = await Promise.all([
      Promise.all(searches),
      Promise.all(
        focus.map(async (i) => {
          const stored = await db.get<{ ticker: string }>(`hist:${i.symbol}`);
          const series = stored ? await fetchSeries(stored.ticker, "3mo").catch(() => null) : null;
          if (!series) return [];
          const usual = series.bars.reduce((s, b) => s + b.volume, 0) / series.bars.length || 1;
          return series.bars.slice(-21).map((b, n, list) => (n ? `${b.date.slice(4, 6)}/${b.date.slice(6, 8)} ${(((b.close / list[n - 1].close) - 1) * 100).toFixed(1)}% 거래량 ${(b.volume / usual).toFixed(1)}배` : "")).filter(Boolean);
        }),
      ),
    ]);
    const news: News[] = [...new Map(lists.flatMap((l) => l ?? []).map((n) => [n.title, n])).values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 18);

    const answer = await chatGenerate(
      discovery
        ? discoverPrompt({ today: kstDay(), topics: discovery.topics, themes: discovery.themes, news: news.slice(0, 10).map((n) => n.title), question: last.text })
        : prompt({
        strategy: chatGuide(strategy.text),
        today: kstDay(),
        market: market(snapshot),
        roster: roster(items, owned),
        focus: focus.map((i, n) => ({ ...brief(i, owned.has(i.symbol)), 일별등락: moves[n] })),
        news: news.map((n) => ({ 날짜: kstDay(n.date), 제목: n.title })),
        history: turns,
        question: last.text,
      }),
    );
    const holdings = positions.filter((p) => p.qty > 0 && found.some((f) => f.symbol === p.symbol)).map(holdingOf);
    const links = news.slice(0, 3).map(({ title, link, date }) => ({ title, link, date }));
    if (answer.text !== null) {
      const picked = discovery?.stocks.length ? domestic(answer.text, discovery.stocks) : { text: answer.text, list: [] };
      const { text, list } = candidates(picked.text);
      // AI 가 답하는 데 시간을 많이 썼어도 글은 꼭 돌려준다 (서버 제한 60초)
      // 국내는 검색한 목록에서 AI 가 고른 것, 해외는 AI 후보를 확인해 붙인다
      const wanted = picked.list.length ? [...picked.list, ...list.filter((c) => c.market === "US")] : mentionedIn(text, list);
      const quotes = await Promise.race([lookup(wanted), new Promise<Found[]>((done) => setTimeout(() => done([]), 6000))]);
      return NextResponse.json({ text: plain(text), source: "ai", model: answer.model, left: answer.left, holdings, news: links, found: quotes });
    }

    // AI 를 못 쓸 때도 앱이 아는 것은 답한다
    const lines = focus.map((i) => {
      const b = brief(i, owned.has(i.symbol));
      return [`${i.name}: ${b.타이밍} (${b.단계})`, b.이유, ...(b.근거 ?? [])].filter(Boolean).join("\n");
    });
    return NextResponse.json({ text: [`${answer.reason} 앱이 이미 분석한 내용만 알려드립니다.`, ...lines, !lines.length && "종목 이름을 적으면 그 종목의 단계와 근거를 보여드립니다."].filter(Boolean).join("\n\n"), source: "fallback", left: answer.left, holdings, news: links });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
