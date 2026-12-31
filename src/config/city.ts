/**
 * Plan de Port-Salin. Repère : x vers l'est, z vers le sud, y vers le haut, en mètres.
 * Le plan est écrit à la main pour être mémorisable ; la graine ne sert qu'aux détails (façades, mobilier).
 */
import { OUTSKIRT_NODES, OUTSKIRT_ROADS, VAL_HILL, type ZoneId } from './outskirts';
import type { SurfaceId } from './surfaces';

export const CITY = {
  seed: 'Port-Salin',
  /** Rectangle couvert par les cartes (mini-carte, lampadaires). */
  bounds: { minX: -1120, minZ: -1120, maxX: 660, maxZ: 660 },
  seaLevel: -2.2,
  /** Hauteur des trottoirs (m). */
  curb: 0.12,
  /** Largeur minimale du passage vers le garage d’une villa (m) : une voiture y entre et en ressort. */
  driveway: 3.8,
} as const;

export type RoadType = 'boulevard' | 'street' | 'lane' | 'old' | 'alley' | 'path' | 'bridge' | 'trench' | 'tunnel' | 'seam';

export interface RoadTypeSpec {
  /** Demi-largeur de chaussée et largeur de trottoir (m). */
  half: number;
  sidewalk: number;
  surface: SurfaceId;
  /** Voies par sens pour le trafic civil (0 : interdit aux civils), et leur vitesse (m/s). */
  lanes: number;
  speed: number;
  /** Rayon des angles de trottoir (m). */
  corner: number;
  /** Coût par mètre dans les itinéraires de la police : plus haut, plus évité. */
  cost: number;
  /** Largeur de stationnement de chaque côté (m) : 0 si interdit. */
  parkingLeft: number;
  parkingRight: number;
}

export const ROAD_TYPES: Record<RoadType, RoadTypeSpec> = {
  boulevard: { half: 7.2, sidewalk: 5, surface: 'asphalt', lanes: 2, speed: 14, corner: 7, cost: 0.8, parkingLeft: 0, parkingRight: 0 },
  street: { half: 5.2, sidewalk: 3, surface: 'asphalt', lanes: 1, speed: 11.5, corner: 5, cost: 1, parkingLeft: 2.1, parkingRight: 2.1 },
  lane: { half: 4.3, sidewalk: 2.1, surface: 'asphalt', lanes: 1, speed: 10, corner: 4.2, cost: 1.12, parkingLeft: 0, parkingRight: 2.1 },
  old: { half: 3.4, sidewalk: 1.5, surface: 'cobble', lanes: 1, speed: 7.5, corner: 3, cost: 1.35, parkingLeft: 0, parkingRight: 0 },
  alley: { half: 2.1, sidewalk: 0, surface: 'cobble', lanes: 0, speed: 0, corner: 1.4, cost: 2.1, parkingLeft: 0, parkingRight: 0 },
  path: { half: 2.6, sidewalk: 0, surface: 'asphalt', lanes: 0, speed: 0, corner: 1.6, cost: 2.4, parkingLeft: 0, parkingRight: 0 },
  bridge: { half: 7.2, sidewalk: 2.4, surface: 'asphalt', lanes: 2, speed: 14, corner: 7, cost: 0.8, parkingLeft: 0, parkingRight: 0 },
  trench: { half: 5.4, sidewalk: 2.4, surface: 'asphalt', lanes: 1, speed: 14, corner: 4, cost: 0.9, parkingLeft: 0, parkingRight: 0 },
  tunnel: { half: 5.4, sidewalk: 0, surface: 'asphalt', lanes: 1, speed: 14, corner: 0, cost: 0.9, parkingLeft: 0, parkingRight: 0 },
  /** Couture : sépare deux îlots sur le plan, sans aucune route. */
  seam: { half: 0, sidewalk: 0, surface: 'asphalt', lanes: 0, speed: 0, corner: 0, cost: 0, parkingLeft: 0, parkingRight: 0 },
};

/** Risque affiché pour un raccourci. */
export const RISKS = ['narrow', 'pillars', 'dirt', 'gravel', 'stairs', 'stalls', 'crates', 'gate', 'planks', 'pumps', 'containers', 'arch'] as const;
export type Risk = (typeof RISKS)[number];

