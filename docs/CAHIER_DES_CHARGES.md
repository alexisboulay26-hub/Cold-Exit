# COLD EXIT : prompt pour Claude Code

## 1. Ta mission

Tu es développeur principal d'un jeu web 3D. Crée **Cold Exit**, un jeu de conduite réaliste où le joueur est le chauffeur d'une équipe de braqueurs. Il ne braque rien lui-même : son métier commence quand les portières claquent.

**Phrase clé :** « La police apprend tes itinéraires. Change de plan ou fais-toi prendre. »

Le jeu vise Poki et CrazyGames. Il doit être jouable dans un navigateur, sur ordinateur, tablette et téléphone.

**Résultat attendu :** un jeu complet et jouable de bout en bout, pas une démo technique. Quand deux choix s'opposent, applique cet ordre :

1. Plaisir et précision de la conduite
2. Fluidité
3. Lisibilité de la poursuite
4. Beauté des graphismes
5. Quantité de contenu

### Ce qui distingue le jeu

Des jeux de fuite existent déjà sur ces plateformes, par exemple Escape Road. Ne fais pas un jeu de survie infinie en arcade. Cold Exit se distingue par :

- une conduite avec du poids, des transferts de charge et une vraie adhérence ;
- une fuite que l'on **gagne** en disparaissant, pas en roulant le plus longtemps possible ;
- une police qui mémorise les habitudes du joueur ;
- une courte préparation qui change réellement la fuite.

N'imite ni le nom, ni l'interface, ni les visuels d'un jeu existant.

## 2. Règles de travail

1. Commence par lire ce fichier en entier, puis inspecte le dossier. Ne supprime aucun fichier existant.
2. Écris un `PLAN.md` court : architecture, risques, étapes. Ne me demande pas de valider le plan, commence ensuite.
3. Avance phase par phase (section 14). Ne passe à la suivante que si ses critères sont vérifiés.
4. Si un détail manque, prends le choix le plus simple, note-le dans `DECISIONS.md` et continue. Pose une question seulement si une erreur serait coûteuse ou irréversible.
5. Mets tous les réglages de jeu dans `src/config/`. Aucun nombre magique dans la logique.
6. N'annonce jamais qu'une chose fonctionne sans l'avoir exécutée. Si tu n'as pas pu la tester, dis-le.
7. Ne laisse ni `TODO`, ni bouton inactif, ni fonction vide dans une phase terminée.
8. Fais un commit Git local par phase. Ne pousse rien en ligne.

## 3. Technique

- **TypeScript** en mode strict, **Vite**, **Three.js** (WebGL2).
- **Rapier 3D** pour les corps rigides et les collisions.
- Interface en HTML/CSS par-dessus le canvas, sans framework.
- **Vitest** pour la logique, **Playwright** pour les tests dans le navigateur.
- Versions stables actuelles, figées par le lockfile. Vérifie les API dans les paquets installés plutôt que de mémoire.
- Aucune requête externe à l'exécution, sauf le SDK de la plateforme : polices, sons et bibliothèques sont inclus dans le build.
- Chemins relatifs uniquement (`base: './'` dans Vite).

### Boucle de jeu

- Physique à pas fixe de 1/60 s, avec accumulateur et 4 pas maximum par image.
- Rendu interpolé entre les deux derniers états physiques.
- IA de décision à 10 Hz, répartie sur plusieurs images. La direction des véhicules IA proches reste à 60 Hz.
- Aucune création d'objet dans les boucles critiques : réutilise les vecteurs et utilise des pools.
- Quand l'onglet perd le focus : pause, son coupé, touches relâchées.

### Architecture

```
src/
  config/      véhicules, police, contrats, économie, qualité
  core/        boucle, machine à états, événements, RNG à graine
  physics/     monde Rapier, véhicule, pneus, dégâts
  world/       ville, graphe routier, bâtiments, météo
  ai/          police, dispatch, mémoire, trafic, piétons
  gameplay/    contrats, préparation, fuite, score, économie
  render/      caméra, lumières, effets, qualité
  audio/       moteur, pneus, sirènes, radio
  input/       clavier, manette, tactile
  ui/          HUD, menus, traductions
  platform/    interface commune, adaptateurs Poki, CrazyGames, local
  save/        sauvegarde versionnée
tests/
```

