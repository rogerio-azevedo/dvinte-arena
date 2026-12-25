"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  sanitizeDiceCustomization,
  type DiceCustomization,
} from "@/lib/dice3d/styles";

const STORAGE_KEY = "dvinte:dice-style:v1";
const CHANGE_EVENT = "dvinte-dice-style";

interface StoreSnapshot {
  style: DiceCustomization | null;
  loaded: boolean;
  authenticated: boolean;
}

const SERVER_SNAPSHOT: StoreSnapshot = {
  style: null,
  loaded: false,
  authenticated: false,
};

let currentSnapshot: StoreSnapshot = SERVER_SNAPSHOT;
let hydratedFromStorage = false;
let inflight: Promise<StoreSnapshot> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

function readLocalStorage(): DiceCustomization | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitizeDiceCustomization(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalStorage(style: DiceCustomization | null) {
  if (typeof window === "undefined") return;
  try {
    if (!style) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
    }
  } catch {
    // ignore quota / private mode errors
  }
}

function getClientSnapshot(): StoreSnapshot {
  if (!hydratedFromStorage && typeof window !== "undefined") {
    hydratedFromStorage = true;
    currentSnapshot = {
      ...currentSnapshot,
      style: readLocalStorage(),
    };
  }
  return currentSnapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    currentSnapshot = {
      ...currentSnapshot,
      style: readLocalStorage(),
    };
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function resetDiceStyleClientCacheForTests() {
  currentSnapshot = SERVER_SNAPSHOT;
  hydratedFromStorage = false;
  inflight = null;
}

export async function refreshMyDiceStyle(): Promise<StoreSnapshot> {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const res = await fetch("/api/user/dice-style", { cache: "no-store" });
      if (!res.ok) {
        currentSnapshot = {
          style: readLocalStorage(),
          loaded: true,
          authenticated: false,
        };
        emit();
        return currentSnapshot;
      }
      const data = (await res.json()) as {
        style?: unknown;
        authenticated?: boolean;
      };
      const authenticated = Boolean(data.authenticated);
      const serverStyle = sanitizeDiceCustomization(data.style);
      const effectiveStyle = authenticated ? serverStyle : readLocalStorage();
      if (authenticated) {
        writeLocalStorage(effectiveStyle);
      }
      currentSnapshot = {
        style: effectiveStyle,
        loaded: true,
        authenticated,
      };
      emit();
      return currentSnapshot;
    } catch {
      currentSnapshot = {
        style: readLocalStorage(),
        loaded: true,
        authenticated: false,
      };
      emit();
      return currentSnapshot;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

export async function ensureMyDiceStyle(): Promise<StoreSnapshot> {
  if (currentSnapshot.loaded) return currentSnapshot;
  return refreshMyDiceStyle();
}

export async function saveMyDiceStyle(
  style: DiceCustomization | null,
): Promise<{
  ok: boolean;
  style: DiceCustomization | null;
  savedToAccount: boolean;
  error?: string;
}> {
  const sanitized = style ? sanitizeDiceCustomization(style) : null;
  if (style && !sanitized) {
    return {
      ok: false,
      style: currentSnapshot.style,
      savedToAccount: false,
      error: "Configuração de dados inválida.",
    };
  }

  const wasLoadedGuest = currentSnapshot.loaded && !currentSnapshot.authenticated;

  writeLocalStorage(sanitized);
  currentSnapshot = {
    ...currentSnapshot,
    style: sanitized,
    loaded: true,
  };
  emit();

  if (wasLoadedGuest) {
    return { ok: true, style: sanitized, savedToAccount: false };
  }

  try {
    const res = await fetch("/api/user/dice-style", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ style: sanitized }),
    });
    if (res.status === 401) {
      currentSnapshot = {
        ...currentSnapshot,
        authenticated: false,
      };
      emit();
      return { ok: true, style: sanitized, savedToAccount: false };
    }
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        style: sanitized,
        savedToAccount: false,
        error: errBody.error ?? "Não foi possível salvar na sua conta.",
      };
    }
    const payload = (await res.json()) as { style?: unknown };
    const persisted = sanitizeDiceCustomization(payload.style);
    writeLocalStorage(persisted);
    currentSnapshot = {
      style: persisted,
      loaded: true,
      authenticated: true,
    };
    emit();
    return { ok: true, style: persisted, savedToAccount: true };
  } catch {
    return {
      ok: true,
      style: sanitized,
      savedToAccount: false,
      error: "Salvo localmente neste navegador (sem conexão com a conta).",
    };
  }
}

export function useMyDiceStyle() {
  const snapshot = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    () => SERVER_SNAPSHOT,
  );

  useEffect(() => {
    void ensureMyDiceStyle();
  }, []);

  return {
    style: snapshot.style,
    loaded: snapshot.loaded,
    authenticated: snapshot.authenticated,
    save: saveMyDiceStyle,
    refresh: refreshMyDiceStyle,
  };
}
