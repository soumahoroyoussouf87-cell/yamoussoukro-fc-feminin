-- =============================================================================
-- Migration 021 — Phase 5 (livraison 4) : espace joueuse.
--
-- Une joueuse reliée à son compte (players.profile_id) consulte SES données,
-- jamais celles des autres :
--   · programme et séances publiés, convocations publiées, disponibilité (déjà ouverts) ;
--   · ses résultats de tests physiques validés, sa charge (sRPE), sa récupération ;
--   · ses plans de développement que le staff a choisi de partager (objectifs et
--     exercices, sans l'analyse du staff) ;
--   · les séquences vidéo que le staff a partagées avec elle.
-- Elle saisit elle-même son RPE après une séance (3 jours maximum) et son
-- questionnaire de récupération (aujourd'hui ou hier).
-- Tout passe par des fonctions `public.player_*` qui ne renvoient que des
-- colonnes choisies ; aucune donnée médicale n'est concernée.
-- =============================================================================

-- ----------------------------------------------------------------- Partage décidé par le staff
alter table public.development_plans add column shared_with_player boolean not null default false;
alter table public.clip_players add column shared_with_player boolean not null default false;

-- ----------------------------------------------------------------- Récupération : saisie par la joueuse
create policy wellness_records_select_player on public.wellness_records for select to authenticated
  using (player_id = app.my_player_id());
create policy wellness_records_insert_player on public.wellness_records for insert to authenticated
  with check (player_id = app.my_player_id() and recorded_on >= (now() at time zone 'Africa/Abidjan')::date - 1);
create policy wellness_records_update_player on public.wellness_records for update to authenticated
  using (player_id = app.my_player_id() and recorded_on >= (now() at time zone 'Africa/Abidjan')::date - 1)
  with check (player_id = app.my_player_id() and recorded_on >= (now() at time zone 'Africa/Abidjan')::date - 1);
create policy wellness_records_delete_player on public.wellness_records for delete to authenticated
  using (player_id = app.my_player_id() and recorded_on >= (now() at time zone 'Africa/Abidjan')::date - 1);

-- ----------------------------------------------------------------- Fonctions de l'espace joueuse
create or replace function app.require_player()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid := app.my_player_id();
begin
  if v is null then
    raise exception 'Compte non relié à une fiche joueuse.' using errcode = '42501';
  end if;
  return v;
end;
$$;
revoke all on function app.require_player() from public, anon, authenticated;

-- Tests physiques : uniquement les séances validées ou publiées.
create or replace function public.player_physical_results()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'protocol_id', r.protocol_id, 'protocol', p.name, 'quality', p.quality, 'unit', r.unit, 'better', r.better,
      'tested_on', s.tested_on, 'session', s.title, 'best_value', r.best_value, 'index_value', r.index_value,
      'protocol_version', r.protocol_version) order by p.sort_order, s.tested_on)
    from public.physical_test_results r
    join public.physical_test_sessions s on s.id = r.test_session_id
    join public.physical_test_protocols p on p.id = r.protocol_id
    where r.player_id = me and s.status in ('valide', 'publie') and r.best_value is not null
  ), '[]'::jsonb);
end;
$$;

-- Charge : entraînements (présences) et autres activités, depuis une date.
create or replace function public.player_load(p_from date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
begin
  return coalesce((
    select jsonb_agg(x order by x->>'date')
    from (
      select jsonb_build_object('date', t.session_date, 'source', 'entrainement', 'label', t.theme,
                                'minutes', a.minutes, 'rpe', a.rpe, 'srpe', a.srpe) x
      from public.training_attendance a join public.training_sessions t on t.id = a.session_id
      where a.player_id = me and t.session_date >= p_from and a.srpe is not null
      union all
      select jsonb_build_object('date', r.activity_on, 'source', r.source, 'label', coalesce(r.label, 'Match'),
                                'minutes', r.minutes, 'rpe', r.rpe, 'srpe', r.srpe)
      from public.rpe_records r
      where r.player_id = me and r.activity_on >= p_from
    ) q
  ), '[]'::jsonb);
end;
$$;

-- Séances des 3 derniers jours où la joueuse était présente : RPE à saisir ou à corriger.
create or replace function public.player_recent_sessions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
  today date := (now() at time zone 'Africa/Abidjan')::date;
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('session_id', t.id, 'date', t.session_date, 'theme', t.theme,
                                        'minutes', a.minutes, 'rpe', a.rpe) order by t.session_date desc)
    from public.training_attendance a join public.training_sessions t on t.id = a.session_id
    where a.player_id = me and a.status in ('present', 'retard')
      and t.session_date between today - 3 and today
  ), '[]'::jsonb);
