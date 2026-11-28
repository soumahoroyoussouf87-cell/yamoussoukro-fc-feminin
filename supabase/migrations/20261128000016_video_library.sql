-- =============================================================================
-- Migration 016 — Phase 4 (livraison 2) : vidéothèque
-- Hébergement retenu par le club (28/11/2026) : liens YouTube non répertoriés.
-- On n'enregistre que l'identifiant YouTube (aucun fichier). Une séquence est un
-- intervalle début / fin sur une vidéo (aucune copie), reliée à des joueuses,
-- un secteur ou au collectif, avec qualification couleur et fait / interprétation
-- séparés. Limite connue et assumée : quiconque possède le lien YouTube peut voir
-- la vidéo entière ; la plateforme réserve donc la vidéothèque au staff
-- (video.read / video.write).
-- =============================================================================

create table public.videos (
  id                   uuid primary key default gen_random_uuid(),
  club_id              uuid not null references public.clubs(id) on delete cascade,
  title                text not null check (length(trim(title)) between 2 and 160),
  kind                 text not null default 'match' check (kind in ('match', 'entrainement', 'adversaire', 'autre')),
  provider             text not null default 'youtube' check (provider = 'youtube'),
  external_id          text not null check (external_id ~ '^[A-Za-z0-9_-]{11}$'),
  match_id             uuid references public.matches(id) on delete set null,
  training_session_id  uuid references public.training_sessions(id) on delete set null,
  opponent_id          uuid references public.opponents(id) on delete set null,
  recorded_on          date,
  duration_s           integer check (duration_s is null or duration_s between 1 and 36000),
  notes                text check (length(notes) <= 2000),
  created_by           uuid references auth.users(id) on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (club_id, provider, external_id)
);
create index videos_club_idx on public.videos(club_id, kind, recorded_on desc);

create table public.video_clips (
  id              uuid primary key default gen_random_uuid(),
  club_id         uuid not null references public.clubs(id) on delete cascade,
  video_id        uuid not null references public.videos(id) on delete cascade,
  title           text not null check (length(trim(title)) between 2 and 160),
  start_s         numeric(8,1) not null check (start_s >= 0),
  end_s           numeric(8,1) not null,
  scope           text not null default 'collectif' check (scope in ('individuel', 'sectoriel', 'collectif')),
  sector_code     text check (sector_code in ('gardiennes','defense','milieu','attaque','couloir_droit','couloir_gauche','axe_central')),
  moment          text check (moment in ('organisation_offensive','organisation_defensive','transition_offensive','transition_defensive','cpa')),
  qualification   text not null default 'neutre' check (qualification in ('positive', 'a_corriger', 'a_ameliorer', 'reference', 'objectif', 'neutre')),
  fact            text check (length(fact) <= 1000),
  interpretation  text check (length(interpretation) <= 1000),
  created_by      uuid references auth.users(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (end_s > start_s and end_s - start_s <= 1800),
  check ((scope = 'sectoriel') = (sector_code is not null))
);
create index video_clips_video_idx on public.video_clips(video_id, start_s);
create index video_clips_club_idx on public.video_clips(club_id, scope, qualification);

-- Une séquence liée à plusieurs joueuses sans dupliquer la vidéo.
create table public.clip_players (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references public.clubs(id) on delete cascade,
  clip_id     uuid not null references public.video_clips(id) on delete cascade,
  player_id   uuid not null references public.players(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (clip_id, player_id)
);
create index clip_players_player_idx on public.clip_players(player_id);

-- ----------------------------------------------------------------- Gardes
create or replace function app.guard_video()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_duration integer;
begin
  if tg_table_name = 'videos' then
    if new.match_id is not null and not exists (select 1 from public.matches m where m.id = new.match_id and m.club_id = new.club_id) then
      raise exception 'Match d''un autre club.' using errcode = '23514';
    end if;
    if new.training_session_id is not null and not exists (select 1 from public.training_sessions t where t.id = new.training_session_id and t.club_id = new.club_id) then
      raise exception 'Séance d''un autre club.' using errcode = '23514';
    end if;
    if new.opponent_id is not null and not exists (select 1 from public.opponents o where o.id = new.opponent_id and o.club_id = new.club_id) then
      raise exception 'Adversaire d''un autre club.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and new.external_id <> old.external_id and exists (select 1 from public.video_clips c where c.video_id = new.id) then
      raise exception 'Des séquences sont découpées sur cette vidéo : le lien ne peut plus changer.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'video_clips' then
    select duration_s into v_duration from public.videos v where v.id = new.video_id and v.club_id = new.club_id;
    if not found then
      raise exception 'Vidéo d''un autre club.' using errcode = '23514';
    end if;
    if v_duration is not null and new.end_s > v_duration + 1 then
      raise exception 'La séquence dépasse la durée de la vidéo.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and new.video_id <> old.video_id then
      raise exception 'Une séquence ne change pas de vidéo.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'clip_players' then
    if not exists (select 1 from public.video_clips c where c.id = new.clip_id and c.club_id = new.club_id) then
      raise exception 'Séquence d''un autre club.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
      raise exception 'Joueuse d''un autre club.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------- Triggers, RLS
do $$
declare t text;
begin
  foreach t in array array['videos', 'video_clips', 'clip_players'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                      for each row execute function app.set_updated_at()', t);
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                      for each row execute function app.audit_row()', t);
    execute format('create trigger trg_%1$s_guard before insert or update on public.%1$I
                      for each row execute function app.guard_video()', t);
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
