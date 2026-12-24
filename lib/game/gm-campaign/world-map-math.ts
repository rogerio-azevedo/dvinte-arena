export interface WorldViewport {
  width: number;
  height: number;
}

export interface WorldImageSize {
  width: number;
  height: number;
}

/**
 * Câmera em espaço normalizado do mundo:
 * - centerX, centerY ∈ [0, 1] representam o ponto da imagem no centro do viewport.
 * - zoom = 1 significa "encaixe contain" (imagem inteira visível sem corte).
 */
export interface WorldCamera {
  centerX: number;
  centerY: number;
  zoom: number;
}

export interface RenderedMapRect {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  fitScale: number;
  totalScale: number;
}

export const MIN_WORLD_ZOOM = 1;
export const MAX_WORLD_ZOOM = 6;
export const DEFAULT_WORLD_CAMERA: WorldCamera = {
  centerX: 0.5,
  centerY: 0.5,
  zoom: MIN_WORLD_ZOOM,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function isValidNormalizedCoord(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function clampNormalizedCoord(value: number): number {
  return clamp(value, 0, 1);
}

export function computeFitScale(
  viewport: WorldViewport,
  image: WorldImageSize,
): number {
  if (
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0 ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    return 1;
  }
  return Math.min(viewport.width / image.width, viewport.height / image.height);
}

/**
 * Calcula o zoom exato necessário para preencher todo o viewport sem distorcer (modo cover).
 */
export function computeCoverZoom(
  viewport: WorldViewport,
  image: WorldImageSize,
): number {
  const fit = computeFitScale(viewport, image);
  if (
    fit <= 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0 ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    return MIN_WORLD_ZOOM;
  }
  const coverScale = Math.max(viewport.width / image.width, viewport.height / image.height);
  return clamp(coverScale / fit, MIN_WORLD_ZOOM, MAX_WORLD_ZOOM);
}

/**
 * Limita zoom e pan para impedir que o usuário perca o mapa fora da tela.
 * Quando a dimensão renderizada é menor ou igual ao viewport, centraliza naquele eixo (0.5).
 * Quando é maior, garante que nenhuma borda vazia irrecuperável apareça dentro do viewport.
 */
export function clampCamera(
  camera: WorldCamera,
  viewport: WorldViewport,
  image: WorldImageSize,
): WorldCamera {
  const zoom = clamp(
    Number.isFinite(camera.zoom) ? camera.zoom : MIN_WORLD_ZOOM,
    MIN_WORLD_ZOOM,
    MAX_WORLD_ZOOM,
  );
  const fitScale = computeFitScale(viewport, image);
  const renderedW = image.width * fitScale * zoom;
  const renderedH = image.height * fitScale * zoom;

  let centerX = 0.5;
  if (renderedW > viewport.width + 0.001 && renderedW > 0) {
    const halfVisibleX = viewport.width / (2 * renderedW);
    const minX = Math.min(0.5, halfVisibleX);
    const maxX = Math.max(0.5, 1 - halfVisibleX);
    centerX = clamp(Number.isFinite(camera.centerX) ? camera.centerX : 0.5, minX, maxX);
  }

  let centerY = 0.5;
  if (renderedH > viewport.height + 0.001 && renderedH > 0) {
    const halfVisibleY = viewport.height / (2 * renderedH);
    const minY = Math.min(0.5, halfVisibleY);
    const maxY = Math.max(0.5, 1 - halfVisibleY);
    centerY = clamp(Number.isFinite(camera.centerY) ? camera.centerY : 0.5, minY, maxY);
  }

  return { centerX, centerY, zoom };
}

export function computeRenderedRect(
  camera: WorldCamera,
  viewport: WorldViewport,
  image: WorldImageSize,
): RenderedMapRect {
  const safe = clampCamera(camera, viewport, image);
  const fitScale = computeFitScale(viewport, image);
  const totalScale = fitScale * safe.zoom;
  const width = image.width * totalScale;
  const height = image.height * totalScale;
  const offsetX = viewport.width / 2 - safe.centerX * width;
  const offsetY = viewport.height / 2 - safe.centerY * height;
  return { offsetX, offsetY, width, height, fitScale, totalScale };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  rect: RenderedMapRect,
): { x: number; y: number } {
  return {
    x: rect.offsetX + worldX * rect.width,
    y: rect.offsetY + worldY * rect.height,
  };
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  rect: RenderedMapRect,
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0.5, y: 0.5 };
  }
  return {
    x: (screenX - rect.offsetX) / rect.width,
    y: (screenY - rect.offsetY) / rect.height,
  };
}

export function screenToClampedWorld(
  screenX: number,
  screenY: number,
  rect: RenderedMapRect,
): { x: number; y: number } {
  const raw = screenToWorld(screenX, screenY, rect);
  return {
    x: clampNormalizedCoord(raw.x),
    y: clampNormalizedCoord(raw.y),
  };
}

