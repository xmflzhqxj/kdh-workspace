// 앱이 보는 모든 종목의 전체 일봉을 DB 에 넣는다 (규칙을 바꾸거나 저장 방식을 바꾼 뒤 한 번).
// stock/web 에서: npx tsx --env-file=.env.local research/backfill.mts [scan]
const { db } = await import("../lib/db.ts");
const { readSignal } = await import("../lib/history.ts");
const { loadStrategy } = await import("../lib/strategy.ts");

const c = loadStrategy().config;
const snapshot = await db.get<any>("snapshot");
const list = new Map<string, any>();
for (const x of [...(snapshot?.items ?? []), ...((await db.get<any[]>("watch")) ?? []), ...((await db.get<any>("top10"))?.list ?? [])]) list.set(x.symbol, x.market);
for (const s of ["^KS11", "^GSPC", "^IXIC"]) list.set(s, "US");
for (const [symbol, market] of list) {
  const from = Date.now();
  try {
    const signal = await readSignal(symbol, market, c);
    console.log(symbol, signal.phase, `${Date.now() - from}ms`);
  } catch (e) {
    console.log(symbol, "실패", (e as Error).message);
  }
}
// scan: 서버의 60초 제한 없이 분석을 한 번 돌린다 (판정 기준이 바뀐 직후)
if (process.argv.includes("scan")) {
  const { runScan } = await import("../lib/scan.ts");
  const from = Date.now();
  console.log(await runScan("https://kdh-stock.vercel.app"), `${Date.now() - from}ms`);
}