La logique de jeu ne doit jamais dépendre directement de Three.js ou d'un SDK.

## 4. Boucle de jeu

**Contrat → Préparation → Attente → Fuite → Disparition → Planque → Résultat → Garage**

Une partie dure de 3 à 5 minutes.

1. **Contrat :** choix parmi 3, avec gain, risque, heure et météo.
2. **Préparation (30 s environ) :** le joueur voit la carte, place sa voiture parmi 3 positions, choisit une planque parmi 3 et prend 2 atouts maximum.
3. **Attente (8 à 15 s) :** moteur tournant devant la cible. La radio de police grésille et l'équipe sort. Une impulsion d'accélérateur au bon moment améliore légèrement le départ.
4. **Fuite :** semer la police.
5. **Disparition :** casser la ligne de vue, puis quitter la zone de recherche sans se faire remarquer.
6. **Planque :** entrer dans la zone d'arrivée sans être poursuivi. Si la police est encore en poursuite, la planque refuse l'entrée.
7. **Résultat :** gains, dégâts, trajet sur la carte, et ce que la police a appris.
8. **Garage :** réparer, améliorer, choisir le prochain contrat.

### Première partie

Aucun menu. Le joueur arrive au volant, l'équipe monte, une flèche indique d'accélérer. Il doit conduire en moins de 10 secondes après le chargement. Ce premier contrat enseigne dans l'ordre : accélérer, tourner, frein à main, casser la ligne de vue, planque. Une seule aide visuelle à la fois. La préparation apparaît au 2e contrat et la mémoire de la police est expliquée au 3e.

## 5. Conduite

C'est la partie la plus importante. La sensation visée : réaliste mais accessible, comme une berline un peu vieille que l'on apprend à maîtriser.

### Modèle

- Châssis en corps rigide, avec centre de masse bas et réglable.
- 4 suspensions par raycast : ressort, amortisseur, course limitée.
- Force de pneu par roue : glissement longitudinal et latéral, courbe avec pic puis perte progressive, limitée par le cercle d'adhérence.
- Transfert de charge issu des forces de suspension, pas simulé par une animation.
- Moteur avec courbe de couple, boîte automatique à 5 rapports, frein moteur et frein à main arrière.
- Traînée aérodynamique et résistance au roulement.
- Aides réglables : ABS, antipatinage et aide au contrebraquage. Actives par défaut, discrètes.
- Angle de braquage maximal réduit avec la vitesse, et lissage de la direction au clavier.
- À très basse vitesse, évite la division par zéro dans le calcul du glissement et les tremblements à l'arrêt.

### Voiture de départ : berline fictive « Marlo 90 »

| Paramètre | Valeur initiale |
|---|---|
| Masse | 1 250 kg |
| Puissance | 88 kW |
| Transmission | Propulsion |
| 0 à 100 km/h | 9 à 11 s |
| Vitesse maximale | 185 à 195 km/h |
| Freinage 100 à 0, sec | 38 à 44 m |
| Freinage 100 à 0, pluie | 54 à 64 m |

Ces chiffres sont des cibles à mesurer par des tests automatiques. Ajuste les paramètres internes pour les atteindre.

Adhérence de départ : asphalte sec 1,0 ; asphalte mouillé 0,7 ; pavés secs 0,85 ; herbe 0,5.

### Dégâts

- 4 zones : avant, arrière, gauche, droite. Plus l'état du moteur et des pneus.
- Dégâts selon l'impulsion du choc, avec un seuil qui ignore les frottements légers.
- Effets progressifs : puissance réduite, direction qui tire, fumée, phare cassé. Jamais de perte de contrôle aléatoire.
- Déformation visuelle simple des sommets proches de l'impact, limitée et réinitialisable.
- Moteur à 0 % : la voiture continue 20 secondes au ralenti, puis s'arrête.

### Caméra

- Poursuite avec ressort amorti, qui regarde légèrement dans le virage.
- Champ de vision de 60° à 72° selon la vitesse.
- Ne traverse jamais les bâtiments. Regard arrière disponible.
- Tremblements faibles et désactivables.

