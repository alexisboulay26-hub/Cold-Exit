/**
 * Lieux des contrats. Une position se lit : rue de nœud à nœud, avancement (0 à 1), côté (1 : gauche,
 * -1 : droite). La voiture attend toujours du côté du lieu, dans le sens de la circulation.
 */
import type { ZoneId } from './outskirts';
import type { HideoutId } from './places';

export type TargetId = 'orsel' | 'change' | 'entrepot' | 'vauclair' | 'fourgon' | 'phare' | 'casino' | 'encheres' | 'sarlat' | 'criee'
  | 'horloger' | 'palace' | 'credit' | 'lux' | 'rail' | 'chai' | 'aeroclub' | 'arvor' | 'orvane' | 'valmont';
export type District = 'business' | 'old' | 'port' | 'hill' | 'coast' | ZoneId;

/** Allure du lieu dans la rue. `tower` : déjà bâti. `van` : fourgon garé au bord du trottoir. */
export type FrontKind = 'jeweller' | 'exchange' | 'gallery' | 'casino' | 'auction' | 'warehouse' | 'counter' | 'estate' | 'tower' | 'van'
  | 'watchmaker' | 'parcels' | 'domain' | 'bank' | 'cinema' | 'palace' | 'cellar' | 'hangar' | 'museum' | 'showroom';

/** Demi-largeur de chaque devanture, et saillie sur le trottoir devant laquelle s'ouvre la porte (m). */
export interface FrontSpec {
  half: number;
  out: number;
  /** Bâtiment isolé construit avec la devanture, là où il n'y a pas de façade : retrait, profondeur, hauteur, matière. */
  body?: { back: number; depth: number; height: number; tint: number; layer: 'stone' | 'concrete' | 'corrugated' };
}

export const FRONTS: Record<FrontKind, FrontSpec> = {
  jeweller: { half: 5.8, out: 0.5 },
  exchange: { half: 5, out: 0.4 },
  gallery: { half: 4.9, out: 0.3 },
  casino: { half: 7.2, out: 0.7 },
  auction: { half: 6.4, out: 1.5 },
  warehouse: { half: 7, out: 2.6 },
  counter: { half: 7, out: 2.6 },
  estate: { half: 4.7, out: -0.4 },
  tower: { half: 3.2, out: 1.9 },
  van: { half: 7, out: 0 },
  watchmaker: { half: 5.8, out: 0.5 },
  parcels: { half: 7, out: 2.6 },
  domain: { half: 4.7, out: -0.4 },
  bank: { half: 6.6, out: 0.7 },
  cinema: { half: 6.6, out: 1.9 },
  palace: { half: 7.1, out: 2 },
  cellar: { half: 7.6, out: 0.4, body: { back: 3, depth: 15, height: 5.6, tint: 0xc9b893, layer: 'stone' } },
  hangar: { half: 8, out: 2, body: { back: 3, depth: 13, height: 6.2, tint: 0x7d9298, layer: 'corrugated' } },
  museum: { half: 8, out: 0.6, body: { back: 5, depth: 16, height: 4.6, tint: 0xe4e0d6, layer: 'concrete' } },
  showroom: { half: 8, out: 0.5, body: { back: 4, depth: 13, height: 5.3, tint: 0x3a4145, layer: 'concrete' } },
};

export interface CurbSpot {
  from: string;
  to: string;
  at: number;
  side: 1 | -1;
}

export interface TargetDef extends CurbSpot {
  id: TargetId;
  /** Poids du butin (kg) : il ralentit vraiment la voiture. */
  loot: number;
  district: District;
  front: FrontKind;
  /** Deux autres endroits où attendre l'équipe, hors de vue du lieu. */
  posts: readonly [CurbSpot, CurbSpot];
  /** Planques des contrats écrits. Les autres contrats en tirent trois au sort parmi toutes celles des quartiers ouverts. */
  hideouts?: readonly [HideoutId, HideoutId, HideoutId];
  /** Quartier à débloquer avant de voir ce lieu parmi les contrats. */
  zone?: ZoneId;
}

