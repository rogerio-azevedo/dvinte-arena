"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/";
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const result =
      mode === "signup"
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? "Não foi possível entrar.");
      return;
    }
    router.push(next);
    router.refresh();
  }

  async function google() {
    setBusy(true);
    setError(null);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
    });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? "Não foi possível entrar com o Google.");
    }
  }

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <p className="text-sm uppercase tracking-[0.3em] text-[#c45c26]">Conta</p>
      <h1 className="mt-3 text-3xl text-[#d4a054]">
        {mode === "signup" ? "Criar conta" : "Entrar"}
      </h1>
      <p className="mt-2 text-sm text-[#b9a48a]">
        Nome, e-mail e senha. Os heróis ficam salvos na sua conta.
      </p>
      <div className="mt-6 flex gap-2">
        <button
          type="button"
          className={`rounded-full px-4 py-2 text-sm ${
            mode === "signin" ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c]"
          }`}
          onClick={() => setMode("signin")}
        >
          Entrar
        </button>
        <button
          type="button"
          className={`rounded-full px-4 py-2 text-sm ${
            mode === "signup" ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c]"
          }`}
          onClick={() => setMode("signup")}
        >
          Criar conta
        </button>
      </div>
      <form
        className="mt-6 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {mode === "signup" && (
          <input
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
            placeholder="Nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            required
          />
        )}
        <input
          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
          placeholder="E-mail"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <input
          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
          placeholder="Senha"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          minLength={8}
          required
        />
        <button
          className="rounded-full bg-[#c45c26] px-4 py-2 text-white disabled:opacity-40"
          disabled={busy}
        >
          {mode === "signup" ? "Criar conta" : "Entrar"}
        </button>
      </form>
      <button
        type="button"
        className="mt-4 w-full rounded-full border border-[#3a2a1c] px-4 py-2"
        onClick={() => void google()}
        disabled={busy}
      >
        Continuar com Google
      </button>
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
    </main>
  );
}