export function isScreenPointInsideMap(
  screenX: number,
  screenY: number,
  rect: RenderedMapRect,
): boolean {
  return (
    screenX >= rect.offsetX &&
    screenX <= rect.offsetX + rect.width &&
    screenY >= rect.offsetY &&
    screenY <= rect.offsetY + rect.height
  );
}

export function panCameraByPixels(
  camera: WorldCamera,
  deltaScreenX: number,
  deltaScreenY: number,
  viewport: WorldViewport,
  image: WorldImageSize,
): WorldCamera {
  const rect = computeRenderedRect(camera, viewport, image);
  if (rect.width <= 0 || rect.height <= 0) return clampCamera(camera, viewport, image);
  return clampCamera(
    {
      centerX: camera.centerX - deltaScreenX / rect.width,
      centerY: camera.centerY - deltaScreenY / rect.height,
      zoom: camera.zoom,
    },
    viewport,
    image,
  );
}

/**
 * Aplica zoom ancorado exatamente no ponto de tela (cursor ou centro do pinch),
 * mantendo o mesmo ponto geográfico sob o cursor (sujeito ao clamp de bordas).
 */
export function zoomCameraAtScreenPoint(
  camera: WorldCamera,
  targetZoom: number,
  anchorScreenX: number,
  anchorScreenY: number,
  viewport: WorldViewport,
  image: WorldImageSize,
): WorldCamera {
  const prevRect = computeRenderedRect(camera, viewport, image);
  const worldAnchor = screenToWorld(anchorScreenX, anchorScreenY, prevRect);
  const nextZoom = clamp(targetZoom, MIN_WORLD_ZOOM, MAX_WORLD_ZOOM);
  const fitScale = computeFitScale(viewport, image);
  const nextWidth = image.width * fitScale * nextZoom;
  const nextHeight = image.height * fitScale * nextZoom;

  if (nextWidth <= 0 || nextHeight <= 0) {
    return clampCamera({ centerX: 0.5, centerY: 0.5, zoom: nextZoom }, viewport, image);
  }

  // Queremos: nextOffsetX + worldAnchor.x * nextWidth === anchorScreenX
  // onde nextOffsetX = viewport.width / 2 - nextCenterX * nextWidth
  const nextCenterX = worldAnchor.x - (anchorScreenX - viewport.width / 2) / nextWidth;
  const nextCenterY = worldAnchor.y - (anchorScreenY - viewport.height / 2) / nextHeight;

  return clampCamera(
    {
      centerX: nextCenterX,
      centerY: nextCenterY,
      zoom: nextZoom,
    },
    viewport,
    image,
  );
}

export function focusCameraOnWorldPoint(
  camera: WorldCamera,
  worldX: number,
  worldY: number,
  targetZoom: number | undefined,
  viewport: WorldViewport,
  image: WorldImageSize,
): WorldCamera {
  return clampCamera(
    {
      centerX: clampNormalizedCoord(worldX),
      centerY: clampNormalizedCoord(worldY),
      zoom: targetZoom !== undefined ? targetZoom : Math.max(camera.zoom, 2),
    },
    viewport,
    image,
  );
}

export interface PinLabelLayoutInput {
  id: string;
  screenX: number;
  screenY: number;
  label: string;
  priority: number;
  forceVisible?: boolean;
}

interface LabelBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

/**
 * Filtro determinístico de sobreposição de rótulos em pixels de tela.
 * Garante legibilidade no zoom afastado (1x) sem cortar texto, e revela automaticamente
 * todos os nomes conforme o usuário aproxima o mapa.
 */
export function resolveVisiblePinLabels(
  items: readonly PinLabelLayoutInput[],
  viewport: WorldViewport,
  zoom: number,
): Set<string> {
  const visible = new Set<string>();
  const placed: LabelBox[] = [];

  const charWidth = zoom >= 2.2 ? 7.2 : 6.4;
  const labelHeight = zoom >= 2.2 ? 24 : 21;
  const paddingX = 16;
  const margin = zoom >= 3 ? 2 : 5;

  const sorted = [...items].sort((a, b) => {
    if (Boolean(a.forceVisible) !== Boolean(b.forceVisible)) {
      return a.forceVisible ? -1 : 1;
    }
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.id.localeCompare(b.id);
  });

  for (const item of sorted) {
    // Descarta pins totalmente fora do viewport (com pequena margem)
    if (
      item.screenX < -120 ||
      item.screenX > viewport.width + 120 ||
      item.screenY < -60 ||
      item.screenY > viewport.height + 60
    ) {
      continue;
    }

    const estWidth = Math.min(200, Math.max(44, item.label.length * charWidth + paddingX));
    const box: LabelBox = {
      left: item.screenX - estWidth / 2 - margin,
      right: item.screenX + estWidth / 2 + margin,
      top: item.screenY + 12 - margin,
      bottom: item.screenY + 12 + labelHeight + margin,
    };

    if (item.forceVisible) {
      visible.add(item.id);
      placed.push(box);
      continue;
    }

    const collides = placed.some((other) => boxesOverlap(box, other));
    if (!collides) {
      visible.add(item.id);
      placed.push(box);
    }
  }

  return visible;
}