export const TARGETS: Record<TargetId, TargetDef> = {
  orsel: {
    id: 'orsel', loot: 14, district: 'business', front: 'jeweller', from: 'c4', to: 'c5', at: 0.52, side: -1,
    posts: [{ from: 'b5', to: 'c5', at: 0.42, side: -1 }, { from: 'b4', to: 'b5', at: 0.5, side: -1 }],
    hideouts: ['miramar', 'bateaux', 'froid'],
  },
  change: {
    id: 'change', loot: 30, district: 'business', front: 'exchange', from: 'b6', to: 'b7', at: 0.5, side: 1,
    posts: [{ from: 'b7', to: 'c7', at: 0.45, side: -1 }, { from: 'a6', to: 'ng2', at: 0.62, side: -1 }],
    hideouts: ['pins', 'morel', 'bateaux'],
  },
  entrepot: {
    id: 'entrepot', loot: 140, district: 'port', front: 'warehouse', from: 'n7', to: 'ct4', at: 0.5, side: -1,
    posts: [{ from: 'n7', to: 'p7', at: 0.45, side: -1 }, { from: 'p7', to: 'p9', at: 0.35, side: -1 }],
    hideouts: ['tanneurs', 'lavage', 'four'],
  },
  vauclair: {
    id: 'vauclair', loot: 35, district: 'old', front: 'gallery', from: 's4', to: 's3', at: 0.5, side: -1,
    posts: [{ from: 's3', to: 'o5', at: 0.45, side: -1 }, { from: 's2', to: 'o3', at: 0.45, side: -1 }],
    hideouts: ['lavage', 'froid', 'morel'],
  },
  fourgon: {
    id: 'fourgon', loot: 120, district: 'coast', front: 'van', from: 'k4', to: 'k3', at: 0.45, side: -1,
    posts: [{ from: 'a10', to: 'k4', at: 0.5, side: -1 }, { from: 'm3', to: 'k3', at: 0.5, side: -1 }],
    hideouts: ['lavage', 'froid', 'pins'],
  },
  phare: {
    id: 'phare', loot: 20, district: 'business', front: 'tower', from: 'c5', to: 'c6', at: 0.33, side: -1,
    posts: [{ from: 'b5', to: 'c6', at: 0.4, side: -1 }, { from: 'c6', to: 'b6', at: 0.5, side: -1 }],
    hideouts: ['four', 'pins', 'froid'],
  },
  casino: {
    id: 'casino', loot: 60, district: 'coast', front: 'casino', from: 'k7', to: 'k6', at: 0.5, side: -1,
    posts: [{ from: 'k7', to: 'd10', at: 0.5, side: -1 }, { from: 'c10', to: 'k6', at: 0.42, side: -1 }],
    hideouts: ['tanneurs', 'four', 'morel'],
  },
  encheres: {
    id: 'encheres', loot: 45, district: 'business', front: 'auction', from: 'd4', to: 'd5', at: 0.5, side: 1,
    posts: [{ from: 'd4', to: 'q4', at: 0.45, side: -1 }, { from: 'q4', to: 'q5', at: 0.45, side: -1 }],
    hideouts: ['four', 'bateaux', 'miramar'],
  },
  sarlat: {
    id: 'sarlat', loot: 50, district: 'hill', front: 'estate', from: 'h21', to: 'h31', at: 0.5, side: -1,
    posts: [{ from: 'h21', to: 'h22', at: 0.45, side: -1 }, { from: 'h20', to: 'h30', at: 0.5, side: -1 }],
    hideouts: ['morel', 'box27', 'miramar'],
  },
  criee: {
    id: 'criee', loot: 25, district: 'port', front: 'counter', from: 'e11', to: 'n11', at: 0.45, side: -1,
    posts: [{ from: 'n10', to: 'n11', at: 0.45, side: -1 }, { from: 'e10', to: 'e11', at: 0.45, side: 1 }],
    hideouts: ['box27', 'miramar', 'tanneurs'],
  },
  horloger: {
    id: 'horloger', loot: 12, district: 'business', front: 'watchmaker', from: 'a7', to: 'b7', at: 0.5, side: -1,
    posts: [{ from: 'a7', to: 'dr1', at: 0.5, side: -1 }, { from: 'b7', to: 'mk1', at: 0.5, side: 1 }],
  },
  palace: {
    id: 'palace', loot: 30, district: 'coast', front: 'palace', from: 'k3', to: 'pr1', at: 0.5, side: -1,
    posts: [{ from: 'm3', to: 'k3', at: 0.45, side: -1 }, { from: 'm2', to: 'k2', at: 0.45, side: -1 }],
  },
  credit: {
    id: 'credit', loot: 110, district: 'faubourg', zone: 'faubourg', front: 'bank', from: 'fc2', to: 'fc1', at: 0.5, side: -1,
    posts: [{ from: 'fc1', to: 'fb1', at: 0.5, side: -1 }, { from: 'fb2', to: 'fc2', at: 0.5, side: -1 }],
  },
  lux: {
    id: 'lux', loot: 25, district: 'faubourg', zone: 'faubourg', front: 'cinema', from: 'fc3', to: 'fd3', at: 0.5, side: -1,
    posts: [{ from: 'fd3', to: 'fd2', at: 0.4, side: 1 }, { from: 'fc3', to: 'ci2', at: 0.5, side: 1 }],
  },
  rail: {
    id: 'rail', loot: 130, district: 'faubourg', zone: 'faubourg', front: 'parcels', from: 'fq1', to: 'fq2', at: 0.5, side: -1,
    posts: [{ from: 'fq1', to: 'fp1', at: 0.4, side: -1 }, { from: 'fd2', to: 'fq2', at: 0.45, side: -1 }],
  },
  chai: {
    id: 'chai', loot: 170, district: 'val', zone: 'val', front: 'cellar', from: 't3', to: 'w4', at: 0.5, side: -1,
    posts: [{ from: 'va1', to: 't3', at: 0.5, side: -1 }, { from: 'w4', to: 'w5', at: 0.4, side: -1 }],
  },
  aeroclub: {
    id: 'aeroclub', loot: 90, district: 'val', zone: 'val', front: 'hangar', from: 'ae1', to: 'y1', at: 0.55, side: -1,
    posts: [{ from: 'y1', to: 'vc1', at: 0.55, side: -1 }, { from: 'r2', to: 'y1', at: 0.5, side: -1 }],
  },
  arvor: {
    id: 'arvor', loot: 40, district: 'val', zone: 'val', front: 'showroom', from: 'w3', to: 't2', at: 0.3, side: -1,
    posts: [{ from: 't2', to: 't1', at: 0.4, side: -1 }, { from: 'w3', to: 'w2', at: 0.4, side: -1 }],
  },
  orvane: {
    id: 'orvane', loot: 80, district: 'hauts', zone: 'hauts', front: 'museum', from: 'u3', to: 'v3', at: 0.5, side: 1,
    posts: [{ from: 'u3', to: 'ob1', at: 0.5, side: -1 }, { from: 'v3', to: 'x3', at: 0.4, side: -1 }],
  },
  valmont: {
    id: 'valmont', loot: 55, district: 'hauts', zone: 'hauts', front: 'domain', from: 'x2', to: 'x3', at: 0.5, side: -1,
    posts: [{ from: 'x2', to: 'v2', at: 0.4, side: 1 }, { from: 'x3', to: 'v3', at: 0.4, side: -1 }],
  },
};

