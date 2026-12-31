import type { CarDesign } from '../../config/carShapes';
import { DECAL_INK, DECALS, PAINTS, RIMS, SMOKES, type CarLook, type PaintDef } from '../../config/looks';

/** Clarté perçue d'une couleur, de 0 à 255. */
export const luma = (c: number): number => 0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);

/** Voiture habillée selon les choix du joueur. La forme ne change jamais. */
export function dress(design: CarDesign, look: CarLook): CarDesign {
  const details = { ...design.details };
  if (look.paint) {
    const paint: PaintDef = PAINTS[look.paint];
    Object.assign(details, { color: paint.color, metallic: paint.metallic, rough: paint.rough, wear: 0 });
  }
  if (look.decal) details.livery = DECALS[look.decal];
  // Bande ou motif : toujours lisible sur la nouvelle couleur.
  if (look.paint || look.decal) details.accent = luma(details.color) > DECAL_INK.limit ? DECAL_INK.dark : DECAL_INK.light;
  if (look.rims) {
    details.rim = RIMS[look.rims].style;
    details.rimColor = RIMS[look.rims].color;
  }
  return { ...design, details };
}

export const smokeColor = (look: CarLook): number | null => (look.smoke ? SMOKES[look.smoke] : null);
