import { passkeys } from "@/lib/passkey";
import LoginBox from "./LoginBox";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <LoginBox hasKey={(await passkeys()).length > 0} error={error} />
    </main>
  );
}