## 6. Police

### Principe d'équité

La police utilise seulement ce qu'elle voit, entend ou a appris. Elle ne connaît jamais la position du joueur par magie. Aucune unité n'apparaît ou ne se téléporte dans le champ de vision du joueur, ni à moins de 120 m de lui.

### États d'une unité

`Patrouille → Alerte → Poursuite → Recherche → Retour`, plus `Barrage`.

- **Détection :** jusqu'à 90 m, cône de 120°, ligne de vue vérifiée par raycast. À moins de 15 m, détection dans toutes les directions si la vue est dégagée.
- **Modificateurs :** nuit −25 %, pluie −20 %, phares du joueur éteints la nuit −30 %. Ils se multiplient.
- **Perte de vue :** la dernière position et la direction connues sont transmises au dispatch.
- **Recherche :** zone de 80 m de rayon, qui grandit de 4 m/s jusqu'à 260 m. Les unités fouillent les intersections probables.
- **Réussite :** le joueur sème la police s'il reste hors de vue 12 s **et** quitte la zone. S'il ne la quitte pas, la recherche s'arrête après 45 s sans contact.
- **Contact pendant la recherche :** retour immédiat en poursuite.

### Niveaux d'alerte

| Niveau | Unités actives | Tactiques | Montée |
|---|---|---|---|
| 1 | 2 | Suivre | Départ |
| 2 | 4 | Encercler, couper les rues parallèles | 45 s de poursuite cumulée ou choc violent avec la police |
| 3 | 6 | Barrages, herses, contact coordonné | 110 s de poursuite cumulée |

Rôles distribués par le dispatch : poursuivant, intercepteur, bloqueur. Deux unités ne visent pas le même point. Un barrage laisse toujours une issue praticable, est placé à 150 m au moins et est annoncé par la radio et par des gyrophares visibles.

### Arrestation

Vitesse sous 5 km/h, avec au moins 2 unités à moins de 6 m pendant 3 secondes. Une jauge visible se remplit et redescend si le joueur se dégage. À une seule unité, le remplissage prend 5 secondes.

### Mémoire de la police

C'est la mécanique signature.

- La ville est un graphe : intersections et segments.
- Chaque segment a une valeur `memoire` entre 0 et 1.
- Pendant une poursuite, à la première fois où le joueur prend un segment **sous les yeux de la police**, ajoute 0,25 à ce segment, avec un maximum de 1.
- Après chaque contrat, toutes les valeurs sont multipliées par 0,7. Fais d'abord les ajouts, puis la baisse.
- Le score d'un emplacement de barrage est : `0,5 × trajet probable + 0,35 × mémoire + 0,15 × aléatoire`, chaque terme étant entre 0 et 1.
- Même logique pour les patrouilles initiales, avec au plus la moitié des unités placées grâce à la mémoire.
- Une planque utilisée 2 fois de suite est surveillée au contrat suivant, et l'écran de préparation le signale.
- L'écran de résultat affiche les 3 segments les plus mémorisés. L'écran de préparation affiche une carte de chaleur.

Le joueur doit pouvoir comprendre, déjouer et même exploiter cette mémoire, par exemple en montrant volontairement un faux itinéraire.

## 7. Ville

Un seul quartier, soigné et mémorisable : **Port-Salin**, ville portuaire fictive.

- Environ 1,2 × 1,2 km, générée avec une graine fixe afin que le joueur puisse l'apprendre.
- 5 zones : centre d'affaires, vieux quartier aux ruelles étroites, port et entrepôts, résidentiel en pente, boulevard côtier.
- Hiérarchie : boulevard à 4 voies, rues à 2 voies, ruelles à une voiture, 2 parkings couverts, 1 tunnel, 1 pont, 1 chantier.
- Au moins 12 raccourcis, chacun avec un risque clair.
- Chaque intersection a au moins 2 sorties, sauf des impasses signalées par un panneau.
- Repères visibles de loin : grue du port, phare, tour de verre, clocher.
- Graphe routier validé par test : connexe, segments sans superposition imprévue, planques accessibles.

