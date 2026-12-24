"use client";

import { useSyncExternalStore } from "react";

/** Keep in sync with the `phone` variant in app/globals.css. */
const PHONE_QUERY = "(max-width: 767px), ((pointer: coarse) and (max-height: 500px))";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () =>
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia(PHONE_QUERY).matches
        : false,
    () => false,
  );
}
