# Journal des modifications

## [0.18.0] — 2026-12-06 — Studio « Feuille de route » (Avant-match)

### Ajouté
- **Feuille de route** : studio graphique pour l'affiche du programme de la journée de match. Accès : onglet « Feuille de route » de chaque rencontre (Avant-match) et menu Compétition › Feuilles de route (bibliothèque).
- Formulaire complet (compétition, saison, journée, date, heure, équipes et logos, stade, ville, titre, slogan), pré-rempli depuis le calendrier et toujours modifiable.
- Programme dynamique : heure, intitulé, description, lieu, pictogramme, couleur ; ajouter, dupliquer, supprimer, trier, glisser-déposer ; bibliothèque de 17 activités prédéfinies.
- Photos et logos : import (stockage privé `roadmap-media`), médiathèque (images importées, logos du club et des adversaires, photos de l'effectif), remplacer / supprimer, zoom, cadrage, luminosité, contraste, opacité, arrière-plan. Les photos originales sont utilisées telles quelles.
- Génération automatique de l'affiche en 4 zones, 4 modèles (Elite Matchday, Institutional, Performance, Women Football) et 6 formats (paysage, portrait, carré, story, A4 portrait et paysage), mise en page adaptée à chaque format, programmes longs sur deux colonnes sans chevauchement.
- Éditeur interactif : texte modifié sur l'affiche, déplacement, redimensionnement, aimantation et alignement, couleurs, polices, tailles, dégradés, calques (ordre, masquer, verrouiller), textes et formes ajoutés, annuler / rétablir, réinitialisation du design.
- Exports PNG HD, JPEG HD, PDF (A4 pour les formats A4), partage (WhatsApp…) et impression, sans aucun élément de l'application ; sauvegarde automatique, statut brouillon / validé, miniature, duplication pour un autre match.
- Migration 028 : tables `match_roadmaps` (infos et design séparés), `match_roadmap_items` (programme), `roadmap_media`, fonction `save_match_roadmap`, permission « roadmaps.write ».
- Recette `tests/e2e/recette-feuille-de-route.cjs` (23 étapes) et tests de mise en page `tests/unit/roadmap-layout.test.ts`.

## [0.17.1] — 2026-12-04 — Bilan général et bilan médical pour l'entraîneur principal

### Ajouté
- **Bilan général** (de la saison ou du mois) en tête de Rapports bilan : chiffres clés de chaque domaine accessible et synthèses du staff reprises des autres bilans, sur un seul document ; commentaire propre (reports.write). Le « Bilan complet » commence par lui.
- Permission « medical.report.read » (migration 024) : l'entraîneur principal consulte le bilan médical en lecture seule (chiffres, blessures de la période, commentaire du staff médical), sans accès au Suivi médical ni aux notes de soins (`public.medical_report_injuries`). Seul le staff médical rédige le bilan médical.

## [0.17.0] — 2026-12-04 — Rapports bilan

### Ajouté
- Espace **Rapports › Rapports bilan** : un bilan par domaine (coach, performance, médical, analyse vidéo, compétition, tactique, joueuses), pour la saison active ou pour un mois. Les chiffres sont calculés à l'affichage à partir des données déjà saisies (matchs, compositions, événements, séances, présences, évaluations, tests, charges sRPE, GPS, récupération, blessures, vidéo, CPA).
- Commentaire du staff par bilan (synthèse, points forts, axes prioritaires), en brouillon puis validé (date et auteur imprimés), table `report_reviews` (migration 023).
- Impression / PDF / PNG de chaque bilan et « Bilan complet » (un domaine par page, seulement ceux auxquels on a accès).
- Droits par domaine appliqués par la base (`app.can_report_domain`) : bilan médical lu et rédigé par le staff médical seul, journalisé dans `medical.audit_logs` ; les autres bilans demandent « reports.read » (et « reports.write » pour rédiger) plus le droit du domaine.
- Recette `tests/e2e/recette-bilans.cjs` (11 étapes) et jeu de données local `tests/e2e/fixtures/bilans-setup.sql`.

## [0.16.1] — 2026-11-29 — Registre des licences

### Ajouté
- Nom officiel (identité complète de la licence) sur la fiche joueuse ; le prénom affiché sur les listes et affiches devient le « prénom d'usage ».
- Numéro de licence fédérale et type (professionnelle / amateur) dans une table confidentielle `player_licences` (migration 022) : visibles et modifiables uniquement par les comptes qui gèrent les documents administratifs (Administrateur, Directeur sportif en lecture, Team Manager). Les joueuses, même pour leur propre licence, et le reste du staff n'y ont pas accès.

### Modifié
- La colonne `players.licence_number`, lisible par tout le staff et par la joueuse, est supprimée ; ses valeurs éventuelles sont reprises dans `player_licences`.

## [0.16.0] — 2026-11-29 — Phase 5 · livraison 4 : espace joueuse

### Ajouté
- Espace joueuse (migration 021), pensé pour le téléphone, pour une joueuse dont le compte est relié à sa fiche :
  - « Ma semaine » : séances publiées des 7 prochains jours, ses convocations publiées (match, numéro, statut, sans commentaire du staff), sa disponibilité ;
  - son effort ressenti (RPE de 0 à 10) en un clic après chaque séance où elle était présente, modifiable 3 jours ; les minutes reprennent l'horaire de la séance si le staff ne les a pas saisies ;
  - son questionnaire de récupération (sommeil, fatigue, courbatures, stress, humeur), pour aujourd'hui ou hier, facultatif ;
  - « Ma charge » (12 semaines, dernières activités), « Mes tests » (résultats validés et évolution), « Mon plan » et « Mes vidéos ».
- Partage décidé par le staff : interrupteur « Partager avec la joueuse » sur un plan individuel (objectifs et exercices seulement, jamais le constat ni l'analyse) et, pour chaque joueuse, sur une séquence vidéo (le fait observé, jamais l'interprétation). Rien n'est partagé par défaut.
- Toutes les lectures passent par des fonctions `public.player_*` qui ne renvoient que les données de la joueuse connectée et des colonnes choisies. Aucune donnée médicale.

## [0.15.0] — 2026-11-28 — Phase 5 · livraison 3 : suivi médical et récupération

### Ajouté
- Suivi médical (migration 020, schéma séparé `medical`) réservé au staff médical : déclaration d'une blessure sans diagnostic (zone, côté, contexte, mécanisme, retour prévu, observations de soins), étapes du retour au jeu (soins, réathlétisation, reprise individuelle, reprise partielle, reprise complète), jours d'absence, historique par joueuse.
- La disponibilité sportive suit automatiquement : indisponible (motif « blessure »), restreinte à la reprise partielle, disponible le jour de la reprise complète. Le reste du staff ne voit aucun détail médical.
- Le schéma `medical` n'est pas exposé par l'API : lecture et écriture uniquement par les fonctions `public.medical_*`, qui vérifient `medical.read` / `medical.write`. Journal médical séparé ; rien de médical dans le journal général lisible par l'administrateur.
- Récupération : questionnaire quotidien facultatif (sommeil en heures, qualité du sommeil, fatigue, courbatures, stress, humeur de 1 à 5) saisi par la sport science ou le médical, enregistrement automatique, moyennes sur 7 jours et repères en orange.
- Menus « Récupération » et « Suivi médical » actifs.

## [0.14.0] — 2026-11-28 — Phase 5 · livraison 2 : import des données GPS

### Ajouté
- Données GPS (migration 019) : import du fichier CSV exporté par le logiciel du capteur (STATSports, Catapult, Polar, PlayerTek ou autre). Assistant en cinq étapes : fichier (lu dans le navigateur, 5 Mo maximum, séparateur et encodage détectés), colonnes (reconnues automatiquement, modifiables), joueuses (noms reconnus sans accents et dans les deux ordres, numéro de maillot ; en cas de doute la ligne est laissée au staff), séance (date, intitulé, capteur, lien facultatif à une séance ou un match), vérification ligne par ligne.
- Seules les valeurs présentes dans le fichier sont enregistrées : vitesse convertie de m/s en km/h, durée « h:mm:ss » en minutes, distance en km en mètres ; rien n'est complété ni estimé. Les lignes illisibles ou incohérentes (vitesse hors limites, haute intensité supérieure à la distance totale) sont écartées et signalées. La ligne d'origine est conservée.
- Page d'une session GPS : session entière et exercices séparés, moyenne du groupe ; suppression d'une importation. Menu Données GPS actif (`sportscience.read`).

## [0.13.0] — 2026-11-28 — Phase 5 · livraison 1 : tests physiques et charges d'entraînement

### Ajouté
- Tests physiques (migration 018) : 11 protocoles types répartis sur les 10 qualités du §38 (sprint 10 m et 30 m, CMJ, saut en longueur, T-test, 505, Yo-Yo IR1, VAMEVAL, 6 × 30 m, échelle de rythme, récupération cardiaque facultative). Unité et sens (« le plus bas / le plus haut est le meilleur ») fixes ; conditions, nombre d'essais et barème facultatif versionnés. Ajout de protocoles propres au club.
- Séances de tests : choix des tests et des joueuses (présentes à la séance liée proposées), saisie essai par essai avec enregistrement automatique, meilleur essai et indice calculés par la base, circuit brouillon → soumis → validé, verrouillage et notification.
- Suivi des tests : classement au dernier résultat validé, évolution absolue et relative entre le premier et le dernier résultat à version identique (vert = progression, rouge = régression), vue par joueuse.
- Charges d'entraînement : sRPE (minutes × RPE) issu des présences, des matchs et des séances complémentaires ; par joueuse : charge 7 j, chronique (28 j, calculée après 21 jours d'historique), ratio aigu/chronique avec zones (sous-charge, cible, vigilance, pic), monotonie et contrainte ; moyenne hebdomadaire de l'équipe ; fiche détaillée (charge quotidienne 28 j, hebdomadaire 12 semaines, liste des activités).
- RPE des matchs (`rpe_records`) : minutes reprises de la composition officielle et des remplacements, RPE par joueuse, date du coup d'envoi ; séances complémentaires (même durée et RPE pour plusieurs joueuses).
- Menus Tests physiques et Charges d'entraînement actifs (`sportscience.read`).

