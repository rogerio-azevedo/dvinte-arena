import type { ViewerVisionProjection } from "@/lib/rules/vision";

/** O servidor só comunica uma presença agregada. Nunca renderiza um marcador apontando para a criatura. */
export function UnseenPresenceBadge({ vision }: { vision?: ViewerVisionProjection | null }) {
  if (!vision?.enabled || !vision.unseenPresence) return null;
  return (
    <span role="status" aria-live="polite" data-testid="unseen-presence"
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-violet-400/45 bg-violet-950/90 px-2 py-1 text-xs font-medium text-violet-100"
      title="Percepção às cegas: há uma presença não identificada ao alcance. Não revela a criatura nem remove camuflagem.">
      <span aria-hidden="true">◉</span> Presença não identificada por perto
    </span>
  );
}
