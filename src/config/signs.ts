/** Enseignes fictives de Port-Salin. Aucune marque réelle. */
export interface SignText {
  text: string;
  /** Couleur du fond, du texte, et style de caisson. */
  back: string;
  ink: string;
  /** Éclat la nuit. Un fond clair en demande peu : au-delà, il avale son propre texte. */
  glow: number;
}

export const SIGNS: readonly SignText[] = [
  { text: 'BOULANGERIE', back: '#5a3420', ink: '#f6d9a0', glow: 0.8 },
  { text: 'CAFÉ DU PORT', back: '#1c3a40', ink: '#f3efe2', glow: 0.9 },
  { text: 'PHARMACIE', back: '#0f4a34', ink: '#c9ffe0', glow: 1.2 },
  { text: 'TABAC PRESSE', back: '#8c1f1c', ink: '#fff3e0', glow: 1 },
  { text: 'FLEURS', back: '#2c4a2a', ink: '#ffd9e4', glow: 0.7 },
  { text: 'LIBRAIRIE', back: '#243a52', ink: '#f0e6c8', glow: 0.7 },
  { text: 'COIFFURE LINA', back: '#e9e2d4', ink: '#34302c', glow: 0.28 },
  { text: 'POISSONNERIE', back: '#14506a', ink: '#e6fbff', glow: 0.9 },
  { text: 'PRIMEUR', back: '#3c5a24', ink: '#fdf6cf', glow: 0.7 },
  { text: 'BAR LE PHARE', back: '#171b20', ink: '#7fe3f0', glow: 1.5 },
  { text: 'HÔTEL MIRAMAR', back: '#1a2126', ink: '#ffb765', glow: 1.5 },
  { text: 'PRESSING', back: '#dfe6e8', ink: '#1a5a78', glow: 0.28 },
  { text: 'OPTIQUE NORD', back: '#10262e', ink: '#dff7ff', glow: 1 },
  { text: 'CHAUSSURES', back: '#4a2d3a', ink: '#f7dfd0', glow: 0.7 },
  { text: 'ÉPICERIE', back: '#7a4a18', ink: '#fff0c8', glow: 0.8 },
  { text: 'LAVERIE 24', back: '#0e3f58', ink: '#aef0ff', glow: 1.3 },
  { text: 'QUINCAILLERIE', back: '#30343a', ink: '#ffb347', glow: 0.7 },
  { text: 'BANQUE DU LITTORAL', back: '#12303a', ink: '#eef6f4', glow: 1 },
  { text: 'ASSURANCES OREL', back: '#23364a', ink: '#ffffff', glow: 0.9 },
  { text: 'RESTAURANT', back: '#5c1a1a', ink: '#ffe2b0', glow: 1 },
  { text: 'PIZZERIA ROMA', back: '#1f4a2c', ink: '#fff', glow: 1 },
  { text: 'GLACIER', back: '#dcecea', ink: '#a8325a', glow: 0.28 },
  { text: 'ANTIQUITÉS', back: '#3a2a1c', ink: '#e9cf9a', glow: 0.6 },
  { text: 'PHOTO VIDÉO', back: '#1a1a1e', ink: '#ffcf5a', glow: 1 },
  // Lieux des contrats.
  { text: 'BIJOUTERIE ORSEL', back: '#101418', ink: '#ffe3a1', glow: 1.3 },
  { text: 'BUREAU DE CHANGE', back: '#0e3a44', ink: '#d8fbff', glow: 1.4 },
  { text: 'ENTREPÔT 14', back: '#26323a', ink: '#ffb45a', glow: 1 },
  { text: 'GALERIE VAUCLAIR', back: '#22282e', ink: '#f2ecdf', glow: 0.8 },
  { text: 'FOURGONS DU LITTORAL', back: '#243038', ink: '#ffffff', glow: 1 },
  { text: 'BANQUE DU PHARE', back: '#0b1c26', ink: '#ffe7b4', glow: 1.5 },
  { text: 'CASINO DU MÔLE', back: '#4a0f1a', ink: '#ffd98a', glow: 1.6 },
  { text: 'HÔTEL DES VENTES', back: '#cfc7b6', ink: '#2a2620', glow: 0.28 },
  { text: 'VILLA SARLAT', back: '#1d2124', ink: '#e9d5a6', glow: 0.8 },
  { text: 'COMPTOIR DU LARGE', back: '#17465a', ink: '#f4f0e0', glow: 1 },
  // Ouvrages et planques.
  { text: 'PARKING CARNOT', back: '#123a86', ink: '#ffffff', glow: 1.3 },
  { text: 'PARKING DU MARCHÉ', back: '#123a86', ink: '#ffffff', glow: 1.3 },
  { text: 'TUNNEL DU CANAL', back: '#1c2a30', ink: '#ffffff', glow: 0.9 },
  { text: 'HANGAR 14', back: '#8a4a22', ink: '#fff0d8', glow: 0.7 },
  { text: 'DÉPÔT FERRAND', back: '#3a4148', ink: '#ffc870', glow: 0.7 },
  { text: 'STATION DU CANAL', back: '#0f4a5c', ink: '#ffffff', glow: 1.4 },
  { text: 'CRIÉE DE PORT-SALIN', back: '#14404e', ink: '#f4f0e0', glow: 0.8 },
  { text: 'GARAGE DES TANNEURS', back: '#2b2a28', ink: '#f0d9a8', glow: 0.8 },
  { text: 'ATELIER DU FOUR', back: '#3a2418', ink: '#ffd9a0', glow: 0.8 },
  { text: 'HANGAR À BATEAUX', back: '#1c4654', ink: '#f2f0e4', glow: 0.8 },
  { text: 'FRIGORIFIQUE', back: '#dfe8ea', ink: '#1b4a60', glow: 0.28 },
  { text: 'VILLA DES PINS', back: '#33432c', ink: '#f2ead0', glow: 0.8 },
  { text: 'CASSE MOREL', back: '#5a2a1a', ink: '#ffd08a', glow: 0.8 },
  { text: 'LAVAGE NORD', back: '#0f4a66', ink: '#e8fbff', glow: 1 },
  { text: 'CAVE DU MIRAMAR', back: '#4a1f2a', ink: '#ffe0c0', glow: 0.8 },
  { text: 'BOX 27', back: '#22262a', ink: '#ffc35a', glow: 0.9 },
  { text: 'HORLOGERIE FABRE', back: '#173428', ink: '#ffe3a1', glow: 1.2 },
  { text: 'GRAND HÔTEL', back: '#24483c', ink: '#ffe7b4', glow: 1.3 },
  { text: 'CRÉDIT DU FAUBOURG', back: '#2a3a44', ink: '#f6efdc', glow: 1 },
  { text: 'CINÉMA LE LUX', back: '#16263a', ink: '#ff9ab0', glow: 1.7 },
  { text: 'MESSAGERIES DU RAIL', back: '#6a2a1c', ink: '#ffe2b0', glow: 1 },
  { text: 'CHAI DES ROCHES', back: '#4a2434', ink: '#f4dfb4', glow: 0.8 },
  { text: 'AÉROCLUB DU VAL', back: '#e4ddcc', ink: '#24506a', glow: 0.3 },
  { text: 'COLLECTION ARVOR', back: '#14181b', ink: '#8fe0ee', glow: 1.5 },
  { text: 'FONDATION ORVANE', back: '#e4e0d6', ink: '#23282b', glow: 0.3 },
  { text: 'DOMAINE VALMONT', back: '#1d2124', ink: '#e9d5a6', glow: 0.8 },
  { text: 'IMPRIMERIE DU THÉÂTRE', back: '#3a2320', ink: '#f6e2c4', glow: 0.8 },
  { text: 'CHANTIER DU CALFAT', back: '#1f3a48', ink: '#f2f0e4', glow: 0.8 },
  { text: 'GARAGE DE FLANDRE', back: '#4a2018', ink: '#ffd9a0', glow: 0.8 },
  { text: 'FILATURE VASSEUR', back: '#2e2a26', ink: '#f0d9a8', glow: 0.8 },
  { text: 'DÉPÔT DES LOCOMOTIVES', back: '#2c3338', ink: '#ffb45a', glow: 0.8 },
  { text: 'GRANGE AUX CHÊNES', back: '#3f3a22', ink: '#f6ecc8', glow: 0.7 },
  { text: 'ABRI DES DUNES', back: '#1c4654', ink: '#f2f0e4', glow: 0.8 },
  { text: "L'ORANGERIE", back: '#33432c', ink: '#f2ead0', glow: 0.8 },
  { text: 'LA GLACIÈRE', back: '#dfe8ea', ink: '#1b4a60', glow: 0.28 },
  { text: 'IMPASSE', back: '#123a86', ink: '#ffffff', glow: 0.5 },
];

export const signIndex = (text: string): number => {
  const i = SIGNS.findIndex((s) => s.text === text);
  if (i < 0) throw new Error(`enseigne inconnue : ${text}`);
  return i;
};
/** Enseignes de commerces tirées au hasard. */
export const SHOP_SIGNS = 24;
