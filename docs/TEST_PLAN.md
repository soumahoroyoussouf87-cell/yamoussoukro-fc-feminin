# Plan de tests

| Type | Outil | Commande | Phase 1 | Phase 2 |
|---|---|---|---|---|
| TypeScript | tsc | `npm run typecheck` | ✅ 0 erreur | ✅ 0 erreur |
| Lint | ESLint | `npm run lint` | ✅ 0 erreur | ✅ 0 erreur |
| Compilation | next build | `npm run build` | ✅ 28 routes | ✅ |
| Unitaires + intégration BDD | Vitest (+ PGlite) | `npx vitest run tests/unit tests/local` | ✅ 3/3 | ✅ 30/30 |
| Sécurité / permissions | Vitest + Supabase local | `npm run test:security` | ✅ 14/14 | ✅ 14/14 |
| Parcours fonctionnels | Playwright | `node tests/e2e/recette-phase2.cjs` | ✅ 15 étapes | ✅ 24 étapes |
| Responsive | Playwright 390 px et 1440 px | captures | ✅ | ✅ |

## Scénarios de sécurité couverts
Anonyme sans accès ; compte sans rôle (métadonnées « admin ») sans accès ; joueuse limitée à sa fiche et sa photo ; communication sans documents ; intendant et communication sans écriture ; auto-attribution de rôle refusée ; attribution par non-admin refusée ; attribution/révocation par admin historisée ; admin sans permission médicale ; e-mail du profil non modifiable ; audit tracé et non supprimable ; stockage photo selon permissions.

## Parcours de recette Phase 1
Réinitialisation de mot de passe par e-mail → création saison et compétition → création d'une joueuse avec photo et poste → refus d'un numéro de maillot en double → dépôt d'un document avec échéance → création d'un membre du staff → invitation d'un entraîneur (e-mail personnalisé) → activation du compte entraîneur sur mobile → refus de l'accès aux Utilisateurs et aux Documents → export refusé (403) → déclaration de disponibilité par l'entraîneur → export par l'admin.

## Parcours de recette Phase 2
Bibliothèque (2 exercices avec schéma) → rencontre (J-3) → séance n°1 avec 2 exercices (40 min) → Brouillon → Validé → Publié avec historique → 22 présences → évaluation → activité et programme J → calendrier 4 vues → macro/mésocycle → convocation (limite 18 bloquante, 2 réservistes, commentaire confidentiel) → onze provisoire puis validé et communiqué, export PNG → délégation (import, staff, validation) → événements du match et score → rapport après-match → classement → documents imprimables → tableau de bord → adjoint (notifié, ne peut ni modifier une séance publiée ni valider) → communication (pas de planification, onze communiqué en lecture seule, pas de commentaire confidentiel) → team manager (délégation validée verrouillée).

Les données de recette (`tests/e2e/fixtures/phase2-setup.sql`) ne servent que sur la pile locale ; aucune donnée fictive n'est mise en production.

## Recette « Fiches de séance » (27/11/2026)
`node tests/e2e/recette-seances.cjs` (après la recette Phase 2) : 16 étapes — création, horaires contrôlés, thèmes, 2 phases et 3 exercices (durée calculée 60 min), réorganisation, consignes, schéma dessiné et rechargé, présences, matériel, charge (360 UA prévues), évaluation, validation, exports des 6 modèles (PDF, JPEG 300 DPI, WhatsApp, ZIP, A3), modèle, duplication, pages annexes, mobile 390 px, verrouillage pour l'adjoint.
Tests unitaires : `tests/unit/training-sheets.test.ts` ; sécurité base : bloc « Fiches de séance » de `tests/local/phase2-security.test.ts`.

## Phase 3 · livraison 1 (27/11/2026)
- `tests/unit/performance-engine.test.ts` : échelle, N/E non pénalisant, pondérations par poste, sources 20/30/50 renormalisées, seuil, fiabilité, indices d'équipe.
- `tests/local/phase3-performance.test.ts` : référentiel initial (100 % par poste), figement des versions publiées, publication contrôlée, validation réservée et historisée, verrouillage, RLS (communication, administrateur, joueuse sans accès).
- `tests/e2e/recette-performance.cjs` (14 étapes) : versions, notation, seuil « Données insuffisantes », IPI, radar, progression, droits de l'adjoint, mobile 390 px.

## Phase 3 · livraison 2 (27/11/2026)
- `tests/unit/technical-tests.test.ts` : indice d'un résultat, source Tests, IDI (versions, temps sans barème, évaluations comparables).
- `tests/local/phase3-tests.test.ts` : 12 protocoles, versionnage, copie du protocole, indice, validation, verrouillage, RLS.
- `tests/e2e/recette-tests.cjs` : 11 étapes (protocole, saisie adjoint, validation, progression, IDI, droits, mobile 390 px).

