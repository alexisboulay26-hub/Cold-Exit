# Règles des plateformes, relevées dans la documentation officielle le 29/12/2026

Pages lues : `developers.poki.com/guide/` (requirements-quality, sdk-html5, sdk-overview,
content-player-safety, external-resources-policy, localization, game-thumbnail, your-game-page,
web-engine, web-fit-test) et `docs.crazygames.com` (requirements : intro, technical, gameplay, ads,
quality ; sdk : intro, video-ads, game, data, user ; resources : crazygames-app).
`sdk.poki.com` redirige maintenant vers `developers.poki.com`.

## Poki

- Script : `https://game-cdn.poki.com/scripts/v2/poki-sdk.js`, puis `PokiSDK.init()`. En cas d'échec, lancer le jeu quand même.
- Ordre : `gameLoadingFinished()` → `gameplayStart()` à la **première action du joueur** (pas au chargement).
- `gameplayStop()` à toute interruption. Jamais deux fois le même événement de suite. Aucun événement pendant une vidéo.
- `commercialBreak()` **uniquement quand le joueur repart vers le jeu** (fin de pause, « contrat suivant »).
  Interdit quand il quitte le jeu vers un menu. Séquence : `gameplayStop → commercialBreak → gameplayStart`.
- `rewardedBreak()` résout `true` si la vidéo a été vue : récompense seulement dans ce cas.
- Boutons : un bouton normal toujours présent, affiché en même temps, au moins aussi grand, à côté ou au-dessus.
  Bouton récompensé jamais vert, avec icône vidéo. Confirmation visible de la récompense.
- Pas de minuterie publicitaire interne, pas de message sur les bloqueurs, pas de lien sortant, pas d'écran de marque.
- Taille : téléchargement initial 5 Mo maximum conseillé, **8 Mo au total**. Plus de 10 s de chargement fait fuir.
- 16:9 : 640×360, 836×470, 1031×580. Bureau, mobile et tablette. Commandes tactiles **imposées sur tablette**.
- `PokiSDK.getDeviceInfo().category` (`mobile`, `tablet`, `desktop`) et `PokiSDK.getLanguage()` (`fr`, `en`…).
- Aucune requête externe. Stockage local dans un `try/catch` (navigation privée).
- Empêcher flèches, espace et molette de faire défiler la page. Échap ou espace pour la pause.
- La « pastille Poki » occupe le bord gauche sur mobile : 46×62 px, à 24 px du haut par défaut (`movePill(pourcentage, px)`).
- Contenu pour tous les âges : pas de violence graphique, de jeu d'argent, d'alcool.
- Vignette : carré plein cadre d'au moins 628×628, **sans texte ni bordure**, sujet unique, pas de couleur proche de `#83FFE7`.
  Vignette animée (plus tard) : mp4 carré 1080×1080, 50 images/s ou plus, 4 à 6 s, muette.

## CrazyGames

- Script : `https://sdk.crazygames.com/crazygames-sdk-v3.js`, puis `await window.CrazyGames.SDK.init()`.
  Types officiels : `https://sdk.crazygames.com/crazygames-sdk-v3.d.ts`.
- `SDK.environment` : `local`, `crazygames` ou `disabled`. En `disabled`, tout appel lève une erreur : ne rien appeler.
- `SDK.game` : `loadingStart/Stop`, `gameplayStart/Stop`, `settings.muteAudio` (prioritaire sur nos réglages) et
  `addSettingsChangeListener`, `reportGameCompletedPercentage(0..100)`, `happytime()` (rare).
- `SDK.ad.requestAd('midgame' | 'rewarded', { adStarted, adFinished, adError })` : les trois fonctions sont obligatoires.
  Couper le son **au début de la publicité**, pas à la demande. Bloquer l'interface dès la demande.
  `adError` (`adsDisabled`, `unfilled`, `adblock`, `adCooldown`, `other`) : continuer sans récompense.
- Lancement « Basic » : publicités désactivées. **Aucun bouton récompensé sans effet** : il faut le masquer.
- `SDK.data` (même API que `localStorage`) pour la progression, à utiliser à la place du stockage local.
- `SDK.user.systemInfo` : `locale` et `device.type` (`desktop`, `tablet`, `mobile`). Ne pas deviner le tactile avec `ontouchstart`.
- Langue du joueur, sinon anglais. Texte d'au moins 11 px à 800×450. Formats : de 800×450 à 1920×1080.
- **Pas de bouton plein écran**, pas de promotion croisée, chemins relatifs, PEGI 12.
- Nouveau joueur directement dans le jeu (un clic au plus).
- Marges d'écran : variables CSS `--safe-area-inset-*` posées par le SDK, au lieu de `env()`.
- iOS : relancer l'`AudioContext` sur un `touchend` après une interruption.
- 50 Mo au premier chargement (20 pour l'accueil mobile), 250 Mo et 1 500 fichiers au total, fluide sur Chromebook 4 Go.
