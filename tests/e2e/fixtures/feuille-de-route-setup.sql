-- Jeu de données de RECETTE LOCALE uniquement (jamais appliqué en production) :
-- rencontre J6 contre le JOC pour la feuille de route. Après phase2-setup.sql.
do $$
declare
  c uuid := '6f1d6a3e-0000-4000-8000-000000000001';
  t uuid := '6f1d6a3e-0000-4000-8000-000000000002';
  s uuid; comp uuid; o uuid;
begin
  select active_season_id, active_competition_id into s, comp from public.application_settings where club_id = c;
  update public.seasons set label = '2026-2027' where id = s;
  update public.competitions set name = 'Championnat National de Football Féminin' where id = comp;
  insert into public.opponents (club_id, name, city, logo_path) values (c, 'Jeunesse Olympic Club', 'Abidjan', '/adversaires/jeunesse-olympic-club.png') returning id into o;
  insert into public.matches (club_id, team_id, season_id, competition_id, opponent_id, kickoff_at, home_away, venue, matchday, status)
  values (c, t, s, comp, o, '2026-12-05 10:00:00+00', 'domicile', 'Stade de Yamoussoukro', 'Journée 6', 'programme');
end $$;
