"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";

function extractSignedOAuthQuery(searchParams: URLSearchParams): string | null {
  if (!searchParams.has("sig")) return null;
  const paramNames = searchParams.getAll("ba_param");
  if (paramNames.length === 0) return null;
  const allowed = new Set(paramNames);
  const signed = new URLSearchParams();
  for (const [key, value] of searchParams.entries()) {
    if (key === "sig" || key === "ba_param" || allowed.has(key)) {
      signed.append(key, value);
    }
  }
  return signed.toString();
}

export function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export function oauthErrorMessage(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case "state_mismatch":
    case "state_not_found":
      return "A autenticação com o Google expirou ou mudou de endereço. Tente entrar novamente.";
    case "account_not_linked":
      return "Já existe uma conta com este e-mail usando senha. Entre com e-mail e senha.";
    case "access_denied":
      return "O login com o Google foi cancelado.";
    default:
      return "Não foi possível entrar com o Google. Tente novamente.";
  }
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = sanitizeNextPath(searchParams.get("next"));
  const signedOAuthQuery = useMemo(
    () => extractSignedOAuthQuery(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const urlError = oauthErrorMessage(searchParams.get("error"));
  const { data: session } = authClient.useSession();
  const oauthContinueTriggeredRef = useRef(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session?.user) return;
    if (signedOAuthQuery) {
      if (oauthContinueTriggeredRef.current) return;
      oauthContinueTriggeredRef.current = true;
      void authClient.oauth2
        .continue({ postLogin: true, oauth_query: signedOAuthQuery })
        .then((res) => {
          const targetUrl = (res.data as { url?: string } | null)?.url;
          if (targetUrl) {
            window.location.assign(targetUrl);
          } else {
            router.replace(next);
          }
        })
        .catch(() => {
          oauthContinueTriggeredRef.current = false;
        });
      return;
    }
    router.replace(next);
  }, [next, router, session?.user, signedOAuthQuery]);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === "signup"
          ? await authClient.signUp.email({ name, email, password })
          : await authClient.signIn.email({ email, password });
      if (result.error) {
        setBusy(false);
        setError(result.error.message ?? "Não foi possível entrar.");
        return;
      }
      const redirectUrl = (result.data as { url?: string } | null)?.url;
      if (redirectUrl) {
        window.location.assign(redirectUrl);
        return;
      }
      if (signedOAuthQuery) {
        const cont = await authClient.oauth2.continue({
          postLogin: true,
          oauth_query: signedOAuthQuery,
        });
        const contUrl = (cont.data as { url?: string } | null)?.url;
        if (contUrl) {
          window.location.assign(contUrl);
          return;
        }
      }
      window.location.assign(next);
    } catch {
      setBusy(false);
      setError("Não foi possível entrar.");
    }
  }

  async function google() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const callbackURL = signedOAuthQuery ? `/entrar?${signedOAuthQuery}` : next;
    const errorCallbackURL = signedOAuthQuery
      ? `/entrar?${signedOAuthQuery}`
      : next !== "/"
        ? `/entrar?next=${encodeURIComponent(next)}`
        : "/entrar";
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL,
        errorCallbackURL,
      });
      if (result.error) {
        setBusy(false);
        setError(result.error.message ?? "Não foi possível entrar com o Google.");
      }
    } catch {
      setBusy(false);
      setError("Não foi possível entrar com o Google.");
    }
  }

  const displayError = error ?? urlError;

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
        className="mt-4 w-full rounded-full border border-[#3a2a1c] px-4 py-2 disabled:opacity-40"
        onClick={() => void google()}
        disabled={busy}
      >
        {busy ? "Redirecionando..." : "Continuar com Google"}
      </button>
      {displayError && <p className="mt-4 text-sm text-red-400">{displayError}</p>}
    </main>
  );
}
