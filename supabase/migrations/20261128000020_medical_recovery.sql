-- =============================================================================
-- Migration 020 — Phase 5 (livraison 3) : suivi médical et récupération.
--
-- Médical : schéma séparé `medical`, sans aucun accès direct par l'API. Le staff
-- médical (permissions medical.read / medical.write) passe uniquement par les
-- fonctions `public.medical_*` ci-dessous, qui vérifient la permission à chaque
-- appel. Aucun diagnostic n'est enregistré : zone du corps, côté, contexte,
-- mécanisme, étapes du retour au jeu et observations de soins. L'historique des
-- modifications médicales est gardé dans `medical.audit_logs`, jamais dans le
-- journal général (que l'administrateur peut lire).
--
-- Le reste du staff ne voit que la disponibilité sportive (indisponible /
-- restreinte, motif « blessure »), mise à jour automatiquement.
--
-- Récupération : questionnaire quotidien facultatif (sommeil, fatigue,
-- courbatures, stress, humeur), saisi par le staff, lu par la sport science.
-- =============================================================================

create schema if not exists medical;
revoke all on schema medical from public, anon, authenticated;

create table medical.injuries (
  id                  uuid primary key default gen_random_uuid(),
  club_id             uuid not null references public.clubs(id) on delete cascade,
  player_id           uuid not null references public.players(id) on delete cascade,
  occurred_on         date not null,
  context             text not null check (context in ('entrainement', 'match', 'hors_football', 'inconnu')),
  mechanism           text not null check (mechanism in ('contact', 'sans_contact', 'surutilisation', 'inconnu')),
  body_zone           text not null check (body_zone in ('tete_cou', 'epaule', 'bras_coude', 'poignet_main', 'dos_lombaires',
                        'thorax_abdomen', 'hanche_aine', 'cuisse_avant', 'cuisse_arriere', 'genou', 'jambe_mollet', 'cheville', 'pied', 'autre')),
  side                text not null check (side in ('gauche', 'droite', 'bilateral', 'sans_objet')),
  -- Dernière étape du retour au jeu (tenue à jour par la base).
  phase               text not null default 'soins' check (phase in ('soins', 'reathletisation', 'reprise_individuelle', 'reprise_partielle', 'reprise_complete')),
  expected_return_on  date,
  returned_on         date,
  care_notes          text check (length(care_notes) <= 1000),
  availability_id     uuid references public.player_availability(id) on delete set null,
  created_by          uuid references auth.users(id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (expected_return_on is null or expected_return_on >= occurred_on),
  check (returned_on is null or returned_on >= occurred_on)
);
create index injuries_club_idx on medical.injuries(club_id, occurred_on desc);
create index injuries_player_idx on medical.injuries(player_id);

create table medical.injury_steps (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references public.clubs(id) on delete cascade,
  injury_id   uuid not null references medical.injuries(id) on delete cascade,
  step_on     date not null,
  phase       text not null check (phase in ('soins', 'reathletisation', 'reprise_individuelle', 'reprise_partielle', 'reprise_complete')),
  note        text check (length(note) <= 500),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index injury_steps_injury_idx on medical.injury_steps(injury_id, step_on);

create table medical.audit_logs (
  id          bigint generated always as identity primary key,
  club_id     uuid,
  actor_id    uuid,
  action      text not null,
  table_name  text not null,
  record_id   uuid,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

create or replace function medical.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
begin
  insert into medical.audit_logs (club_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (nullif(v_row ->> 'club_id', '')::uuid, (select auth.uid()), tg_op, tg_table_name, nullif(v_row ->> 'id', '')::uuid,
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end;
$$;

create trigger trg_injuries_updated before update on medical.injuries
  for each row execute function app.set_updated_at();
create trigger trg_injuries_audit after insert or update or delete on medical.injuries
  for each row execute function medical.audit_row();
create trigger trg_injury_steps_audit after insert or update or delete on medical.injury_steps
  for each row execute function medical.audit_row();

-- Défense en profondeur : RLS active sans aucune politique (personne ne lit en direct).
alter table medical.injuries enable row level security;
alter table medical.injury_steps enable row level security;
alter table medical.audit_logs enable row level security;
revoke all on all tables in schema medical from public, anon, authenticated;
revoke all on all functions in schema medical from public, anon, authenticated;

-- ----------------------------------------------------------------- Synchronisation
-- Étape courante, date de retour et disponibilité sportive (sans détail médical).
create or replace function medical.sync_injury(p_injury uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i medical.injuries;
  s medical.injury_steps;
  v_avail uuid;
begin
  select * into i from medical.injuries where id = p_injury;
  if i.id is null then return; end if;
  select * into s from medical.injury_steps where injury_id = p_injury order by step_on desc, created_at desc limit 1;
  update medical.injuries
     set phase = coalesce(s.phase, 'soins'),
         returned_on = case when s.phase = 'reprise_complete' then s.step_on end
   where id = p_injury;

  v_avail := i.availability_id;
  if v_avail is null or not exists (select 1 from public.player_availability where id = v_avail) then
    insert into public.player_availability (club_id, player_id, status, reason, starts_on, expected_end_on, created_by)
    values (i.club_id, i.player_id, 'indisponible', 'blessure', i.occurred_on, i.expected_return_on, (select auth.uid()))
    returning id into v_avail;
    update medical.injuries set availability_id = v_avail where id = p_injury;
  end if;
  update public.player_availability
     set status = case when s.phase = 'reprise_partielle' then 'restreinte'::public.availability_status else 'indisponible'::public.availability_status end,
         reason = 'blessure',
         starts_on = i.occurred_on,
         expected_end_on = i.expected_return_on,
         -- `ended_on` = dernier jour d'indisponibilité : la joueuse est disponible le jour de la reprise complète.
         ended_on = case when s.phase = 'reprise_complete' then greatest(i.occurred_on, s.step_on - 1) end
   where id = v_avail;
end;
$$;

create or replace function medical.check_dates(p_club uuid, p_player uuid, p_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.players p where p.id = p_player and p.club_id = p_club) then
    raise exception 'Joueuse d''un autre club.' using errcode = '23514';
  end if;
  if p_on > (now() at time zone 'Africa/Abidjan')::date then
    raise exception 'Date future impossible.' using errcode = '23514';
  end if;
end;
$$;
revoke all on all functions in schema medical from public, anon, authenticated;

-- ----------------------------------------------------------------- Accès (staff médical)
create or replace function public.medical_injuries(p_club uuid, p_player uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.has_permission(p_club, 'medical.read') then
    raise exception 'Accès réservé au staff médical.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(i) - 'availability_id' || jsonb_build_object('steps', coalesce((
             select jsonb_agg(to_jsonb(s) order by s.step_on, s.created_at) from medical.injury_steps s where s.injury_id = i.id), '[]'::jsonb))
           order by (i.returned_on is null) desc, i.occurred_on desc, i.created_at desc)
    from medical.injuries i
    where i.club_id = p_club and (p_player is null or i.player_id = p_player)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.medical_save_injury(
  p_club uuid, p_id uuid, p_player uuid, p_occurred_on date, p_context text, p_mechanism text,
  p_body_zone text, p_side text, p_expected_return_on date, p_care_notes text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  if not app.has_permission(p_club, 'medical.write') then
    raise exception 'Accès réservé au staff médical.' using errcode = '42501';
  end if;
  perform medical.check_dates(p_club, p_player, p_occurred_on);
  if v_id is null then
    insert into medical.injuries (club_id, player_id, occurred_on, context, mechanism, body_zone, side, expected_return_on, care_notes)
    values (p_club, p_player, p_occurred_on, p_context, p_mechanism, p_body_zone, p_side, p_expected_return_on, nullif(trim(p_care_notes), ''))
    returning id into v_id;
    insert into medical.injury_steps (club_id, injury_id, step_on, phase) values (p_club, v_id, p_occurred_on, 'soins');
  else
    update medical.injuries
       set occurred_on = p_occurred_on, context = p_context, mechanism = p_mechanism, body_zone = p_body_zone, side = p_side,
           expected_return_on = p_expected_return_on, care_notes = nullif(trim(p_care_notes), '')
     where id = v_id and club_id = p_club and player_id = p_player;
    if not found then
      raise exception 'Blessure introuvable.' using errcode = 'P0002';
    end if;
    if exists (select 1 from medical.injury_steps where injury_id = v_id and step_on < p_occurred_on) then
      raise exception 'Une étape précède la date de la blessure.' using errcode = '23514';
    end if;
  end if;
  perform medical.sync_injury(v_id);
  return v_id;
end;
$$;

create or replace function public.medical_add_step(p_injury uuid, p_step_on date, p_phase text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  i medical.injuries;
  v_id uuid;
begin
  select * into i from medical.injuries where id = p_injury;
  if i.id is null or not app.has_permission(i.club_id, 'medical.write') then
    raise exception 'Accès réservé au staff médical.' using errcode = '42501';
  end if;
  perform medical.check_dates(i.club_id, i.player_id, p_step_on);
  if p_step_on < i.occurred_on then
    raise exception 'L''étape ne peut précéder la blessure.' using errcode = '23514';
  end if;
  insert into medical.injury_steps (club_id, injury_id, step_on, phase, note)
  values (i.club_id, i.id, p_step_on, p_phase, nullif(trim(p_note), ''))
  returning id into v_id;
  perform medical.sync_injury(i.id);
  return v_id;
end;
$$;

create or replace function public.medical_delete_step(p_step uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s medical.injury_steps;
begin
  select * into s from medical.injury_steps where id = p_step;
  if s.id is null or not app.has_permission(s.club_id, 'medical.write') then
    raise exception 'Accès réservé au staff médical.' using errcode = '42501';
  end if;
  if (select count(*) from medical.injury_steps where injury_id = s.injury_id) <= 1 then
    raise exception 'La première étape ne se supprime pas : supprimez la blessure.' using errcode = '23514';
  end if;
  delete from medical.injury_steps where id = p_step;
  perform medical.sync_injury(s.injury_id);
end;
$$;

create or replace function public.medical_delete_injury(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i medical.injuries;
begin
  select * into i from medical.injuries where id = p_id;
  if i.id is null or not app.has_permission(i.club_id, 'medical.write') then
    raise exception 'Accès réservé au staff médical.' using errcode = '42501';
  end if;
  delete from medical.injuries where id = p_id;
  if i.availability_id is not null then
    delete from public.player_availability where id = i.availability_id;
  end if;
end;
$$;

revoke all on function public.medical_injuries(uuid, uuid) from public, anon;
revoke all on function public.medical_save_injury(uuid, uuid, uuid, date, text, text, text, text, date, text) from public, anon;
revoke all on function public.medical_add_step(uuid, date, text, text) from public, anon;
revoke all on function public.medical_delete_step(uuid) from public, anon;
revoke all on function public.medical_delete_injury(uuid) from public, anon;
grant execute on function public.medical_injuries(uuid, uuid) to authenticated;
grant execute on function public.medical_save_injury(uuid, uuid, uuid, date, text, text, text, text, date, text) to authenticated;
grant execute on function public.medical_add_step(uuid, date, text, text) to authenticated;
grant execute on function public.medical_delete_step(uuid) to authenticated;
grant execute on function public.medical_delete_injury(uuid) to authenticated;

-- ----------------------------------------------------------------- Récupération
-- Échelles de 1 à 5 : sommeil et humeur (5 = très bon) ; fatigue, courbatures et stress (5 = très élevé).
create table public.wellness_records (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references public.clubs(id) on delete cascade,
  player_id      uuid not null references public.players(id) on delete cascade,
  recorded_on    date not null,
  sleep_hours    numeric(3,1) check (sleep_hours between 0 and 16),
  sleep_quality  smallint check (sleep_quality between 1 and 5),
  fatigue        smallint check (fatigue between 1 and 5),
  soreness       smallint check (soreness between 1 and 5),
  stress         smallint check (stress between 1 and 5),
  mood           smallint check (mood between 1 and 5),
  note           text check (length(note) <= 300),
  recorded_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (player_id, recorded_on),
  check (num_nonnulls(sleep_hours, sleep_quality, fatigue, soreness, stress, mood) > 0)
);
create index wellness_records_club_idx on public.wellness_records(club_id, recorded_on desc);

create or replace function app.guard_wellness()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
    raise exception 'Joueuse d''un autre club.' using errcode = '23514';
  end if;
  if new.recorded_on > (now() at time zone 'Africa/Abidjan')::date then
    raise exception 'Date future impossible.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger trg_wellness_records_updated before update on public.wellness_records
  for each row execute function app.set_updated_at();
create trigger trg_wellness_records_guard before insert or update on public.wellness_records
  for each row execute function app.guard_wellness();
-- Pas de journal général : ces réponses restent hors de portée de l'administrateur.

alter table public.wellness_records enable row level security;
revoke all on public.wellness_records from anon;
create policy wellness_records_select on public.wellness_records for select to authenticated
  using (app.has_permission(club_id, 'sportscience.read') or app.has_permission(club_id, 'medical.read'));
create policy wellness_records_insert on public.wellness_records for insert to authenticated
  with check (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'));
create policy wellness_records_update on public.wellness_records for update to authenticated
  using (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'))
  with check (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'));
create policy wellness_records_delete on public.wellness_records for delete to authenticated
  using (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'));