### Modifié
- L'entraîneur principal reçoit `sportscience.write` (saisie des tests physiques et des charges dans les petits staffs).

## [0.12.0] — 2026-11-28 — Montage MP4 des playlists

### Ajouté
- « Exporter le montage en MP4 » sur une playlist : à partir du fichier d'origine de chaque vidéo choisi sur l'ordinateur, le navigateur fabrique un MP4 (H.264 720p ou 480p + son AAC) : carton d'ouverture au logo du club, carton avant chaque séquence (titre, joueuses, message), séquences dans l'ordre de la playlist, arrêts sur image avec les annotations dessinées. Fait et interprétation en option (pour le staff). Aucun fichier n'est envoyé ; rien n'est téléchargé depuis YouTube.
- Moteur ffmpeg.wasm servi par le site (`public/ffmpeg`, copié de `node_modules` à chaque construction) ; les fichiers d'origine sont lus sans être chargés en mémoire (WORKERFS).

## [0.11.0] — 2026-11-28 — Phase 4 · livraison 3 : codification, playlists, annotations, comparaison

### Ajouté
- Codification (migration 017) : boutons propres au club (action, touche du clavier, qualification, moment du jeu, secteur, secondes avant / après). Sur le poste vidéo, un clic ou une touche crée la séquence autour du temps du lecteur, collective ou liée à une joueuse choisie. Jeu de départ de 9 actions courantes proposé (modifiable). I et O restent réservées au début / fin manuels.
- Playlists : séquences choisies dans un ordre de passage, message par séquence, usage (séance vidéo, individuelle, sectorielle, collective, analyse adverse), lecture enchaînée. Ajout depuis le poste vidéo, la vidéothèque ou la fiche d'une séquence. Supprimer une playlist ne supprime aucune séquence.
- Annotations : sur la fiche d'une séquence, dessin sur l'image en pause (flèche, trait, cercle, crayon, 5 couleurs) et texte, à un instant de la séquence ; la lecture s'arrête sur chaque annotation. La base refuse une annotation hors de la séquence et un raccourcissement qui la laisserait dehors.
- Comparaison vidéo : deux séquences côte à côte, lancées ensemble.
- Bibliothèque tactique : séquences « référence » et « objectif » rangées par moment du jeu.
- Menus Codification, Playlists, Comparaison vidéo, Bibliothèque tactique et Séances vidéo actifs (staff vidéo uniquement).

