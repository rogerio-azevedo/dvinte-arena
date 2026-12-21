"use client";

import { useEffect, useRef } from "react";
import { BoardScene, type BoardSceneProps } from "@/lib/minis/board-scene";

export type ArenaBoard3DProps = BoardSceneProps;

export function ArenaBoard3D(props: ArenaBoard3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const initialProps = useRef(props);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new BoardScene(mount, initialProps.current);
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.update(props);
  });

  return <div ref={mountRef} className="w-full rounded-xl bg-[#1a120e]" />;
}
