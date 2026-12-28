"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { resolveBoardFlankedIds } from "@/lib/minis/flanking-highlight";
import { BoardScene, type BoardSceneProps, type TokenScreenRect } from "@/lib/minis/board-scene";

export type ArenaBoard3DProps = BoardSceneProps & {
  ref?: Ref<ArenaBoardHandle>;
};

export interface ArenaBoardHandle {
  getTokenScreenRects: () => TokenScreenRect[];
  resetCamera: () => void;
}

export function ArenaBoard3D({
  ref,
  onReady,
  ...props
}: ArenaBoard3DProps & { onReady?: (handle: ArenaBoardHandle | null) => void }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const initialProps = useRef(props);

  useImperativeHandle(ref, () => ({
    getTokenScreenRects: () => sceneRef.current?.getTokenScreenRects() ?? [],
    resetCamera: () => sceneRef.current?.resetCamera(),
  }));

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new BoardScene(mount, initialProps.current);
    sceneRef.current = scene;
    const handle: ArenaBoardHandle = {
      getTokenScreenRects: () => scene.getTokenScreenRects(),
      resetCamera: () => scene.resetCamera(),
    };
    onReady?.(handle);
    return () => {
      onReady?.(null);
      scene.dispose();
      sceneRef.current = null;
    };
  }, [onReady]);

  useEffect(() => {
    sceneRef.current?.update(props);
  });

  const flanked = props.sceneMode === "exploration" ? new Set<string>() : resolveBoardFlankedIds({
    combat: props.combat,
    vision: props.vision,
    viewerTeam: props.viewerTeam,
    gm: props.flankingGmView,
    defeatedIds: props.defeatedVisualIds,
  });
  const names = props.combat.combatants.filter(c => flanked.has(c.id)).map(c => c.name);
  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="h-full w-full bg-[#1a120e]" />
      {names.length > 0 && (
        <div
          aria-label={`Flanqueados: ${names.join(", ")}`}
          aria-live="polite"
          className="pointer-events-none absolute left-2 top-2 z-10 rounded-full border border-orange-400/70 bg-[#1a120e]/90 px-2 py-1 text-[10px] text-orange-200"
        >
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full border-2 border-orange-400" />
          Aro laranja: flanqueado
        </div>
      )}
    </div>
  );
}