## [0.10.0] — 2026-11-28 — Phase 4 · livraison 2 : vidéothèque

### Ajouté
- Vidéothèque (migration 016) hébergée sur YouTube en « non répertorié », choix du club du 28/11/2026 : on colle le lien, la plateforme n'enregistre que l'identifiant de la vidéo (aucun fichier). Type (match, entraînement, adversaire, autre), match, séance ou adversaire liés, date, durée facultative. Une même vidéo ne peut être ajoutée deux fois.
- Poste vidéo : lecteur YouTube (domaine sans cookie), découpage en séquences avec début / fin saisis à la main ou pris sur le lecteur (touches I et O), prévisualisation, frise colorée, liste filtrable. Si le lecteur avancé de YouTube est bloqué, un lecteur simple reste disponible et les temps se saisissent à la main.
- Séquences : intervalle sur la vidéo (aucune copie), portée individuelle (plusieurs joueuses), sectorielle ou collective, moment du jeu, qualification couleur (vert positive, rouge à corriger, orange à améliorer, bleu référence, violet objectif, gris neutre), fait observé et interprétation séparés. La base refuse une séquence qui dépasse la durée de la vidéo, de plus de 30 minutes, ou une joueuse d'un autre club ; le lien d'une vidéo découpée ne peut plus changer.
- Vidéothèques individuelle, sectorielle et collective (filtres joueuse, secteur, moment, qualification) ; vidéos d'entraînement et analyse adverse ; section « Vidéos » sur la fiche adversaire ; raccourci « Importer une vidéo » sur le tableau de bord.
- Accès réservé au staff (`video.read` / `video.write`) : un lien non répertorié montre la vidéo entière à qui le possède, la plateforme ne le communique donc pas aux joueuses.

