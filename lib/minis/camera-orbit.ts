import * as THREE from "three";

export interface CameraView {
  yaw: number;
  pitch: number;
  zoom: number;
}

export const DEFAULT_PITCH = Math.atan2(1, 0.14);
export const MIN_PITCH = (30 * Math.PI) / 180;
export const MAX_PITCH = (88 * Math.PI) / 180;
export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 1.6;

export const DEFAULT_VIEW: CameraView = {
  yaw: 0,
  pitch: DEFAULT_PITCH,
  zoom: 1,
};

const ORBIT_SENSITIVITY = 0.005;
const ZOOM_SENSITIVITY = 0.0015;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function cameraDir(view: CameraView): THREE.Vector3 {
  const cosPitch = Math.cos(view.pitch);
  return new THREE.Vector3(
    cosPitch * Math.sin(view.yaw),
    Math.sin(view.pitch),
    cosPitch * Math.cos(view.yaw),
  );
}

export function orbitBy(view: CameraView, dx: number, dy: number): CameraView {
  return {
    yaw: view.yaw - dx * ORBIT_SENSITIVITY,
    pitch: clamp(view.pitch - dy * ORBIT_SENSITIVITY, MIN_PITCH, MAX_PITCH),
    zoom: view.zoom,
  };
}

export function zoomBy(view: CameraView, deltaY: number): CameraView {
  return {
    yaw: view.yaw,
    pitch: view.pitch,
    zoom: clamp(view.zoom * Math.exp(deltaY * ZOOM_SENSITIVITY), MIN_ZOOM, MAX_ZOOM),
  };
}

export function pinchBy(view: CameraView, ratio: number): CameraView {
  return { ...view, zoom: clamp(view.zoom / ratio, MIN_ZOOM, MAX_ZOOM) };
}

interface Size {
  width: number;
  height: number;
}

export function defaultViewFor(screen: Size, map: Size): CameraView {
  const sideways = screen.height > screen.width && map.width > map.height;
  return sideways ? { ...DEFAULT_VIEW, yaw: -Math.PI / 2 } : { ...DEFAULT_VIEW };
}
