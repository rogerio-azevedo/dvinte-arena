"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_PIN_STYLE_META,
  resolvePinDisplayLabel,
  type GmWorldMapPin,
} from "@/lib/game/gm-campaign/world-map";
import {
  DEFAULT_WORLD_CAMERA,
  MAX_WORLD_ZOOM,
  MIN_WORLD_ZOOM,
  clampCamera,
  computeCoverZoom,
  computeRenderedRect,
  focusCameraOnWorldPoint,
  isScreenPointInsideMap,
  panCameraByPixels,
  resolveVisiblePinLabels,
  screenToClampedWorld,
  worldToScreen,
  zoomCameraAtScreenPoint,
  type WorldCamera,
  type WorldViewport,
} from "@/lib/game/gm-campaign/world-map-math";

export interface WorldMapFocusTarget {
  x: number;
  y: number;
  zoom?: number;
  nonce: number;
}

export interface WorldMapViewerProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  alt: string;
  pins: GmWorldMapPin[];
  locationById: ReadonlyMap<string, GmLocation>;
  selectedPinId: string | null;
  onSelectPin: (pinId: string | null) => void;
  editable?: boolean;
  addMode?: boolean;
  onAddPinAt?: (x: number, y: number) => void;
  onMovePin?: (pinId: string, x: number, y: number) => void;
  focusTarget?: WorldMapFocusTarget | null;
  isGmView?: boolean;
  className?: string;
}

interface PointerPos {
  x: number;
  y: number;
}

const ZOOM_STEP_FACTOR = 1.35;
const KEYBOARD_PAN_PX = 64;
const DRAG_THRESHOLD_PX = 4;

