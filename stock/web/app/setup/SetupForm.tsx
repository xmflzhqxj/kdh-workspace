"use client";

/** 방금 비밀번호를 만든 사람은 다시 잠그지 않는다 */
export default function SetupForm({ children }: { children: React.ReactNode }) {
  return (
    <form method="post" action="/api/setup" className="panel flex flex-col gap-3 p-6" onSubmit={() => sessionStorage.setItem("unlocked", "1")}>
      {children}
    </form>
  );
}