export interface RoadDef {
  name: string;
  type: RoadType;
  /** Nœuds traversés, séparés par des espaces. */
  path: string;
  /** Passe en courbe douce par les nœuds au lieu de lignes droites. */
  smooth?: boolean;
  risk?: Risk;
  half?: number;
  surface?: SurfaceId;
  /** Bordure extérieure quand la route longe la limite de la ville. */
  edge?: 'beach' | 'quay' | 'hill';
  /** Largeur du trottoir extérieur sur cette bordure. */
  edgeWidth?: number;
  /** Quartier à débloquer dont cette rue fait partie. */
  zone?: ZoneId;
}

const CENTER_NODES: Record<string, readonly [number, number]> = {
  // Rue des Halles (limite entre le vieux quartier et le centre).
  a1: [-118, -485], a2: [-118, -395], a3: [-118, -305], a4: [-118, -215], a5: [-118, -128], a6: [-118, -20],
  a7: [-118, 72], a8: [-118, 150], a9: [-118, 240], a10: [-118, 330],
  // Rue de la Bourse.
  b1: [-32, -489], b2: [-32, -395], b3: [-32, -305], b4: [-32, -215], b5: [-32, -122], b6: [-32, -20],
  b7: [-32, 70], b8: [-32, 150], b9: [-32, 240], b10: [-32, 332],
  // Boulevard Carnot.
  c1: [56, -486], c2: [56, -395], c3: [56, -305], c4: [56, -215], c5: [56, -118], c6: [56, -20],
  c7: [56, 68], c8: [56, 150], c9: [56, 240], c10: [56, 334],
  // Rue des Armateurs.
  d3: [136, -305], d4: [136, -215], d5: [136, -114], d6: [136, -20], d7: [136, 68], d8: [136, 150], d10: [136, 334],
  // Quai Ouest.
  q1: [210, -470], q2: [210, -392], q3: [210, -305], q4: [210, -215], q5: [210, -112], q6: [210, -20],
  q7: [210, 66], q8: [210, 150], q9: [210, 240], q10: [210, 332],
  // Boulevard de la Corniche.
  k1: [-468, 392], k2: [-352, 428], k3: [-236, 441], k4: [-118, 443], k5: [-32, 441], k6: [56, 437], k7: [136, 431], k8: [210, 424],
  // Colline : quatre montées, cinq paliers.
  h00: [-560, -570], h01: [-560, -485], h02: [-560, -395], h03: [-560, -305], h04: [-560, -212],
  h10: [-455, -570], h11: [-455, -485], h12: [-455, -395], h13: [-455, -305], h14: [-455, -214],
  h20: [-350, -570], h21: [-350, -485], h22: [-350, -395], h23: [-350, -305], h24: [-350, -215],
  h30: [-235, -568], h31: [-235, -485], h32: [-235, -395], h33: [-235, -305], h34: [-235, -215],
  hb: [-156, -540],
  // Route de l'Ouest.
  w2: [-566, -95], w3: [-563, 35], w4: [-556, 170], w5: [-534, 300],
  // Vieux quartier : place Saint-Elme, puis anneau.
  s1: [-372, 6], s2: [-292, 0], s3: [-284, 84], s4: [-366, 92],
  o1: [-455, -100], o2: [-350, -112], o3: [-235, -106], o4: [-196, -14], o5: [-200, 98], o6: [-226, 190],
  o7: [-332, 206], o8: [-440, 186], o9: [-478, 56],
  m1: [-462, 292], m2: [-350, 316], m3: [-236, 306],
  // Port.
  p1: [332, -448], p2: [324, -384], p3: [318, -306], p4: [313, -215], p6: [312, -20], p7: [312, 80], p9: [312, 240], p10: [312, 332], p11: [312, 424],
  n1: [446, -412], n3: [440, -304], n4: [440, -215], n6: [440, -20], n7: [440, 80], n9: [440, 240], n10: [440, 336], n11: [440, 428],
  e2: [536, -354], e3: [562, -296], e4: [564, -215], e6: [564, -20], e7: [564, 80], e9: [564, 240], e10: [562, 336], e11: [552, 422],
  // Tunnel : têtes ouest et est.
  tw: [166, 240], te: [340, 240],
  // Parking Carnot.
  pk1: [97, 68], pk2: [97, 109], pk3: [97, 150], pk4: [136, 109],
  // Parking du Marché.
  pm1: [-75, 240], pm2: [-75, 285], pm3: [-75, 331], pm4: [-118, 285],
  // Chantier.
  ch1: [16, -305], ch2: [4, -350], ch3: [20, -395], ch4: [-32, -350],
  // Jardin des Plantes.
  ja1: [92, -305], ja2: [130, -350], ja3: [166, -393.6], ja4: [210, -350],
  // Station-service.
  st1: [-32, -258], st2: [14, -215],
  // Place du Marché.
  mk1: [-32, 109], mk2: [56, 109],
  // Passages privés : la banque, le négoce, les drapiers, les messageries, les vignes.
  gb1: [173, -113], gb2: [173, -20],
  ng1: [-50, -20], ng2: [-118, 48],
  dr1: [-118, 129], dr2: [-204.8, 115],
  mg1: [362, -20], mg2: [440, 55],
  vg1: [-318, -395], vg2: [-235, -319],
  // Vieux quartier : ruelles et passages.
  rf1: [-402, -106], rf2: [-414, -36], rf3: [-425, 31],
  ho1: [-292, -109], ho2: [-332, 3],
  ta1: [-198, 42], ta2: [-244, 26], ta3: [-288, 42],
  rc1: [-459, 121], rc2: [-369, 49], gw1: [-559.5, 103],
  oe1: [-213, 144], oe2: [-308, 145],
  rd1: [-386, 196], rd2: [-406, 304],
  rv1: [-231, 248],
  // Escaliers de la colline.
  es1: [-402, -305], es2: [-402, -395],
  // Port : hangar 14, dépôt, conteneurs.
  hg1: [312.5, -118], hg2: [440, -118], gp2: [564, -118],
  ct1: [502, 80], ct2: [502, 160], ct3: [502, 240], ct4: [440, 160], ct5: [564, 160],
  // Promenade en planches et jetée du phare.
  pr1: [-300, 436], pr2: [-271, 463], pr3: [-118, 470], pr4: [-20, 470], pr5: [10, 439.4],
  jt1: [-118, 556],
};