## [0.9.0] — 2026-11-27 — Phase 4 · livraison 1 : plans de développement (PDI)

### Ajouté
- Plans de développement (migration 015) individuels, sectoriels et collectifs : période, responsable du suivi (notifié), constats factuels et analyse du staff séparés, statut.
- Objectifs mesurables : dimension, mesure, point de départ, cible, unité, échéance, priorité. Pour une joueuse, le point de départ et les axes de travail viennent des évaluations validées (Phase 3) ; la mesure actuelle d'un objectif relié à un critère est relue en direct (aucune copie).
- Exercices correctifs : exercice de la bibliothèque ou consigne libre, fréquence ; vue regroupée par exercice pour préparer les séances.
- Réévaluations datées : résultat et valeur mesurée par objectif, faits et interprétation, décision (poursuivre, ajuster, prolonger, clôturer), prochaine échéance reportée sur le plan ; enregistrement tout-ou-rien (`add_development_review`).
- Vues Objectifs et Réévaluations (retards signalés), carte « Réévaluations à faire » sur le tableau de bord, lien depuis le profil 360°, plan imprimable (PDF/PNG) avec signatures.

## [0.8.0] — 2026-11-27 — Phase 3 · livraison 5 : tableau tactique et coups de pied arrêtés

### Ajouté
- Tableau tactique (menu Tactique) : le tableau existant reçoit le nom des joueuses sous les pions (choix dans l'effectif, numéro de la saison repris) ou un nom libre ; version imprimable de toutes les étapes d'un schéma (PDF via le navigateur, PNG) aux couleurs du club.
- Coups de pied arrêtés (migration 014) : carnet confidentiel du staff technique, groupé par catégorie (corners, coups francs, penalties, touches, offensifs et défensifs), côté, signal, déroulement et consignes, tireuses dans l'ordre, responsabilités individuelles, schéma animé propre à chaque combinaison, dupliquer, archiver, restaurer, supprimer (confirmation en deux temps). Carnet complet et fiche par combinaison imprimables.
- La base vérifie que les tireuses et joueuses désignées appartiennent au club, sans doublon, et qu'un rôle est saisi pour chaque responsabilité.

## [0.7.0] — 2026-11-27 — Phase 3 · livraison 4 : adversaires, rapports et tâches du staff

### Ajouté
- Analyse des adversaires (migration 013) : fiches d'observation confidentielles (staff technique) par adversaire et par match, faits observés (possession, hors possession, transitions, coups de pied arrêtés, joueuses clés) séparés de la lecture du staff (forces, faiblesses, interprétation, plan de jeu), sauvegarde automatique, confrontations. Les prochains adversaires apparaissent en premier.
- Rapports imprimables (PDF via le navigateur, PNG) aux couleurs du club : rapport d'avant-match, rapport individuel, rapport collectif (sectoriel et intersectoriel), bilan périodique (mensuel, saison). Construits uniquement à partir des données validées.
- Tâches du staff : création, attribution à un membre du staff (notification), échéance, priorité, statut, lien vers un match ou une séance, retards signalés, carte « Mes tâches » sur le tableau de bord.

## [0.6.0] — 2026-11-27 — Phase 3 · livraison 3 : projet de jeu et performance collective

### Ajouté
- Projet de jeu versionné (migration 012) : 5 moments du jeu pondérés (25/30/15/20/10), 41 principes du cahier des charges (§9) avec description, comportements attendus, critères d'évaluation, sous-principes et exercices liés. Une version publiée est figée ; une nouvelle version se crée par copie et ne se publie que si les moments totalisent 100 % et ont chacun un principe.
- Systèmes de jeu et animations : système de référence du club, animations en possession, hors possession et en transition, placement des joueuses à la souris, au doigt ou au clavier.
- Évaluations collectives (match ou entraînement) : principes du projet de jeu, 7 secteurs × 5 critères, 8 relations × 4 critères, notes 1 à 5 ou N/E, fait observé et interprétation séparés, distances entre les lignes comparées aux objectifs de compacité (objectif copié dans la mesure), circuit de validation, verrouillage, notification.
- Indices collectifs calculés uniquement sur les évaluations collectives validées : IPC, IMP (maîtrise du projet), IPS (secteurs), IPR (relations), IDC et IDS (progression comparable). Page « Performance collective », tuile IPC du tableau de bord, accès depuis le Match Center.

## [0.5.0] — 2026-11-27 — Phase 3 · livraison 2 : tests techniques et IDI

### Ajouté
- Tests techniques standardisés (migration 011) : les 12 protocoles du cahier des charges (§21) avec conditions types modifiables, nombre de tentatives, critères techniques alimentés, barème des tests chronométrés. Toute modification des conditions ou du barème crée une nouvelle version du protocole.
- Séances de tests : protocoles et joueuses choisis (présentes à la séance proposées), conditions de réalisation, grille de saisie (tentatives, réussites, erreurs, temps, observation) avec indice en direct et sauvegarde automatique, circuit de validation, verrouillage et notification. Chaque résultat garde une copie du protocole utilisé.
- La source « Tests » (20 %) entre dans la note technique, pondérée par les critères du poste ; critères non mesurés ou non applicables ignorés.
- IDI (indice de développement individuel) : compare uniquement des mesures comparables (même protocole et même version ; même référentiel, même poste, même contexte pour les évaluations), en points et en %. Profil 360° : tableau des tests, évolution, carte « Développement ». Tableau de bord : « Progression générale (IDI) ».

## [0.4.0] — 2026-11-27 — Phase 3 · livraison 1 : référentiels et évaluation individuelle

### Ajouté
- Référentiels d'évaluation versionnés (migration 010) : 6 dimensions, 92 critères (référentiel technique commun et gestes par poste, tactique, athlétique observée, cognitive, mentale, comportementale), pondérations globales et techniques des 9 postes du cahier des charges. Une version publiée est figée ; une nouvelle version se crée par copie et ne se publie que si chaque poste totalise 100 %.
- Évaluations de match ou d'entraînement : joueuses proposées depuis la convocation ou les présences, poste réellement occupé, notes 1 à 5 ou N/E, fait observé et interprétation séparés, commentaire, sauvegarde automatique, circuit Brouillon → Soumis → Validé → Publié, verrouillage après validation, notification.
- Moteur d'indices : N/E exclu du calcul, sources techniques 20/30/50 renormalisées, IPI pondéré par poste, seuil de publication configurable, couverture des critères et niveau de fiabilité.
- Performance individuelle : tableau de l'effectif par période, profil 360° (radar, courbe de progression, détail des critères, historique avec évaluateur et version du référentiel).
- Tableau de bord : indices par dimension alimentés par les évaluations validées, joueuse en focus, accès rapide « Évaluer une joueuse ». Fiche joueuse : carte « Profil de performance 360° ».

## [0.3.2] — 2026-11-27 — Affiche du onze de départ

### Ajouté
- Affiche partageable du onze de départ (onglet Onze de départ › « Affiche du onze ») : terrain vu de dessus, titulaires placées selon le tableau du onze, photo, numéro de dossard en rose, nom, capitaine ; système, remplaçantes et capitaine en option. Formats 4:5, carré, story ; exports PNG / JPEG HD, WhatsApp, partage.

### Modifié
- Affiche des convoquées : numéros de dossard en rose ; barre d'outils et exports mis en commun avec l'affiche du onze.

## [0.3.1] — 2026-11-27 — Affiche des convoquées

### Ajouté
- Affiche partageable des joueuses convoquées pour chaque match (onglet Convocation › « Affiche des convoquées ») : logo officiel, titre, bandeau du match, grille de cartes joueuse (photo, numéro, nom, poste) qui s'adapte au nombre de convoquées.
- Formats portrait 4:5, carré et story 9:16 ; exports PNG HD et JPEG HD (2160 px de large), version WhatsApp allégée, partage direct depuis le téléphone. Mention « Provisoire » tant que la convocation n'est pas validée.
- Aucune migration : les photos du stockage privé sont lues avec la session de l'utilisateur.

## [0.3.0] — 2026-11-27 — Fiches de séance professionnelles

### Ajouté
- Migration 009 (compatible, aucune colonne supprimée) : phases de séance, thèmes et sous-thèmes, matériel, schémas tactiques éditables (données JSON), modèles de séance, minutes / RPE / sRPE par joueuse, évaluation par critères et bilan du staff, permission `planning.export`.
- Fiche de séance en 8 étapes avec sauvegarde automatique, barre de progression et contrôle de complétude (soumission et validation bloquées tant que les points obligatoires manquent).
- Construction par phases (nombre libre) et exercices : glisser-déposer, flèches sur mobile, durées calculées (séries, récupérations, pauses), horaires de début et de fin automatiques, alerte de dépassement de l'horaire.
- Contenu pédagogique complet des exercices (organisation, déroulement, consignes, contraintes, critères de réalisation et de réussite, points de coaching, variantes, vidéos).
- Tableau tactique 2D : terrains (entier, demi, tiers, surface, zone libre), joueuses par équipe, gardiennes, ballon, plots, coupelles, mannequins, mini-buts, buts, piquets, échelles, haies, flèches (déplacement, passe, conduite, frappe, courbes), zones hachurées, cotes, annotations, étapes animées, annuler / rétablir, raccourcis clavier, import / export des données, export PNG, JPEG, SVG.
- Effectif (disponibilité du jour, présence, participation), matériel repris des schémas, charge prévue et réalisée (RPE, sRPE, moyennes), liens vidéo.
- 6 modèles imprimables (fiche complète, fiche terrain, fiche résumée, compte rendu, fiche exercice, programme de la semaine) en A4 / A3, portrait / paysage, avec en-tête officiel, saison, numéro de séance, pagination et état de validation. Aperçu, impression, PDF (texte sélectionnable, schémas vectoriels), JPEG 300 DPI, version WhatsApp, PNG HD, ZIP de toutes les pages, partage.
- Duplication, modèles de séance, bibliothèques des thèmes et des schémas, tableau de bord Entraînement (assiduité, charge hebdomadaire, évaluations).

### Modifié
- Les anciennes pages « Modifier » et « Présences » d'une séance, et l'impression HTML, redirigent vers l'étape correspondante de la fiche.
- Menu latéral : l'entrée la plus précise est seule mise en évidence.


## [0.2.0] — 2026-11-26 — Phase 2 « Sport management »

### Ajouté
- Base de données : 3 migrations (planification, compétition, correctif des notifications), 19 tables sous RLS, 41 permissions, workflow Brouillon → Soumis → Validé → Publié → Archivé contrôlé en base et historisé (`approval_history`), notifications du staff à la publication et aux changements d'horaire.
- Calendrier de la saison (vues jour, semaine, mois, année) et événements (activités, réunions, voyages…).
- Macrocycles, mésocycles (dates contrôlées dans le macrocycle), microcycles ; programme hebdomadaire avec références J-6…J et J+1 automatiques, semaines à plusieurs matchs, duplication, validation, publication, export PDF.
- Bibliothèque d'exercices (15 catégories, schéma en image, filtres, archivage).
- Fiches de séance : numéro automatique, blocs, exercices de la bibliothèque, durée totale, présences, évaluation post-séance, duplication, workflow.
- Match Center : avant-match, direct (événements minutés : buts, passes, cartons, remplacements), après-match (rapport et statistiques calculées depuis la composition officielle).
- Convocations : limite de la compétition (18 par défaut) bloquante, réservistes, commentaires confidentiels invisibles hors staff habilité, export PDF/PNG.
- Onze de départ : terrain interactif (glisser-déposer), système de jeu, remplaçantes, capitaine, tireuses (penalties, coups francs, corners), versions provisoires confidentielles, historique des versions, validation, communication, export PNG.
- Délégations : document officiel avec logo et trois espaces de signature, import des convoquées, staff, chambres.
- Résultats, classement (contrôle V+N+D=J), statistiques de la saison, rapports de match, documents officiels.
- Tableau de bord : prochaine séance, programme de la semaine, classement.
- Tests : tests d'intégration Phase 2 (PGlite), recette navigateur en 24 étapes multi-rôles.

### Corrigé
- Création d'un microcycle impossible (« record new has no field session_date ») : fonction `app.notify_planning` corrigée (migration 008).
- Champs facultatifs absents d'un formulaire considérés à tort comme invalides.
- Formulaires vidés après une erreur d'enregistrement.


## [0.1.0] — 2026-11-26 — Phase 1 « Foundation »

### Ajouté
- Socle Next.js 16 / TypeScript / Tailwind 4 / Supabase ; PWA installable (manifest, icônes issues du logo officiel, service worker limité aux fichiers statiques, page hors connexion).
- Base de données : 5 migrations (institution, rôles et permissions, effectif, staff, disponibilité sportive, noyau compétition, notifications, audit), RLS sur toutes les tables, 4 buckets privés.
- 12 rôles, 39 permissions, matrice versionnée ; anti-escalade (auto-attribution interdite, dernier administrateur protégé, attributions révocables et historisées).
- Authentification par invitation, réinitialisation du mot de passe, politique de mot de passe (10 caractères, majuscule, minuscule, chiffre).
- Design system (tokens officiels, mode sombre par défaut, mode clair, contrastes AA mesurés).
- Tableau de bord : bandeau institutionnel, indicateurs réels (effectif, disponibilités, bilan des matchs), indices « Non évalué », disponibilité, effectif par secteur, alertes administratives, prochain match, staff, accès rapides, widgets à venir signalés par phase.
- Effectif : liste filtrable, fiche complète, création/modification avec photo compressée, postes principal et secondaires, numéro unique par saison, archivage.
- Disponibilité sportive (sans donnée médicale), documents administratifs (liens de téléchargement de 5 minutes), staff technique.
- Administration : utilisateurs (invitation, attribution, révocation), matrice des rôles, paramètres (club, saisons, compétitions), journal d'activité paginé, export JSON des données du club.
- Recherche globale, notifications, compte utilisateur, espace joueuse (accueil).
- Tests : 3 tests unitaires, 14 tests d'intégration de sécurité, parcours navigateur en 15 étapes.
