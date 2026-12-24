"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_EXPLORATION_LABELS,
  WORLD_MAP_JOURNEY_KIND_META,
  WORLD_MAP_PIN_STYLE_META,
  WORLD_MAP_ROUTE_TRAVEL_META,
  formatRouteMetricLabel,
  resolvePinDisplayLabel,
  type GmWorldMapJourneyEvent,
  type GmWorldMapPartyState,
  type GmWorldMapPin,
  type GmWorldMapPoint,
  type GmWorldMapRoute,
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
  routes?: GmWorldMapRoute[];
  selectedRouteId?: string | null;
  onSelectRoute?: (routeId: string | null) => void;
  draftRouteWaypoints?: GmWorldMapPoint[];
  routeDrawMode?: boolean;
  onAddRouteWaypoint?: (x: number, y: number, snapPinId?: string | null) => void;
  partyState?: GmWorldMapPartyState | null;
  partyHistoryTrail?: GmWorldMapPoint[];
  journeyEvents?: GmWorldMapJourneyEvent[];
  selectedEventId?: string | null;
  onSelectEvent?: (eventId: string) => void;
  placePartyMode?: boolean;
  onPlacePartyAt?: (x: number, y: number, snapPinId?: string | null) => void;
  onMoveParty?: (x: number, y: number) => void;
  fogEnabled?: boolean;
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
  routes = [],
  selectedRouteId = null,
  onSelectRoute,
  draftRouteWaypoints = [],
  routeDrawMode = false,
  onAddRouteWaypoint,
  partyState = null,
  partyHistoryTrail = [],
  journeyEvents = [],
  selectedEventId = null,
  onSelectEvent,
  placePartyMode = false,
  onPlacePartyAt,
  onMoveParty,
  fogEnabled = false,
  editable = false,
  addMode = false,
  onAddPinAt,
  onMovePin,
  focusTarget = null,
  isGmView = false,
  className = "",
}: WorldMapViewerProps) {
  const mistMaskId = useId().replace(/:/g, "");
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
  const [showRoutes, setShowRoutes] = useState(true);
  const [showMist, setShowMist] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null);
  const [focusedPinId, setFocusedPinId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const [draggingPin, setDraggingPin] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);

  const [draggingParty, setDraggingParty] = useState<{
    x: number;
    y: number;
  } | null>(null);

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

  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === containerRef.current;
      setIsFullscreen(active);
      if (!active) setCssFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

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

  const isSpecialPlacementMode = editable && (addMode || routeDrawMode || placePartyMode);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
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
          if (editable && routeDrawMode && onAddRouteWaypoint && isScreenPointInsideMap(sx, sy, rect)) {
            const world = screenToClampedWorld(sx, sy, rect);
            onAddRouteWaypoint(Number(world.x.toFixed(4)), Number(world.y.toFixed(4)), null);
          } else if (
            editable &&
            placePartyMode &&
            onPlacePartyAt &&
            isScreenPointInsideMap(sx, sy, rect)
          ) {
            const world = screenToClampedWorld(sx, sy, rect);
            onPlacePartyAt(Number(world.x.toFixed(4)), Number(world.y.toFixed(4)), null);
          } else if (editable && addMode && onAddPinAt && isScreenPointInsideMap(sx, sy, rect)) {
            const world = screenToClampedWorld(sx, sy, rect);
            onAddPinAt(Number(world.x.toFixed(4)), Number(world.y.toFixed(4)));
          } else if (!isSpecialPlacementMode) {
            onSelectPin(null);
            onSelectRoute?.(null);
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
    [
      editable,
      addMode,
      routeDrawMode,
      placePartyMode,
      isSpecialPlacementMode,
      onAddPinAt,
      onAddRouteWaypoint,
      onPlacePartyAt,
      onSelectPin,
      onSelectRoute,
    ],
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
      if (!editable || isSpecialPlacementMode) return;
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
    [editable, isSpecialPlacementMode],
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

  // Arrasto do marcador do grupo pelo mestre
  const partyDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    moved: boolean;
    lastWorldX: number;
    lastWorldY: number;
  } | null>(null);

  const handlePartyPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (!partyState || !editable || isSpecialPlacementMode) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      e.currentTarget.setPointerCapture?.(e.pointerId);
      partyDragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
        lastWorldX: partyState.x,
        lastWorldY: partyState.y,
      };
    },
    [partyState, editable, isSpecialPlacementMode],
  );

  const handlePartyPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = partyDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
    if (!drag.moved && dist < DRAG_THRESHOLD_PX) return;
    drag.moved = true;

    const stage = stageRef.current;
    if (!stage) return;
    const bounds = stage.getBoundingClientRect();
    const world = screenToClampedWorld(
      e.clientX - bounds.left,
      e.clientY - bounds.top,
      renderedRectRef.current,
    );
    const wx = Number(world.x.toFixed(4));
    const wy = Number(world.y.toFixed(4));
    drag.lastWorldX = wx;
    drag.lastWorldY = wy;
    setDraggingParty({ x: wx, y: wy });
  }, []);

  const handlePartyPointerUpOrCancel = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = partyDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      partyDragRef.current = null;
      if (drag.moved && e.type === "pointerup") {
        setDraggingParty(null);
        onMoveParty?.(drag.lastWorldX, drag.lastWorldY);
      } else {
        setDraggingParty(null);
      }
    },
    [onMoveParty],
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
        // Fallback CSS fullscreen
      }
    }
    setCssFullscreen(true);
  }, [cssFullscreen]);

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
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setShowRoutes((v) => !v);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void handleToggleFullscreen();
      } else if (e.key === "Escape") {
        if (cssFullscreen) {
          setCssFullscreen(false);
        } else if (selectedPinId) {
          onSelectPin(null);
        } else if (selectedRouteId) {
          onSelectRoute?.(null);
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
      selectedRouteId,
      onSelectPin,
      onSelectRoute,
    ],
  );

  // Projeção de pins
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

  // Projeção de rotas em espaço de tela (stroke sempre 1:1 nítido!)
  const projectedRoutes = useMemo(() => {
    if (!showRoutes) return [];
    return routes
      .filter((r) => r.waypoints.length >= 2)
      .map((route) => {
        const pts = route.waypoints.map((w) => worldToScreen(w.x, w.y, renderedRect));
        const d = pts
          .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(" ");
        const midIdx = Math.floor(pts.length / 2);
        const a = pts[Math.max(0, midIdx - 1)]!;
        const b = pts[Math.min(pts.length - 1, midIdx)]!;
        const midpoint =
          pts.length % 2 === 1
            ? pts[midIdx]!
            : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const metric = formatRouteMetricLabel(route);
        const travelMeta =
          WORLD_MAP_ROUTE_TRAVEL_META[route.travelType] ?? WORLD_MAP_ROUTE_TRAVEL_META.road;
        return { route, pts, d, midpoint, metric, travelMeta };
      });
  }, [routes, showRoutes, renderedRect]);

  const projectedDraftRoutePts = useMemo(() => {
    if (!routeDrawMode || draftRouteWaypoints.length === 0) return [];
    return draftRouteWaypoints.map((w) => worldToScreen(w.x, w.y, renderedRect));
  }, [routeDrawMode, draftRouteWaypoints, renderedRect]);

  const projectedParty = useMemo(() => {
    if (!partyState) return null;
    const x = draggingParty ? draggingParty.x : partyState.x;
    const y = draggingParty ? draggingParty.y : partyState.y;
    const screen = worldToScreen(x, y, renderedRect);
    return { x, y, screen };
  }, [partyState, draggingParty, renderedRect]);

  const projectedJourneyMarkers = useMemo(() => {
    return journeyEvents
      .filter(
        (ev) =>
          ev.archivedAt === null &&
          ev.x !== null &&
          ev.y !== null &&
          (ev.kind === "camp" ||
            ev.kind === "encounter" ||
            ev.kind === "event" ||
            ev.kind === "note"),
      )
      .map((ev) => ({
        event: ev,
        screen: worldToScreen(ev.x!, ev.y!, renderedRect),
        meta: WORLD_MAP_JOURNEY_KIND_META[ev.kind] ?? WORLD_MAP_JOURNEY_KIND_META.event,
      }));
  }, [journeyEvents, renderedRect]);

  const projectedHistoryTrailD = useMemo(() => {
    if (partyHistoryTrail.length < 2) return "";
    const pts = partyHistoryTrail.map((p) => worldToScreen(p.x, p.y, renderedRect));
    return pts
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
  }, [partyHistoryTrail, renderedRect]);

  // Clareiras de névoa leve sobre áreas descobertas/visitadas (NÃO é fog tático!)
  const mistClearings = useMemo(() => {
    if (!fogEnabled || !showMist) return [];
    const base = Math.min(effectiveImage.width, effectiveImage.height);
    const items: Array<{ key: string; cx: number; cy: number; r: number }> = [];
    for (const pin of pins) {
      if (pin.explorationStatus === "discovered" || pin.explorationStatus === "visited") {
        const radiusFactor = pin.revealRadius ?? 0.12;
        items.push({
          key: `pin-${pin.id}`,
          cx: pin.x * effectiveImage.width,
          cy: pin.y * effectiveImage.height,
          r: Math.max(0.03, Math.min(0.45, radiusFactor)) * base,
        });
      }
    }
    if (partyState) {
      items.push({
        key: "party-clearing",
        cx: (draggingParty?.x ?? partyState.x) * effectiveImage.width,
        cy: (draggingParty?.y ?? partyState.y) * effectiveImage.height,
        r: 0.11 * base,
      });
    }
    return items;
  }, [fogEnabled, showMist, pins, partyState, draggingParty, effectiveImage]);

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
      {/* Palco interativo */}
      <div
        ref={stageRef}
        data-testid="world-map-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUpOrCancel}
        onPointerCancel={handleStagePointerUpOrCancel}
        style={{ touchAction: "none" }}
        className={`relative h-full w-full overflow-hidden ${
          isSpecialPlacementMode
            ? "cursor-crosshair"
            : isPanning
              ? "cursor-grabbing"
              : "cursor-grab"
        }`}
      >
        {/* Imagem do atlas */}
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

        {/* Camada de névoa leve de exploração sobre regiões não exploradas (shared transform!) */}
        {fogEnabled && showMist && !imageError && (
          <svg
            data-testid="world-map-mist-overlay"
            aria-hidden="true"
            viewBox={`0 0 ${effectiveImage.width} ${effectiveImage.height}`}
            preserveAspectRatio="none"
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
            className="pointer-events-none"
          >
            <defs>
              <radialGradient id={`${mistMaskId}-grad`}>
                <stop offset="0%" stopColor="black" stopOpacity="1" />
                <stop offset="68%" stopColor="black" stopOpacity="0.92" />
                <stop offset="100%" stopColor="black" stopOpacity="0" />
              </radialGradient>
              <mask id={mistMaskId}>
                <rect
                  x="0"
                  y="0"
                  width={effectiveImage.width}
                  height={effectiveImage.height}
                  fill="white"
                />
                {mistClearings.map((c) => (
                  <circle
                    key={c.key}
                    cx={c.cx}
                    cy={c.cy}
                    r={c.r}
                    fill={`url(#${mistMaskId}-grad)`}
                  />
                ))}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width={effectiveImage.width}
              height={effectiveImage.height}
              fill={isGmView ? "rgba(8, 16, 22, 0.30)" : "rgba(8, 16, 22, 0.56)"}
              mask={`url(#${mistMaskId})`}
            />
          </svg>
        )}

        {/* Camada SVG de trilha histórica do grupo e rotas de viagem editáveis */}
        {(projectedHistoryTrailD || projectedRoutes.length > 0 || projectedDraftRoutePts.length > 0) && (
          <svg
            data-testid="world-map-routes-overlay"
            width={viewport.width}
            height={viewport.height}
            viewBox={`0 0 ${viewport.width} ${viewport.height}`}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            {/* Histórico de deslocamento do grupo */}
            {projectedHistoryTrailD && (
              <path
                d={projectedHistoryTrailD}
                fill="none"
                stroke="rgba(245, 196, 105, 0.45)"
                strokeWidth={2}
                strokeDasharray="3 6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Rotas persistidas */}
            {projectedRoutes.map(({ route, d, travelMeta }) => {
              const isSelected = route.id === selectedRouteId;
              const isCurrent = route.isCurrentRoute;
              const isDraft = route.status === "draft";
              const dash = isDraft ? "4 5" : travelMeta.dashArray;
              return (
                <g key={route.id} data-testid={`world-map-route-${route.id}`}>
                  {/* Casing escuro para leitura nítida sobre qualquer terreno */}
                  <path
                    d={d}
                    fill="none"
                    stroke="rgba(10, 14, 18, 0.85)"
                    strokeWidth={isSelected || isCurrent ? 6.5 : 4.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Linha principal da rota */}
                  <path
                    d={d}
                    fill="none"
                    stroke={route.color || travelMeta.defaultColor}
                    strokeWidth={isSelected || isCurrent ? 3.5 : 2.3}
                    strokeDasharray={dash || undefined}
                    strokeOpacity={isDraft ? 0.78 : 0.95}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Halo de destaque para rota atual */}
                  {isCurrent && (
                    <path
                      d={d}
                      fill="none"
                      stroke="#fff3c4"
                      strokeWidth={1.3}
                      strokeDasharray="6 10"
                      strokeOpacity={0.85}
                      strokeLinecap="round"
                    />
                  )}
                  {/* Área clicável generosa */}
                  {!isSpecialPlacementMode && onSelectRoute && (
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={16}
                      className="pointer-events-auto cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectRoute(route.id);
                      }}
                    >
                      <title>{route.name}</title>
                    </path>
                  )}
                </g>
              );
            })}

            {/* Prévia ao vivo enquanto o mestre desenha uma rota */}
            {projectedDraftRoutePts.length > 0 && (
              <g data-testid="world-map-draft-route">
                {projectedDraftRoutePts.length >= 2 && (
                  <path
                    d={projectedDraftRoutePts
                      .map(
                        (p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
                      )
                      .join(" ")}
                    fill="none"
                    stroke="#f5c469"
                    strokeWidth={3}
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {projectedDraftRoutePts.map((pt, idx) => (
                  <circle
                    key={`draft-wp-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={5}
                    fill="#1a120d"
                    stroke="#f5c469"
                    strokeWidth={2}
                  />
                ))}
              </g>
            )}
          </svg>
        )}

        {/* Etiquetas HTML nítidas (1:1) no ponto médio das rotas */}
        {showRoutes && projectedRoutes.length > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {projectedRoutes.map(({ route, midpoint, metric }) => {
              const isSelected = route.id === selectedRouteId;
              const isCurrent = route.isCurrentRoute;
              if (!showLabels && !isSelected && !isCurrent) return null;
              if (
                midpoint.x < -100 ||
                midpoint.x > viewport.width + 100 ||
                midpoint.y < -60 ||
                midpoint.y > viewport.height + 60
              ) {
                return null;
              }
              const nearParty =
                projectedParty &&
                Math.hypot(
                  midpoint.x - projectedParty.screen.x,
                  midpoint.y - projectedParty.screen.y,
                ) < 44;
              const labelOffsetY = nearParty ? -34 : -14;
              return (
                <button
                  key={`route-lbl-${route.id}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isSpecialPlacementMode) onSelectRoute?.(route.id);
                  }}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    transform: `translate3d(${midpoint.x}px, ${(midpoint.y + labelOffsetY).toFixed(1)}px, 0) translate(-50%, -50%)`,
                  }}
                  className={`pointer-events-auto max-w-[220px] truncate rounded-full border px-2 py-0.5 text-[10px] font-medium shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                    isSelected || isCurrent
                      ? "border-[#f5c469] bg-[#24170d]/95 text-[#fff3c4]"
                      : route.status === "draft"
                        ? "border-purple-400/60 bg-[#1a1024]/90 text-purple-100"
                        : "border-[#d4a054]/55 bg-[#120d09]/90 text-[#f3e6d0]"
                  }`}
                >
                  {isCurrent && <span className="mr-1 text-[#f5c469]">⚑</span>}
                  {route.name}
                  {metric ? ` · ${metric}` : ""}
                  {isGmView && route.status === "draft" ? " (Rascunho)" : ""}
                </button>
              );
            })}
          </div>
        )}

        {!imageLoaded && !imageError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c]/90 px-4 py-2 text-xs text-[#d4a054]">
              Carregando cartografia...
            </div>
          </div>
        )}

        {/* Camada de pins e marcador do grupo (sempre 1:1 nítidos!) */}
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
              if (
                screen.x < -80 ||
                screen.x > viewport.width + 80 ||
                screen.y < -80 ||
                screen.y > viewport.height + 80
              ) {
                return null;
              }
              const showThisLabel = visibleLabelIds.has(pin.id);
              const scope = pin.revealScope ?? (pin.visibility === "public" ? "public" : "gm-secret");
              const isSecret = isGmView && scope === "gm-secret";
              const isMembersOnly = isGmView && scope === "members";
              const needsReview = isGmView && pin.anchorStatus === "needs-review";
              const isVisited = pin.explorationStatus === "visited";
              const isDiscovered = pin.explorationStatus === "discovered";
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
                      isMembersOnly ? " (revelado a membros específicos)" : ""
                    }${needsReview ? " (revisar âncora)" : ""}${
                      pin.explorationStatus && pin.explorationStatus !== "unexplored"
                        ? ` · ${WORLD_MAP_EXPLORATION_LABELS[pin.explorationStatus]}`
                        : ""
                    }`}
                    aria-pressed={isSelected}
                    title={
                      editable && routeDrawMode
                        ? `Conectar rota em ${label}`
                        : editable && placePartyMode
                          ? `Posicionar grupo em ${label}`
                          : editable && !addMode
                            ? `${label} · Clique para inspecionar ou arraste para reposicionar`
                            : label
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (editable && routeDrawMode && onAddRouteWaypoint) {
                        onAddRouteWaypoint(pin.x, pin.y, pin.id);
                        return;
                      }
                      if (editable && placePartyMode && onPlacePartyAt) {
                        onPlacePartyAt(pin.x, pin.y, pin.id);
                        return;
                      }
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
                      borderColor: isSelected
                        ? "#fff3c4"
                        : isVisited
                          ? "#34d399"
                          : styleMeta.accentBorder,
                      color: styleMeta.accentText,
                    }}
                    className={`pointer-events-auto relative flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold shadow-[0_3px_12px_rgba(0,0,0,0.85)] outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-[#f5c469] motion-reduce:transition-none ${
                      editable && !isSpecialPlacementMode ? "cursor-move" : "cursor-pointer"
                    } ${
                      isSelected
                        ? "ring-4 ring-[#f5c469]/55"
                        : isDiscovered
                          ? "ring-2 ring-sky-300/45"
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
                    {isVisited && (
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#140f0c] bg-emerald-500 text-[8px] font-black text-[#08150f]"
                      >
                        ✓
                      </span>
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
                            : isMembersOnly
                              ? "border-sky-400/60 bg-[#0f1f2b]/92 text-sky-100"
                              : "border-[#d4a054]/55 bg-[#120d09]/88 text-[#f5e7cf]"
                      }`}
                    >
                      {label}
                      {isSecret && (
                        <span className="ml-1 text-[9px] uppercase tracking-wider text-purple-300">
                          GM
                        </span>
                      )}
                      {isMembersOnly && (
                        <span className="ml-1 text-[9px] uppercase tracking-wider text-sky-300">
                          Membros
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            },
          )}

          {/* Marcadores de acampamentos, encontros e eventos posicionados no mapa */}
          {projectedJourneyMarkers.map(({ event: ev, screen, meta }) => {
            const isSelected = selectedEventId === ev.id;
            const isSecret = ev.revealScope === "gm-secret" || ev.visibility === "gm-secret";
            return (
              <div
                key={`journey-${ev.id}`}
                data-testid={`world-map-journey-marker-${ev.id}`}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  transform: `translate3d(${screen.x}px, ${screen.y}px, 0)`,
                  zIndex: isSelected ? 32 : 22,
                }}
                className="pointer-events-none"
              >
                <button
                  type="button"
                  aria-label={`${meta.label}: ${ev.title}${isSecret ? " (oculto, Só GM)" : ""}`}
                  title={`${meta.label}: ${ev.title}${ev.dayLabel ? ` · ${ev.dayLabel}` : ""}${
                    isSecret ? " · Só GM" : ""
                  }`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectEvent?.(ev.id);
                  }}
                  style={{ transform: "translate(-50%, -50%)" }}
                  className={`pointer-events-auto flex h-7 w-7 items-center justify-center rounded-full border text-xs shadow-md outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-[#f5c469] ${
                    isSelected
                      ? "border-[#f5c469] bg-[#2a1d12] text-[#fff3c4] ring-2 ring-[#f5c469]/50"
                      : isSecret
                        ? "border-dashed border-purple-400 bg-[#231033]/92 text-purple-200"
                        : ev.kind === "camp"
                          ? "border-amber-300/80 bg-[#2f1d10]/92 text-amber-200"
                          : "border-[#d4a054]/80 bg-[#1a120d]/92 text-[#fde68a]"
                  }`}
                >
                  <span aria-hidden="true">{meta.glyph}</span>
                </button>
              </div>
            );
          })}

          {/* Marcador do Grupo (persistido na campanha) */}
          {partyState && projectedParty && (
            <div
              data-testid="world-map-party-marker"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transform: `translate3d(${projectedParty.screen.x}px, ${projectedParty.screen.y}px, 0)`,
                zIndex: 35,
              }}
              className="pointer-events-none"
            >
              <button
                type="button"
                aria-label={`Marcador do grupo: ${partyState.label}${
                  partyState.statusNote ? ` — ${partyState.statusNote}` : ""
                }`}
                title={
                  editable && !isSpecialPlacementMode
                    ? `${partyState.label}${
                        partyState.statusNote ? ` · ${partyState.statusNote}` : ""
                      } · Arraste para mover o grupo`
                    : `${partyState.label}${
                        partyState.statusNote ? ` · ${partyState.statusNote}` : ""
                      }`
                }
                onPointerDown={handlePartyPointerDown}
                onPointerMove={handlePartyPointerMove}
                onPointerUp={handlePartyPointerUpOrCancel}
                onPointerCancel={handlePartyPointerUpOrCancel}
                style={{ transform: "translate(-50%, -50%)" }}
                className={`pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#fff3c4] bg-gradient-to-br from-[#c45c26] to-[#7c2d12] text-sm font-bold text-[#fff8e7] shadow-[0_0_20px_rgba(245,196,105,0.7)] ring-4 ring-[#f5c469]/35 outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  editable && !isSpecialPlacementMode ? "cursor-move" : "cursor-default"
                }`}
              >
                <span aria-hidden="true">⚑</span>
              </button>
              <div
                style={{ transform: "translate(-50%, 0)" }}
                className="pointer-events-none absolute left-0 top-[20px] max-w-[180px] truncate rounded-full border border-[#f5c469] bg-[#2a1509]/95 px-2.5 py-0.5 text-[10px] font-semibold text-[#fff3c4] shadow-lg"
              >
                {partyState.label}
              </div>
            </div>
          )}
        </div>

        {/* Banners de modos de edição do mestre */}
        {editable && addMode && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-[#f5c469]/70 bg-[#1a120d]/95 px-4 py-1.5 text-xs font-medium text-[#fde68a] shadow-lg">
            Clique em qualquer ponto do mapa para adicionar um marcador
          </div>
        )}
        {editable && routeDrawMode && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-sky-400/70 bg-[#0d1922]/95 px-4 py-1.5 text-xs font-medium text-sky-100 shadow-lg">
            Modo desenho de rota: clique em pins ou pontos do mapa ({draftRouteWaypoints.length}{" "}
            ponto{draftRouteWaypoints.length === 1 ? "" : "s"})
          </div>
        )}
        {editable && placePartyMode && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-amber-400/70 bg-[#24150a]/95 px-4 py-1.5 text-xs font-medium text-amber-100 shadow-lg">
            Clique em um pin ou local do mapa para posicionar o marcador do grupo
          </div>
        )}

        {/* Leitura de coordenadas durante arrasto */}
        {(draggingPin || draggingParty) && (
          <div className="pointer-events-none absolute bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#f5c469]/60 bg-[#140f0c]/95 px-3 py-1 text-xs font-mono text-[#f0c36a] shadow-lg">
            {draggingParty ? "Grupo · " : ""}x:{" "}
            {(draggingParty?.x ?? draggingPin?.x ?? 0).toFixed(3)} · y:{" "}
            {(draggingParty?.y ?? draggingPin?.y ?? 0).toFixed(3)}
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

        {(routes.length > 0 || isGmView) && (
          <button
            type="button"
            onClick={() => setShowRoutes((v) => !v)}
            aria-label="Alternar exibição de rotas"
            aria-pressed={showRoutes}
            title="Alternar rotas (R)"
            className={`rounded-lg border px-2 py-1 text-[11px] font-medium sm:px-2.5 sm:py-1.5 ${
              showRoutes
                ? "border-[#d4a054] bg-[#2d1f15] text-[#f0c36a]"
                : "border-[#3a2a1c] bg-[#1e1510] text-[#b9a48a]"
            }`}
          >
            Rotas
          </button>
        )}

        {fogEnabled && isGmView && (
          <button
            type="button"
            onClick={() => setShowMist((v) => !v)}
            aria-label="Alternar prévia da névoa de exploração"
            aria-pressed={showMist}
            title="Alternar camada de névoa leve (apenas prévia do GM)"
            className={`rounded-lg border px-2 py-1 text-[11px] font-medium sm:px-2.5 sm:py-1.5 ${
              showMist
                ? "border-sky-500/70 bg-sky-950/60 text-sky-200"
                : "border-[#3a2a1c] bg-[#1e1510] text-[#b9a48a]"
            }`}
          >
            Névoa
          </button>
        )}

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