### Trafic et piétons

- 25 véhicules civils proches sur ordinateur, 12 sur mobile, recyclés hors champ.
- Ils respectent voies et feux, freinent devant un obstacle et s'écartent aux sirènes avec un temps de réaction.
- Les piétons marchent sur les trottoirs et plongent toujours hors de la trajectoire. Ils ne peuvent pas être blessés.

### Météo et heure

Jour, crépuscule, nuit, et pluie en option. La pluie change réellement l'adhérence, la visibilité, le son et les reflets.

## 8. Contrats, atouts et progression

### Contrats

6 contrats écrits, puis des contrats générés sans fin :

1. **Bijouterie Orsel :** jour, sec, tutoriel.
2. **Bureau de change :** centre dense, préparation débloquée.
3. **Entrepôt 14 :** port, nuit, mémoire expliquée.
4. **Galerie Vauclair :** objet fragile, les chocs réduisent le gain.
5. **Fourgon du boulevard :** pluie, départ avec alerte niveau 2.
6. **Banque du Phare :** nuit, pluie, montée rapide au niveau 3.

Les contrats générés combinent lieu, heure, météo, contrainte et objectif bonus. La difficulté augmente jusqu'à un plafond.

### Atouts

- **Voiture relais :** cachée à un endroit choisi. Y entrer hors de vue remet l'alerte au niveau 1.
- **Scanner :** affiche les barrages 5 s plus tôt.
- **Portail ouvert :** un raccourci privé devient praticable et se referme derrière le joueur.
- **Fausse alerte :** retarde de 20 s l'arrivée des renforts.
- **Fausses plaques :** réduit la distance de détection de 25 % pendant la recherche seulement.

### Voitures fictives

| Voiture | Prix | Caractère |
|---|---|---|
| Marlo 90 | Offerte | Équilibrée, propulsion |
| Pico RS | 12 000 | Petite, traction, idéale en ruelle |
| Bastion | 22 000 | Lourde, résiste aux chocs, freine mal |
| Vesper GT | 40 000 | Rapide, exigeante, facilement repérable |

5 améliorations à 3 niveaux : moteur, freins, pneus, suspension, renforts. Chaque niveau change la physique, pas seulement une barre.

### Économie

- Gain de base : 2 500 pour le premier contrat, jusqu'à 9 000 pour le sixième.
- Bonus : +20 % sans dégâts importants, +20 % sans atteindre le niveau 3, +15 % sur un itinéraire peu mémorisé.
- Réparation plafonnée à 25 % du gain. Un échec ne fait jamais descendre l'argent sous 0 et laisse toujours une voiture utilisable.
- Première voiture achetable après 3 à 5 contrats réussis. Vérifie-le par une simulation.

## 9. Commandes

| Action | Clavier | Manette | Tactile |
|---|---|---|---|
| Accélérer | W / Z / ↑ | Gâchette droite | Pédale droite |
| Freiner, reculer | S / ↓ | Gâchette gauche | Pédale gauche |
| Tourner | A / Q / D / ← → | Stick gauche | Volant ou deux flèches |
| Frein à main | Espace | A | Bouton |
| Phares | L | Y | Bouton |
| Regard arrière | C | Stick droit pressé | Bouton |
| Pause | Échap | Start | Bouton |

- Utilise `event.code` pour que les positions soient les mêmes en AZERTY et QWERTY, et affiche la bonne lettre selon la langue choisie, modifiable dans les options.
- Les flèches et Espace ne doivent jamais faire défiler la page.
- Tactile : multi-touch, zones d'au moins 48 px, marges de sécurité des écrans à encoche.
- La fenêtre du jeu peut perdre le focus dans une iframe : relâche alors toutes les commandes.

## 10. Image et son

### Direction artistique

Polar portuaire contemporain, réaliste mais stylisé. Asphalte humide, sodium orangé, cyan froid des enseignes, gyrophares rouges et bleus. Pas de look néon violet générique.

