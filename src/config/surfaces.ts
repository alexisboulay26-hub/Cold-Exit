/** Revêtements : adhérence sèche et mouillée, résistance au roulement, rugosité. */

export type SurfaceId = 'asphalt' | 'cobble' | 'sidewalk' | 'grass' | 'dirt' | 'metal' | 'wood' | 'sand';

export interface SurfaceSpec {
  /** Coefficient d'adhérence par temps sec. */
  dry: number;
  /** Coefficient d'adhérence sur sol mouillé. */
  wet: number;
  /** Coefficient de résistance au roulement. */
  rolling: number;
  /** Secousses transmises à la caisse et au son, de 0 (lisse) à 1. */
  roughness: number;
  /** Matière projetée par les roues : poussière, herbe, rien. */
  spray: 'none' | 'dust' | 'grass';
}

export const SURFACES: Record<SurfaceId, SurfaceSpec> = {
  asphalt: { dry: 1.0, wet: 0.7, rolling: 0.013, roughness: 0.05, spray: 'none' },
  cobble: { dry: 0.85, wet: 0.6, rolling: 0.02, roughness: 0.6, spray: 'none' },
  sidewalk: { dry: 0.95, wet: 0.67, rolling: 0.016, roughness: 0.2, spray: 'none' },
  grass: { dry: 0.5, wet: 0.38, rolling: 0.075, roughness: 0.45, spray: 'grass' },
  dirt: { dry: 0.62, wet: 0.46, rolling: 0.05, roughness: 0.7, spray: 'dust' },
  metal: { dry: 0.8, wet: 0.5, rolling: 0.014, roughness: 0.35, spray: 'none' },
  wood: { dry: 0.8, wet: 0.52, rolling: 0.02, roughness: 0.5, spray: 'none' },
  sand: { dry: 0.45, wet: 0.5, rolling: 0.12, roughness: 0.4, spray: 'dust' },
};

export const SURFACE_IDS = Object.keys(SURFACES) as SurfaceId[];
