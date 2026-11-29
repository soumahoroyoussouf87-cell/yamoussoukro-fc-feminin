# Roadmap

| Phase | Statut | Contenu |
|---|---|---|
| 1 — Foundation | **Livrée le 26/11/2026** (en attente de validation du club) | Architecture, design system, auth, BDD, RLS, tableau de bord, effectif, staff, administration |
| 2 — Sport management | **Livrée le 26/11/2026** (en attente de validation du club) | Calendrier, macro/méso/microcycles, programme hebdomadaire J-6…J+1, fiches de séance, bibliothèque d'exercices, présences, Match Center, convocations, délégations, onze de départ, résultats, classement, statistiques |
| 3 — Performance framework | **Livrée le 27/11/2026** : livraison 1 (référentiels, évaluation individuelle, IPI) en ligne le 27/11/2026 ; livraison 2 (tests techniques, IDI) en ligne le 27/11/2026 ; livraison 3 (projet de jeu, systèmes, performance collective) en ligne le 27/11/2026 ; livraison 4 (adversaires, rapports, tâches du staff) en ligne le 27/11/2026 ; livraison 5 (tableau tactique, coups de pied arrêtés) en ligne le 27/11/2026 | Projet de jeu versionné, systèmes, référentiels, tests techniques, évaluations (individuelle, sectorielle, intersectorielle, collective), indices |
| 4 — Video & development | **Livrée le 28/11/2026** : livraison 1 (plans de développement) en ligne le 27/11/2026 ; livraison 2 (vidéothèque YouTube non répertorié et séquences) en ligne le 28/11/2026 ; livraison 3 (codification, playlists, annotations, comparaison, bibliothèque tactique) en ligne le 28/11/2026 ; montage MP4 des playlists en ligne le 28/11/2026 | Vidéothèque, import, lecteur pro, codification, playlists, annotations, comparaison, PDI |
| 5 — Sport science | **Terminée côté développement le 29/11/2026** : livraison 1 (tests physiques, charges d'entraînement, RPE des matchs) en ligne le 28/11/2026 ; livraison 2 (import GPS CSV) en ligne le 28/11/2026 ; livraison 3 (suivi médical sans diagnostic, schéma `medical`, et récupération) en ligne le 29/11/2026 ; livraison 4 (espace joueuse : programme, convocations, RPE et récupération saisis par la joueuse, charge, tests, plan et vidéos partagés) prête le 29/11/2026 | Tests physiques, GPS (CSV), charges, médical, portail joueuse |
| 6 — Intelligence | — | YFC PERFORMANCE AI, rapports intelligents, recommandations |
| 7 — Advanced football data | — | Vision par ordinateur, tracking, analyse spatiale |

Règle : une phase ne démarre qu'après vérification des critères d'acceptation de la précédente (`TEST_PLAN.md`).

## Notes Phase 2
- « Tâches du staff » est reporté en Phase 3 (hors périmètre Sport management).
- Le portail joueuse (consultation de ses convocations et du programme publié) arrivera avec la Phase 5.
- Les notifications sont internes à la plateforme ; l'envoi par e-mail nécessite un SMTP de production.

## Restant à faire avant mise en production de la Phase 1
- Création du projet Supabase de production et de l'hébergement (sur accord du club).
- SMTP de production pour les invitations.
- Arbitrage du contraste du bouton fuchsia (`DESIGN_SYSTEM.md`).
- Validation visuelle des polices Barlow Condensed / Inter.
