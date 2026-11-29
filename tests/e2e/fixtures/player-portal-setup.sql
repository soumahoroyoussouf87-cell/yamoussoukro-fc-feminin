-- Jeu de données de RECETTE LOCALE de l'espace joueuse (jamais appliqué en production).
-- Prérequis : phase2-setup.sql appliqué, comptes joueuse.test / joueuse2.test / joueuse3.test créés.
do $$
declare
  c uuid := '6f1d6a3e-0000-4000-8000-000000000001';
  t uuid := '6f1d6a3e-0000-4000-8000-000000000002';
  s uuid := (select id from public.seasons where club_id = c and is_active);
  me uuid := (select id from public.players where last_name = 'Konan');
  other uuid := (select id from public.players where last_name = 'Touré');
  d date := (now() at time zone 'Africa/Abidjan')::date;
  sess uuid; prot uuid; ts uuid; m uuid; sq uuid; plan uuid; obj uuid; v uuid; clip uuid;
begin
  -- Comptes joueuses reliés à leur fiche (joueuse3 : compte non relié).
  insert into public.user_roles (user_id, club_id, role_id)
    select u.id, c, r.id from auth.users u, public.roles r where u.email in ('joueuse.test@yfc.test', 'joueuse2.test@yfc.test', 'joueuse3.test@yfc.test') and r.code = 'player';
  update public.players set profile_id = (select id from auth.users where email = 'joueuse.test@yfc.test') where id = me;
  update public.players set profile_id = (select id from auth.users where email = 'joueuse2.test@yfc.test') where id = other;

  -- Séances : hier (publiée, présente), demain (publiée), brouillon (invisible).
  insert into public.training_sessions (club_id, team_id, season_id, number, session_date, theme, starts_at, ends_at, location, status)
    values (c, t, s, 901, d - 1, 'Pressing haut', '17:00', '18:30', 'Stade municipal', 'publie') returning id into sess;
  insert into public.training_sessions (club_id, team_id, season_id, number, session_date, theme, starts_at, ends_at, status)
    values (c, t, s, 902, d + 1, 'Finition', '09:00', '10:30', 'publie'), (c, t, s, 903, d, 'Séance brouillon cachée', '09:00', '10:00', 'brouillon');
  insert into public.training_attendance (club_id, session_id, player_id, status) values (c, sess, me, 'present'), (c, sess, other, 'present');

  -- Test physique validé.
  prot := (select id from public.physical_test_protocols where club_id = c and code = 'sprint_10m');
  insert into public.physical_test_sessions (club_id, tested_on, title, protocol_ids, player_ids) values (c, d - 10, 'Tests de novembre', array[prot], array[me, other]) returning id into ts;
  insert into public.physical_test_results (club_id, test_session_id, protocol_id, player_id, trial_values) values (c, ts, prot, me, '{1.92,1.88}'), (c, ts, prot, other, '{1.75}');
  update public.physical_test_sessions set status = 'soumis' where id = ts;
  update public.physical_test_sessions set status = 'valide' where id = ts;

  -- Match à venir, liste publiée : Konan convoquée.
  insert into public.opponents (club_id, name) values (c, 'AS Recette') returning id into v;
  insert into public.matches (club_id, team_id, season_id, opponent_id, kickoff_at, venue, home_away, matchday)
    values (c, t, s, v, (d + 3)::timestamp + time '15:00', 'Stade Félix Houphouët-Boigny', 'domicile', 'J5') returning id into m;
  insert into public.match_squads (club_id, match_id, status) values (c, m, 'publie') returning id into sq;
  insert into public.match_squad_players (club_id, squad_id, player_id, status, shirt_number, confidential_comment)
    values (c, sq, me, 'convoquee', 10, 'Commentaire confidentiel staff');

  -- Plan individuel (non partagé au départ).
  insert into public.development_plans (club_id, scope, player_id, title, starts_on, ends_on, findings, analysis)
    values (c, 'individuel', me, 'Jeu de tête', d - 20, d + 60, 'Constat interne du staff', 'Analyse interne du staff') returning id into plan;
  insert into public.development_objectives (club_id, plan_id, label, target, unit) values (c, plan, 'Duels aériens gagnés', 60, '%') returning id into obj;
  insert into public.development_actions (club_id, objective_id, label, frequency) values (c, obj, 'Jeu de tête au ballon suspendu', '2 fois par semaine');

  -- Vidéo et séquence (non partagée au départ).
  insert into public.videos (club_id, title, external_id, recorded_on) values (c, 'Match J4', 'dQw4w9WgXcQ', d - 7) returning id into v;
  insert into public.video_clips (club_id, video_id, title, start_s, end_s, scope, qualification, fact, interpretation)
    values (c, v, 'Pressing réussi', 12, 27, 'individuel', 'positive', 'Récupération haute après pressing', 'Interprétation interne du staff') returning id into clip;
  insert into public.clip_players (club_id, clip_id, player_id) values (c, clip, me), (c, clip, other);
end $$;
