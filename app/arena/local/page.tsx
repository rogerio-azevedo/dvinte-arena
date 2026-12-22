import type { Viewport } from "next";
import { LocalArena } from "@/components/LocalArena";

export const viewport: Viewport = { viewportFit: "cover" };

export default function LocalArenaPage() {
  return <LocalArena />;
}
