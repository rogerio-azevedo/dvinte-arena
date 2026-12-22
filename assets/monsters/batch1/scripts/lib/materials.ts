import * as THREE from "three";

export interface MaterialOptions {
  metal?: number;
  rough?: number;
  emissive?: number;
  emissiveIntensity?: number;
  side?: THREE.Side;
  flatShading?: boolean;
  transparent?: boolean;
  opacity?: number;
}

/**
 * Cria material PBR estilizado compatível com os 7 GLBs aprovados do DVinte
 * (superfícies foscas/táteis para pele, couro e tecido; brilho metálico moderado
 * para bronze, ferro martelado e aço de lâmina).
 */
export function makeMat(
  name: string,
  color: number,
  options: MaterialOptions = {},
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    name,
    color,
    metalness: options.metal ?? 0.0,
    roughness: options.rough ?? 0.86,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1.0,
    side: options.side ?? THREE.FrontSide,
    flatShading: options.flatShading ?? false,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1.0,
  });
  return material;
}
