-- =============================================================================
-- Migration 028 — Feuille de route (programme de la journée de match).
--
-- Studio graphique de la rubrique Avant-match : chaque feuille de route est
-- associée à une rencontre du calendrier et enregistre SÉPARÉMENT :
--   * les informations du match (info, jsonb) ;
--   * le programme de la journée (table match_roadmap_items, une ligne par activité) ;
--   * la configuration graphique de l'affiche (design, jsonb : modèle, format,
--     couleurs, positions et styles modifiés dans l'éditeur).
-- Médiathèque du studio (photos d'équipe, logos, arrière-plans) : bucket PRIVÉ
-- « roadmap-media » + table roadmap_media. Les photos importées sont utilisées
-- telles quelles (aucune retouche, aucune génération).
--
-- Droits : lecture = « matches.read » ; création / modification / validation =
-- nouvelle permission « roadmaps.write » (staff technique, manager, communication).
-- =============================================================================

insert into public.permissions (code, module, label, is_sensitive, phase)
values ('roadmaps.write', 'competition', 'Créer et modifier les feuilles de route (affiches)', false, 2)
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.code in ('admin', 'sporting_director', 'head_coach', 'assistant_coach', 'video_analyst', 'team_manager', 'communication')
  and p.code = 'roadmaps.write'
on conflict do nothing;

-- ----------------------------------------------------------------- Feuilles de route
create table public.match_roadmaps (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references public.clubs(id) on delete cascade,
  match_id       uuid references public.matches(id) on delete set null,
  title          text not null default 'Feuille de route' check (length(title) between 1 and 120),
  status         text not null default 'brouillon' check (status in ('brouillon', 'valide')),
  info           jsonb not null default '{}'::jsonb check (jsonb_typeof(info) = 'object' and length(info::text) <= 20000),
  design         jsonb not null default '{}'::jsonb check (jsonb_typeof(design) = 'object' and length(design::text) <= 400000),
  thumbnail      text check (thumbnail is null or (thumbnail like 'data:image/jpeg;base64,%' and length(thumbnail) <= 300000)),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index match_roadmaps_club_idx on public.match_roadmaps(club_id, updated_at desc);
create index match_roadmaps_match_idx on public.match_roadmaps(match_id);

comment on table public.match_roadmaps is 'Feuilles de route (affiche du programme de la journée de match). info = données du match, design = configuration graphique.';

create table public.match_roadmap_items (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references public.clubs(id) on delete cascade,
  roadmap_id     uuid not null references public.match_roadmaps(id) on delete cascade,
  position       smallint not null check (position between 0 and 99),
  time           text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  label          text not null check (length(label) between 1 and 80),
  description    text check (length(description) <= 200),
  location       text check (length(location) <= 80),
  icon           text not null default 'horaire' check (icon ~ '^[a-z_-]{1,30}$'),
  color          text check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (roadmap_id, position)
);
create index match_roadmap_items_roadmap_idx on public.match_roadmap_items(roadmap_id, position);

create table public.roadmap_media (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references public.clubs(id) on delete cascade,
  kind           text not null check (kind in ('photo', 'logo', 'arriere_plan')),
  label          text not null check (length(label) between 1 and 120),
  storage_path   text not null unique,
  width          integer check (width > 0),
  height         integer check (height > 0),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index roadmap_media_club_idx on public.roadmap_media(club_id, kind, created_at desc);

-- Cohérence : la rencontre et les activités appartiennent au même club que la feuille de route.
create or replace function app.guard_roadmap_club()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'match_roadmaps' then
    if new.match_id is not null and not exists (select 1 from public.matches m where m.id = new.match_id and m.club_id = new.club_id) then
      raise exception 'Rencontre inconnue pour ce club';
    end if;
    if tg_op = 'UPDATE' then
      new.club_id := old.club_id;
      new.created_by := old.created_by;
      new.created_at := old.created_at;
      new.updated_by := auth.uid();
    end if;
  else
    if not exists (select 1 from public.match_roadmaps r where r.id = new.roadmap_id and r.club_id = new.club_id) then
      raise exception 'Feuille de route inconnue pour ce club';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_match_roadmaps_guard before insert or update on public.match_roadmaps
  for each row execute function app.guard_roadmap_club();
create trigger trg_match_roadmap_items_guard before insert or update on public.match_roadmap_items
  for each row execute function app.guard_roadmap_club();

do $$
declare t text;
begin
  foreach t in array array['match_roadmaps','match_roadmap_items'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                      for each row execute function app.set_updated_at()', t);
  end loop;
  foreach t in array array['match_roadmaps','roadmap_media'] loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                      for each row execute function app.audit_row()', t);
  end loop;
end $$;

-- ----------------------------------------------------------------- RLS
alter table public.match_roadmaps enable row level security;
alter table public.match_roadmap_items enable row level security;
alter table public.roadmap_media enable row level security;

do $$
declare t text;
begin
  foreach t in array array['match_roadmaps','match_roadmap_items','roadmap_media'] loop
    execute format($f$create policy %1$s_select on public.%1$I for select to authenticated
      using (app.has_permission(club_id, 'matches.read'))$f$, t);
    execute format($f$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (app.has_permission(club_id, 'roadmaps.write'))$f$, t);
    execute format($f$create policy %1$s_update on public.%1$I for update to authenticated
      using (app.has_permission(club_id, 'roadmaps.write')) with check (app.has_permission(club_id, 'roadmaps.write'))$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$I for delete to authenticated
      using (app.has_permission(club_id, 'roadmaps.write'))$f$, t);
  end loop;
end $$;

revoke all on public.match_roadmaps, public.match_roadmap_items, public.roadmap_media from anon;

-- Enregistrement atomique (sauvegarde automatique) : informations, programme et design en une transaction.
-- SECURITY INVOKER : la RLS s'applique avec les droits de l'utilisateur.
create or replace function public.save_match_roadmap(p_roadmap uuid, p_title text, p_info jsonb, p_design jsonb, p_items jsonb, p_thumbnail text default null)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_club uuid;
  v_at timestamptz;
begin
  update public.match_roadmaps
     set title = coalesce(nullif(btrim(p_title), ''), title),
         info = coalesce(p_info, info),
         design = coalesce(p_design, design),
         thumbnail = coalesce(p_thumbnail, thumbnail)
   where id = p_roadmap
  returning club_id, updated_at into v_club, v_at;
  if v_club is null then
    raise exception 'Feuille de route introuvable ou droits insuffisants';
  end if;
  if p_items is not null then
    delete from public.match_roadmap_items where roadmap_id = p_roadmap;
    insert into public.match_roadmap_items (club_id, roadmap_id, position, time, label, description, location, icon, color)
    select v_club, p_roadmap, (e.ord - 1)::smallint, e.item->>'time', btrim(e.item->>'label'),
           nullif(btrim(coalesce(e.item->>'description', '')), ''), nullif(btrim(coalesce(e.item->>'location', '')), ''),
           coalesce(nullif(e.item->>'icon', ''), 'horaire'), nullif(e.item->>'color', '')
      from jsonb_array_elements(p_items) with ordinality as e(item, ord);
  end if;
  return v_at;
end;
$$;
revoke all on function public.save_match_roadmap(uuid, text, jsonb, jsonb, jsonb, text) from public, anon;
grant execute on function public.save_match_roadmap(uuid, text, jsonb, jsonb, jsonb, text) to authenticated;

-- ----------------------------------------------------------------- Stockage (privé)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('roadmap-media', 'roadmap-media', false, 10485760, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy roadmap_media_read on storage.objects for select to authenticated
  using (bucket_id = 'roadmap-media' and app.has_permission(app.path_club(name), 'matches.read'));
create policy roadmap_media_write on storage.objects for insert to authenticated
  with check (bucket_id = 'roadmap-media' and app.has_permission(app.path_club(name), 'roadmaps.write'));
create policy roadmap_media_update on storage.objects for update to authenticated
  using (bucket_id = 'roadmap-media' and app.has_permission(app.path_club(name), 'roadmaps.write'));
create policy roadmap_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'roadmap-media' and app.has_permission(app.path_club(name), 'roadmaps.write'));
