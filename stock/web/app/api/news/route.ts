import { NextResponse } from "next/server";
import { fetchNews } from "@/lib/news";
import { loadStrategy } from "@/lib/strategy";

/** 아직 뉴스를 안 읽은 종목을 눌렀을 때 바로 읽는다. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 40);
  if (!q) return NextResponse.json({ error: "종목 이름이 없습니다." }, { status: 400 });
  const news = await fetchNews(q, loadStrategy().config, 3);
  return news ? NextResponse.json({ news }) : NextResponse.json({ error: "뉴스를 불러오지 못했습니다." }, { status: 502 });
}
