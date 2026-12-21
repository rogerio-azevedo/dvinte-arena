"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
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

  return <div ref={mountRef} className="h-full w-full bg-[#1a120e]" />;
}
