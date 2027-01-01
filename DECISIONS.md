# Décisions

Choix faits quand le cahier des charges laissait une liberté. Le plus simple d'abord, noté ici.

## Général

- **Dossier `cold-exit/`.** La racine du dépôt sert déjà un autre jeu (« Last Lap »), avec son propre
  `index.html`, publié par GitHub Pages. Cold Exit vit dans un sous-dossier autonome. Aucun fichier
  existant n'a été modifié ni supprimé.
- **En ligne : le code et le jeu, à chaque mise à jour.** Le code est dans la branche `main` du dépôt GitHub
  « Cold-Exit », et le jeu construit (`dist/local`) dans sa branche `gh-pages`, que GitHub Pages sert à l'adresse
  https://alexisboulay26-hub.github.io/Cold-Exit/ (majuscules comprises).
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

## Phase 2 : première fuite

### Police

- **Alarme = « RECHERCHÉ ».** Quand l'équipe monte, la police connaît le lieu du braquage, pas la voiture.
  Une zone de recherche s'ouvre sur la cible. Un témoin appelle après 2,8 s s'il voit encore la voiture ;
  des riverains signalent ensuite une voiture qui file à plus de 54 km/h, toutes les 7 s au plus et pendant
  75 s au plus. Chaque appel envoie une patrouille sur place.
- **La première recherche dure au moins 40 s** : sans cela, il suffisait d'attendre au coin de la rue.
- **Le cône de 120° suit le regard.** Le policier tourne la tête (50° au plus) vers le dernier contact ou aux
  carrefours. La largeur du cône ne change jamais.
- **1,4 s de grâce** avant de passer de « REPÉRÉ » à « RECHERCHÉ », comptées dans les 12 s demandées.
- **Le poursuivant garde son élan** 6,5 s sur le trajet le plus probable après avoir perdu la voiture de vue.
- **Un choc violent s'entend** jusqu'à 65 m. Un choc de 8 000 N·s ou plus contre une voiture de police
  compte comme violent et fait monter l'alerte.
- **Après « DISPARU »**, une patrouille peut repérer la voiture de nouveau : rester discret garde un sens.
- **Barrage préparé 5 s avant d'être posé** : c'est ce délai que l'atout Scanner révèle. La herse ne crève
  que les pneus du joueur, sinon la police se piégerait elle-même.
- **Apparitions contrôlées sur 5 points**, depuis le siège et depuis la caméra, en plus des 120 m.
- **Gyrophares : 2 éclats par seconde au plus**, bien sous le seuil gênant.

### Fuite

- **Arrivée devant la porte** de la planque, à moins de 32 km/h, sans poursuite. La voiture rentre ensuite
  toute seule et le rideau se ferme. La planque refuse aussi le joueur tant que la zone de recherche la couvre.
- **Itinéraire conseillé en pointillés** sur la mini-carte, seulement quand la police ne voit pas le joueur :
  en poursuite, choisir son chemin fait partie du jeu.
- **Caméra un peu plus haute** qu'en phase 1, pour lire la chaussée par-dessus le toit.
- **Le trajet du résultat double la couleur par un motif** : trait plein (libre), tirets (recherché),
  points (repéré).

### Ville et rendu

- **Port-Salin est dessiné à la main** (environ 25 km de rues, 185 carrefours) : on peut l'apprendre. La graine ne
  sert qu'aux façades et au mobilier.
- **Trois niveaux de détail et ombres simplifiées.** Les ombres sont dessinées par des formes dédiées, moins
  coûteuses ; les petits objets n'en portent que près du joueur.
- **Reflets séparés** pour les voitures et pour la chaussée mouillée, afin d'éviter des taches colorées.
- **Outils de capture autonomes** : chacun ouvre son serveur et son navigateur, puis les ferme.

## Phase 3 : boucle complète

### Contrats et préparation

- **Première partie sans menu** : le jeu ouvre directement au volant tant que le premier contrat n'est pas
  réussi. Ensuite, il ouvre au garage. Échouer ne fait jamais avancer ni reculer l'histoire.
- **Un contrat écrit, deux générés** : à partir du deuxième contrat, la liste propose le prochain contrat écrit
  et deux contrats générés, plus petits. Après le sixième, les trois sont générés, difficulté plafonnée.
