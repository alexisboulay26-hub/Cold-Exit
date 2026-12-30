# Décisions

Choix faits quand le cahier des charges laissait une liberté. Le plus simple d'abord, noté ici.

## Général

- **Dossier `cold-exit/`.** La racine du dépôt sert déjà un autre jeu (« Last Lap »), avec son propre
  `index.html`, publié par GitHub Pages. Cold Exit vit dans un sous-dossier autonome. Aucun fichier
  existant n'a été modifié ni supprimé.
- **Rien n'est poussé en ligne.** Les commits restent locaux, comme demandé.
- **`@playwright/test` figé en 1.63.0** (la 1.66.1 existe) : c'est la version qui correspond au Chromium
  déjà installé sur la machine de développement. Toutes les autres dépendances sont à la dernière
  version stable du 29/12/2026.

## Phase 1 : conduite

- **Véhicule intégré à 480 Hz** (8 sous-pas par pas physique) dans une copie locale des vitesses, puis
  rendu à Rapier en une impulsion. Les pneus raides restent stables sans changer le pas de 1/60 s.
- **Pneu à déflexion** (longueur de relaxation) : pas de division par la vitesse, donc pas de
  tremblement à l'arrêt. Écart mesuré à l'arrêt : moins d'un millimètre sur 6 s.
- **Aide au contrebraquage** : braquage corrigé dans la dérive, plus un couple de lacet limité, comme un
  correcteur de trajectoire. Elle se relâche quand le frein à main est tiré : le demi-tour reste possible.
- **Marche arrière** : frein maintenu à l'arrêt pendant 0,18 s, comme dans la plupart des jeux.
- **Remise sur roues automatique** après 1,6 s sur le toit ou le flanc, à l'arrêt : jamais de partie bloquée.
- **Couleurs des voitures** choisies pour rester lisibles de jour comme sous les lampadaires orangés.
- **Mode de build autonome sans nom** : Vite réserve le mot « local ». `npm run build:local` existe, il
  utilise simplement le mode par défaut.
- **Piste d'essai** : `npm run dev`, puis `http://localhost:5173/?piste`. Options d'adresse :
  `voiture=marlo|pico|bastion|vesper`, `heure=day|dusk|night`, `pluie`. Elle n'est pas livrée.
