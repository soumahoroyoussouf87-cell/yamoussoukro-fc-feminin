# Schéma de la base de données

Source de vérité : `supabase/migrations/*.sql`. Toutes les tables : `id uuid` (sauf mention), `created_at`, `updated_at` (trigger `app.set_updated_at`), RLS activée.

## Phase 1

| Table | Colonnes clés | Contraintes |
|---|---|---|
| clubs | name, short_name, tagline, city, country, logo_path | |
| teams | club_id, name, category (enum), is_default | unique(club, name) ; une équipe par défaut par club |
| seasons | club_id, label, starts_on, ends_on, is_active | fin > début ; une saison active par club |
| competitions | club_id, season_id, team_id, name, type, squad_size_limit (11-40, défaut 18), is_primary | unique(saison, équipe, nom) |
| profiles | id = auth.users.id, full_name, email, theme, locale | créé par trigger ; e-mail non modifiable par l'utilisateur |
| roles | code, label, description, is_staff, sort_order | 12 rôles |
| permissions | code (`module.action`), module, label, is_sensitive, phase | 39 permissions |
| role_permissions | role_id, permission_id | PK composée ; écriture par migration uniquement |
| user_roles | user_id, club_id, role_id, team_id?, granted_by, granted_at, revoked_at | unique actif ; jamais supprimée ; trigger anti-escalade |
| positions | code (GB, DC, DD, DG, PD, PG, N6, N8, N10, AD, AG, N9), label, line, framework_key | référentiel global |
| players | club_id, profile_id?, first_name, last_name, birth_date, nationality, height_cm (120-220), preferred_foot, photo_path, joined_on, admin_status, official_name, archived_at | official_name = identité complète de la licence |
| player_seasons | player_id, season_id, team_id, shirt_number (1-99), tactical_role, status | n° unique par saison+équipe |
| player_positions | player_id, position_id, is_primary | un seul principal |
| player_documents | player_id, kind, title, storage_path, expires_on, uploaded_by | |
| player_licences | player_id (clé), club_id, licence_number, category (professionnel/amateur), season_label | confidentiel : lecture `players.documents.read`, écriture `players.documents.write`, aucune joueuse ; numéro unique par club (migration 022) |
| player_availability | player_id, status, reason, sporting_note (≤500), starts_on, expected_end_on, ended_on | motif obligatoire si non disponible ; **aucune donnée médicale** |
| player_current_availability (vue) | statut du jour | `security_invoker` |
| staff_members | club_id, team_id?, profile_id?, role_id, identité, contact, qualifications, dates, status | e-mail validé |
| opponents | club_id, name, city, logo_path | unique(club, nom) |
| matches | club_id, team_id, season_id, competition_id?, opponent_id, kickoff_at, venue, home_away, matchday, status, goals_for, goals_against | score obligatoire si « joue » |
| application_settings | club_id (PK), active_season_id, active_competition_id, default_team_id, min_observations_for_index, settings jsonb | |
| notifications | club_id, user_id, kind, title, body, link, read_at | seul read_at modifiable |
| audit_logs | id bigint, club_id, actor_id, action, table_name, record_id, old_data, new_data | lecture seule via l'API |

## Fonctions de sécurité (schéma `app`, non exposé)
`has_permission(club, code)`, `is_club_member(club)`, `is_club_staff(club)`, `my_player_id()`, `can_view_profile(id)`, `guard_user_roles()`, `audit_row()`, `path_club(name)`, `path_player(name)`, `bootstrap_first_admin(email, club)`.
RPC exposées : `my_memberships()`, `my_permissions(club)` (utilisateur connecté), `bootstrap_first_admin` (service_role uniquement).

## Stockage (buckets privés)
`club-assets`, `player-photos`, `staff-photos`, `player-documents`. Chemin : `{club_id}/{entité_id}/{fichier}`. Politiques dérivées des permissions du club et, pour la joueuse, de sa propre fiche.

## Tables Phase 2 (migrations 006 à 008)
| Table | Rôle |
|---|---|
| macrocycles, mesocycles, microcycles | planification ; microcycle avec workflow |
| calendar_events | activités, réunions, voyages… |
| exercises | bibliothèque (15 catégories, schéma dans le bucket `exercise-diagrams`) |
| training_sessions, session_exercises | fiche de séance (numéro automatique, workflow), exercices par bloc |
| training_attendance, session_evaluations | présences (unique séance + joueuse), évaluation post-séance |
| approval_history | historique de toutes les transitions de workflow |
| match_squads, match_squad_players | convocation, limite de la compétition ; `confidential_comment` protégé par privilège de colonne |
| lineups, lineup_players, lineup_snapshots | onze versionné (provisoire → validé → communiqué), historique des versions |
| match_events | événements minutés du match |
| delegations, delegation_members | délégation officielle, verrouillée après validation |
| standings | classement saisi |