export const NODES: Record<string, readonly [number, number]> = { ...CENTER_NODES, ...OUTSKIRT_NODES };

const CENTER_ROADS: readonly RoadDef[] = [
  // --- Grands axes ----------------------------------------------------------
  { name: 'boulevard de la Corniche', type: 'boulevard', path: 'w5 k1 k2 pr1 k3 k4 k5 pr5 k6 k7 k8', smooth: true, edge: 'beach', edgeWidth: 6 },
  { name: 'boulevard Carnot', type: 'boulevard', path: 'c1 c2 c3 c4 c5 c6 c7 mk2 c8 c9 c10 k6' },
  { name: 'avenue du Pont', type: 'boulevard', path: 'a6 ng1 b6 c6 d6 gb2 q6' },
  { name: 'pont du Canal', type: 'bridge', path: 'q6 p6' },
  { name: 'avenue des Docks', type: 'boulevard', path: 'p6 mg1 n6 e6' },
  { name: 'rocade Nord', type: 'boulevard', path: 'a1 b1 c1 q1 p1 n1 e2 e3', smooth: true, edge: 'hill', edgeWidth: 3 },
  { name: 'route du Port', type: 'boulevard', path: 'e3 e4 gp2 e6', edge: 'quay', edgeWidth: 7 },
  { name: 'route du Port', type: 'street', path: 'e6 e7', edge: 'quay', edgeWidth: 7 },
  { name: 'route du Port', type: 'street', path: 'e7 ct5 e9', edge: 'quay', edgeWidth: 30 },
  { name: 'route du Port', type: 'street', path: 'e9 e10 e11', edge: 'quay', edgeWidth: 7 },

  // --- Centre d'affaires ----------------------------------------------------
  { name: 'rue des Halles', type: 'street', path: 'a1 a2 a3 a4 a5 a6 ng2 a7 dr1 a8 a9 pm4 a10 k4' },
  { name: 'rue de la Bourse', type: 'street', path: 'b1 b2 ch4 b3 st1 b4 b5 b6 b7 mk1 b8 b9 b10 k5' },
  { name: 'rue des Armateurs', type: 'street', path: 'd3 d4 d5 d6 d7 pk4 d8' },
  { name: 'rue des Armateurs', type: 'street', path: 'd10 k7' },
  { name: 'quai Ouest', type: 'street', path: 'q1 q2 ja4 q3 q4 q5 q6' },
  { name: 'quai Ouest', type: 'street', path: 'q6 q7 q8 q9 q10 k8', edge: 'quay', edgeWidth: 5 },
  { name: 'rue de la Gare', type: 'street', path: 'a2 b2 ch3 c2 ja3 q2 p2' },
  { name: 'rue des Forges', type: 'street', path: 'a3 b3 ch1 c3 ja1 d3 q3 p3 n3 e3' },
  { name: 'rue des Remparts', type: 'street', path: 'h04 h14 h24 h34 a4 b4 st2 c4 d4 q4 p4 n4 e4' },
  { name: 'rue du Théâtre', type: 'street', path: 'a5 b5 c5 d5 gb1 q5' },
  { name: 'rue Diagonale', type: 'street', path: 'c6 b5 a4' },
  { name: 'rue des Épices', type: 'street', path: 'a7 b7 c7 pk1 d7 q7' },
  { name: 'rue Mercière', type: 'street', path: 'a8 b8 c8 pk3 d8 q8' },
  { name: 'rue du Marché', type: 'street', path: 'a9 pm1 b9 c9' },
  { name: 'rue des Palmiers', type: 'street', path: 'a10 pm3 b10 c10 d10 q10' },
  { name: 'tunnel du Canal', type: 'trench', path: 'c9 tw' },
  { name: 'tunnel du Canal', type: 'tunnel', path: 'tw te' },
  { name: 'tunnel du Canal', type: 'trench', path: 'te n9' },

  // --- Colline --------------------------------------------------------------
  { name: "route de l'Ouest", type: 'street', path: 'h00 h01 h02 h03 h04', edge: 'hill', edgeWidth: 2.5 },
  { name: "route de l'Ouest", type: 'street', path: 'h04 w2 w3 gw1 w4 w5', smooth: true, edge: 'hill', edgeWidth: 2.5 },
  { name: 'montée des Pins', type: 'lane', path: 'h11 h12 h13 h14' },
  { name: 'montée du Moulin', type: 'lane', path: 'h20 h21 h22 h23 h24' },
  { name: 'montée des Vignes', type: 'lane', path: 'h32 vg2 h33 h34' },
  { name: 'chemin du Belvédère', type: 'lane', path: 'h00 h10 h20', edge: 'hill', edgeWidth: 2.5 },
  { name: 'chemin du Belvédère', type: 'lane', path: 'h20 h30 hb a1', smooth: true, edge: 'hill', edgeWidth: 2.5 },
  { name: 'rue des Acacias', type: 'lane', path: 'h01 h11 h21 h31 a1' },
  { name: 'rue des Acacias', type: 'lane', path: 'h31 h32' },
  { name: 'rue des Glycines', type: 'lane', path: 'h02 h12 es2 h22 vg1 h32 a2' },
  { name: 'rue du Réservoir', type: 'lane', path: 'h03 h13 es1 h23 h33 a3' },

  // --- Vieux quartier -------------------------------------------------------
  { name: "rue de l'Horloge", type: 'old', path: 'o1 rf1 o2 ho1 o3' },
  { name: 'rue des Tanneurs', type: 'old', path: 'o3 o4 ta1 o5' },
  { name: 'rue Haute', type: 'old', path: 'o5 dr2 oe1 o6 o7 rd1 o8' },
  { name: "rue de l'Abreuvoir", type: 'old', path: 'o8 rc1 o9 o1' },
  { name: 'place Saint-Elme', type: 'old', path: 's1 ho2 s2 ta3 s3 s4 rc2 s1' },
  { name: 'rue du Clocher', type: 'old', path: 's1 rf3 o9' },
  { name: 'rue du Lavoir', type: 'old', path: 's1 o2' },
  { name: 'rue du Puits', type: 'old', path: 's2 o3' },
  { name: 'rue des Merles', type: 'old', path: 's2 o4' },
  { name: 'rue Basse', type: 'old', path: 's3 o5' },
  { name: 'rue des Cordiers', type: 'old', path: 's3 oe2 o7' },
  { name: 'rue Saint-Elme', type: 'old', path: 's4 o8' },
  { name: 'rue de la Poterne', type: 'lane', path: 'o1 h14' },
  { name: 'rue du Rempart Nord', type: 'lane', path: 'o2 h24' },
  { name: 'rue des Lices', type: 'lane', path: 'o3 h34' },
  { name: 'rue du Théâtre', type: 'lane', path: 'o3 a5' },
  { name: 'avenue du Pont', type: 'lane', path: 'o4 a6' },
  { name: 'rue des Épices', type: 'lane', path: 'o5 a7' },
  { name: 'rue Mercière', type: 'lane', path: 'o6 a8' },
  { name: 'rue des Carriers', type: 'lane', path: 'w2 o1' },
  { name: 'rue du Clocher', type: 'lane', path: 'w3 o9' },
  { name: 'rue Haute', type: 'lane', path: 'w4 o8' },
  { name: 'rue des Voiliers', type: 'lane', path: 'o6 rv1 m3 k3' },
  { name: 'rue des Cordiers', type: 'lane', path: 'o7 m2 k2' },
  { name: 'rue du Phare', type: 'lane', path: 'o8 m1 k1' },
  { name: 'rue des Palmiers', type: 'lane', path: 'w5 m1 rd2 m2 m3 a10' },

  // --- Port et entrepôts ----------------------------------------------------
  { name: 'quai Est', type: 'street', path: 'p1 p2 p3 p4 hg1 p6' },
  { name: 'quai Est', type: 'street', path: 'p6 p7 p9 p10 p11', edge: 'quay', edgeWidth: 5 },
  { name: 'rue des Dockers', type: 'street', path: 'n1 n3 n4 hg2 n6 mg2 n7 ct4 n9 n10 n11' },
  { name: 'rue de la Criée', type: 'street', path: 'p7 n7 ct1 e7' },
  { name: 'rue du Tunnel', type: 'street', path: 'n9 ct3 e9' },
  { name: 'rue des Filets', type: 'street', path: 'p10 n10 e10' },
  { name: 'quai des Pêcheurs', type: 'street', path: 'p11 n11 e11', edge: 'quay', edgeWidth: 8 },

  // --- Raccourcis : chacun a un risque clair ---------------------------------
  { name: 'parking Carnot', type: 'path', path: 'pk1 pk2 pk3', half: 3, risk: 'pillars' },
  { name: 'parking Carnot', type: 'path', path: 'pk2 pk4', half: 3, risk: 'pillars' },
  { name: 'parking du Marché', type: 'path', path: 'pm1 pm2 pm3', half: 3, risk: 'pillars' },
  { name: 'parking du Marché', type: 'path', path: 'pm2 pm4', half: 3, risk: 'pillars' },
  { name: 'chantier de la Tour', type: 'path', path: 'ch1 ch2 ch3', half: 3.4, surface: 'dirt', risk: 'dirt' },
  { name: 'chantier de la Tour', type: 'path', path: 'ch2 ch4', half: 3.4, surface: 'dirt', risk: 'dirt' },
  { name: 'jardin des Plantes', type: 'path', path: 'ja1 ja2 ja3', half: 2.4, surface: 'dirt', risk: 'gravel' },
  { name: 'jardin des Plantes', type: 'path', path: 'ja2 ja4', half: 2.4, surface: 'dirt', risk: 'gravel' },
  { name: 'station du Canal', type: 'path', path: 'st1 st2', half: 3.6, risk: 'pumps' },
  { name: 'place du Marché', type: 'path', path: 'mk1 mk2', half: 3, surface: 'cobble', risk: 'stalls' },
  { name: "passage de l'Horloge", type: 'path', path: 'ho1 ho2', half: 1.95, surface: 'cobble', risk: 'arch' },
  { name: 'cour des Tanneurs', type: 'path', path: 'ta1 ta2 ta3', half: 2.2, surface: 'cobble', risk: 'crates' },
  { name: 'escaliers du Moulin', type: 'path', path: 'es1 es2', half: 2.7, surface: 'sidewalk', risk: 'stairs' },
  { name: 'sentier du Réservoir', type: 'path', path: 'h03 h12', half: 2.6, surface: 'dirt', risk: 'dirt' },
  { name: 'hangar 14', type: 'path', path: 'hg1 hg2', half: 3, risk: 'crates' },
  { name: 'allée des Conteneurs', type: 'path', path: 'ct1 ct2 ct3', half: 2.4, risk: 'containers' },
  { name: 'allée des Conteneurs', type: 'path', path: 'ct4 ct2 ct5', half: 2.4, risk: 'containers' },
  { name: 'promenade en planches', type: 'path', path: 'pr1 pr2 pr3 pr4 pr5', half: 2.8, surface: 'wood', risk: 'planks', edge: 'beach', edgeWidth: 1.5 },
  { name: 'ruelle du Four', type: 'alley', path: 'rf1 rf2 rf3', risk: 'narrow' },
  { name: 'ruelle aux Chats', type: 'alley', path: 'rc1 rc2', risk: 'narrow' },
  { name: 'ruelle du Puits', type: 'alley', path: 'oe1 oe2', risk: 'narrow' },
  { name: 'ruelle des Cordiers', type: 'alley', path: 'rd1 rd2', risk: 'narrow' },
  { name: 'ruelle des Voiliers', type: 'alley', path: 'rv1 a9', risk: 'narrow' },
  { name: 'cour de la Banque', type: 'path', path: 'gb1 gb2', half: 2.4, risk: 'gate' },
  { name: 'dépôt Ferrand', type: 'path', path: 'hg2 gp2', half: 3, risk: 'gate' },
  { name: 'clos Saint-Elme', type: 'path', path: 'gw1 rc1', half: 2.3, risk: 'gate' },
  { name: 'passage du Négoce', type: 'path', path: 'ng1 ng2', half: 2.4, risk: 'gate' },
  { name: 'cour des Drapiers', type: 'path', path: 'dr1 dr2', half: 2.4, surface: 'cobble', risk: 'gate' },
  { name: 'cour des Messageries', type: 'path', path: 'mg1 mg2', half: 2.8, risk: 'gate' },
  { name: 'clos des Vignes', type: 'path', path: 'vg1 vg2', half: 2.4, risk: 'gate' },
  { name: 'jetée du Phare', type: 'path', path: 'k4 pr3 jt1', half: 3.4, surface: 'sidewalk', edge: 'quay', edgeWidth: 1.2 },

  // --- Coutures de construction ---------------------------------------------
  { name: '', type: 'seam', path: 'tw q9' },
  { name: '', type: 'seam', path: 'te p9' },
];

