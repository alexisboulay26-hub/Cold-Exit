# Cold Exit : plan de travail

> « La police apprend tes itinéraires. Change de plan ou fais-toi prendre. »

## Principe d'architecture

Une seule règle structure tout : **la simulation ne connaît ni Three.js, ni le DOM, ni un SDK.**

```
              commandes (clavier, manette, tactile, bot)
                               │
                               ▼
  config/ ──►  SIMULATION  (TypeScript + Rapier, pas fixe 1/60 s, graine fixe)
               physics/ · world/ · ai/ · gameplay/ · core/
                               │  état + événements typés
          ┌────────────────────┼───────────────────┐
          ▼                    ▼                   ▼
       render/               audio/               ui/
     (Three.js)           (Web Audio)        (HTML/CSS)
                               │
                               ▼
                    platform/ (local, poki, crazygames)
```

Conséquence pratique : la même simulation tourne dans le navigateur, dans Vitest et dans le pilote
automatique (Node, sans affichage). Les mesures de conduite et les 50 fuites sont donc de vrais
passages dans le moteur du jeu, pas des approximations.

| Dossier | Rôle |
|---|---|
| `src/config/` | Tous les réglages : véhicules, police, contrats, économie, météo, qualité, ville |
| `src/core/` | Boucle à pas fixe, machine à états, événements, aléatoire à graine |
| `src/physics/` | Monde Rapier, véhicule (suspension, pneus, moteur, boîte), dégâts |
| `src/world/` | Port-Salin : graphe routier, îlots, bâtiments, raccourcis, colliders |
| `src/ai/` | Police, dispatch, perception, mémoire, trafic, piétons, bot de test |
| `src/gameplay/` | Contrat, préparation, fuite, score, économie, tutoriel |
| `src/render/` | Ville, voitures, lumières, météo, effets, caméra, qualité automatique |
| `src/audio/` | Moteur, pneus, chocs, sirènes, pluie, musique en 3 couches |
| `src/input/` | Clavier (`event.code`), manette, tactile |
| `src/ui/` | HUD, menus, carte, traductions fr/en |
| `src/platform/` | Interface commune et trois adaptateurs |
| `src/save/` | Sauvegarde versionnée, validée, migrée |
| `tests/unit`, `tests/sim`, `tests/e2e` | Logique, simulation physique, navigateur |
| `tools/` | Captures, bot, mesure du poids des builds |

## Risques et parades

| Risque | Parade |
|---|---|
| Pneus raides instables à 60 Hz | Sous-pas internes au véhicule, modèle à déflexion (tient l'arrêt sans trembler) |
| Traverser un mur à 190 km/h | Murs épais, CCD sur les voitures, test dédié |
| Ville belle mais trop coûteuse | Géométrie fusionnée par secteur, une matière par famille, lampadaires cuits dans une carte de lumière |
| Police injuste ou bête | Perception testée isolément, aucune lecture de la position réelle, apparition contrôlée |
| Blocages de l'IA | Détection de blocage, marche arrière, bot sur 50 graines |
| Pas de carte graphique ici | Je mesure appels de rendu, triangles et temps CPU ; les images/s restent à tester sur de vrais appareils |
| SDK bloqué ou absent | Toute la plateforme passe par une interface qui ne lève jamais d'erreur |

## Étapes

1. **Conduite** : piste d'essai, voiture, caméra, commandes, HUD minimal, mesures automatiques.
2. **Première fuite** : Port-Salin, police à 3 niveaux, perte de vue, arrestation, planque.
3. **Boucle complète** : contrats, préparation, atouts, mémoire, garage, économie, sauvegarde, tutoriel.
4. **Qualité** : trafic, piétons, météo, dégâts visibles, son, effets, tactile, manette, traductions.
5. **Publication** : adaptateurs, optimisation, trois builds, README, vignette, description.

Un commit local par phase, aucune publication en ligne. Les choix non précisés par le cahier des
charges sont notés dans `DECISIONS.md`.
