# Protection des données personnelles

Cadre : loi ivoirienne n° 2013-450 relative à la protection des données à caractère personnel (autorité : ARTCI) ; bonnes pratiques RGPD pour les joueuses ou staff ressortissants de l'UE. À faire valider par le club et, si besoin, par un juriste.

| Catégorie | Exemples | Accès | Conservation proposée |
|---|---|---|---|
| Identité sportive | nom, poste, numéro, photo | staff du club, la joueuse | durée de présence au club + 5 ans (patrimoine sportif, à valider) |
| Administratif | pièce d'identité, contrats, fichiers de licence | Team Manager, admin, direction (lecture), la joueuse |
| Numéro de licence fédérale | `player_licences` | Team Manager, admin, direction (lecture) ; jamais les joueuses ni le reste du staff | durée légale applicable au document |
| Disponibilité sportive | statut, motif général | staff autorisé, la joueuse | saison + 2 ans |
| Médical (Phase 5) | blessures (zone, côté, contexte, mécanisme, étapes du retour au jeu, observations de soins) — **aucun diagnostic** | **staff médical uniquement** : schéma `medical` fermé à l'API, lecture et écriture par fonctions vérifiant `medical.*`, journal médical séparé (`medical.audit_logs`) | selon obligations médicales |
| Récupération (Phase 5) | sommeil, fatigue, courbatures, stress, humeur (facultatif) | staff technique et médical (`sportscience.*`, `medical.*`), hors journal général | saison + 2 ans |
| Vidéo (Phase 4) | séquences | staff ; joueuse : uniquement les séquences que le staff lui a partagées (fait observé, sans interprétation) | saison + archivage décidé par le club |
| Espace joueuse (Phase 5) | son RPE, sa récupération, sa charge, ses tests validés, ses convocations publiées, son plan partagé | la joueuse elle-même (ses données seulement, par fonctions `public.player_*`) ; le staff autorisé | selon la donnée d'origine |
| Rapports bilan | commentaires du staff par domaine et période | selon le domaine ; bilan médical : staff médical seul (journal médical séparé) | saison + archivage décidé par le club |
| Journal d'audit | actions | admin, direction | 3 ans |

Principes : minimisation (données physiologiques facultatives et justifiées), consentement au droit à l'image et autorisation parentale pour les mineures (stockés comme documents), droits d'accès et de rectification exercés auprès de l'administrateur, export possible, aucune donnée médicale ou personnelle sensible transmise à un service d'IA sans autorisation et garanties (Phase 6), aucun stockage hors connexion des données confidentielles.