Fonctions ajoutées : `app.guard_workflow(perm)`, `app.track_status()`, `app.notify_staff()`, `app.notify_planning()` (corrigée en 008).

## Fiches de séance (migration 009)
| Table / colonnes | Rôle |
|---|---|
| training_themes | thèmes et sous-thèmes (parent_id) |
| tactical_diagrams | schémas éditables (`data` JSON : terrain, éléments, étapes d'animation) |
| session_phases | phases ordonnées d'une séance ; `session_exercises.phase_id`, séries, récupération (s), pause |
| session_equipment | matériel de la séance |
| session_templates | modèles (copie JSON des informations, phases, exercices et matériel) |
| training_attendance.participation, minutes, rpe, srpe | charge individuelle (`srpe` = minutes × RPE, calculé) |
| session_evaluations.criteria, appreciation, difficulties, corrections, next_objective | évaluation par critères et bilan |

Fonctions : `app.set_updated_by()`, `app.guard_same_club()` (phase, schéma et thème du même club / de la même séance).

## Performance Framework (migration 010)
- `evaluation_frameworks` (un référentiel individuel par club) → `framework_versions` (brouillon / publié / archivé, une seule version publiée et un seul brouillon, figée hors brouillon : triggers `guard_framework_version`, `guard_framework_children`).
- `evaluation_dimensions` (6 codes), `evaluation_criteria` (`default_weight` = poids pour tous les postes, null = critère réservé aux postes pondérés), `position_criteria_weights` (poste × critère), `position_dimension_weights` (poste × dimension).
- `evaluation_sessions` (contexte match / entraînement, version figée, workflow `guard_workflow('evaluations.validate')`, historique, notification) → `individual_evaluations` (joueuse, poste occupé, minutes) → `evaluation_scores` (note 1-5, null = N/E, fait observé, interprétation) → `evaluation_evidence` (lien https).
- RPC `clone_framework_version`, `publish_framework_version` (contrôle 100 % par poste). Référentiel initial créé par `app.seed_performance_framework` pour chaque club.
- RLS : lecture `evaluations.read` ; référentiels `frameworks.manage` ; saisie `evaluations.write` ; contenu d'une évaluation validée modifiable seulement avec `evaluations.validate`.

## Tests techniques (migration 011)
- `technical_test_protocols` : protocole par club (code, conditions, mesure réussite/temps, tentatives, barème `ref_best`/`ref_limit`, `criterion_codes`, `version_no`, `active`). Pas de suppression ; changement des conditions ou du barème = version + 1 (trigger).
- `technical_test_sessions` : date, lieu, conditions, `protocol_ids`, `player_ids`, statut du circuit de validation (`evaluations.validate`).
- `technical_test_results` : tentatives, réussites, erreurs, temps, observation ; copie du protocole (version, mesure, barème, critères) et `index_value` calculés par la base. Verrouillés après validation.
- RLS : lecture `evaluations.read` ; protocoles `frameworks.manage` ; séances et résultats `evaluations.write` (validation `evaluations.validate`).

## Projet de jeu et performance collective (migration 012)
- `game_models` (un par club) → `game_model_versions` (brouillon / publié / archivé, figée hors brouillon) → `game_moments` (5 codes, pondération), `game_principles` (comportements attendus, critères d'évaluation), `game_subprinciples`, `game_principle_exercises`.
- `game_systems` : système de référence (`is_reference` unique par club) et animations (`parent_id`, phase possession / hors possession / transitions), placement `slots` jsonb.
- `collective_evaluations` (version publiée figée, contexte match / entraînement, système utilisé, workflow) → `collective_scores` (principe / secteur / relation, note 1-5 ou N/E, fait, interprétation ; codes contrôlés) et `collective_measures` (distance entre lignes, objectif copié par `app.compute_collective_measure`).
- `compactness_targets` : objectif min-max par situation et relation de lignes.
- RPC `clone_game_model_version`, `publish_game_model_version` (100 % et un principe par moment pondéré). Projet initial : `app.seed_game_model`.
- RLS : lecture `evaluations.read` ; projet, systèmes, objectifs `frameworks.manage` ; évaluations `evaluations.write` (validation `evaluations.validate`).

## Adversaires et tâches du staff (migration 013)
- `opponent_scouting` : fiche d'observation (adversaire, match facultatif du même adversaire, date, source, système habituel, faits par moment, joueuses clés, forces, faiblesses, interprétation, plan de jeu). RLS `evaluations.read` / `evaluations.write`.
- `staff_tasks` : titre, détails, `assignee_staff_id`, échéance, priorité, statut (`completed_at` posé par la base), match ou séance liés. Lecture et création : staff du club ; modification : auteur, personne désignée, `staff.write` ou `planning.write` (`app.can_edit_task`) ; notification de la personne désignée (`app.notify_staff_task`).

## Coups de pied arrêtés (migration 014)
- `set_piece_routines` : catégorie (`corner_off`, `corner_def`, `cf_off`, `cf_def`, `penalty`, `touche_off`, `touche_def`), nom, côté, signal, consignes, remarques, `diagram` (même format JSON que `tactical_diagrams.data`, validé côté serveur, 200 Ko max), `takers` (joueuses dans l'ordre, 5 max), `responsibilities` (tableau `{player_id, role}`, 14 max), `archived_at`. Contrôles : `app.guard_set_piece` (joueuses du club, pas de doublon, rôle 2-120 caractères). RLS `evaluations.read` / `evaluations.write`. Journalisé.
- Le pion d'un schéma peut porter `name` (24 caractères) et `pid` (identifiant de la joueuse) : aucune colonne nouvelle, champ du JSON.

## Plans de développement (migration 015)
- `development_plans` (portée individuel / sectoriel / collectif contrôlée, joueuse ou secteur, période, statut, responsable `owner_staff_id`, constats, analyse, `next_review_on`, `closed_at` posé par la base) → `development_objectives` (dimension, `criterion_code`, mesure, départ, cible, unité, échéance, priorité, statut) → `development_actions` (exercice de la bibliothèque ou consigne, fréquence).
- `development_reviews` (date, faits, interprétation, décision, prochaine date) → `development_review_items` (valeur, résultat, commentaire par objectif). La réévaluation la plus récente met à jour le plan (`app.apply_development_review`) et le statut des objectifs (`app.apply_development_review_item`). RPC `add_development_review` (droits de l'appelant, tout ou rien).
- Gardes `app.guard_development` (même club, portée figée, objectif du même plan). Notification du responsable (`app.notify_development_owner`). RLS `development.read` / `development.write`.

## Vidéothèque (migration 016)
- `videos` : titre, type (`match`, `entrainement`, `adversaire`, `autre`), `provider` = `youtube`, `external_id` (identifiant YouTube de 11 caractères, unique par club), match / séance / adversaire liés, date, `duration_s` (facultatif, 10 h max), notes. Aucun fichier stocké.
- `video_clips` : intervalle `start_s` / `end_s` sur la vidéo (30 min max), portée `individuel` / `sectoriel` / `collectif` (secteur obligatoire si et seulement si sectoriel), moment du jeu, qualification couleur, `fact` et `interpretation` séparés.
- `clip_players` : séquence ↔ joueuses (unique).
- Gardes `app.guard_video` : même club partout, séquence dans la durée de la vidéo, lien figé dès qu'une séquence existe, une séquence ne change pas de vidéo. RLS `video.read` / `video.write`, journal et `updated_at`.
- `video_access_grants` (accès d'une joueuse à un seul passage) reste prévu : il exige un hébergeur à jetons signés (Mux), incompatible avec YouTube non répertorié.

## Codification, playlists, annotations (migration 017)
- `video_code_buttons` : action (unique par club), touche (une lettre ou un chiffre, unique par club, sauf i / o), qualification, moment, secteur, `pre_s` (0-60) / `post_s` (1-120), ordre.
- `video_playlists` (titre, usage, joueuse facultative, message) → `playlist_items` (séquence, ordre, message ; unique par playlist). Supprimer une séquence la retire des playlists.
- `clip_annotations` : instant `at_s` dans la séquence, texte (300), `drawing` (formes en coordonnées 0-1 : flèche, trait, cercle, crayon ; 60 formes, 50 Ko). `app.guard_clip_annotations_range` empêche de raccourcir une séquence sous une annotation.
- Gardes `app.guard_video_coding` (même club partout, élément et annotation figés sur leur parent). RLS `video.read` / `video.write`, journal et `updated_at`.

## Tests physiques et charges (migration 018)
- `physical_test_protocols` : qualité (10 du §38), unité, sens `better` (`bas` / `haut`), essais (1-10), barème facultatif `ref_best` (= 100) / `ref_limit` (= 0) cohérent avec le sens. `app.version_physical_protocol` incrémente la version quand conditions, essais ou barème changent ; code, unité et sens sont figés. Pas de suppression (désactivation).
- `physical_test_sessions` (date, conditions, tests et joueuses choisis, circuit de validation `sportscience.write`, historique, notification) → `physical_test_results` (`trial_values` numeric[] ≤ essais du protocole, `best_value` et `index_value` calculés, copie de version, unité, sens et barème, figée à la validation).
- `rpe_records` : charge hors entraînement (`match` lié à un match, unique par joueuse ; `complementaire` / `autre` avec intitulé), minutes, RPE 0-10, `srpe` calculé ; date d'un match = coup d'envoi (heure d'Abidjan) ; pas d'activité future.
- RLS : lecture `sportscience.read` ; écriture des tests `sportscience.write` ; écriture des RPE `sportscience.write` ou `planning.write` (comme les présences). Aucune donnée médicale.

## Données GPS (migration 019)
- `gps_sessions` : une importation (date non future, intitulé, capteur, nom du fichier, lien facultatif à une séance **ou** un match du club).
- `gps_metrics` : une ligne par joueuse et par exercice (`drill` vide = session entière, unique par importation) ; durée, distances (totale, haute intensité, sprint), vitesse max (≤ 45 km/h), sprints, accélérations, décélérations, FC moyenne et max, charge mécanique ; bornes et cohérence (haute intensité et sprint ≤ distance totale, FC moyenne ≤ FC max, au moins une mesure) ; `raw` = ligne d'origine (≤ 8 Ko).
- RLS : lecture `sportscience.read`, écriture `sportscience.write`. Audit des importations.

## Suivi médical et récupération (migration 020)
- Schéma `medical` (aucun droit pour `anon` / `authenticated`, RLS active sans politique) : `injuries` (joueuse, date, contexte, mécanisme, zone, côté, étape courante, retour prévu / effectif, observations de soins, lien vers la disponibilité créée), `injury_steps` (étapes datées du retour au jeu), `audit_logs` (journal médical).
- Fonctions `public.medical_injuries`, `medical_save_injury`, `medical_add_step`, `medical_delete_step`, `medical_delete_injury` (`security definer`, contrôle `medical.read` / `medical.write`, dates non futures, joueuse du club). `medical.sync_injury` tient à jour l'étape, la date de retour et la ligne de `player_availability` (indisponible / restreinte / fin la veille de la reprise complète, motif « blessure », aucune note).
- `public.wellness_records` : une réponse par joueuse et par jour (sommeil 0-16 h, échelles 1-5, au moins une valeur, pas de date future). Lecture `sportscience.read` ou `medical.read`, écriture `sportscience.write` ou `medical.write`. Pas de journal général.

## Espace joueuse (migration 021)
- `development_plans.shared_with_player` et `clip_players.shared_with_player` (faux par défaut) : partage décidé par le staff.
- `wellness_records` : politiques supplémentaires pour la joueuse reliée (lecture de ses réponses, saisie et correction pour aujourd'hui ou hier, fuseau Africa/Abidjan).
- `app.require_player()` et fonctions `public.player_physical_results`, `player_load(date)`, `player_recent_sessions`, `player_set_session_rpe(uuid, smallint)`, `player_development`, `player_videos`, `player_convocations` (`security definer`, données de la joueuse connectée uniquement, colonnes choisies : ni constat, ni analyse, ni interprétation, ni commentaire confidentiel).

## Rapports bilan (migration 023)
- `report_reviews` : commentaire du staff par domaine (`coach`, `performance`, `medical`, `video`, `competition`, `tactique`, `joueuses`) et période fixe (`saison:<id>` ou `mois:AAAA-MM`), unique par club. Synthèse, points forts, axes prioritaires, statut `brouillon` / `valide` (auteur et date de validation posés par la base). Les chiffres ne sont pas stockés : ils sont recalculés à l'affichage.
- `app.can_report_domain(club, domaine, écriture)` : droits par domaine utilisés par la RLS. Journal : `medical.audit_logs` pour le domaine médical, `public.audit_logs` sinon.

- Migration 024 : domaine `general` (bilan général) ; permission `medical.report.read` (entraîneur principal, staff médical) pour lire le bilan médical ; `public.medical_report_injuries(club)` ne renvoie que les colonnes du bilan (ni notes de soins, ni étapes).

## Tables prévues (phases 3 à 6)
Conformément au §45 du cahier des charges : planification, compétition complète (`match_squads`, `lineups` avec statut de workflow et historique, `match_events`, `delegations`…), tactique (`game_models`, `game_model_versions`…), performance (`evaluation_frameworks`, `framework_versions`, `position_criteria_weights`, `evaluation_scores`, `evaluation_evidence`, `performance_snapshots`…), vidéo (`videos`, `video_clips`, `clip_players`, `video_access_grants`…), développement, sport science, schéma `medical` séparé, `approval_workflows` / `approval_history`, `ai_reports` / `ai_report_sources`.
