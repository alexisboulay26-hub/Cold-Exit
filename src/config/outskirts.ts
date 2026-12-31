/**
 * Quartiers ajoutés autour de Port-Salin : le Faubourg Nord, Les Hauts et le Val. Même repère que `city.ts`.
 * Leurs rues sont toujours écrites après celles du centre : les rangs des rues, gardés dans les
 * sauvegardes, ne bougent pas.
 */
import type { BlockKind } from './blocks';
import type { RoadDef } from './city';

/** Quartiers fermés au départ. L'ordre est celui de leur ouverture. */
export const ZONE_IDS = ['faubourg', 'val', 'hauts'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

/** Derrière les barrières de chaque quartier : son niveau d'ouverture s'y lit sur le plan tant qu'il est fermé. */
export const ZONE_TAGS: Record<ZoneId, readonly [number, number]> = { faubourg: [128, -560], val: [-655, 40], hauts: [-410, -640] };

export const OUTSKIRT_NODES: Record<string, readonly [number, number]> = {
  // --- Faubourg Nord : rues droites, une grande diagonale, la gare de triage ---
  fa1: [-128, -602], fa2: [-132, -715], fa3: [-128, -830], fa4: [-112, -938],
  fb1: [-32, -604], fb2: [-31, -715], fb3: [-30, -830], fb4: [-26, -948],
  fc1: [56, -606], fc2: [56, -715], fc3: [58, -830], fc4: [62, -952],
  fd1: [128, -600], fd2: [150, -712], fd3: [154, -828], fd4: [160, -946],
  fq1: [226, -590], fq2: [240, -706], fq3: [246, -822], fq4: [256, -930],
  fp1: [345, -566], fp2: [352, -690], fp3: [350, -806], fp4: [346, -896],
  fn1: [450, -532], fn2: [456, -655], fn3: [436, -775],
  // Triage, cité des Tisserands, friche.
  tr1: [240, -764], tr2: [351, -748], tr3: [296, -757],
  ci1: [-31, -770], ci2: [57, -772], ci3: [14.1, -771], ci4: [12, -830],
  fr1: [348, -628], fr2: [453, -594], fr3: [404, -620], fr4: [404, -672.5],
  pj1: [60, -868], pj2: [157.5, -905],
  ts1: [-130, -658], ts2: [-31.5, -660],
  // --- Les Hauts : plateau à 28 m, routes en lacets doux --------------------
  u1: [-604, -668], u2: [-462, -688], u3: [-366, -700], u4: [-238, -704],
  v1: [-622, -790], v2: [-506, -812], v3: [-340, -826], v4: [-226, -822],
  x1: [-578, -905], x2: [-472, -944], x3: [-352, -958], x4: [-232, -946],
  ob1: [-414, -695.4], ob2: [-404, -756], ob3: [-424, -820.4],
  cr1: [-566, -801.8], cr2: [-548, -862], cr3: [-527, -928],
  // --- Le Val : collines, vignes, aérodrome ---------------------------------
  r1: [-690, -228], r2: [-826, -220], r3: [-960, -176], r4: [-1042, -72], r5: [-1056, 84], r6: [-1034, 214], r7: [-944, 322], r8: [-806, 388], r9: [-664, 396],
  t1: [-692, -104], t2: [-706, 26], t3: [-700, 164], t4: [-684, 288],
  y1: [-832, -96], y2: [-828, 54], y3: [-842, 204],
  ae1: [-950, -92], ae2: [-948, 96],
  va1: [-707, 94], va2: [-838, 130],
  vb1: [-693, 224], vb2: [-838, 294],
  vc1: [-763, -106], vc2: [-768, 42],
};

export const OUTSKIRT_ROADS: readonly RoadDef[] = [
  // --- Faubourg Nord --------------------------------------------------------
  { zone: 'faubourg', name: 'avenue du Nord', type: 'boulevard', path: 'c1 fc1 fc2 ci2 fc3 pj1 fc4' },
  { zone: 'faubourg', name: 'avenue de la Liberté', type: 'boulevard', path: 'q1 fd1 fc2 ci3 fb3 fa4' },
  { zone: 'faubourg', name: 'ceinture du Faubourg', type: 'street', path: 'fa4 fb4 fc4 fd4 fq4 fp4 fn3 fn2 fr2 fn1 n1', smooth: true, edge: 'hill', edgeWidth: 2.5 },
  { zone: 'faubourg', name: 'rue de Flandre', type: 'street', path: 'hb fa1 ts1 fa2 fa3 fa4' },
  { zone: 'faubourg', name: 'rue des Tisserands', type: 'street', path: 'b1 fb1 ts2 fb2 ci1 fb3 fb4' },
  { zone: 'faubourg', name: 'rue des Fondeurs', type: 'street', path: 'fd1 fd2 fd3 pj2 fd4' },
  { zone: 'faubourg', name: 'rue du Triage', type: 'street', path: 'q1 fq1 fq2 tr1 fq3 fq4' },
  { zone: 'faubourg', name: 'rue des Ateliers', type: 'street', path: 'p1 fp1 fr1 fp2 tr2 fp3 fp4' },
  { zone: 'faubourg', name: 'rue du Rail', type: 'street', path: 'fa1 fb1 fc1 fd1 fq1 fp1 fn1' },
  { zone: 'faubourg', name: 'rue des Filatures', type: 'street', path: 'fa2 fb2 fc2 fd2 fq2 fp2 fr4 fn2' },
  { zone: 'faubourg', name: 'rue du Stade', type: 'street', path: 'fa3 fb3 ci4 fc3 fd3 fq3 fp3 fn3' },
  { zone: 'faubourg', name: 'gare de triage', type: 'path', path: 'tr1 tr3 tr2', half: 3, surface: 'dirt', risk: 'containers' },
  { zone: 'faubourg', name: 'allée de la Cité', type: 'path', path: 'ci1 ci3', half: 2.6, risk: 'narrow' },
  { zone: 'faubourg', name: 'allée de la Cité', type: 'path', path: 'ci3 ci2', half: 2.6, risk: 'narrow' },
  { zone: 'faubourg', name: 'allée de la Cité', type: 'path', path: 'ci3 ci4', half: 2.6, risk: 'narrow' },
  { zone: 'faubourg', name: 'friche Vasseur', type: 'path', path: 'fr1 fr3 fr2', half: 3.2, surface: 'dirt', risk: 'dirt' },
  { zone: 'faubourg', name: 'friche Vasseur', type: 'path', path: 'fr3 fr4', half: 3.2, surface: 'dirt', risk: 'dirt' },
  { zone: 'faubourg', name: 'square des Fondeurs', type: 'path', path: 'pj1 pj2', half: 2.6, surface: 'dirt', risk: 'gravel' },
  { zone: 'faubourg', name: 'passage des Tisserands', type: 'alley', path: 'ts1 ts2', risk: 'narrow' },

  // --- Le Val ---------------------------------------------------------------
  { zone: 'val', name: 'route des Dunes', type: 'street', path: 'w5 r9 r8 r7 r6', smooth: true, edge: 'beach', edgeWidth: 3 },
  { zone: 'val', name: 'route du Val', type: 'street', path: 'r6 r5 r4 r3 r2 r1 h04', smooth: true, edge: 'hill', edgeWidth: 2.5 },
  { zone: 'val', name: 'route des Vignes', type: 'street', path: 'w2 t1 vc1 y1 ae1 r4', smooth: true },
  { zone: 'val', name: 'chemin du Haut-Val', type: 'lane', path: 'w3 t2 vc2 y2 ae2 r5', smooth: true },
  { zone: 'val', name: 'route de Sablon', type: 'street', path: 'w4 t3 y3 r6', smooth: true },
  { zone: 'val', name: 'chemin des Chênes', type: 'lane', path: 'r1 t1 t2 va1 t3 vb1 t4 r9', smooth: true },
  { zone: 'val', name: 'chemin de la Ferme', type: 'lane', path: 'r2 y1 y2 va2 y3 vb2 r8', smooth: true },
  { zone: 'val', name: "piste de l'aérodrome", type: 'path', path: 'ae1 ae2', half: 9, risk: 'crates' },
  { zone: 'val', name: 'sentier du Moulin', type: 'path', path: 'va1 va2', half: 2.8, surface: 'dirt', risk: 'dirt' },
  { zone: 'val', name: 'sentier de Sablon', type: 'path', path: 'vb1 vb2', half: 2.8, surface: 'dirt', risk: 'dirt' },
  { zone: 'val', name: 'sentier des Vignes', type: 'path', path: 'vc1 vc2', half: 2.6, surface: 'dirt', risk: 'gravel' },

  // --- Les Hauts ------------------------------------------------------------
  { zone: 'hauts', name: 'route de la Crête', type: 'street', path: 'h00 u1 v1 x1 cr3 x2 x3 x4', smooth: true, edge: 'hill', edgeWidth: 2.5 },
  { zone: 'hauts', name: 'côte du Faubourg', type: 'street', path: 'x4 fa4', edge: 'hill', edgeWidth: 2.5 },
  { zone: 'hauts', name: 'allée des Cèdres', type: 'lane', path: 'u1 u2 ob1 u3 u4', smooth: true },
  { zone: 'hauts', name: 'côte des Filatures', type: 'street', path: 'u4 fa2' },
  { zone: 'hauts', name: 'allée des Roses', type: 'lane', path: 'v1 cr1 v2 ob3 v3 v4', smooth: true },
  { zone: 'hauts', name: 'montée des Pins', type: 'lane', path: 'h10 u2 v2 x2', smooth: true },
  { zone: 'hauts', name: 'montée du Moulin', type: 'lane', path: 'h20 u3 v3 x3', smooth: true },
  { zone: 'hauts', name: 'montée des Vignes', type: 'lane', path: 'h30 u4 v4 x4', smooth: true },
  { zone: 'hauts', name: "allée de l'Observatoire", type: 'path', path: 'ob1 ob2 ob3', half: 2.6, surface: 'dirt', risk: 'gravel', smooth: true },
  { zone: 'hauts', name: 'carrière des Hauts', type: 'path', path: 'cr1 cr2 cr3', half: 3.6, surface: 'dirt', risk: 'dirt', smooth: true },
];

/** Colline du Val : on la franchit par le chemin du Haut-Val. */
export const VAL_HILL = { x: -770, z: 62, radius: 176, height: 11 } as const;

/** Îlots particuliers des nouveaux quartiers. */
export const OUTSKIRT_BLOCKS: readonly { at: readonly [number, number]; kind: BlockKind }[] = [
  { at: [297, -722], kind: 'rail' },
  { at: [297, -786], kind: 'rail' },
  { at: [197, -767], kind: 'stadium' },
  { at: [400, -582], kind: 'waste' },
  { at: [376, -650], kind: 'waste' },
  { at: [432, -634], kind: 'waste' },
  { at: [0, -735], kind: 'cite' },
  { at: [-14, -790], kind: 'cite' },
  { at: [2, -812], kind: 'cite' },
  { at: [46, -755], kind: 'cite' },
  { at: [36, -805], kind: 'cite' },
  { at: [115, -858], kind: 'park' },
  { at: [100, -918], kind: 'park' },
  { at: [-180, -625], kind: 'meadow' },
  { at: [-930, -150], kind: 'field' },
  { at: [-760, -165], kind: 'vineyard' },
  { at: [-735, -35], kind: 'vineyard' },
  { at: [-800, -28], kind: 'vineyard' },
  { at: [-890, 0], kind: 'airfield' },
  { at: [-1005, 0], kind: 'field' },
  { at: [-632, -38], kind: 'field' },
  { at: [-770, 85], kind: 'mill' },
  { at: [-770, 160], kind: 'field' },
  { at: [-940, 155], kind: 'field' },
  { at: [-770, 225], kind: 'vineyard' },
  { at: [-750, 340], kind: 'field' },
  { at: [-450, -755], kind: 'observatory' },
  { at: [-375, -765], kind: 'meadow' },
  { at: [-590, -860], kind: 'quarry' },
  { at: [-515, -870], kind: 'quarry' },
];