- Géométrie et textures créées en code, avec des proportions crédibles. Aucune ressource externe sans licence vérifiée et notée dans `CREDITS.md`.
- Voitures avec silhouettes distinctes, vitres, feux fonctionnels, jantes et suspension visible. Pas de simples boîtes.
- Façades variées par zone, avec fenêtres éclairées, trottoirs, marquages, mobilier urbain.
- Une lumière principale avec ombres. Les phares et lampadaires lointains utilisent des effets peu coûteux.
- Effets : fumée de pneus, traces, éclaboussures, étincelles, légère vapeur moteur.
- Aucune marque, plaque, enseigne ou police réelle.

### HUD

Vitesse, état de la voiture, niveau d'alerte, mini-carte orientée, statut `REPÉRÉ / RECHERCHÉ / DISPARU`. Rien d'autre en permanence. Les informations essentielles ne reposent jamais sur la couleur seule.

### Son

Synthétisé avec Web Audio : moteur lié au régime et à la charge, pneus liés au glissement, choc selon l'impulsion, vent, pluie, sirènes spatialisées avec effet Doppler léger. Musique adaptative en 3 couches selon la tension. Radio de police en textes courts, avec bruitage. Le contexte audio démarre après un geste du joueur. Volumes séparés pour musique, effets et sirènes.

## 11. Plateformes

Crée une interface `Platform` unique avec trois adaptateurs : `local`, `poki`, `crazygames`. Fais trois builds : `npm run build:local`, `build:poki`, `build:crazygames`. Si le SDK échoue ou est bloqué, le jeu reste entièrement jouable.

**Avant de coder cette partie, relis la documentation officielle, car les règles changent :**

- https://sdk.poki.com/new-requirements
- https://sdk.poki.com/html5.html
- https://docs.crazygames.com/requirements/intro/
- https://docs.crazygames.com/requirements/technical/
- https://docs.crazygames.com/sdk/intro/

Règles relevées le 29 décembre 2026 :

| Sujet | Poki | CrazyGames |
|---|---|---|
| Téléchargement initial | Moins de 8 Mo | 50 Mo maximum, 20 Mo pour l'accueil mobile |
| Taille totale | À vérifier | 250 Mo et 1 500 fichiers maximum |
| Appareils | Ordinateur, mobile et tablette | Doit rester fluide sur un Chromebook avec 4 Go de RAM |
| Requêtes externes | Bloquées par défaut | Chemins relatifs obligatoires |
| Public | Règles de contenu à vérifier | PEGI 12 |

**Objectif interne : moins de 6 Mo compressés au premier chargement**, ce qui respecte les deux.

- `gameplayStart` à la première action du joueur, `gameplayStop` à toute interruption. Jamais deux fois le même événement de suite : protège-le par une machine à états.
- Publicités seulement pendant une pause naturelle, jamais pendant une fuite. Son coupé et commandes bloquées pendant la publicité.
- Publicité récompensée toujours facultative : doubler un gain **ou** réparer gratuitement. Une seule récompense par action, et rien si la vidéo n'est pas terminée.
- Sur l'écran de résultat, un bouton « Continuer » vert, au moins aussi grand que le bouton récompensé et placé à côté ou au-dessus. Le bouton récompensé n'est pas vert et porte une icône vidéo.
- Pas de minuterie publicitaire interne, pas de message si un bloqueur est détecté, pas de lien sortant, pas d'achat intégré.
- Sur CrazyGames, les publicités sont désactivées pendant le lancement « Basic » : le jeu doit fonctionner sans elles.

## 12. Contenu, langues et sauvegarde

- Aucun sang, aucune arme utilisée par le joueur, aucun blessé. Les policiers sortent indemnes de leurs voitures.
- Ton de film de braquage, sans explication de méthodes criminelles réelles.
- Français et anglais complets, dans des fichiers de traduction. L'interface supporte des textes 40 % plus longs.
- Sauvegarde automatique après chaque résultat et chaque achat, versionnée, avec validation et migration.
- Accès au stockage dans un `try/catch` : si le stockage est indisponible, le jeu marche et prévient que la progression ne sera pas gardée.
- Options : qualité, volumes, langue, unités, sensibilité, aides à la conduite, tremblements, effets de flash réduits.

## 13. Performances

