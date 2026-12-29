"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { refreshMyDiceStyle } from "@/lib/client/dice-style";

export function AuthStatus() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const lastUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isPending) return;
    const nextUserId = data?.user?.id ?? null;
    if (lastUserIdRef.current !== undefined && lastUserIdRef.current !== nextUserId) {
      void refreshMyDiceStyle();
    }
    lastUserIdRef.current = nextUserId;
  }, [data?.user?.id, isPending]);

  async function signOut() {
    await authClient.signOut();
    void refreshMyDiceStyle();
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
    <div className="flex min-w-0 items-center gap-3 text-sm">
      <span className="min-w-0 truncate text-[#f3e6d0]" title={data.user.name}>{data.user.name}</span>
      <button type="button" className="shrink-0 text-[#b9a48a] hover:text-[#d4a054]" onClick={() => void signOut()}>
        Sair
      </button>
    </div>
  );
}