export const TARGET_IDS = Object.keys(TARGETS) as TargetId[];

export type RelayId = 'carnot' | 'marche' | 'chantier' | 'station' | 'hangar' | 'jardin' | 'conteneurs' | 'chats' | 'triage' | 'friche' | 'vignes' | 'sablon' | 'carriere';

/** Cachettes possibles de la voiture relais : à l'écart des rues, au bord d'un raccourci. */
export const RELAYS: readonly { id: RelayId; from: string; to: string; at: number; /** Écart à l'axe du raccourci (m), positif à gauche. */ off: number; /** Demi-longueur de cour laissée libre (m). */ room: number }[] = [
  { id: 'carnot', from: 'pk2', to: 'pk3', at: 0.24, off: 8.6, room: 4 },
  { id: 'marche', from: 'pm1', to: 'pm2', at: 0.49, off: -6.2, room: 4 },
  { id: 'chantier', from: 'ch2', to: 'ch4', at: 0.36, off: 4.6, room: 4 },
  { id: 'station', from: 'st1', to: 'st2', at: 0.68, off: 5.8, room: 6 },
  { id: 'hangar', from: 'hg1', to: 'hg2', at: 0.34, off: -5.4, room: 4 },
  { id: 'jardin', from: 'ja2', to: 'ja4', at: 0.76, off: -8.6, room: 4 },
  { id: 'conteneurs', from: 'ct2', to: 'ct5', at: 0.74, off: -5.8, room: 4 },
  { id: 'chats', from: 'rc1', to: 'rc2', at: 0.71, off: -9, room: 9 },
  { id: 'triage', from: 'tr3', to: 'tr2', at: 0.5, off: 5.6, room: 5 },
  { id: 'friche', from: 'fr1', to: 'fr3', at: 0.55, off: 6, room: 5 },
  { id: 'vignes', from: 'vc1', to: 'vc2', at: 0.5, off: 5.4, room: 5 },
  { id: 'sablon', from: 'vb1', to: 'vb2', at: 0.55, off: 6, room: 5 },
  { id: 'carriere', from: 'cr1', to: 'cr2', at: 0.7, off: -6.4, room: 5 },
];

