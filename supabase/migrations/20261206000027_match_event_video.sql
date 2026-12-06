-- Événements de match : lien vers la séquence vidéo (surtout pour les buts).
-- Deux façons : une séquence de la vidéothèque (clip_id) ou un lien direct (video_url, YouTube ou autre).
-- Les droits (RLS) de la table match_events s'appliquent tels quels.
alter table public.match_events
  add column if not exists video_url text check (video_url ~ '^https?://[^\s]+$' and length(video_url) <= 500),
  add column if not exists clip_id uuid references public.video_clips(id) on delete set null;

comment on column public.match_events.video_url is 'Lien direct vers la vidéo de l''action (YouTube non répertorié ou autre).';
comment on column public.match_events.clip_id is 'Séquence de la vidéothèque montrant l''action.';
