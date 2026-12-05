-- Jeu de données de RECETTE LOCALE uniquement (jamais appliqué en production) :
-- un match joué complet pour le rapport complet du match. Après phase2-setup.sql.
do $$
declare
  c uuid := '6f1d6a3e-0000-4000-8000-000000000001';
  t uuid := '6f1d6a3e-0000-4000-8000-000000000002';
  s uuid; comp uuid; o uuid; m uuid; sq uuid; l uuid; d uuid; g uuid; ids uuid[];
begin
  select active_season_id, active_competition_id into s, comp from public.application_settings where club_id = c;
  select array_agg(p.id order by ps.shirt_number) into ids from public.players p join public.player_seasons ps on ps.player_id = p.id where p.club_id = c;
  insert into public.opponents (club_id, name, logo_path) values (c, 'Atletico FC', '/adversaires/atletico-fc.png') returning id into o;
  insert into public.matches (club_id, team_id, season_id, competition_id, opponent_id, kickoff_at, home_away, venue, matchday, referee, status, goals_for, goals_against,
    objectives, game_plan, post_report, development_axes)
  values (c, t, s, comp, o, now() - interval '2 days', 'domicile', 'Stade Henri-Konan-Bédié', 'Journée 6', 'Mme KOUADIO', 'joue', 2, 1,
    'Gagner à domicile et garder la première place.', 'Pressing haut dès la perte, jeu dans les couloirs, attaque de la profondeur côté droit.',
    'Bonne entame avec un pressing efficace. Baisse d''intensité après la pause, l''adversaire revient au score sur un centre. Réaction collective et but de la victoire à la 78e.',
    '1. Gestion des temps faibles après la pause.' || chr(10) || '2. Défense des centres au second poteau.')
  returning id into m;
  insert into public.match_squads (club_id, match_id, status, size_limit) values (c, m, 'publie', 18) returning id into sq;
  insert into public.match_squad_players (club_id, squad_id, player_id, status, shirt_number)
    select c, sq, ids[i], 'convoquee', i from generate_series(1, 18) i;
  insert into public.lineups (club_id, match_id, label, system, status, instructions) values (c, m, 'Composition A', '4-3-3', 'validee', 'Bloc médian, déclencher le pressing sur la passe vers la latérale.') returning id into l;
  insert into public.lineup_players (club_id, lineup_id, player_id, slot, position_label, is_captain, sort_order)
    select c, l, ids[i], case when i <= 11 then 'titulaire' else 'remplacante' end::public.lineup_slot,
      (array['GB','DD','DC','DC','DG','N6','N8','N8','AD','N9','AG','GB','DC','DG','N6','N10','AD'])[i], i = 3, i from generate_series(1, 17) i;
  insert into public.match_events (club_id, match_id, period, minute, added_minute, type, player_id, related_player_id, note) values
    (c, m, '1MT', 23, null, 'but', ids[10], ids[9], 'Frappe croisée après un centre en retrait'),
    (c, m, '1MT', 38, null, 'carton_jaune', ids[6], null, null),
    (c, m, '1MT', 41, null, 'penalty_manque', ids[10], null, 'Arrêté par la gardienne'),
    (c, m, '2MT', 50, null, 'changement_tactique', null, null, 'Passage en 4-4-2'),
    (c, m, '2MT', 55, null, 'but_adverse', null, null, 'Tête au second poteau'),
    (c, m, '2MT', 60, null, 'blessure', ids[8], null, 'Choc à la cheville'),
    (c, m, '2MT', 62, null, 'remplacement', ids[8], ids[16], null),
    (c, m, '2MT', 70, null, 'remplacement', ids[11], ids[17], null),
    (c, m, '2MT', 78, null, 'but', ids[16], ids[2], null),
    (c, m, '2MT', 90, 3, 'observation', null, null, 'Fin de match maîtrisée');
  insert into public.rpe_records (club_id, player_id, source, match_id, activity_on, minutes, rpe)
    select c, ids[i], 'match', m, current_date - 2, case when i in (8, 11) then 65 when i in (16, 17) then 30 else 93 end, 5 + (i % 4) from generate_series(1, 17) i where i not in (12, 13, 14, 15);
  insert into public.delegations (club_id, match_id, status, kit) values (c, m, 'valide', 'domicile') returning id into d;
  insert into public.delegation_members (club_id, delegation_id, member_group, player_id) select c, d, 'joueuse', ids[i] from generate_series(1, 18) i;
  insert into public.gps_sessions (club_id, session_date, label, source, match_id) values (c, current_date - 2, 'Match J6', 'statsports', m) returning id into g;
  insert into public.gps_metrics (club_id, gps_session_id, player_id, duration_min, total_distance_m, hsr_distance_m, sprint_distance_m, max_speed_kmh, sprints)
    select c, g, ids[i], 93, 8200 + i * 110, 500 + i * 20, 120 + i * 9, 26 + (i % 5), 8 + i from generate_series(2, 11) i;
end $$;