end;
$$;

create or replace function public.player_set_session_rpe(p_session uuid, p_rpe smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
  today date := (now() at time zone 'Africa/Abidjan')::date;
  t public.training_sessions;
begin
  if p_rpe is null or p_rpe < 0 or p_rpe > 10 then
    raise exception 'RPE entre 0 et 10.' using errcode = '23514';
  end if;
  select * into t from public.training_sessions where id = p_session;
  if t.id is null or t.session_date not between today - 3 and today then
    raise exception 'Séance introuvable ou trop ancienne (3 jours maximum).' using errcode = '23514';
  end if;
  update public.training_attendance
     set rpe = p_rpe,
         minutes = coalesce(minutes, case when t.starts_at is not null and t.ends_at > t.starts_at
                                          then least(300, (extract(epoch from (t.ends_at - t.starts_at)) / 60)::int) end)
   where session_id = p_session and player_id = me and status in ('present', 'retard');
  if not found then
    raise exception 'Présence non enregistrée pour cette séance : voyez avec le staff.' using errcode = '23514';
  end if;
end;
$$;

-- Plans de développement partagés : objectifs et exercices, sans l'analyse du staff.
create or replace function public.player_development()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'title', d.title, 'starts_on', d.starts_on, 'ends_on', d.ends_on, 'status', d.status,
      'next_review_on', d.next_review_on,
      'objectives', coalesce((
        select jsonb_agg(jsonb_build_object(
          'label', o.label, 'dimension', o.dimension, 'measure', o.measure, 'baseline', o.baseline, 'target', o.target,
          'unit', o.unit, 'due_on', o.due_on, 'status', o.status,
          'actions', coalesce((
            select jsonb_agg(jsonb_build_object('label', a.label, 'frequency', a.frequency, 'notes', a.notes) order by a.sort_order)
            from public.development_actions a where a.objective_id = o.id), '[]'::jsonb)) order by o.sort_order)
        from public.development_objectives o where o.plan_id = d.id and o.status <> 'abandonne'), '[]'::jsonb))
      order by (d.status = 'actif') desc, d.starts_on desc)
    from public.development_plans d
    where d.player_id = me and d.shared_with_player and d.status <> 'abandonne'
  ), '[]'::jsonb);
end;
$$;

-- Séquences vidéo partagées avec la joueuse.
create or replace function public.player_videos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'start_s', c.start_s, 'end_s', c.end_s, 'qualification', c.qualification,
      'fact', c.fact, 'video_title', v.title, 'recorded_on', v.recorded_on, 'external_id', v.external_id)
      order by v.recorded_on desc nulls last, c.start_s)
    from public.clip_players cp
    join public.video_clips c on c.id = cp.clip_id
    join public.videos v on v.id = c.video_id
    where cp.player_id = me and cp.shared_with_player
  ), '[]'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['player_physical_results()', 'player_load(date)', 'player_recent_sessions()',
                           'player_set_session_rpe(uuid, smallint)', 'player_development()', 'player_videos()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ----------------------------------------------------------------- Convocations
-- La joueuse ne lit pas la table des matchs : la fonction renvoie le match, son statut et son numéro
-- pour les listes publiées uniquement.
create or replace function public.player_convocations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := app.require_player();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'match_id', m.id, 'kickoff_at', m.kickoff_at, 'venue', m.venue, 'home_away', m.home_away, 'matchday', m.matchday,
      'opponent', o.name, 'status', sp.status, 'shirt_number', sp.shirt_number) order by m.kickoff_at)
    from public.match_squad_players sp
    join public.match_squads s on s.id = sp.squad_id and s.status = 'publie'
    join public.matches m on m.id = s.match_id
    left join public.opponents o on o.id = m.opponent_id
    where sp.player_id = me and m.kickoff_at >= now() - interval '1 day' and m.status <> 'annule'
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.player_convocations() from public, anon;
grant execute on function public.player_convocations() to authenticated;