/** Les rues du centre d'abord : leur rang est gardé dans les sauvegardes. */
export const ROADS: readonly RoadDef[] = [...CENTER_ROADS, ...OUTSKIRT_ROADS];

/** Impasses, annoncées par un panneau à leur entrée. */
export const DEAD_ENDS: readonly string[] = ['jt1'];

/** Paliers de la colline : altitude le long de z, puis part de cette altitude le long de x. */
export const HILL = {
  rows: [
    [-570, 28],
    [-485, 22.5],
    [-395, 15.5],
    [-305, 7.5],
    [-215, 0],
  ] as readonly (readonly [number, number])[],
  columns: [
    [-350, 1],
    [-235, 0.52],
    [-118, 0],
  ] as readonly (readonly [number, number])[],
  /** Demi-largeur plate autour de chaque rue, puis longueur d'arrondi des crêtes (m). */
  flat: 9,
  round: 11,
} as const;

/** Buttes : l'église du vieux quartier, puis la colline du Val. */
export const MOUNDS = [{ x: -330, z: 46, radius: 172, height: 5.2 }, VAL_HILL] as const;

export const TUNNEL = {
  depth: 8,
  /** Début et fin des rampes à l'ouest, puis à l'est (x). */
  west: [72, 184],
  east: [322, 428],
  /** Altitude du plafond (m), sous le lit du canal. */
  ceiling: -2.95,
  /** Hauteur libre minimale (m). */
  clearance: 4.3,
  /** Murets des rampes : hauteur au-dessus de la rue, début à cette distance de la rampe. */
  parapet: 0.95,
  /** Bornes à l'entrée des trottoirs de la rampe ouest, un cul-de-sac trop étroit pour une voiture : x, puis distance au muret (m). */
  bollard: [78.5, 0.6],
} as const;

export const BRIDGE = { from: 226, to: 296, height: 3 } as const;
