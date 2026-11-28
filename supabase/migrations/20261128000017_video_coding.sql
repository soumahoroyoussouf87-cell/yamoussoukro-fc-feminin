-- =============================================================================
-- Migration 017 — Phase 4 (livraison 3) : codification, playlists, annotations
-- Boutons de codification propres au club (touche clavier, qualification, moment,
-- secteur, marge avant / après) ; playlists ordonnées de séquences (aucune copie) ;
-- annotations dessinées à un instant d'une séquence (formes en coordonnées 0-1).
-- Même règle d'accès que la vidéothèque : video.read / video.write.
-- =============================================================================

create table public.video_code_buttons (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references public.clubs(id) on delete cascade,
  label          text not null check (length(trim(label)) between 2 and 40),
  hotkey         text check (hotkey ~ '^[a-z0-9]$' and hotkey not in ('i', 'o')),
  qualification  text not null default 'neutre' check (qualification in ('positive', 'a_corriger', 'a_ameliorer', 'reference', 'objectif', 'neutre')),
  moment         text check (moment in ('organisation_offensive','organisation_defensive','transition_offensive','transition_defensive','cpa')),
  sector_code    text check (sector_code in ('gardiennes','defense','milieu','attaque','couloir_droit','couloir_gauche','axe_central')),
  pre_s          integer not null default 5 check (pre_s between 0 and 60),
  post_s         integer not null default 10 check (post_s between 1 and 120),
  sort_order     integer not null default 0,
  created_by     uuid references auth.users(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (club_id, label)
);
create unique index video_code_buttons_hotkey_uq on public.video_code_buttons(club_id, hotkey) where hotkey is not null;

create table public.video_playlists (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references public.clubs(id) on delete cascade,
  title        text not null check (length(trim(title)) between 2 and 120),
  purpose      text not null default 'seance_video' check (purpose in ('seance_video', 'individuel', 'sectoriel', 'collectif', 'adversaire', 'autre')),
  player_id    uuid references public.players(id) on delete set null,
  description  text check (length(description) <= 1000),
  created_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index video_playlists_club_idx on public.video_playlists(club_id, purpose, updated_at desc);

create table public.playlist_items (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references public.clubs(id) on delete cascade,
  playlist_id  uuid not null references public.video_playlists(id) on delete cascade,
  clip_id      uuid not null references public.video_clips(id) on delete cascade,
  sort_order   integer not null default 0,
  note         text check (length(note) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (playlist_id, clip_id)
);
create index playlist_items_playlist_idx on public.playlist_items(playlist_id, sort_order);
create index playlist_items_clip_idx on public.playlist_items(clip_id);

create table public.clip_annotations (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references public.clubs(id) on delete cascade,
  clip_id     uuid not null references public.video_clips(id) on delete cascade,
  at_s        numeric(8,1) not null,
  caption     text check (length(caption) <= 300),
  drawing     jsonb not null default '[]'::jsonb check (jsonb_typeof(drawing) = 'array' and jsonb_array_length(drawing) <= 60 and pg_column_size(drawing) <= 50000),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (caption is not null or jsonb_array_length(drawing) > 0)
);
create index clip_annotations_clip_idx on public.clip_annotations(clip_id, at_s);

-- ----------------------------------------------------------------- Gardes
create or replace function app.guard_video_coding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start numeric; v_end numeric;
begin
  if tg_table_name = 'video_playlists' then
    if new.player_id is not null and not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
      raise exception 'Joueuse d''un autre club.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'playlist_items' then
    if not exists (select 1 from public.video_playlists l where l.id = new.playlist_id and l.club_id = new.club_id) then
      raise exception 'Playlist d''un autre club.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.video_clips c where c.id = new.clip_id and c.club_id = new.club_id) then
      raise exception 'Séquence d''un autre club.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and (new.playlist_id <> old.playlist_id or new.clip_id <> old.clip_id) then
      raise exception 'Un élément de playlist ne change ni de playlist ni de séquence.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'clip_annotations' then
    select c.start_s, c.end_s into v_start, v_end from public.video_clips c where c.id = new.clip_id and c.club_id = new.club_id;
    if not found then
      raise exception 'Séquence d''un autre club.' using errcode = '23514';
    end if;
    if new.at_s < v_start or new.at_s > v_end then
      raise exception 'L''annotation doit se situer dans la séquence.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and new.clip_id <> old.clip_id then
      raise exception 'Une annotation ne change pas de séquence.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- Une séquence raccourcie ne doit pas laisser d'annotation hors de son intervalle.
create or replace function app.guard_clip_annotations_range()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.clip_annotations a where a.clip_id = new.id and (a.at_s < new.start_s or a.at_s > new.end_s)) then
    raise exception 'Des annotations sortiraient de la séquence : déplace-les ou supprime-les d''abord.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger trg_video_clips_annotations_range after update of start_s, end_s on public.video_clips
  for each row execute function app.guard_clip_annotations_range();

-- ----------------------------------------------------------------- Triggers, RLS
do $$
declare t text;
begin
  foreach t in array array['video_code_buttons', 'video_playlists', 'playlist_items', 'clip_annotations'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                      for each row execute function app.set_updated_at()', t);
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                      for each row execute function app.audit_row()', t);
    if t <> 'video_code_buttons' then
      execute format('create trigger trg_%1$s_guard before insert or update on public.%1$I
                        for each row execute function app.guard_video_coding()', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format($f$create policy %1$s_select on public.%1$I for select to authenticated
      using (app.has_permission(club_id, 'video.read'))$f$, t);
    execute format($f$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (app.has_permission(club_id, 'video.write'))$f$, t);
    execute format($f$create policy %1$s_update on public.%1$I for update to authenticated
      using (app.has_permission(club_id, 'video.write')) with check (app.has_permission(club_id, 'video.write'))$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$I for delete to authenticated
      using (app.has_permission(club_id, 'video.write'))$f$, t);
  end loop;
end $$;
