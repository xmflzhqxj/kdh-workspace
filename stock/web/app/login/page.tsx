import { passkeys } from "@/lib/passkey";
import FaceLogin from "./FaceLogin";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const hasKey = (await passkeys()).length > 0;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <form method="post" action="/api/login" className="panel flex flex-col gap-3 p-6">
        <h1 className="text-xl font-bold">주식 알리미</h1>
        <input type="text" name="username" autoComplete="username" value="주식 알리미" readOnly hidden />
        <label className="text-sm text-muted" htmlFor="password">비밀번호</label>
        <input className="field" id="password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className="text-sm text-up">{error === "locked" ? "여러 번 틀려서 10분 동안 잠겼습니다. 잠시 뒤 다시 해 주세요." : "비밀번호가 맞지 않습니다. 다시 입력해 주세요."}</p>}
        <button className="btn !bg-primary text-white">들어가기</button>
      </form>
      {hasKey && <FaceLogin />}
    </main>
  );
}
