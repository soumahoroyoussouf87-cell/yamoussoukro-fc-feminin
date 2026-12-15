-- Pesées des joueuses : poids et taille à une date, IMC calculé par la base.
-- Une pesée par joueuse et par jour. La taille de la fiche suit la pesée la plus récente.
-- L'IMC est un repère indicatif : il ne fixe pas un poids cible (surtout chez les moins de 18 ans).

create table public.body_measurements (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references public.clubs(id) on delete cascade,
  player_id    uuid not null references public.players(id) on delete cascade,
  measured_on  date not null,
  weight_kg    numeric(4,1) not null check (weight_kg between 25 and 150),
  height_cm    smallint not null check (height_cm between 120 and 210),
  bmi          numeric(4,1) generated always as (round(weight_kg * 10000 / (height_cm * height_cm), 1)) stored,
  note         text check (length(note) <= 300),
  recorded_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (player_id, measured_on)
);
create index body_measurements_club_idx on public.body_measurements(club_id, measured_on desc);

create or replace function app.guard_body_measurement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
    raise exception 'Joueuse d''un autre club.' using errcode = '23514';
  end if;
  if new.measured_on > (now() at time zone 'Africa/Abidjan')::date then
    raise exception 'Date future impossible.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- La taille de la fiche joueuse reprend celle de sa pesée la plus récente.
create or replace function app.sync_player_height()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.body_measurements b
                 where b.player_id = new.player_id and b.measured_on > new.measured_on) then
    update public.players set height_cm = new.height_cm
     where id = new.player_id and height_cm is distinct from new.height_cm;
  end if;
  return null;
end;
$$;

create trigger trg_body_measurements_updated before update on public.body_measurements
  for each row execute function app.set_updated_at();
create trigger trg_body_measurements_guard before insert or update on public.body_measurements
  for each row execute function app.guard_body_measurement();
create trigger trg_body_measurements_height after insert or update on public.body_measurements
  for each row execute function app.sync_player_height();
create trigger trg_body_measurements_audit after insert or update or delete on public.body_measurements
  for each row execute function app.audit_row();

alter table public.body_measurements enable row level security;
revoke all on public.body_measurements from anon;
create policy body_measurements_select on public.body_measurements for select to authenticated
  using (app.has_permission(club_id, 'sportscience.read') or app.has_permission(club_id, 'medical.read'));
create policy body_measurements_insert on public.body_measurements for insert to authenticated
  with check (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'));
create policy body_measurements_update on public.body_measurements for update to authenticated
  using (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'))
  with check (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'));
create policy body_measurements_delete on public.body_measurements for delete to authenticated
  using (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'medical.write'));
