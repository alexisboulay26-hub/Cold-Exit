# Cold Exit

Jeu de conduite 3D dans le navigateur. Vous êtes le chauffeur d'une équipe de braqueurs.
**La police apprend vos itinéraires. Changez de plan ou faites-vous prendre.**

Ordinateur, tablette et téléphone. Français et anglais. Aucun compte, aucun serveur.

## Lancer le jeu

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
npm install
npm run dev        # puis ouvrir http://localhost:5173
```

Pour jouer à la version finale : `npm run build:local`, puis `npm run preview` et http://localhost:4173.
Ce dossier ne s'ouvre pas d'un double-clic : un navigateur refuse de charger des modules sans serveur.

Pour montrer le jeu sans rien installer : `npm run build:single` écrit `dist/cold-exit.html`, un seul fichier à
ouvrir d'un double-clic (essayé dans Chromium, la base de Chrome et Edge).

## Commandes

| Action | Clavier | Manette | Écran tactile |
|---|---|---|---|
| Accélérer | W / Z ou ↑ | Gâchette droite | Pédale « Gaz » |
| Freiner, puis reculer | S ou ↓ | Gâchette gauche | Pédale « Frein » |
| Tourner | A / Q et D, ou ← → | Stick gauche | Volant ou flèches |
| Frein à main | Espace | A ou croix | Bouton rond |
| Regarder derrière | C | Appui sur le stick droit | Bouton rétroviseur |
| Phares | L | Y ou triangle | Bouton phares |
| Pause | Échap ou P | Start | Bouton pause |
| Plein écran | F | | |

Le clavier est lu par position : la même main conduit en AZERTY, QWERTY et QWERTZ.
Chaque touche se change dans Options, Commandes. Au doigt, volant ou flèches se choisissent au premier écran, puis
dans la pause ou les options.

Si le jeu saccade : Options, Image, puis « Images par seconde » pour voir la cadence, et une qualité plus basse.
Le réglage « Auto » cherche seul le meilleur niveau.

## Les trois versions

| Commande | Dossier | Pour |
|---|---|---|
| `npm run build:local` | `dist/local` | Un site à soi : ni portail, ni publicité, ni requête externe |
| `npm run build:poki` | `dist/poki` | Poki : contenu du dossier à déposer |
| `npm run build:crazygames` | `dist/crazygames` | CrazyGames : contenu du dossier à déposer |

`npm run weight` contrôle ensuite les trois dossiers : poids, adresses externes, restes de développement.
Tous les chemins sont relatifs : le jeu marche dans n'importe quel sous-dossier.

Si le SDK d'un portail est bloqué, en panne ou muet, le jeu se joue en entier sans lui.
Règles suivies et liens officiels : [docs/PLATEFORMES.md](docs/PLATEFORMES.md).
Vignettes et textes de présentation : [docs/publication](docs/publication). Envoi sur CrazyGames, pas à pas :
[docs/publication/CRAZYGAMES.md](docs/publication/CRAZYGAMES.md).

## Vérifier

```bash
npm run typecheck    # types stricts
npm test             # règles du jeu, conduite et fuites simulées, sans navigateur
npm run test:e2e     # vrai navigateur : builds, écrans, portails, mémoire
npm run measure      # accélération, freinage et tenue de route de chaque voiture
```

Autres outils : `npm run covers` refait la vignette de Poki (celles de CrazyGames : [CRAZYGAMES.md](docs/publication/CRAZYGAMES.md)), `npx tsx tools/screens.mts dossier` capture tous les écrans.
`npx tsx tools/perf.mts` mesure le coût d'une image, `npx tsx tools/listen.mts sortie.wav` enregistre le son d'une fuite
et `python3 tools/hear.py sortie.wav` cherche coupures, saturation et claquements (Python avec numpy).
En développement, `?portail` simule un portail et ses vidéos, `?fuite=3&bot` lance une fuite pilotée.

## Vidéos de présentation

Une vidéo verticale de 32 secondes par langue, sans paroles, filmée image par image dans le vrai moteur du jeu.
Il faut Python avec numpy, et ffmpeg. Compter une demi-heure pour le tournage en pleine définition, et quelques minutes par montage.

```bash
npx tsx tools/trailer/film.mts captures/plans                                     # tourne les plans et leur son
python3 tools/trailer/music.py captures/plans captures/son.wav                    # musique calculée + son du jeu
npx tsx tools/trailer/edit.mts captures/plans captures/son.wav fr captures/fr.mp4 # monte une langue (fr ou en)
```

L'ordre des plans et tous les textes sont dans `tools/trailer/story.json`, les scènes dans `tools/trailer/shots.mts`.
Aperçu rapide : ajouter `taille=270x480 images=30 qualite=medium` au tournage, `taille=270x480 images=30` au montage.

## Où sont les réglages

Tout est dans `src/config/`, jamais dans le code.

| Fichier | Contenu |
|---|---|
| `vehicles.ts`, `surfaces.ts`, `input.ts`, `camera.ts` | Sensations de conduite, fiche de chaque voiture |
| `police.ts`, `ai.ts` | Vue, tactiques, renforts, mémoire |
| `patrol.ts` | Patrouilles ordinaires : nombre, infractions, délais |
| `pressure.ts` | Difficulté qui s'adapte aux résultats : départ, hausse, baisse, effets |
| `contracts.ts`, `targets.ts`, `economy.ts` | Contrats, gains, prix des voitures |
| `assets.ts` | Jokers : réserve de départ, nombre par contrat |
| `city.ts`, `outskirts.ts`, `places.ts` | Plan de Port-Salin et de ses quartiers |
| `mechanics.ts` | Moteur, embrayage, chaleur, stabilité |
| `progression.ts`, `looks.ts`, `feats.ts` | XP par palier, récompenses de la route, succès, missions, style |
| `quality.ts` | Niveaux d'image et baisse automatique |
| `audio.ts` | Volumes, moteurs, sirènes, musique |
| `platform.ts` | Portails, fréquence des vidéos |

La simulation ne connaît ni Three.js, ni la page, ni un SDK : elle tourne à l'identique dans le navigateur et
dans les tests. Le plan complet est dans [PLAN.md](PLAN.md), les choix faits en chemin dans
[DECISIONS.md](DECISIONS.md), les licences dans [CREDITS.md](CREDITS.md).