- **Trois postes d'attente, trois compromis** : devant la porte, attente courte mais un témoin voit la voiture ;
  au coin, attente moyenne ; à l'écart, attente longue, mais l'alarme sonne avant que l'équipe arrive.
- **Une planque utilisée deux fois de suite est surveillée** au contrat suivant : une voiture attend devant et la
  préparation l'affiche.
- **La mémoire affichée est la vraie** : la carte de chaleur, les barrages et le bilan lisent les mêmes valeurs.
  Rouler exprès dans une rue la fait donc surveiller à la place d'une autre.

### Atouts

- **Portail ouvert** : sept passages privés existent, et chaque planque a le sien, celui qui raccourcit le plus sa
  fuite. Le portail se referme derrière le joueur, jamais sur lui.
- **Voiture relais** : huit cachettes en ville ; la préparation propose les trois plus proches du lieu du contrat.
  L'échange exige d'être presque arrêté et hors de vue depuis 2 s.
- **Déblocage progressif** : Scanner et Portail ouvert dès la première préparation, puis un nouvel atout après
  chacune des trois réussites suivantes.

### Économie et voitures

- **Un choc ne coûte jamais plus qu'il ne rapporte** : la réparation est plafonnée au quart du dernier gain, et une
  voiture trop abîmée repart toujours avec un minimum de puissance.
- **Les bonus s'additionnent** sur le gain de base ; les objectifs des contrats générés s'y ajoutent.
- **Le premier achat de voiture tombe après 3 à 5 contrats réussis**, vérifié par des carrières simulées.
- **Adhérence minimale à très basse vitesse sur l'herbe** : sans elle, une voiture arrêtée dans un pré en pente ne
  repartait plus. L'effet disparaît à 47 km/h.

### Sauvegarde

- **Une seule clé, un numéro de version.** Chaque valeur lue est vérifiée une par une : une valeur absurde est
  remplacée par la valeur de départ, le reste est gardé. Un texte illisible donne une partie neuve, avec un message.
- **Le résultat est enregistré avant la scène de fin** : fermer l'onglet pendant l'arrivée ne fait rien perdre.

## Phase 4 : qualité

### Rue vivante

- **Jusqu'à 25 voitures et 34 passants, seulement autour du joueur** : ils entrent et sortent hors de vue. Un téléphone
  en simule 12 et 14. La nuit et la pluie vident un peu les trottoirs.
- **Les passants ne sont jamais touchés** : ils voient venir la voiture, plongent sur le côté et se relèvent en moins
  d'une seconde et demie. Leur corps n'existe pas pour la physique, donc aucun choc ne peut arriver.
- **La circulation s'écarte des unités et des barrages** : une voiture de police n'apparaît jamais dans une autre.

- **Les équipages se lassent** : après 2 min 30 de poursuite cumulée, la police perd peu à peu jusqu'à 40 % de son
  adresse. Sans cela, certaines fuites simulées duraient plus de 8 minutes, bien trop pour une partie courte.
- **Pas de coup de pare-chocs sous 32 km/h** : la police encercle une voiture lente. Sinon les coups répétés
  poussaient sans fin une voiture au moteur mort, qui doit s'arrêter après 20 secondes.

### Image

- **Tôle froissée par le shader** : chaque choc ajoute un creux dans une petite texture, partagé par toutes les
  voitures. Réparer efface la ligne ; rien n'est recalculé sur la carrosserie.
- **Crépuscule moins orange** : la première version noyait les façades dans une seule teinte ; le ciel reste bleu.
- **Ombres simplifiées** : les passants ont une silhouette d'ombre sept fois plus légère que leur modèle.
- **Lanternes seulement sur un mur** ; au bord d'une place sans façade, c'est un lampadaire.

### Son

- **Tout est calculé par le jeu** : aucun fichier audio. Si le navigateur refuse le son, le jeu
  continue en silence, sans message.
- **Trois couches de musique** se superposent selon la tension : rouler, être cherché, être poursuivi.

### Commandes et écrans

