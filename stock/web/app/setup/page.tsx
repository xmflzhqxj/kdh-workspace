import SetupForm from "./SetupForm";

export default async function Setup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <SetupForm>
        <h1 className="text-xl font-bold">비밀번호 만들기</h1>
        <input type="text" name="username" autoComplete="username" value="주식 알리미" readOnly hidden />
        <p className="text-sm leading-6 text-muted">이 앱을 열 때 쓸 비밀번호를 정해 주세요. 앱을 끝냈다가 다시 열거나 1시간 넘게 뒤에 두면 다시 확인합니다.</p>
        <label className="text-sm text-muted" htmlFor="password">새 비밀번호 (6자 이상)</label>
        <input className="field" id="password" name="password" type="password" minLength={6} autoComplete="new-password" required />
        <label className="text-sm text-muted" htmlFor="confirm">한 번 더</label>
        <input className="field" id="confirm" name="confirm" type="password" minLength={6} autoComplete="new-password" required />
        {error && <p role="alert" className="text-sm text-up">6자 이상으로, 두 칸을 똑같이 입력해 주세요.</p>}
        <button className="btn !bg-primary text-white">비밀번호 설정</button>
      </SetupForm>
    </main>
  );
}
