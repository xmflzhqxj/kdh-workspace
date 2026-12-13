// 학습에 쓸 종목의 전체 일봉을 받아 지정한 폴더에 저장한다: node fetch.mjs <폴더>
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const list = readFileSync(new URL("./universe.txt", import.meta.url), "utf8").split(/\r?\n/).filter((l) => !l.startsWith("#")).join(" ").split(/\s+/).filter(Boolean);
let failed = [];
for (const s of new Set(list)) {
  const file = `${out}/${s.replace("^", "_")}.json`;
  if (existsSync(file)) continue;
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?period1=0&period2=${Math.floor(Date.now() / 1000)}&interval=1d`;
    const r = (await (await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } })).json()).chart.result[0];
    const q = r.indicators.quote[0];
    const bars = [];
    r.timestamp.forEach((t, i) => {
      if (q.close[i] > 0) bars.push({ date: new Date((t + (r.meta.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10).replaceAll("-", ""), close: q.close[i], volume: q.volume?.[i] ?? 0 });
    });
    writeFileSync(file, JSON.stringify(bars));
  } catch (e) {
    failed.push(s);
  }
  await new Promise((r) => setTimeout(r, 150));
}
console.log("종목", new Set(list).size, "실패", failed.join(" "));
