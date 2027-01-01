# Mettre Cold Exit sur CrazyGames

Règles relues dans la documentation officielle le 01/01/2027. Le site peut avoir changé un intitulé depuis : en cas de
doute, ce que demande le formulaire l'emporte sur cette page.

## Ce qu'il faut

| Fichier | Où il va |
|---|---|
| `cold-exit-crazygames.zip` | Fichiers du jeu. Si le formulaire demande un dossier, décompresser et déposer **tout le contenu** (`index.html` à la racine) |
| `crazygames-landscape-1920x1080.jpg` | Vignette paysage (16:9) |
| `crazygames-portrait-800x1200.jpg` | Vignette portrait (2:3) |
| `crazygames-square-800x800.jpg` | Vignette carrée (1:1) |
| `crazygames-preview-landscape-1920x1080.mp4` | Vidéo d'aperçu paysage |
| `crazygames-preview-portrait-1080x1620.mp4` | Vidéo d'aperçu portrait |

Le jeu et les vidéos ne sont pas dans le dépôt, à cause de leur poids : la dernière partie de cette page les refait.

Ne pas envoyer les vidéos TikTok : CrazyGames refuse le son, les textes promotionnels et les écrans noirs.

## Étapes

1. **Compte développeur** : s'inscrire sur `developer.crazygames.com` et lire les conditions d'utilisation, âge compris.
2. **Account → Billing** : remplir l'adresse et les informations fiscales. Le jeu ne peut pas être envoyé avant. Le moyen de
   paiement peut attendre : choisir « hold payments » à l'étape 2. Les versements commencent à 100 € de gains.
3. **Submit a game** : créer le jeu, type HTML5, et déposer les fichiers.
4. **Réglages** :
   - **Progress save : oui, avec le « Data module » du SDK**, et non « Automatic Progress Save ». Sans ce choix, la partie reste dans
     le navigateur et ne suit pas le joueur d'un appareil à l'autre.
   - **Appareils** : ordinateur, tablette et téléphone. **Orientation** : paysage seulement.
   - Pas de multijoueur, pas d'achats, pas de connexion propre au jeu, pas de données personnelles.
5. **Preview** (`crazygames.com/preview`, accessible depuis le portail) : jouer deux contrats, puis recharger la page et vérifier
   que l'argent gagné est toujours là. C'est la seule façon de contrôler la sauvegarde avant l'envoi. Essayer aussi sur un
   vrai téléphone.
6. **Fiche** : copier les textes ci-dessous, ajouter les trois vignettes et les deux vidéos.
7. **Envoyer.** La réponse arrive par courriel. En cas de refus, elle dit quoi corriger.

## Ensuite

- **Lancement « Basic »** : au moins 7 jours et 500 parties, 21 jours au plus. Aucune publicité, aucun revenu. Le jeu n'affiche
  alors aucun bouton de vidéo.
- **Ce que CrazyGames regarde** : temps de jeu moyen (10 minutes et plus), retour le lendemain (10 à 15 %), part des visiteurs
  qui jouent au moins une minute (80 %), clics sur la vignette.
- **Lancement complet** : sur leur décision. Les publicités s'activent seules, rien n'est à changer dans le jeu : une vidéo
  possible avant un départ, jamais avant la première réussite, et une vidéo au choix contre un gain doublé ou une réparation.
- Un seul jeu à la fois peut être en attente, et trois refus de suite bloquent les envois pendant 14 jours.
- Le jeu peut rester en ligne ailleurs : CrazyGames l'accepte.

## Fiche à copier (en anglais)

**Title**

Cold Exit

**Category**

Driving

**Tags** (à prendre dans leur liste)

Car, Police, Drift, 3D, City, Escape, Singleplayer, Mobile

**Short description**

You are the getaway driver. Lose the police across a 3D city that remembers every street you use.

**Description**

Cold Exit is a 3D getaway driving game. The heist is over, the crew jumps in, and your job starts now: shake off the police
and reach the hideout.

Outrunning them is only half of it. The police remember the streets you take, block your favorite shortcuts and wait at the
hideout you trust too much. Change your route, or get caught.

**How to play**

1. Wait for the crew to get in, then hit the gas.
2. Break the line of sight: turn corners, cut through alleys, use the tunnel. If they cannot see you, they have to search.
3. Once nobody is looking, drive to your hideout. Arrive unseen, and the job is done.
4. Spend the money on your car, pick the next job, and take another way.

**Features**

- Up to eight police cars, roadblocks, spike strips and patrols all over the city
- A police force that learns your routes from one job to the next
- 10 cars, from a delivery van to a twelve-cylinder supercar, with five parts to upgrade
- 50 levels of rewards: cars, districts, paints, rims, tire smoke and jokers
- Jokers to spend when it gets hot: fake plates, false alarm, switch car and more
- Day, dusk, night and rain
- 32 achievements and three new missions every day

**Controls**

- WASD or arrow keys: drive
- Space: handbrake
- C: look back
- L: headlights on or off (harder to spot at night without them)
- P or Esc: pause

Every key can be changed in the options. Gamepads and touch screens are supported.

**Content**

Suitable for PEGI 12: no blood, no weapons, nobody gets hurt. Pedestrians always jump clear. No chat, no purchases, no
external links.

## Refaire ces fichiers

```bash
npm run build:crazygames                                        # le jeu, dans dist/crazygames
P=plans                                                         # dossier de travail
npx tsx tools/trailer/film.mts $P/land liste=apercu taille=1920x1080 images=30 son=0
npx tsx tools/trailer/film.mts $P/port liste=apercu taille=1080x1620 images=30 son=0
npx tsx tools/trailer/film.mts $P/still/land liste=apercu plans=cover taille=3840x2160 une
npx tsx tools/trailer/film.mts $P/still/port liste=apercu plans=cover taille=1600x2400 une
npx tsx tools/trailer/film.mts $P/still/carre liste=apercu plans=cover taille=1600x1600 une
npx tsx tools/trailer/portal.mts $P sortie                        # trois vignettes et deux vidéos
```
