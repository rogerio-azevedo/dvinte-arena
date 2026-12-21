"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function AuthStatus() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();

  async function signOut() {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  }

  if (isPending) {
    return <span className="text-sm text-[#b9a48a]">...</span>;
  }

  if (!data?.user) {
    return (
      <Link href="/entrar" className="text-sm text-[#d4a054]">
        Entrar
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-[#f3e6d0]">{data.user.name}</span>
      <button type="button" className="text-[#b9a48a] hover:text-[#d4a054]" onClick={() => void signOut()}>
        Sair
      </button>
    </div>
  );
}