## Phase 5 · livraison 2 (28/11/2026)
- `tests/unit/gps-csv.test.ts` : séparateur, guillemets, BOM, ligne d'en-tête après des lignes de titre, reconnaissance des colonnes, nombres (« 7,812.4 », « 7812,4 », « 1 250 »), durées, dates, conversion m/s → km/h, cellules vides laissées vides, valeurs illisibles et incohérentes signalées, correspondance des noms (accents, ordre, nom seul ambigu départagé par le numéro).
- `tests/local/phase5-gps.test.ts` : droits d'import (préparateur, entraîneur principal), date future et autre club refusés, unicité joueuse / exercice, bornes et cohérence, joueuse d'un autre club, lecture par rôle, suppression en cascade et audit.
- `tests/e2e/recette-gps.cjs` : 11 étapes avec `tests/e2e/fixtures/gps-statsports-exemple.csv` (en-tête après un titre, colonnes et capteur reconnus, 4 lignes importées et 2 écartées, valeurs en base identiques au fichier, page de session, droits adjoint / communication, mobile, suppression).

## Phase 5 · livraison 3 (28/11/2026)
- `tests/local/phase5-medical.test.ts` : déclaration réservée au staff médical, schéma `medical` illisible en direct (même pour le médical, l'entraîneur et l'admin), lecture réservée, disponibilité « indisponible · blessure » sans note, étapes → restreinte / disponible (fin la veille de la reprise), suppression d'étape et resynchronisation, dates et joueuses contrôlées, première étape protégée, journal médical séparé, suppression en cascade de la disponibilité ; récupération : droits de saisie et de lecture, unicité par jour, échelles, pas de date future ni de réponse vide, hors journal général.
- `tests/e2e/recette-medical.cjs` : 10 étapes (déclaration, vue de l'entraîneur sans détail et accès refusé, étapes du retour au jeu, historique, journaux, accès refusé au préparateur / communication / team manager, questionnaire de récupération avec virgule et valeur hors échelle, lecture seule de l'adjoint, mobile, suppression).