| Mesure | Ordinateur modeste | Mobile milieu de gamme |
|---|---|---|
| Objectif | 60 images/s | 60, avec minimum stable de 30 |
| Appels de rendu | 200 maximum | 120 maximum |
| Triangles visibles | 500 000 maximum | 200 000 maximum |
| Pixel ratio | 1,5 maximum | 1 par défaut |

- Géométrie statique fusionnée par secteur, instances pour les objets répétés, niveaux de détail.
- Qualité automatique avec délai pour éviter les changements incessants. Baisse dans l'ordre : résolution, ombres, particules, distance, trafic. Ne réduis jamais la fréquence physique.
- Libère géométries, textures et corps physiques lors des recommencements.
- La perte du contexte WebGL est gérée avec un message et une reprise propre.

## 14. Phases et critères de validation

### Phase 1 : conduite
Piste d'essai, voiture, caméra, commandes, HUD minimal.
**Validé si :** les mesures de la section 5 sont atteintes par test, la voiture ne tremble pas à l'arrêt, ne traverse pas un mur à 190 km/h et ne bascule pas dans un virage normal.

### Phase 2 : première fuite jouable
Port-Salin, une voiture, police à 3 niveaux, perte de vue, arrestation, planque, victoire et défaite.
**Validé si :** 10 fuites simulées se terminent toutes par une victoire ou une défaite, sans blocage ni erreur, et au moins une de chaque est obtenue en jeu ou par scénario de test.

### Phase 3 : la boucle complète
Contrats, préparation, atouts, mémoire, garage, économie, sauvegarde, tutoriel.
**Validé si :** on peut enchaîner les 6 contrats, recharger la page et retrouver sa progression.

### Phase 4 : qualité
Trafic, piétons, météo, dégâts visibles, son, effets, tactile, manette, traductions.
**Validé si :** l'interface est utilisable à 640×360, 1031×580, 1920×1080 et sur un téléphone en paysage. En portrait, affiche une demande de rotation.

### Phase 5 : publication
Adaptateurs, optimisation, builds, README, vignette et description du jeu.
**Validé si :** les trois builds se lancent, le poids initial est mesuré et aucune requête externe imprévue n'apparaît.

## 15. Tests et vérifications

**Tests unitaires :** courbe de pneu, graphe routier, détection, transitions de la police, mémoire (ajout, maximum, baisse, ordre), économie, sauvegarde corrompue, événements SDK non dupliqués.

**Tests dans le navigateur :** démarrage, conduite, pause, défaite, victoire, achat, rechargement, redimensionnement, perte de focus, tactile, stockage bloqué, SDK bloqué.

**Pilote automatique :** en mode développement seulement, crée un bot qui conduit sur le graphe. Lance 50 fuites avec des graines différentes et rapporte taux de réussite, durée, blocages et erreurs. Vise un résultat équilibré, mais rappelle que le bot ne remplace pas un joueur humain.

**Contrôle visuel :** prends des captures en jour, nuit, pluie, barrage, garage et mobile. **Regarde réellement chaque image**, liste ses défauts, corrige-les, puis reprends les captures.

**Longue durée :** 20 recommencements de suite, sans hausse continue de la mémoire ni du nombre de corps physiques.

Les images par seconde mesurées dans un navigateur sans carte graphique ne prouvent rien : indique les limites de tes mesures et ce que je dois tester sur de vrais appareils.

Le build final ne contient ni outil de triche, ni affichage de débogage, ni journal inutile.

## 16. Hors périmètre

Pas de multijoueur, de sortie à pied, de tir, de monde ouvert infini, de compte utilisateur ni de serveur. N'ajoute pas de contenu avant que les critères de la phase en cours soient validés.

## 17. Livraison

À la fin, donne-moi un bilan court et honnête :

1. comment lancer le jeu ;
2. ce qui est terminé et vérifié, avec les résultats des tests ;
3. ce qui n'a pas pu être vérifié ;
4. les défauts connus ;
5. les 3 réglages à essayer en premier pour changer la sensation de conduite.

Avant ce bilan, relis ce fichier section par section, compare-le au jeu et corrige les écarts.

**Commence maintenant : inspecte le dossier, écris `PLAN.md`, puis réalise la phase 1.**