/** Attente de l'équipe selon l'endroit choisi. */
export const POSTS = {
  /** Durée d'attente (s) : devant la porte, au coin de la rue, à l'écart. */
  wait: [5, 7, 9],
  /** Avance de l'alarme sur le départ (s) : plus l'équipe court, plus la police se rapproche. */
  alarmLead: [0, 1.5, 3],
  /** Devant la porte, la voiture s'arrête un peu avant : on voit l'équipe sortir (m). */
  setBack: 7,
  /** Planques tirées au sort : nombre, trajet le plus court et le plus long (m), écart minimal entre deux directions (rad). */
  hideouts: { count: 3, near: 620, far: 1900, apart: 0.7 },
  /** Course de l'équipe jusqu'à la voiture : vitesse (m/s) et longueur visible quand elle vient de loin (m). */
  runSpeed: 5.2,
  runLength: 18,
  /** Temps d'ouvrir la portière et de monter (s). */
  doorTime: 0.45,
  /** Deux personnes : la seconde monte après la première (s), la dernière portière claque avant le départ (s). */
  crew: 2,
  boardGap: 0.7,
  boardLead: 0.9,
  /** Affaissement de la voiture quand quelqu'un monte (m/s). */
  boardDip: 0.32,
  /** Distance minimale entre la cible et la voiture relais (m). */
  relayMin: 140,
  /** Un passage privé ouvert reste conseillé s'il allonge peu le trajet : longueur comptée pour cette part. */
  gateCost: 0.6,
  /** Un passage privé qui allonge le trajet au-delà de ce facteur ne sert à rien : l'atout n'est pas proposé. */
  gateDetour: 1.6,
  /** Première partie : attente courte, pour conduire tout de suite (s). */
  firstWait: 3.4,
} as const;
