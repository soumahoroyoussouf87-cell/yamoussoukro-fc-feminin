-- =============================================================================
-- Migration 019 — Phase 5 (livraison 2) : données GPS importées (§38).
--
-- Une importation = un fichier CSV exporté par le logiciel du capteur (STATSports,
-- Catapult, Polar, PlayerTek…). Chaque ligne du fichier devient une mesure par
-- joueuse (session entière ou exercice), après correspondance des colonnes et des
-- noms dans le navigateur. Seules les valeurs présentes dans le fichier sont
-- enregistrées : aucune mesure n'est jamais calculée, complétée ou estimée.
-- La ligne d'origine est conservée (`raw`) pour la traçabilité.
-- =============================================================================

create table public.gps_sessions (
  id                   uuid primary key default gen_random_uuid(),
  club_id              uuid not null references public.clubs(id) on delete cascade,
  session_date         date not null,
  label                text not null check (length(trim(label)) between 2 and 160),
  source               text not null check (source in ('statsports', 'catapult', 'polar', 'playertek', 'autre')),
  file_name            text check (length(file_name) <= 255),
  training_session_id  uuid references public.training_sessions(id) on delete set null,
  match_id             uuid references public.matches(id) on delete set null,
  notes                text check (length(notes) <= 1000),
  imported_by          uuid references auth.users(id) on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (training_session_id is null or match_id is null)
);
create index gps_sessions_club_idx on public.gps_sessions(club_id, session_date desc);

create table public.gps_metrics (
  id                 uuid primary key default gen_random_uuid(),
  club_id            uuid not null references public.clubs(id) on delete cascade,
  gps_session_id     uuid not null references public.gps_sessions(id) on delete cascade,
  player_id          uuid not null references public.players(id) on delete cascade,
  -- '' = session entière ; sinon nom de l'exercice (« drill ») tel qu'il figure dans le fichier.
  drill              text not null default '' check (length(drill) <= 120),
  duration_min       numeric(6,1) check (duration_min > 0 and duration_min <= 600),
  total_distance_m   numeric(8,1) check (total_distance_m >= 0 and total_distance_m <= 30000),
  hsr_distance_m     numeric(8,1) check (hsr_distance_m >= 0 and hsr_distance_m <= 15000),
  sprint_distance_m  numeric(8,1) check (sprint_distance_m >= 0 and sprint_distance_m <= 10000),
  max_speed_kmh      numeric(4,1) check (max_speed_kmh > 0 and max_speed_kmh <= 45),
  sprints            smallint check (sprints between 0 and 500),
  accelerations      smallint check (accelerations between 0 and 2000),
  decelerations      smallint check (decelerations between 0 and 2000),
  hr_avg             smallint check (hr_avg between 30 and 230),
  hr_max             smallint check (hr_max between 30 and 240),
  player_load        numeric(8,1) check (player_load >= 0 and player_load <= 5000),
  raw                jsonb not null default '{}'::jsonb check (jsonb_typeof(raw) = 'object' and pg_column_size(raw) <= 8192),
  created_at         timestamptz not null default now(),
  unique (gps_session_id, player_id, drill),
  check (hsr_distance_m is null or total_distance_m is null or hsr_distance_m <= total_distance_m),
  check (sprint_distance_m is null or total_distance_m is null or sprint_distance_m <= total_distance_m),
  check (hr_avg is null or hr_max is null or hr_avg <= hr_max),
  check (num_nonnulls(duration_min, total_distance_m, hsr_distance_m, sprint_distance_m, max_speed_kmh,
                      sprints, accelerations, decelerations, hr_avg, hr_max, player_load) > 0)
);
create index gps_metrics_player_idx on public.gps_metrics(player_id);

-- ----------------------------------------------------------------- Gardes
create or replace function app.guard_gps_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.training_session_id is not null
     and not exists (select 1 from public.training_sessions t where t.id = new.training_session_id and t.club_id = new.club_id) then
    raise exception 'Séance d''un autre club.' using errcode = '23514';
  end if;
  if new.match_id is not null
     and not exists (select 1 from public.matches m where m.id = new.match_id and m.club_id = new.club_id) then
    raise exception 'Match d''un autre club.' using errcode = '23514';
  end if;
  if new.session_date > (now() at time zone 'Africa/Abidjan')::date then
    raise exception 'On n''importe pas les données GPS d''une date future.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function app.guard_gps_metric()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.gps_sessions s where s.id = new.gps_session_id and s.club_id = new.club_id)
     or not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
    raise exception 'Mesure GPS incohérente (club).' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.gps_session_id <> old.gps_session_id) then
    raise exception 'Une mesure ne change pas d''importation.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------- Triggers, RLS
create trigger trg_gps_sessions_updated before update on public.gps_sessions
  for each row execute function app.set_updated_at();
create trigger trg_gps_sessions_guard before insert or update on public.gps_sessions
  for each row execute function app.guard_gps_session();
create trigger trg_gps_metrics_guard before insert or update on public.gps_metrics
  for each row execute function app.guard_gps_metric();
create trigger trg_gps_sessions_audit after insert or update or delete on public.gps_sessions
  for each row execute function app.audit_row();

do $$
declare t text;
begin
  foreach t in array array['gps_sessions','gps_metrics'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format($f$create policy %1$s_select on public.%1$I for select to authenticated
      using (app.has_permission(club_id, 'sportscience.read'))$f$, t);
    execute format($f$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (app.has_permission(club_id, 'sportscience.write'))$f$, t);
    execute format($f$create policy %1$s_update on public.%1$I for update to authenticated
      using (app.has_permission(club_id, 'sportscience.write')) with check (app.has_permission(club_id, 'sportscience.write'))$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$I for delete to authenticated
      using (app.has_permission(club_id, 'sportscience.write'))$f$, t);
  end loop;
end $$;
