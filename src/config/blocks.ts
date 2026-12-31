import { OUTSKIRT_BLOCKS } from './outskirts';

/** Rôle des îlots. Un point intérieur suffit à désigner un îlot du plan. */
export type BlockKind =
  | 'buildings' | 'houses' | 'park' | 'plaza' | 'church' | 'parking' | 'worksite' | 'station' | 'yard' | 'containers'
  | 'silos' | 'tower' | 'promenade' | 'water' | 'meadow' | 'hangar' | 'depot' | 'stairs'
  | 'rail' | 'stadium' | 'waste' | 'cite' | 'vineyard' | 'field' | 'airfield' | 'mill' | 'observatory' | 'quarry';

export const BLOCKS: readonly { at: readonly [number, number]; kind: BlockKind }[] = [
  { at: [27, -87], kind: 'tower' },
  { at: [76, 109], kind: 'parking' },
  { at: [116, 88], kind: 'parking' },
  { at: [116, 130], kind: 'parking' },
  { at: [-53, 285], kind: 'parking' },
  { at: [-96, 262], kind: 'parking' },
  { at: [-96, 308], kind: 'parking' },
  { at: [-12, -327], kind: 'worksite' },
  { at: [-12, -372], kind: 'worksite' },
  { at: [35, -350], kind: 'worksite' },
  { at: [80, -365], kind: 'park' },
  { at: [160, -325], kind: 'park' },
  { at: [185, -372], kind: 'park' },
  { at: [-20, -228], kind: 'station' },
  { at: [10, 90], kind: 'plaza' },
  { at: [10, 130], kind: 'plaza' },
  { at: [-328, 45], kind: 'church' },
  { at: [376, -165], kind: 'hangar' },
  { at: [376, -70], kind: 'hangar' },
  { at: [502, -165], kind: 'depot' },
  { at: [502, -70], kind: 'depot' },
  { at: [470, 120], kind: 'containers' },
  { at: [533, 120], kind: 'containers' },
  { at: [470, 200], kind: 'containers' },
  { at: [533, 200], kind: 'containers' },
  { at: [502, 30], kind: 'silos' },
  { at: [260, -120], kind: 'water' },
  { at: [-200, 455], kind: 'promenade' },
  { at: [-60, 456], kind: 'promenade' },
  { at: [-530, -370], kind: 'meadow' },
  { at: [-490, -330], kind: 'meadow' },
  ...OUTSKIRT_BLOCKS,
];