export function WorldMapViewer({
  imageUrl,
  imageWidth,
  imageHeight,
  alt,
  pins,
  locationById,
  selectedPinId,
  onSelectPin,
  editable = false,
  addMode = false,
  onAddPinAt,
  onMovePin,
  focusTarget = null,
  isGmView = false,
  className = "",
}: WorldMapViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [viewport, setViewport] = useState<WorldViewport>({ width: 1200, height: 700 });
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);

  const [camera, setCamera] = useState<WorldCamera>(DEFAULT_WORLD_CAMERA);
  const [showLabels, setShowLabels] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null);
  const [focusedPinId, setFocusedPinId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  // Estado local enquanto o mestre arrasta um pin (feedback instantâneo sem lag de rede)
  const [draggingPin, setDraggingPin] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);

  // Reset de estado de imagem quando muda a URL/versão
  const [prevImageUrl, setPrevImageUrl] = useState(imageUrl);
  if (imageUrl !== prevImageUrl) {
    setPrevImageUrl(imageUrl);
    setNaturalSize(null);
    setImageLoaded(false);
    setImageError(false);
    setCamera(DEFAULT_WORLD_CAMERA);
  }

  const effectiveImage = useMemo(
    () => ({
      width: naturalSize?.width ?? Math.max(64, imageWidth),
      height: naturalSize?.height ?? Math.max(64, imageHeight),
    }),
    [naturalSize, imageWidth, imageHeight],
  );

  // Refs para handlers nativos sem stale closures
  const cameraRef = useRef(camera);
  const viewportRef = useRef(viewport);
  const imageRef = useRef(effectiveImage);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);
  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);
  useEffect(() => {
    imageRef.current = effectiveImage;
  }, [effectiveImage]);

  // Medição responsiva do palco com ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport((prev) =>
          Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
            ? prev
            : { width: rect.width, height: rect.height },
        );
      }
    };

    updateSize();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Acompanha estado nativo de Fullscreen API
  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === containerRef.current;
      setIsFullscreen(active);
      if (!active) setCssFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Foca câmera em um ponto quando solicitado (ex.: clicar em um local na lista lateral)
  const lastFocusNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!focusTarget || focusTarget.nonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusTarget.nonce;
    setCamera((prev) =>
      focusCameraOnWorldPoint(
        prev,
        focusTarget.x,
        focusTarget.y,
        focusTarget.zoom,
        viewportRef.current,
        imageRef.current,
      ),
    );
  }, [focusTarget]);

  const renderedRect = useMemo(
    () => computeRenderedRect(camera, viewport, effectiveImage),
    [camera, viewport, effectiveImage],
  );
  const renderedRectRef = useRef(renderedRect);
  useEffect(() => {
    renderedRectRef.current = renderedRect;
  }, [renderedRect]);

  // Listener nativo de wheel (passive: false) para zoom ancorado no cursor sem rolar a página
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const bounds = stage.getBoundingClientRect();
      const anchorX = e.clientX - bounds.left;
      const anchorY = e.clientY - bounds.top;
      const factor = Math.exp(-e.deltaY * 0.0016);
      setCamera((prev) =>
        zoomCameraAtScreenPoint(
          prev,
          prev.zoom * factor,
          anchorX,
          anchorY,
          viewportRef.current,
          imageRef.current,
        ),
      );
    };

    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, []);

  // Gestos de ponteiro no palco: pan (1 dedo / botão esquerdo) + pinch-zoom (2 dedos)
  const activePointersRef = useRef<Map<number, PointerPos>>(new Map());
  const panGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const pinchGestureRef = useRef<{
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Ignora botão direito/auxiliar em mouse
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const stage = stageRef.current;
      if (!stage) return;

      const bounds = stage.getBoundingClientRect();
      const px = e.clientX - bounds.left;
      const py = e.clientY - bounds.top;
      activePointersRef.current.set(e.pointerId, { x: px, y: py });
      stage.setPointerCapture?.(e.pointerId);

      if (activePointersRef.current.size === 1) {
        panGestureRef.current = {
          pointerId: e.pointerId,
          startX: px,
          startY: py,
          lastX: px,
          lastY: py,
          moved: false,
        };
        pinchGestureRef.current = null;
      } else if (activePointersRef.current.size === 2) {
        const pts = [...activePointersRef.current.values()];
        const a = pts[0]!;
        const b = pts[1]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        pinchGestureRef.current = {
          lastDist: Math.max(1, dist),
          lastMidX: (a.x + b.x) / 2,
          lastMidY: (a.y + b.y) / 2,
        };
        panGestureRef.current = null;
        setIsPanning(true);
      }
    },
    [],
  );

  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    const stage = stageRef.current;
    if (!stage) return;

    const bounds = stage.getBoundingClientRect();
    const px = e.clientX - bounds.left;
    const py = e.clientY - bounds.top;
    activePointersRef.current.set(e.pointerId, { x: px, y: py });

    if (activePointersRef.current.size >= 2 && pinchGestureRef.current) {
      const pts = [...activePointersRef.current.values()];
      const a = pts[0]!;
      const b = pts[1]!;
      const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const ratio = dist / pinchGestureRef.current.lastDist;
      const panDx = midX - pinchGestureRef.current.lastMidX;
      const panDy = midY - pinchGestureRef.current.lastMidY;

      pinchGestureRef.current = { lastDist: dist, lastMidX: midX, lastMidY: midY };

      setCamera((prev) => {
        const panned = panCameraByPixels(prev, panDx, panDy, viewportRef.current, imageRef.current);
        return zoomCameraAtScreenPoint(
          panned,
          panned.zoom * ratio,
          midX,
          midY,
          viewportRef.current,
          imageRef.current,
        );
      });
      return;
    }

    const pan = panGestureRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      const totalDist = Math.hypot(px - pan.startX, py - pan.startY);
      if (!pan.moved && totalDist >= DRAG_THRESHOLD_PX) {
        pan.moved = true;
        setIsPanning(true);
      }
      if (pan.moved) {
        const dx = px - pan.lastX;
        const dy = py - pan.lastY;
        pan.lastX = px;
        pan.lastY = py;
        setCamera((prev) =>
          panCameraByPixels(prev, dx, dy, viewportRef.current, imageRef.current),
        );
      }
    }
  }, []);

  const handleStagePointerUpOrCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const stage = stageRef.current;
      const wasTracking = activePointersRef.current.has(e.pointerId);
      activePointersRef.current.delete(e.pointerId);
      if (stage?.hasPointerCapture?.(e.pointerId)) {
        stage.releasePointerCapture(e.pointerId);
      }

      const pan = panGestureRef.current;
      if (pan && pan.pointerId === e.pointerId) {
        panGestureRef.current = null;
        setIsPanning(false);
        if (!pan.moved && wasTracking && e.type === "pointerup" && stage) {
          const bounds = stage.getBoundingClientRect();
          const sx = e.clientX - bounds.left;
          const sy = e.clientY - bounds.top;
          const rect = renderedRectRef.current;
          if (editable && addMode && onAddPinAt && isScreenPointInsideMap(sx, sy, rect)) {
            const world = screenToClampedWorld(sx, sy, rect);
            onAddPinAt(Number(world.x.toFixed(4)), Number(world.y.toFixed(4)));
          } else if (!addMode) {
            onSelectPin(null);
          }
        }
      }

      if (activePointersRef.current.size < 2) {
        pinchGestureRef.current = null;
        if (activePointersRef.current.size === 0) {
          setIsPanning(false);
        }
      }
    },
    [editable, addMode, onAddPinAt, onSelectPin],
  );

  // Arrasto de pins pelo mestre
  const pinDragRef = useRef<{
    pinId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    moved: boolean;
    lastWorldX: number;
    lastWorldY: number;
  } | null>(null);

  const handlePinPointerDown = useCallback(
    (pin: GmWorldMapPin, e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (!editable || addMode) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      e.currentTarget.setPointerCapture?.(e.pointerId);
      pinDragRef.current = {
        pinId: pin.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
        lastWorldX: pin.x,
        lastWorldY: pin.y,
      };
    },
    [editable, addMode],
  );

  const handlePinPointerMove = useCallback(
    (pin: GmWorldMapPin, e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = pinDragRef.current;
      if (!drag || drag.pinId !== pin.id || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();

      const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (!drag.moved && dist < DRAG_THRESHOLD_PX) return;
      drag.moved = true;

      const stage = stageRef.current;
      if (!stage) return;
      const bounds = stage.getBoundingClientRect();
      const sx = e.clientX - bounds.left;
      const sy = e.clientY - bounds.top;
      const world = screenToClampedWorld(sx, sy, renderedRectRef.current);
      const wx = Number(world.x.toFixed(4));
      const wy = Number(world.y.toFixed(4));
      drag.lastWorldX = wx;
      drag.lastWorldY = wy;
      setDraggingPin({ id: pin.id, x: wx, y: wy });
    },
    [],
  );

  const handlePinPointerUpOrCancel = useCallback(
    (pin: GmWorldMapPin, e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = pinDragRef.current;
      if (!drag || drag.pinId !== pin.id || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      pinDragRef.current = null;

      if (drag.moved && e.type === "pointerup") {
        setDraggingPin(null);
        onSelectPin(pin.id);
        onMovePin?.(pin.id, drag.lastWorldX, drag.lastWorldY);
      } else {
        setDraggingPin(null);
        onSelectPin(pin.id);
      }
    },
    [onMovePin, onSelectPin],
  );

  // Controles de câmera
  const handleZoomIn = useCallback(() => {
    setCamera((prev) =>
      zoomCameraAtScreenPoint(
        prev,
        prev.zoom * ZOOM_STEP_FACTOR,
        viewportRef.current.width / 2,
        viewportRef.current.height / 2,
        viewportRef.current,
        imageRef.current,
      ),
    );
  }, []);

  const handleZoomOut = useCallback(() => {
    setCamera((prev) =>
      zoomCameraAtScreenPoint(
        prev,
        prev.zoom / ZOOM_STEP_FACTOR,
        viewportRef.current.width / 2,
        viewportRef.current.height / 2,
        viewportRef.current,
        imageRef.current,
      ),
    );
  }, []);

  const handleFitAll = useCallback(() => {
    setCamera(DEFAULT_WORLD_CAMERA);
  }, []);

  const handleFillViewport = useCallback(() => {
    const coverZoom = computeCoverZoom(viewportRef.current, imageRef.current);
    setCamera((prev) =>
      clampCamera(
        { centerX: prev.centerX, centerY: prev.centerY, zoom: coverZoom },
        viewportRef.current,
        imageRef.current,
      ),
    );
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      await document.exitFullscreen().catch(() => undefined);
      setCssFullscreen(false);
      return;
    }
    if (cssFullscreen) {
      setCssFullscreen(false);
      return;
    }
    if (typeof el.requestFullscreen === "function") {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback CSS fullscreen caso o navegador bloqueie Fullscreen API
      }
    }
    setCssFullscreen(true);
  }, [cssFullscreen]);

  // Atalhos de teclado acessíveis no viewer
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        handleFitAll();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setCamera((prev) =>
          panCameraByPixels(prev, KEYBOARD_PAN_PX, 0, viewportRef.current, imageRef.current),
        );
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setCamera((prev) =>
          panCameraByPixels(prev, -KEYBOARD_PAN_PX, 0, viewportRef.current, imageRef.current),
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setCamera((prev) =>
          panCameraByPixels(prev, 0, KEYBOARD_PAN_PX, viewportRef.current, imageRef.current),
        );
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setCamera((prev) =>
          panCameraByPixels(prev, 0, -KEYBOARD_PAN_PX, viewportRef.current, imageRef.current),
        );
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault();
        setShowLabels((v) => !v);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void handleToggleFullscreen();
      } else if (e.key === "Escape") {
        if (cssFullscreen) {
          setCssFullscreen(false);
        } else if (selectedPinId) {
          onSelectPin(null);
        }
      }
    },
    [
      handleZoomIn,
      handleZoomOut,
      handleFitAll,
      handleToggleFullscreen,
      cssFullscreen,
      selectedPinId,
      onSelectPin,
    ],
  );

  // Calcula posições de tela e filtro anti-sobreposição dos rótulos (sempre nítidos em 1:1!)
  const projectedPins = useMemo(() => {
    return pins.map((pin) => {
      const effectiveX = draggingPin?.id === pin.id ? draggingPin.x : pin.x;
      const effectiveY = draggingPin?.id === pin.id ? draggingPin.y : pin.y;
      const screen = worldToScreen(effectiveX, effectiveY, renderedRect);
      const label = resolvePinDisplayLabel(pin, locationById);
      const styleMeta = WORLD_MAP_PIN_STYLE_META[pin.pinStyle] ?? WORLD_MAP_PIN_STYLE_META.city;
      const isSelected = pin.id === selectedPinId;
      const isHovered = pin.id === hoveredPinId || pin.id === focusedPinId;
      const isDragging = draggingPin?.id === pin.id;
      return {
        pin,
        effectiveX,
        effectiveY,
        screen,
        label,
        styleMeta,
        isSelected,
        isHovered,
        isDragging,
      };
    });
  }, [pins, draggingPin, renderedRect, locationById, selectedPinId, hoveredPinId, focusedPinId]);

  const visibleLabelIds = useMemo(() => {
    if (!showLabels) {
      const forced = new Set<string>();
      for (const item of projectedPins) {
        if (item.isSelected || item.isHovered || item.isDragging) {
          forced.add(item.pin.id);
        }
      }
      return forced;
    }
    return resolveVisiblePinLabels(
      projectedPins.map((item) => ({
        id: item.pin.id,
        screenX: item.screen.x,
        screenY: item.screen.y,
        label: item.label,
        priority: item.styleMeta.priority,
        forceVisible: item.isSelected || item.isHovered || item.isDragging,
      })),
      viewport,
      camera.zoom,
    );
  }, [showLabels, projectedPins, viewport, camera.zoom]);

  const fullscreenActive = isFullscreen || cssFullscreen;
  const zoomPercent = Math.round(camera.zoom * 100);
  const coverZoom = computeCoverZoom(viewport, effectiveImage);
  const canFillDifferently = coverZoom > 1.03;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="region"
      aria-label={`Visualizador interativo do mapa-múndi: ${alt}`}
      className={`relative flex select-none flex-col overflow-hidden bg-[#0a1217] outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]/70 ${
        cssFullscreen ? "fixed inset-0 z-50 h-dvh w-screen" : "h-full w-full"
      } ${className}`}
      style={{
        backgroundImage:
          "radial-gradient(circle at 50% 45%, #12222b 0%, #0b141a 62%, #070c10 100%)",
      }}
    >
      {/* Palco interativo (touch-action: none apenas aqui dentro) */}
      <div
        ref={stageRef}
        data-testid="world-map-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUpOrCancel}
        onPointerCancel={handleStagePointerUpOrCancel}
        style={{ touchAction: "none" }}
        className={`relative h-full w-full overflow-hidden ${
          editable && addMode
            ? "cursor-crosshair"
            : isPanning
              ? "cursor-grabbing"
              : "cursor-grab"
        }`}
      >
        {/* Imagem do atlas com proporção intrínseca preservada e transform compartilhado */}
        {!imageError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={alt}
            draggable={false}
            onLoad={(e) => {
              const nw = e.currentTarget.naturalWidth;
              const nh = e.currentTarget.naturalHeight;
              if (nw > 0 && nh > 0) {
                setNaturalSize({ width: nw, height: nh });
              }
              setImageLoaded(true);
              setImageError(false);
            }}
            onError={() => {
              setImageError(true);
            }}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: `${renderedRect.width}px`,
              height: `${renderedRect.height}px`,
              transform: `translate3d(${renderedRect.offsetX}px, ${renderedRect.offsetY}px, 0)`,
              transformOrigin: "0 0",
              willChange: "transform",
            }}
            className={`pointer-events-none max-w-none select-none shadow-[0_0_80px_rgba(0,0,0,0.75)] ${
              imageLoaded ? "opacity-100" : "opacity-0"
            } transition-opacity duration-200 motion-reduce:transition-none`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-6 text-center text-sm text-amber-200">
            Não foi possível carregar a imagem do mapa-múndi. Verifique se o arquivo ainda está
            disponível.
          </div>
        )}

        {!imageLoaded && !imageError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c]/90 px-4 py-2 text-xs text-[#d4a054]">
              Carregando cartografia...
            </div>
          </div>
        )}

        {/* Camada de pins e rótulos HTML/SVG (sempre em resolução 1:1 para evitar texto borrado) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {projectedPins.map(
            ({
              pin,
              screen,
              label,
              styleMeta,
              isSelected,
              isHovered,
              isDragging,
            }) => {
              // Oculta pins completamente fora do viewport com folga
              if (
                screen.x < -80 ||
                screen.x > viewport.width + 80 ||
                screen.y < -80 ||
                screen.y > viewport.height + 80
              ) {
                return null;
              }
              const showThisLabel = visibleLabelIds.has(pin.id);
              const isSecret = isGmView && pin.visibility === "gm-secret";
              const needsReview = isGmView && pin.anchorStatus === "needs-review";
              const markerScale = camera.zoom >= 2.5 ? 1.12 : 1;

              return (
                <div
                  key={pin.id}
                  data-testid={`world-map-pin-${pin.id}`}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    transform: `translate3d(${screen.x}px, ${screen.y}px, 0)`,
                    zIndex: isDragging ? 40 : isSelected ? 30 : isHovered ? 25 : 10,
                  }}
                  className="pointer-events-none"
                >
                  <button
                    type="button"
                    aria-label={`${label}${isSecret ? " (oculto para jogadores)" : ""}${
                      needsReview ? " (revisar âncora)" : ""
                    }`}
                    aria-pressed={isSelected}
                    title={
                      editable && !addMode
                        ? `${label} · Clique para inspecionar ou arraste para reposicionar`
                        : label
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!editable || addMode) {
                        onSelectPin(pin.id);
                      }
                    }}
                    onPointerDown={(e) => handlePinPointerDown(pin, e)}
                    onPointerMove={(e) => handlePinPointerMove(pin, e)}
                    onPointerUp={(e) => handlePinPointerUpOrCancel(pin, e)}
                    onPointerCancel={(e) => handlePinPointerUpOrCancel(pin, e)}
                    onMouseEnter={() => setHoveredPinId(pin.id)}
                    onMouseLeave={() =>
                      setHoveredPinId((cur) => (cur === pin.id ? null : cur))
                    }
                    onFocus={() => setFocusedPinId(pin.id)}
                    onBlur={() =>
                      setFocusedPinId((cur) => (cur === pin.id ? null : cur))
                    }
                    style={{
                      transform: `translate(-50%, -50%) scale(${markerScale})`,
                      backgroundColor: styleMeta.accentBg,
                      borderColor: isSelected ? "#fff3c4" : styleMeta.accentBorder,
                      color: styleMeta.accentText,
                    }}
                    className={`pointer-events-auto relative flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold shadow-[0_3px_12px_rgba(0,0,0,0.85)] outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-[#f5c469] motion-reduce:transition-none ${
                      editable && !addMode ? "cursor-move" : "cursor-pointer"
                    } ${
                      isSelected
                        ? "ring-4 ring-[#f5c469]/55"
                        : isHovered
                          ? "ring-2 ring-[#f5c469]/40"
                          : ""
                    } ${isSecret ? "border-dashed opacity-90" : ""}`}
                  >
                    <span aria-hidden="true" className="leading-none">
                      {styleMeta.shortGlyph}
                    </span>
                    {needsReview && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-[#140f0c] bg-amber-400"
                      />
                    )}
                  </button>

                  {showThisLabel && (
                    <div
                      style={{
                        transform: "translate(-50%, 0)",
                      }}
                      className={`pointer-events-none absolute left-0 top-[15px] max-w-[190px] truncate rounded-md border px-2 py-0.5 text-center font-medium leading-tight tracking-wide shadow-[0_2px_10px_rgba(0,0,0,0.9)] ${
                        camera.zoom >= 2.2 ? "text-xs" : "text-[11px]"
                      } ${
                        isSelected
                          ? "border-[#f5c469] bg-[#1e140d]/95 text-[#fff3c4]"
                          : isSecret
                            ? "border-purple-400/60 bg-[#1c1026]/90 text-purple-100"
                            : "border-[#d4a054]/55 bg-[#120d09]/88 text-[#f5e7cf]"
                      }`}
                    >
                      {label}
                      {isSecret && (
                        <span className="ml-1 text-[9px] uppercase tracking-wider text-purple-300">
                          GM
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            },
          )}
        </div>

        {/* Banner de modo adicionar ponto */}
        {editable && addMode && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-[#f5c469]/70 bg-[#1a120d]/95 px-4 py-1.5 text-xs font-medium text-[#fde68a] shadow-lg">
            Clique em qualquer ponto do mapa para adicionar um marcador
          </div>
        )}

        {/* Leitura de coordenadas durante arrasto de pin */}
        {draggingPin && (
          <div className="pointer-events-none absolute bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#f5c469]/60 bg-[#140f0c]/95 px-3 py-1 text-xs font-mono text-[#f0c36a] shadow-lg">
            x: {draggingPin.x.toFixed(3)} · y: {draggingPin.y.toFixed(3)}
          </div>
        )}
      </div>

      {/* Controles flutuantes do visualizador */}
      <div
        role="toolbar"
        aria-label="Controles do mapa-múndi"
        className="absolute bottom-2 right-2 z-30 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-1 rounded-xl border border-[#3a2a1c]/90 bg-[#140f0c]/90 p-1 text-xs text-[#f3e6d0] shadow-xl backdrop-blur-md sm:bottom-3 sm:right-3 sm:gap-1.5 sm:p-1.5"
      >
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={camera.zoom <= MIN_WORLD_ZOOM + 0.01}
          aria-label="Afastar zoom"
          title="Afastar (−)"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#3a2a1c] bg-[#1e1510] text-sm font-bold text-[#f3e6d0] hover:border-[#d4a054] disabled:opacity-40 sm:h-8 sm:w-8"
        >
          −
        </button>
        <span
          aria-live="polite"
          className="min-w-[38px] text-center font-mono text-[11px] text-[#d4a054] sm:min-w-[44px]"
        >
          {zoomPercent}%
        </span>
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={camera.zoom >= MAX_WORLD_ZOOM - 0.01}
          aria-label="Aproximar zoom"
          title="Aproximar (+)"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#3a2a1c] bg-[#1e1510] text-sm font-bold text-[#f3e6d0] hover:border-[#d4a054] disabled:opacity-40 sm:h-8 sm:w-8"
        >
          +
        </button>

        <span aria-hidden="true" className="mx-0.5 hidden h-5 w-px bg-[#3a2a1c] sm:inline-block" />

        <button
          type="button"
          onClick={handleFitAll}
          aria-label="Enquadrar mapa inteiro"
          title="Enquadrar tudo (0)"
          className="rounded-lg border border-[#3a2a1c] bg-[#1e1510] px-2 py-1 text-[11px] font-medium hover:border-[#d4a054] sm:px-2.5 sm:py-1.5"
        >
          Enquadrar
        </button>

        {canFillDifferently && (
          <button
            type="button"
            onClick={handleFillViewport}
            aria-label="Preencher tela sem deformar"
            title="Modo preencher (zoom proporcional)"
            className="hidden rounded-lg border border-[#3a2a1c] bg-[#1e1510] px-2.5 py-1.5 text-[11px] font-medium hover:border-[#d4a054] sm:inline-flex"
          >
            Preencher
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          aria-label="Alternar exibição de nomes"
          aria-pressed={showLabels}
          title="Alternar nomes (L)"
          className={`rounded-lg border px-2 py-1 text-[11px] font-medium sm:px-2.5 sm:py-1.5 ${
            showLabels
              ? "border-[#d4a054] bg-[#2d1f15] text-[#f0c36a]"
              : "border-[#3a2a1c] bg-[#1e1510] text-[#b9a48a]"
          }`}
        >
          Nomes
        </button>

        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          aria-label={fullscreenActive ? "Sair da tela cheia" : "Abrir em tela cheia"}
          aria-pressed={fullscreenActive}
          title="Tela cheia (F)"
          className={`rounded-lg border px-2 py-1 text-[11px] font-medium sm:px-2.5 sm:py-1.5 ${
            fullscreenActive
              ? "border-[#d4a054] bg-[#2d1f15] text-[#f0c36a]"
              : "border-[#3a2a1c] bg-[#1e1510] text-[#f3e6d0] hover:border-[#d4a054]"
          }`}
        >
          {fullscreenActive ? "Sair tela cheia" : "Tela cheia"}
        </button>
      </div>
    </div>
  );
}
