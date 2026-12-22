"use client";

import { useSyncExternalStore } from "react";

/** Keep in sync with the `phone` variant in app/globals.css. */
const PHONE_QUERY = "(max-width: 767px), ((pointer: coarse) and (max-height: 500px))";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
