import Link from "next/link";
import { loadStrategy } from "@/lib/strategy";

export const dynamic = "force-dynamic";

/** STRATEGY.md 를 제목·목록·표 정도만 꾸며 보여준다. */
export default function Guide() {
  const body = loadStrategy().text.split("## 설정")[0];
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Link href="/" className="btn inline-flex items-center">돌아가기</Link>
      <article className="panel mt-4 p-5 text-[0.9375rem] leading-7">
        {body.split(/\r?\n/).map((line, i) => {
          const text = line.replace(/\*\*|`/g, "");
          if (line.startsWith("## ")) return <h2 key={i} className="mt-7 mb-2 text-lg font-bold">{text.slice(3)}</h2>;
          if (line.startsWith("# ")) return <h1 key={i} className="mb-3 text-xl font-bold">{text.slice(2)}</h1>;
          if (line.startsWith("|")) {
            if (/^\|[-| ]+\|$/.test(line)) return null;
            const cells = text.split("|").slice(1, -1);
            return (
              <div key={i} className="grid gap-2 border-b border-line py-2 text-sm leading-6" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
                {cells.map((c, j) => <span key={j}>{c.trim()}</span>)}
              </div>
            );
          }
          if (line.startsWith("- ")) return <p key={i} className="mt-1.5">{text.slice(2).replace(/^\[[A-Z0-9-]+\]\s*/, "")}</p>;
          return text ? <p key={i} className="mt-1.5">{text}</p> : null;
        })}
      </article>
    </main>
  );
}
