-- =============================================================================
-- Migration 023 — Rapports bilan : commentaires du staff par domaine et période.
--
-- Les chiffres des bilans sont calculés à l'affichage à partir des données déjà
-- saisies (matchs, séances, évaluations, tests, charges, GPS, vidéo, médical).
-- Cette table garde uniquement ce que le staff écrit : synthèse, points forts,
-- axes prioritaires, et l'état du bilan (brouillon / validé).
--
-- Un bilan = un domaine + une période fixe (« saison:<id> » ou « mois:AAAA-MM »),
-- pour que le commentaire reste attaché à la même période dans le temps.
--
-- Droits par domaine (lecture / écriture), « reports.read » requis en plus hors médical :
--   coach        reports.read                     / reports.write
--   performance  evaluations.read ou sportscience  / reports.write
--   medical      medical.read                     / medical.write   (seul le staff médical)
--   video        video.read                       / reports.write + video.read
--   competition  matches.read                     / reports.write
--   tactique     evaluations.read                 / reports.write
--   joueuses     players.read + evaluations.read  / reports.write
-- Le journal des bilans médicaux va dans `medical.audit_logs`, jamais dans le
-- journal général (lisible par l'administrateur).
-- =============================================================================

create table public.report_reviews (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references public.clubs(id) on delete cascade,
  domain        text not null check (domain in ('coach', 'performance', 'medical', 'video', 'competition', 'tactique', 'joueuses')),
  period_key    text not null check (period_key ~ '^(saison:[0-9a-f-]{36}|mois:[0-9]{4}-[0-9]{2})$'),
  period_label  text not null check (length(trim(period_label)) between 2 and 80),
  period_from   date not null,
  period_to     date not null,
  summary       text check (length(summary) <= 4000),
  strengths     text check (length(strengths) <= 2000),
  priorities    text check (length(priorities) <= 2000),
  status        text not null default 'brouillon' check (status in ('brouillon', 'valide')),
  validated_by  uuid references auth.users(id) on delete set null,
  validated_at  timestamptz,
  created_by    uuid references auth.users(id) on delete set null default auth.uid(),
  updated_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (club_id, domain, period_key),
  check (period_to >= period_from)
);

-- ----------------------------------------------------------------- Droits par domaine
create or replace function app.can_report_domain(p_club uuid, p_domain text, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_club_staff(p_club)
    and (p_domain = 'medical' or app.has_permission(p_club, 'reports.read'))
    and case p_domain
    when 'medical' then app.has_permission(p_club, case when p_write then 'medical.write' else 'medical.read' end)
    when 'coach' then app.has_permission(p_club, case when p_write then 'reports.write' else 'reports.read' end)
    when 'performance' then (app.has_permission(p_club, 'evaluations.read') or app.has_permission(p_club, 'sportscience.read'))
                            and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'video' then app.has_permission(p_club, 'video.read') and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'competition' then app.has_permission(p_club, 'matches.read') and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'tactique' then app.has_permission(p_club, 'evaluations.read') and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'joueuses' then app.has_permission(p_club, 'players.read') and app.has_permission(p_club, 'evaluations.read')
                         and (not p_write or app.has_permission(p_club, 'reports.write'))
    else false
  end;
$$;
revoke all on function app.can_report_domain(uuid, text, boolean) from public, anon;
grant execute on function app.can_report_domain(uuid, text, boolean) to authenticated;

-- ----------------------------------------------------------------- Garde : auteur, validation
create or replace function app.guard_report_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.domain <> old.domain or new.period_key <> old.period_key or new.club_id <> old.club_id) then
    raise exception 'Le domaine et la période d''un bilan ne se modifient pas.' using errcode = '23514';
  end if;
  new.updated_by := (select auth.uid());
  if new.status = 'valide' and (tg_op = 'INSERT' or old.status <> 'valide') then
    new.validated_by := (select auth.uid());
    new.validated_at := now();
  elsif new.status <> 'valide' then
    new.validated_by := null;
    new.validated_at := null;
  end if;
  return new;
end;
$$;

-- Journal : les bilans médicaux vont dans le journal médical, les autres dans le journal général.
create or replace function app.audit_report_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
begin
  if v_row ->> 'domain' = 'medical' then
    insert into medical.audit_logs (club_id, actor_id, action, table_name, record_id, old_data, new_data)
    values ((v_row ->> 'club_id')::uuid, (select auth.uid()), tg_op, tg_table_name, (v_row ->> 'id')::uuid,
            case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
            case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  else
    insert into public.audit_logs (club_id, actor_id, action, table_name, record_id, old_data, new_data)
    values ((v_row ->> 'club_id')::uuid, (select auth.uid()), tg_op, tg_table_name, (v_row ->> 'id')::uuid,
            case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
            case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_report_reviews_updated before update on public.report_reviews
  for each row execute function app.set_updated_at();
create trigger trg_report_reviews_guard before insert or update on public.report_reviews
  for each row execute function app.guard_report_review();
create trigger trg_report_reviews_audit after insert or update or delete on public.report_reviews
  for each row execute function app.audit_report_review();

alter table public.report_reviews enable row level security;
revoke all on public.report_reviews from anon;

create policy report_reviews_select on public.report_reviews for select to authenticated
  using (app.can_report_domain(club_id, domain, false));
create policy report_reviews_insert on public.report_reviews for insert to authenticated
  with check (app.can_report_domain(club_id, domain, true));
create policy report_reviews_update on public.report_reviews for update to authenticated
  using (app.can_report_domain(club_id, domain, true)) with check (app.can_report_domain(club_id, domain, true));
create policy report_reviews_delete on public.report_reviews for delete to authenticated
  using (app.can_report_domain(club_id, domain, true));

comment on table public.report_reviews is 'Rapports bilan : commentaire du staff par domaine et par période (les chiffres sont calculés à l''affichage).';
