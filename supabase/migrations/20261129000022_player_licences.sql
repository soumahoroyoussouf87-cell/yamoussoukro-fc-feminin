-- =============================================================================
-- Migration 022 — Licences fédérales confidentielles et nom officiel.
--
-- Le numéro de licence FIF quitte la table `players` (lisible par tout le staff
-- et par la joueuse elle-même) pour une table dédiée `player_licences`, visible
-- uniquement avec la permission « players.documents.read » (Administrateur,
-- Directeur sportif, Team Manager) et modifiable avec « players.documents.write ».
-- Aucune joueuse n'y a accès, pas même pour sa propre licence.
--
-- `players.official_name` garde l'identité complète telle qu'écrite sur la
-- licence ; `first_name` reste le prénom d'usage affiché sur les listes et
-- affiches.
-- =============================================================================

alter table public.players
  add column official_name text check (official_name is null or length(trim(official_name)) between 2 and 160);

comment on column public.players.official_name is 'Identité complète telle qu''écrite sur la licence fédérale.';

create table public.player_licences (
  player_id       uuid primary key references public.players(id) on delete cascade,
  club_id         uuid not null references public.clubs(id) on delete cascade,
  licence_number  text not null check (length(trim(licence_number)) between 3 and 40),
  category        text check (category in ('professionnel', 'amateur')),
  season_label    text check (season_label is null or length(season_label) <= 20),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (club_id, licence_number)
);
create trigger trg_player_licences_updated before update on public.player_licences
  for each row execute function app.set_updated_at();
create trigger trg_player_licences_audit after insert or update or delete on public.player_licences
  for each row execute function app.audit_row();

-- La licence appartient au même club que la joueuse.
create or replace function app.check_licence_club()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
    raise exception 'licence et joueuse de clubs différents';
  end if;
  return new;
end;
$$;
create trigger trg_player_licences_club before insert or update on public.player_licences
  for each row execute function app.check_licence_club();

alter table public.player_licences enable row level security;
revoke all on public.player_licences from anon;

create policy player_licences_select on public.player_licences for select to authenticated
  using (app.has_permission(club_id, 'players.documents.read'));
create policy player_licences_insert on public.player_licences for insert to authenticated
  with check (app.has_permission(club_id, 'players.documents.write'));
create policy player_licences_update on public.player_licences for update to authenticated
  using (app.has_permission(club_id, 'players.documents.write'))
  with check (app.has_permission(club_id, 'players.documents.write'));
create policy player_licences_delete on public.player_licences for delete to authenticated
  using (app.has_permission(club_id, 'players.documents.write'));

-- Reprise des numéros déjà saisis, puis suppression de l'ancienne colonne.
insert into public.player_licences (player_id, club_id, licence_number)
select id, club_id, trim(licence_number) from public.players
where licence_number is not null and trim(licence_number) <> ''
on conflict do nothing;

drop index if exists public.players_licence_unique;
alter table public.players drop column licence_number;