- **Le jeu suit le dernier appareil utilisé** : toucher l'écran, une touche ou la manette change les aides affichées.
- **Volant tactile par défaut**, flèches en option. Toutes les zones tactiles font au moins 48 pixels.
- **Fenêtre plus haute que large** : la partie se met en pause et demande de tourner l'appareil.
- **Qualité automatique** : résolution, ombres, particules, distance, trafic baissent dans cet ordre. Le changement de
  niveau attend la fin d'une fuite, car il ferait sauter l'image. La physique ne change jamais.
- **Textes allongés de 40 % vérifiés par un test** sur tous les écrans, de 640×360 à 1920×1080, dans les deux langues.

## Phase 5 : publication

### Portails

- **Le jeu ne parle jamais directement à un SDK.** Il dit ce qui se passe (« le joueur conduit », « il s'arrête ») à
  une machine à états, qui en tire des événements jamais doublés, jamais envoyés pendant une vidéo, et rattrape son
  retard si le portail répond tard.
- **Le démarrage n'attend pas le portail plus de 4 secondes.** Un SDK bloqué échoue tout de suite, donc sans attente.
- **`gameplayStart` part au premier appui sur une commande de conduite**, y compris après une pause.
- **Changement d'onglet** : Poki reçoit `gameplayStop` tout de suite. CrazyGames demande de ne rien envoyer dans ce
  cas ; il le reçoit quand le joueur revient et voit l'écran de pause.
- **Sauvegarde CrazyGames** : module `data` du portail, avec une copie dans le navigateur pour les jours où le SDK est
  bloqué. Si le module n'a pas été choisi à l'envoi, le jeu garde le stockage du navigateur.

### Publicité

- **Seulement entre deux fuites**, sur « En place » et « Recommencer ». Pas à la reprise d'une pause, alors que Poki le
  permet : la fuite est en cours, le cahier des charges l'interdit.
- **Aucune publicité avant le premier contrat réussi**, aucune juste après une vidéo choisie par le joueur.
- **Vidéo facultative** : doubler le gain après une réussite, ou réparer la voiture après un échec si elle est bien
  abîmée. Proposée à partir du deuxième contrat réussi, puis absente pendant deux résultats après avoir servi :
  CrazyGames demande qu'elle reste rare, et le cahier des charges interdit toute minuterie.
- **CrazyGames ne montre le bouton qu'après une première publicité acceptée** : pendant le lancement « Basic », les
  publicités sont coupées et un bouton sans effet serait refusé.
- **Une vidéo qui ne démarre pas** rend la main au bout de 8 secondes. Si elle arrive quand même plus tard, le jeu se
  met en pause, et la récompense est versée si elle va au bout.
- **Le build autonome n'a ni publicité, ni bouton vidéo.**

### Solidité

- **Affichage 3D perdu** (carte graphique saturée, veille) : le jeu se met en pause, prévient, puis reprend quand le
  navigateur rend l'affichage. Au-delà de 4 secondes, il propose de relancer ; la progression est déjà enregistrée.
- **Textes d'au moins 11 pixels** dès 800×450, demandé par CrazyGames et vérifié par un test.
- **Enseignes à fond clair** moins lumineuses la nuit : leur texte disparaissait dans l'éclat.
- **Un fichier `licences.txt` accompagne chaque build** : les licences des polices et des bibliothèques l'exigent.

### Poids

- 2,1 Mo compressés au premier chargement, pour un objectif de 6 Mo : pas de découpage en plusieurs téléchargements,
  qui n'aurait fait qu'ajouter une attente. Tout est chargé avant de jouer.

## Relecture finale

Défauts trouvés en simulant 100 fuites, puis corrigés.

- **L'alerte retombe d'un niveau quand la police est semée**, et les voitures en trop rentrent hors de vue. Le cahier
  des charges ne dit rien de ce moment. Avant, un joueur retrouvé près de sa planque reprenait six voitures d'un coup.
- **Un moteur mort freine la voiture** : elle s'arrêtait à peine en roue libre, parfois après plus d'une minute.
- **On peut pousser une voiture civile accidentée** : en travers d'une ruelle, elle faisait un mur. Ses roues tournent
  un peu, et l'antipatinage laisse forcer une voiture qui n'avance plus.
- **Les gyrophares n'inondent plus la rue de rouge** : sur sol mouillé, une lumière placée derrière la caméra se
  reflétait devant elle. Leur lumière est aussi plus faible, surtout quand plusieurs voitures sont proches.
- **À l'arrivée, la caméra reste au-dessus de la chaussée** : dans le vieux quartier, le store d'une boutique barrait
  l'image. Les neuf planques ont été vérifiées.
- **Tous les réglages de la police, du trafic et des contrats sont dans `src/config/`.** Restent dans le code les
  marges de géométrie (épaisseurs, arrondis, tolérances), qui ne changent pas la façon de jouer.

## Fluidité et son, deuxième passe

### Fluidité

- **Budget de pixels plutôt que simple division** : chaque niveau de qualité a un nombre maximal de millions de pixels.
  Un écran 4K ou un téléphone très dense ne coûte donc pas plus cher qu'un écran ordinaire.
- **Essai de la machine pendant le chargement** : quelques images sont mesurées avant de choisir le niveau
  automatique. Une machine faible ne commence plus par une fuite saccadée.
- **Tout est préparé avant de jouer** : programmes graphiques, textures et voitures passent une fois à l'écran pendant
  le chargement. Les bâtiments, eux, suivent le joueur (voir « Fond blanc sur téléphone »).
- **Paliers de secours** : si le niveau bas ne suffit pas, les ombres portées s'éteignent, puis l'image perd en
  finesse par étapes. Un plancher de 110 000 pixels garde la route lisible.
- **La qualité ne monte que si la marge est réelle** : un écran bloqué à 30 images par seconde est reconnu, et une
  hausse ratée est annulée d'un seul cran.
- **La simulation reste à 60 pas par seconde** sur toutes les machines : 50 fuites rejouées sont identiques à avant.
- **Option « Images par seconde »**, coupée par défaut : elle affiche la cadence réelle sur l'appareil du joueur.
- **Écrans de 320 pixels de haut** : la barre d'adresse d'un téléphone couché mange souvent la hauteur. Tous les menus
  tiennent maintenant dans 568×320, et un test le vérifie.

### Son

- **Les sons sont calculés dans un fil séparé** dès le début du chargement. Avant, ils bloquaient l'affichage
  plusieurs secondes au premier geste, et le son hachait en même temps que l'image. Si le navigateur refuse ce fil,
  le calcul se fait par petits morceaux dans le jeu.
- **Réserve audio plus large** (45 ms sur ordinateur, 85 ms sur écran tactile) : une image en retard ne coupe plus le
  son. Le retard reste trop court pour gêner la conduite.
- **Le moteur est refait** : bruits d'échappement successifs, résonances du tuyau, six régimes par voiture, boucles qui
  tournent ensemble. Il n'y a plus de trou au changement de régime ni de vibration quand deux boucles se croisent.
- **Sirènes plus rondes et moins nombreuses** : trois au plus (deux sur écran tactile), les plus lointaines en retrait.
  Elles couvraient tout le reste, dans la zone la plus fatigante pour l'oreille.
- **Musique plus longue** : 16 mesures pour la couche calme, 8 pour les deux autres, avec salle et écho.
- **Chaque son court entre et sort en fondu**, douze au plus en même temps. Le klaxon était coupé net.

## Grande mise à jour : carte, physique, progression, commandes

### Carte

- **Trois quartiers autour de la vieille ville** : le Faubourg Nord, le Val et Les Hauts. Ils ajoutent dix cibles et
  neuf planques. Ils restent fermés par des barrières visibles jusqu'au niveau 3, 6 et 10, écrit sur le plan.
- **Moins de répétition** : les planques d'un contrat généré sont tirées parmi toutes celles qui sont accessibles, et les
  quatre derniers lieux joués ne reviennent pas tout de suite. Les six contrats écrits gardent leurs planques.
- **« Portail ouvert » est grisé** quand le passage privé allongerait le trajet de plus de 60 %. C'est le cas de plusieurs
  planques vues depuis les nouveaux quartiers.
- **Une voiture civile légèrement heurtée repart.** Avant, deux voitures accrochées pouvaient fermer une ruelle.

### Physique

- **Moteur, volant et embrayage séparés**, rupteur, frein moteur : le régime ne suit plus bêtement la vitesse.
- **La stabilité freine les roues une à une**, comme sur une vraie voiture, au lieu de tourner la caisse.
- **Pneus et freins chauffent**, l'équipe et le butin pèsent, l'air porte ou plaque la voiture, l'aspiration existe,
  la route a un léger relief, les flaques font flotter les pneus, un choc de côté voile une roue.
- **La conduite reste jouable** : ces effets sont dosés pour le clavier, pas pour copier une simulation de circuit.

### Progression

- **L'XP vient du taux de réussite**, sur 100 : contrat terminé 40, voiture 20, calme 15, discrétion 10, objectifs 15.
  Un contrat manqué rapporte un peu, un abandon rien.
- **25 niveaux, tous avec une récompense visible à l'avance.** Au-delà, chaque niveau paie de l'argent, sans fin.
- **29 succès permanents, deux objectifs par contrat, trois missions par jour.** Le cahier des charges refusait la
  pression quotidienne ; les missions du jour sont une demande ultérieure. Aucun compte à rebours, aucune série à
  tenir, rien de perdu si on ne joue pas.
- **Personnalisation gratuite une fois gagnée** : peintures, jantes, motifs, fumée des pneus. Elle ne change jamais
  la conduite.
- **Une ancienne partie reçoit l'XP de ses contrats déjà réussis**, et l'argent des niveaux correspondants.

### Début de partie

- **Attentes de 5, 7 et 9 secondes** au lieu de 8, 11 et 14, première fuite au bout de 3,4 secondes, scènes de fin
  plus courtes, atouts débloqués un contrat plus tôt.
- **Première voiture après 2 à 4 contrats réussis.** Le cahier disait 3 à 5 ; l'argent des niveaux accélère le début.
- **Le Faubourg Nord s'ouvre dès le premier contrat réussi.**

### Commandes et écrans

- **Le premier écran demande la langue et la direction au doigt**, déjà réglées sur l'appareil : un seul appui sur
  « Jouer » suffit. Une ancienne partie le voit une fois.
- **Deux touches par action, changées en appuyant dessus.** Échap reste toujours la pause. Une touche déjà prise
  change d'action, jamais deux actions sur la même touche.
- **Plein écran sur ordinateur** dans la version autonome seulement : les portails ont leur propre bouton.
- **Le compteur d'images par seconde est sous le plan**, à la même largeur.

## Fond blanc sur téléphone

Signalé sur un téléphone Android : le jeu tournait, mais sur un fond blanc. Ce fond est celui que Chrome affiche quand
la carte graphique lâche. Reproduit ici en tuant le processus graphique du navigateur pendant le chargement.

- **Cause la plus probable : la ville entière était dessinée en une seule image pendant le chargement**, soit 2,1 millions
  de triangles pour une limite de 200 000 sur téléphone. Elle part maintenant carré par carré, les plus proches d'abord.
- **La carte graphique ne garde que les environs** : un carré lui est envoyé 110 m avant d'être visible et repris 260 m
  plus loin. Les volumes en mémoire passent de 65 à 16 Mo en qualité basse.
- **Les données de construction de la ville sont effacées après usage** : la mémoire du jeu passe de 251 à 38 Mo.
- **Une perte pendant le chargement n'est plus ignorée.** Si l'image ne revient pas en 6 secondes, le jeu se relance seul,
  deux fois au plus, en version légère : qualité basse, sans ombres, textures réduites. Cette version passe avant le
  réglage enregistré, sauf si le joueur le change.
- **Après deux plantages rapprochés, Chrome interdit la 3D pendant deux minutes.** Le jeu le dit, attend et repart seul.
- **Jamais de blanc** : l'image est cachée tant que l'affichage est perdu, et le fond sombre de la page reste visible.
- **Après une perte en qualité automatique, le jeu baisse d'un niveau**, puis remonte s'il y a de la marge.

## Police dans toute la ville, récompenses à récupérer, difficulté

### Patrouilles ordinaires

- **Où elles sont.** De 2 à 5 voitures de police roulent dans la circulation autour du joueur, où qu'il aille : comme les voitures civiles, elles n'existent que dans un rayon de 250 m. Elles suivent les voies, les feux et les virages, et apparaissent toujours hors de vue, à plus de 120 m et à plus de 75 m l'une de l'autre.
- **Ce qui les fait réagir.** Gyrophare éteint, une voiture de police ne connaît pas la voiture recherchée. Elle ne réagit qu'à une infraction qu'elle voit pendant 0,6 s : plus de 50 km/h au compteur, feu rouge grillé (remarqué encore 2,5 s après), accident ou mobilier renversé (4 s après).
- **Qui reconnaît le joueur sans infraction.** Seulement les voitures au gyrophare allumé, appelées pour le braquage ou déjà lancées à sa poursuite, et celles qui surveillent une planque. Une fois la police semée, toutes les unités rentrent en patrouille et suivent la même règle que les patrouilles ordinaires. La consigne tient en une phrase : allumé, elle te cherche ; éteint, elle te laisse passer si tu te tiens bien.
- **Passage à la poursuite.** La patrouille devient une unité de poursuite à l'endroit et à la vitesse où elle roulait : rien n'apparaît. Deux patrouilles au plus s'ajoutent aux unités du niveau d'alerte. S'il n'y a plus de place, elle donne la position par radio.
- **Ce que voit le joueur.** Un bandeau sous le statut quand une patrouille le regarde, rouge quand elle vient de voir une infraction ; un losange blanc sur le plan ; la cause dite à la radio ; une explication sur l'écran de préparation, une seule fois.
- **Défauts corrigés au passage.** Police semée, une unité partie vérifier un bruit ne rentrait jamais en patrouille. Les trottoirs au-dessus de la rampe ouest du tunnel, un cul-de-sac de 1,9 m de large, pouvaient coincer une voiture hors d'atteinte de la police : une borne en ferme l'entrée.

### Récompenses

- Un niveau atteint met sa récompense de côté. Argent, quartier, apparence, amélioration ou avantage n'arrivent que lorsque le joueur la récupère, sur l'écran de résultat ou sur la route, une par une ou toutes ensemble.
- L'attente est annoncée sur le résultat, sur le bouton du garage (orange, avec le nombre), dans la phrase du garage et sur l'onglet de la route.
- Une partie déjà commencée garde tout ce qu'elle avait reçu. Un quartier gagné sur l'écran de résultat s'ouvre au retour au garage.

### Difficulté

- **But : 9 à 10 contrats réussis sur 12.** Une difficulté fixe ne peut pas le donner à tout le monde. La « pression » de la police, de 0 à 1, monte de 0,08 après une réussite et baisse de 0,30 après un échec (0,14 et 0,34 pendant les cinq premiers contrats). Elle se stabilise là où le joueur réussit 79 % du temps, soit 9,5 sur 12. Un abandon ne la change pas.
- **Ce qu'elle change** : vitesse de montée de l'alerte, adresse des équipages, jusqu'à deux unités de plus, temps à passer hors de vue, zone de recherche, durée d'une arrestation, répit entre deux barrages, nombre de patrouilles. Le tableau des contrats l'affiche en toutes lettres.
- **Plus dur dès le début.** Une partie neuve commence à 0,5, et les quatre premiers contrats ont été durcis. Une partie déjà commencée reprend selon ses résultats, 0,7 au plus.
- **Mesures**, avec le même pilote automatique : ancienne version 20 contrats réussis sur 23 ; pression nulle 19 sur 21 ; pression 0,5, 19 sur 36 ; pression 0,7, 4 sur 11 ; pression 1, 3 sur 24. Le niveau le plus bas vaut donc l'ancien jeu. Pression libre : 7, 8, 8 et 9 réussites sur 12. Ce pilote ne vaut pas un joueur humain : seules de vraies parties peuvent confirmer le 9 à 10 sur 12.

## Plus dur, jokers, route de 50 paliers, dix voitures

Demande du joueur : « beaucoup trop simple ». Ces choix remplacent ceux des sections précédentes quand ils se contredisent.

### Difficulté

- **Cause trouvée en mesurant : la police ne pouvait pas suivre une voiture rapide améliorée.** À pression maximale, un pilote automatique au volant d'une Vesper au maximum réussissait encore 8 fuites sur 10.
- **Les voitures de police montent en puissance avec la pression.** À fond : 1,95 fois plus de couple et 20 % d'adhérence en plus, soit le 0 à 100 d'une Ravin 4 pour les intercepteurs. Une Nocturne 12 reste plus rapide qu'eux : c'est la récompense du dernier palier.
- **Elles sont aussi plus nombreuses et plus tenaces** : jusqu'à 8 voitures au lieu de 6, trois poursuivants directs, barrages et contacts coordonnés dès l'alerte 2 à partir d'une pression de 0,6, répits plus courts, recherche plus longue et plus large, arrestation plus rapide, jusqu'à 6 patrouilles ordinaires.
- **Ce qui ne change pas** : aucune unité n'apparaît en vue ni à moins de 120 m, et une patrouille gyrophare éteint ne réagit qu'à une infraction. À pression nulle, les moyens sont ceux d'avant : un joueur en difficulté garde une police à sa portée.
- **La pression monte plus vite.** Départ à 0,25, +0,2 par réussite pendant les cinq premiers contrats, puis +0,1 ; un échec la baisse de 0,3. L'équilibre est à 75 % de réussite, soit 9 sur 12. L'effet d'une ancienne pression de 0,75 est atteint à 0,5 : la pression d'une ancienne partie est multipliée par 0,75, ce qui la laisse un peu au-dessus de sa difficulté passée.
- **Mesures**, avec le pilote automatique le plus adroit et une Vesper au maximum : pression 1, 2 réussites sur 12 (8 sur 10 avant) ; pression 0,75, aucune sur 5 sans joker, 2 sur 5 avec deux jokers et la place discrète. Avec une Marlo au maximum à pression 1 : aucune sur 6 (3 sur 10 avant). Avec une Nocturne au maximum à pression 1 : 1 sur 6. Un joueur humain fait nettement mieux que ce pilote : seules de vraies parties diront si l'équilibre est bon.

### Jokers

- **Les cinq atouts sont devenus des jokers comptés.** Chacun a sa réserve, affichée sur l'écran de préparation. Ils se choisissent avant le départ, comme avant : deux par contrat au plus, trois avec l'avantage du palier 24, un seul quand le contrat l'impose.
- **Un joker est dépensé quand la fuite commence**, et la partie est enregistrée aussitôt. « Recommencer » repart sans joker : rien n'est dépensé sans que le joueur l'ait choisi. Abandonner avant que l'équipe soit montée les rend.
- **Trois jokers au départ** (Scanner, Portail ouvert, Fausses plaques), pour les découvrir. Les autres viennent de la route (11 paliers en donnent) et des 32 succès (chacun en donne au moins un). Après le palier 50, chaque palier en donne encore un : la réserve ne peut pas s'épuiser pour de bon.
- Une ancienne partie reçoit les jokers des succès qu'elle avait déjà, et ceux des paliers déjà passés attendent sur la route.

### Route de 50 paliers

- **Rythme demandé** : 2 à 3 paliers par contrat au début, 1 après quatre contrats, un demi après dix. La courbe d'XP (`XP.curve`) a été ajustée sur des parties simulées : environ 355 XP par contrat, échecs compris. Il faut environ 85 contrats pour arriver au bout, contre une trentaine avant.
- **Nouvelles récompenses** : jokers, trois voitures et la Nocturne 12, six peintures, deux jantes et une fumée de plus, deux avantages (15 % de gain en plus, un joker rendu après chaque réussite), trois succès. Les quartiers s'ouvrent aux paliers 5, 11 et 17.
- **Une ancienne partie garde tout** : quartiers, apparences et avantages déjà obtenus sont notés à part. Son XP ne change pas, et comme chaque palier en demande moins, son palier monte. Un palier déjà passé attend de nouveau seulement s'il donne une chose que le joueur n'a pas.
- Le mot « niveau » reste réservé à l'alerte ; la route parle de « paliers ».

### Voitures

- **Six nouvelles voitures, dix au total** : Moineau (fourgonnette discrète), Lumen Taxi (discrète, propulsion), Mastoc (pick-up lourd), Ravin 4 (rallye, quatre roues motrices), Tonnerre V8 (puissante, glisse beaucoup), Nocturne 12 (la plus rapide). Chacune a son châssis, sa carrosserie, son moteur et son bruit.
- **Quatre ne se vendent pas** et se gagnent sur la route : Moineau (10), Mastoc (20), Ravin 4 (35), Nocturne 12 (50). Les autres coûtent de 12 000 € à 85 000 €.
- La rangée des voitures du garage défile au doigt, à la molette, au clavier et à la manette.
- **Le garage ne garde en mémoire que les trois dernières voitures regardées** (`VIEW.playerCars`) : sans cela, feuilleter les dix remplissait la mémoire d'un téléphone. Les échantillons de style, plus nombreux, défilent eux aussi sur un écran bas.

## Vidéos de présentation

- **Deux vidéos identiques, une par langue** : 32 secondes, verticales (1080 × 1920, 60 images par seconde), sans aucune parole. Seuls les textes changent.
- **Tout est filmé dans le vrai moteur**, sans image retouchée : voitures, ville, pluie, fumée et gyrophares sont ceux du jeu. Les caméras et certaines situations sont mises en scène (police placée autour de la voiture, ralentis, commandes écrites d'avance), comme dans toute bande-annonce. En partie, la caméra suit la voiture.
- **Ce qui est annoncé existe** : huit voitures de police à pression maximale, barrages, herses, mémoire des trajets, dix voitures, 50 paliers, fumée rose gagnée sur la route.
- **Le son du jeu est enregistré avec l'image**, puis mélangé à une musique entièrement calculée (`music.py`) : aucun échantillon extérieur, donc aucun droit à demander pour la publier.
- **L'adresse du site n'apparaît pas à l'image** : elle contient le nom du compte, et un lien ne se touche pas dans une vidéo. Elle se met dans le profil ou la description.
- Les textes évitent le haut, le bas et le bord droit, couverts par les boutons des applications. Les lueurs rouges et bleues du montage alternent 2,5 fois par seconde, pour rester sous le seuil gênant pour les personnes sensibles aux flashs.

## Version CrazyGames

Règles relues dans la documentation officielle le 01/01/2027. Les versions du site et de Poki ne changent pas de comportement.

- **Un nouveau joueur est directement au volant.** CrazyGames demande un clic au plus avant de jouer, et que la langue vienne de son
  SDK : l'écran d'accueil (langue, commandes) n'apparaît pas. Les deux choix restent dans les options, et la leçon de conduite montre
  les touches. Si le SDK ne répond pas, l'écran d'accueil revient.
- **La partie n'est enregistrée que sur le compte CrazyGames**, sans copie dans le navigateur : ils le demandent, et une copie pourrait
  contredire celle du compte. Sans compte, leur SDK la garde dans le navigateur et l'envoie à la première connexion.
- **Le jeu attend le SDK jusqu'à 20 s** au lieu de 4 : l'ouvrir sans la partie du joueur lui ferait croire qu'elle est perdue. Leur script
  se télécharge dès l'ouverture de la page, en même temps que le jeu.
- **Un invité qui se connecte en cours de jeu** retrouve la partie de son compte : le jeu se recharge, mais jamais pendant une fuite ni
  sur un résultat. Le SDK met les données du compte à la place de celles de l'invité sans prévenir. Avant chaque écriture, le jeu
  vérifie donc que la partie présente est bien celle qu'il connaît : sinon il n'écrit rien. Un compte neuf reçoit la partie de
  l'invité ; un compte qui en avait une la garde, et seule la fuite en cours de l'invité est perdue.
- **Événements espacés** : leur SDK ignore « départ » ou « pause » répété en moins d'une seconde. Le dernier état part un peu plus tard,
  au lieu d'être perdu.
- **Avancement** : le palier sur 50, en pour cent. Le numéro du contrat, la voiture et le nombre de réussites accompagnent les avis des
  joueurs, sans rien de personnel.
- **Ni verrou de site ni bannière.** Le code source est public : un verrou ne protégerait rien. Les bannières sont facultatives et
  coûtent des images par seconde.
- **Vignettes et aperçus** : la vignette est la première image de la vidéo d'aperçu, sans retouche, titre ajouté. Comme pour les autres
  vidéos, les caméras et les situations sont mises en scène, les images viennent du moteur du jeu.
- **Passages de roue refermés** (toutes versions) : ils s'arrêtaient à mi-hauteur, et la route se voyait à travers la voiture quand ses
  roues braquaient. Ils descendent maintenant jusqu'au bas de caisse, sur les 10 voitures, la police et la circulation.
- **Radio de la police** : « à vive allure » a été retiré d'un message qui pouvait désigner une voiture à l'arrêt (toutes versions).