## Phase 5 · livraison 4 (29/11/2026)
- `tests/local/phase5-player-portal.test.ts` : compte non relié refusé, RPE limité à ses séances récentes où elle était présente (0-10, 3 jours, minutes reprises de l'horaire), aucune écriture directe, charge cloisonnée, récupération aujourd'hui / hier pour elle seule, tests des séances validées uniquement, plan et vidéos seulement s'ils sont partagés et sans analyse / interprétation, convocations publiées uniquement.
- `tests/e2e/recette-player-portal.cjs` (avec `tests/e2e/fixtures/player-portal-setup.sql`) : 12 étapes (programme publié sans brouillon, convocation sans commentaire confidentiel, RPE en un clic, récupération aujourd'hui et hier, tests, charge, rien avant partage, interrupteurs de partage du coach, plan et séquence visibles sans analyse, pages du staff inaccessibles, coéquipière cloisonnée, compte non relié, mobile 390 px).

## Phase 3 · livraison 3 (27/11/2026)
- `tests/unit/collective-engine.test.ts` : IPC pondéré, N/E exclu, IMP, IPS, IPR, compacité, IDC/IDS.
- `tests/local/phase3-game-model.test.ts` : projet initial (41 principes, 100 %), figement, clone et publication contrôlée, systèmes, validation, verrouillage, copie de l'objectif de compacité, RLS.
- `tests/e2e/recette-collective.cjs` : 12 étapes (brouillon, systèmes au clavier, saisie adjoint, validation, seuil, IPC, tableau de bord, Match Center, droits, mobile 390 px).

## Phase 3 · livraison 4 (27/11/2026)
- `tests/local/phase3-scouting-tasks.test.ts` : confidentialité des fiches adversaires, cohérence adversaire / match, attribution et notification des tâches, droits de modification et de suppression, date de fin.
- `tests/e2e/recette-l4.cjs` : 8 étapes (fiche adversaire, rapport d'avant-match, rapports individuel / collectif / bilan avec logo, tâche confiée puis terminée, droits, mobile 390 px).

## Phase 3 · livraison 5 (27/11/2026)
- `tests/unit/tactical-board.test.ts` : nom des joueuses accepté, dessiné (écran et exports), longueur contrôlée, nom court.
- `tests/local/phase3-set-pieces.test.ts` : création, joueuse d'un autre club, tireuse en double, rôle vide, catégorie invalide, confidentialité (intendance, communication, joueuse), archivage, journal, suppression.
- `tests/e2e/recette-l5.cjs` : 10 étapes (tableau tactique avec noms et 2 étapes, PDF de toutes les étapes, création d'une combinaison, fiche et tireuses, schéma animé, carnet imprimable, dupliquer / archiver / restaurer / supprimer, droits, mobile 390 px).

## Phase 4 · livraison 1 (27/11/2026)
- `tests/local/phase4-development.test.ts` : notification du responsable, portée et dates contrôlées, cohérence club, statut des objectifs suivant la dernière réévaluation (même saisie après coup), clôture, objectif étranger refusé, RPC tout-ou-rien, confidentialité (analyste en lecture seule, communication et joueuses sans accès).
- `tests/e2e/recette-pdi.cjs` : 10 étapes (création depuis le profil 360°, point de départ, objectifs suggérés et libres, exercices correctifs, réévaluation, vues transversales, plans sectoriel et collectif, clôture, tableau de bord, impression, droits, mobile 390 px).

## Phase 4 · livraison 2 (28/11/2026)
- `tests/unit/youtube.test.ts` : liens YouTube reconnus (watch, youtu.be, shorts, embed, live, temps `t`), liens refusés, saisie et affichage des temps, adresse d'intégration.
- `tests/local/phase4-video.test.ts` : ajout par l'analyste, doublon, identifiant invalide, intervalle et durée contrôlés, secteur obligatoire, joueuse d'un autre club refusée, lien figé après découpage, confidentialité (préparateur physique, communication et joueuses sans accès), suppression en cascade.
- `tests/e2e/recette-video.cjs` : 12 étapes (ajout par lien avec durée, doublon, séquence individuelle avec 2 joueuses et fait / interprétation, séquence collective, séquence hors durée refusée, requalification, filtres joueuse et portée, fiche adversaire, onglets par type, mobile 390 px, droits de la communication, retrait avec les séquences). YouTube étant injoignable depuis l'environnement de test, les temps y sont saisis à la main.

## Phase 4 · livraison 3 (28/11/2026)
- `tests/local/phase4-video-coding.test.ts` : touche unique et I / O réservées, marges bornées, playlist (doublon, séquence et joueuse d'un autre club refusées, retrait automatique d'une séquence supprimée), annotation (dessin validé, instant dans la séquence, raccourcissement bloqué), confidentialité (communication et joueuses sans accès).
- `tests/e2e/recette-video-l3.cjs` : 11 étapes (jeu de départ et bouton personnel, codage au clic avec joueuse et à la touche, playlist créée depuis une séquence, ordre et message, annotation flèche + cercle, comparaison, bibliothèque tactique, mobile 390 px sur 4 écrans, droits de la communication, suppression de playlist sans perte de séquence).

## Montage MP4 (28/11/2026)
- `tests/e2e/recette-montage.cjs <captures> <mp4>` : playlist de 2 séquences dont une annotée ; aperçu de durée ; montage fabriqué dans Chromium ; MP4 téléchargé vérifié avec ffprobe (H.264 1280×720, AAC, durée attendue) ; images extraites (carton d'ouverture, carton de séquence, arrêt sur image avec flèche et texte).

## Phase 5 · livraison 1 (28/11/2026)
- `tests/unit/sport-science-engine.test.ts` : meilleur essai selon le sens, indice borné, évolution absolue / relative, séries quotidiennes et hebdomadaires, ratio aigu/chronique (non calculé avant 21 jours), monotonie (non calculée avec une seule activité ou une charge constante), zones, moyenne d'équipe.
- `tests/local/phase5-sport-science.test.ts` : 11 protocoles types (aussi pour un nouveau club), lecture `sportscience.read` uniquement, versionnage et barème dans le bon sens, unité figée, essais en trop / valeur négative / joueuse d'un autre club refusés, validation et verrouillage, copie figée, staff médical en lecture seule, notification, RPE de match daté au coup d'envoi et unique, séance complémentaire (intitulé, pas de date future, RPE 0-10), droits d'écriture et de lecture.
- `tests/e2e/recette-sport-science.cjs` : 14 étapes (protocoles et barème, deux séances validées, calculs à l'écran et en base, suivi avec évolution, charges de l'équipe avec 4 pics et 3 sous-charges, fiche joueuse, RPE de match, séance complémentaire, droits adjoint / communication / entraîneur principal, mobile 390 px).

## À ajouter dans les phases suivantes
Calcul des indices (N/E, seuils, sources), confidentialité du onze provisoire, accès clip vs vidéo source, confidentialité médicale, exports PDF/PNG, restauration de sauvegarde.
