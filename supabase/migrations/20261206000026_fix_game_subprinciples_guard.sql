-- Correctif : l'ajout d'un sous-principe échouait (« record new has no field exercise_id »).
-- PL/pgSQL n'évalue pas le AND de façon paresseuse : new.exercise_id était lu aussi pour game_subprinciples.
-- On imbrique le test propre à game_principle_exercises. Appliqué en production le 2026-12-06.

create or replace function app.guard_game_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'game_principles' then
    if not exists (select 1 from public.game_moments m where m.id = new.moment_id and m.version_id = new.version_id) then
      raise exception 'Moment d''une autre version.' using errcode = '23514';
    end if;
  elsif tg_table_name in ('game_subprinciples', 'game_principle_exercises') then
    if not exists (select 1 from public.game_principles p where p.id = new.principle_id and p.version_id = new.version_id) then
      raise exception 'Principe d''une autre version.' using errcode = '23514';
    end if;
    if tg_table_name = 'game_principle_exercises' then
      if not exists (select 1 from public.exercises e where e.id = new.exercise_id and e.club_id = new.club_id) then
        raise exception 'Exercice d''un autre club.' using errcode = '23514';
      end if;
    end if;
  elsif tg_table_name = 'game_systems' then
    if new.parent_id is not null and not exists (select 1 from public.game_systems s where s.id = new.parent_id and s.club_id = new.club_id and s.parent_id is null) then
      raise exception 'Une animation se rattache à un système de référence du club.' using errcode = '23514';
    end if;
    if new.is_reference and new.parent_id is not null then
      raise exception 'Seul un système de référence peut être le système du club.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'collective_evaluations' then
    if not exists (select 1 from public.game_model_versions v where v.id = new.game_model_version_id and v.club_id = new.club_id
                   and (v.status = 'publie' or (tg_op = 'UPDATE' and new.game_model_version_id = old.game_model_version_id))) then
      raise exception 'Le projet de jeu choisi n''est pas publié.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and new.game_model_version_id <> old.game_model_version_id
       and exists (select 1 from public.collective_scores where collective_evaluation_id = new.id) then
      raise exception 'Des principes sont déjà notés avec cette version.' using errcode = '23514';
    end if;
    if new.match_id is not null and not exists (select 1 from public.matches m where m.id = new.match_id and m.club_id = new.club_id) then
      raise exception 'Match d''un autre club.' using errcode = '23514';
    end if;
    if new.training_session_id is not null and not exists (select 1 from public.training_sessions t where t.id = new.training_session_id and t.club_id = new.club_id) then
      raise exception 'Séance d''un autre club.' using errcode = '23514';
    end if;
    if new.system_id is not null and not exists (select 1 from public.game_systems s where s.id = new.system_id and s.club_id = new.club_id) then
      raise exception 'Système d''un autre club.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'collective_scores' then
    if not exists (select 1 from public.collective_evaluations e where e.id = new.collective_evaluation_id and e.club_id = new.club_id) then
      raise exception 'Évaluation incohérente (club).' using errcode = '23514';
    end if;
    if new.unit_kind = 'principe' and not exists (
      select 1 from public.collective_evaluations e join public.game_principles p on p.version_id = e.game_model_version_id
      where e.id = new.collective_evaluation_id and p.code = new.unit_code) then
      raise exception 'Principe hors du projet de jeu de cette évaluation.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
