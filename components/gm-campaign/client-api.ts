"use client";

export class GmApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly currentRevision?: number,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "GmApiClientError";
  }
}

export function newIdempotencyKey(prefix = "cmd"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 80);
}

export async function gmFetch<T>(
  url: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  const headers = new Headers(init?.headers);
  let body = init?.body;
  if (init && "json" in init && init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  const res = await fetch(url, {
    ...init,
    headers,
    body,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    currentRevision?: number;
    code?: string;
    details?: Record<string, unknown>;
  };
  if (!res.ok) {
    throw new GmApiClientError(
      data.error ?? `Erro ao comunicar com o servidor (${res.status}).`,
      res.status,
      data.currentRevision,
      data.code,
      data.details,
    );
  }
  return data as T;
}
