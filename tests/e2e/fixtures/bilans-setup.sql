-- Jeu de données de RECETTE LOCALE uniquement (jamais appliqué en production).
-- À appliquer après phase2-setup.sql : matchs joués, compositions, événements, séances, présences,
-- charges, GPS, récupération, blessures, vidéo et CPA sur les 30 derniers jours.
do $$
declare
  c uuid := '6f1d6a3e-0000-4000-8000-000000000001';
  t uuid := '6f1d6a3e-0000-4000-8000-000000000002';
  s uuid; comp uuid; pl uuid[]; o1 uuid; o2 uuid; o3 uuid; m uuid; l uuid; ts uuid; g uuid; v uuid; cl uuid; i int; k int;
  scores int[][] := array[[2,1],[0,0],[3,1]];
  opps uuid[];
begin
  select active_season_id, active_competition_id into s, comp from public.application_settings where club_id = c;
  select array_agg(p.id order by ps.shirt_number) into pl from public.players p join public.player_seasons ps on ps.player_id = p.id where p.club_id = c;
  insert into public.opponents (club_id, name) values (c, 'Agir FC') returning id into o1;
  insert into public.opponents (club_id, name) values (c, 'Stella Club') returning id into o2;
  insert into public.opponents (club_id, name) values (c, 'Juventus FC') returning id into o3;
  opps := array[o1, o2, o3];
  for k in 1..3 loop
    insert into public.matches (club_id, team_id, season_id, competition_id, opponent_id, kickoff_at, home_away, matchday, status, goals_for, goals_against, post_report, development_axes)
    values (c, t, s, comp, opps[k], (current_date - (24 - k * 7))::timestamp + time '15:00', (case when k = 2 then 'exterieur' else 'domicile' end)::public.home_away, 'J' || k, 'joue', scores[k][1], scores[k][2],
            'Rapport du match J' || k || '.', case k when 1 then 'Densité dans l''axe à la perte.' when 2 then 'Finition : 9 tirs, 0 but.' else 'Relance courte sous pression.' end)
    returning id into m;
    insert into public.lineups (club_id, match_id, system, status) values (c, m, case when k = 2 then '3-5-2' else '4-3-3' end, 'validee') returning id into l;
    for i in 1..11 loop insert into public.lineup_players (club_id, lineup_id, player_id, slot) values (c, l, pl[i], 'titulaire'); end loop;
    for i in 12..16 loop insert into public.lineup_players (club_id, lineup_id, player_id, slot) values (c, l, pl[i], 'remplacante'); end loop;
    insert into public.match_events (club_id, match_id, minute, type, player_id, related_player_id) values (c, m, 60, 'remplacement', pl[9], pl[17 - k]);
    insert into public.match_events (club_id, match_id, minute, type, player_id) values (c, m, 40, 'carton_jaune', pl[3 + k]);
    for i in 1..scores[k][1] loop
      insert into public.match_events (club_id, match_id, minute, type, player_id, related_player_id) values (c, m, 10 + i * 20, 'but', pl[case when i = 1 then 10 else 11 end], pl[case when i = 2 then 7 else 8 end]);
    end loop;
  end loop;
  -- Un match à venir.
  insert into public.matches (club_id, team_id, season_id, competition_id, opponent_id, kickoff_at, home_away, matchday, status)
  values (c, t, s, comp, o1, (current_date + 5)::timestamp + time '15:00', 'exterieur', 'J4', 'programme');

  -- Séances, présences et RPE.
  for k in 1..8 loop
    insert into public.training_sessions (club_id, team_id, season_id, number, session_date, starts_at, ends_at, theme, intensity, status)
    values (c, t, s, 100 + k, current_date - 26 + k * 3, '08:00', '09:30', (array['Pressing haut','Conservation','Finition','Transition défensive'])[1 + k % 4], (array['moderee','elevee','faible'])[1 + k % 3]::public.intensity_level, 'publie')
    returning id into ts;
    for i in 1..20 loop
      insert into public.training_attendance (club_id, session_id, player_id, status, minutes, rpe)
      values (c, ts, pl[i], (case when i = 20 and k % 2 = 0 then 'absente_justifiee' when i = 19 and k = 3 then 'retard' else 'present' end)::public.attendance_status,
              case when i = 20 and k % 2 = 0 then null else 90 end, case when i = 20 and k % 2 = 0 then null else 4 + (i + k) % 4 end);
    end loop;
  end loop;

  insert into public.staff_tasks (club_id, title, status, due_on) values (c, 'Monter la vidéo J3', 'terminee', current_date - 2), (c, 'Préparer la causerie J4', 'a_faire', current_date + 3), (c, 'Bilan des tests', 'en_cours', current_date - 1);

  -- GPS.
  insert into public.gps_sessions (club_id, session_date, label, source) values (c, current_date - 5, 'Séance GPS', 'statsports') returning id into g;
  for i in 1..16 loop
    insert into public.gps_metrics (gps_session_id, club_id, player_id, total_distance_m, hsr_distance_m, sprint_distance_m, max_speed_kmh) values (g, c, pl[i], 5200 + i * 60, 420 + i * 8, 90 + i * 3, 24 + (i % 6));
  end loop;

  -- Récupération.
  for k in 1..5 loop
    for i in 1..14 loop
      insert into public.wellness_records (club_id, player_id, recorded_on, sleep_hours, sleep_quality, fatigue, soreness, stress, mood)
      values (c, pl[i], current_date - k, 7 + (i % 3) * 0.5, 3 + i % 3, 2 + (i + k) % 3, 2 + i % 3, 2, 4) on conflict do nothing;
    end loop;
  end loop;

  -- Blessures (sans diagnostic).
  insert into medical.injuries (club_id, player_id, occurred_on, context, mechanism, body_zone, side, phase, expected_return_on, returned_on)
  values (c, pl[13], current_date - 20, 'match', 'contact', 'cheville', 'droite', 'reprise_complete', current_date - 8, current_date - 7),
         (c, pl[18], current_date - 6, 'entrainement', 'sans_contact', 'cuisse_arriere', 'gauche', 'reathletisation', current_date + 10, null);

  -- Vidéo.
  insert into public.videos (club_id, title, kind, external_id, recorded_on, duration_s) values (c, 'YFC – Agir FC', 'match', 'aaaaaaaaaaa', current_date - 17, 5400) returning id into v;
  for k in 1..9 loop
    insert into public.video_clips (club_id, video_id, title, start_s, end_s, scope, moment, qualification)
    values (c, v, 'Séquence ' || k, k * 60, k * 60 + 15, 'collectif', (array['organisation_offensive','organisation_defensive','transition_offensive','transition_defensive','cpa'])[1 + k % 5],
            (array['positive','a_corriger','a_ameliorer','reference'])[1 + k % 4]) returning id into cl;
    insert into public.clip_players (club_id, clip_id, player_id, shared_with_player) values (c, cl, pl[1 + k % 4], k % 2 = 0);
  end loop;
  insert into public.video_playlists (club_id, title, purpose) values (c, 'Causerie J4', 'seance_video');

  -- CPA.
  insert into public.set_piece_routines (club_id, category, name) values (c, 'corner_off', 'Corner rentrant'), (c, 'corner_off', 'Corner court'), (c, 'cf_def', 'Mur à 4');
end $$;
