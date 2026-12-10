-- =============================================================================
-- Feuille de route : programme sur plusieurs jours (voyage la veille du match).
-- Chaque activité porte un décalage en jours par rapport au match
-- (0 = jour du match, -1 = veille, +1 = lendemain). La date exacte affichée
-- est calculée à partir de la date du match (match_roadmaps.info->>'date').
-- =============================================================================

alter table public.match_roadmap_items
  add column if not exists day_offset smallint not null default 0
  check (day_offset between -7 and 7);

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
    insert into public.match_roadmap_items (club_id, roadmap_id, position, time, label, description, location, icon, color, day_offset)
    select v_club, p_roadmap, (e.ord - 1)::smallint, e.item->>'time', btrim(e.item->>'label'),
           nullif(btrim(coalesce(e.item->>'description', '')), ''), nullif(btrim(coalesce(e.item->>'location', '')), ''),
           coalesce(nullif(e.item->>'icon', ''), 'horaire'), nullif(e.item->>'color', ''),
           coalesce((e.item->>'dayOffset')::smallint, 0)
      from jsonb_array_elements(p_items) with ordinality as e(item, ord);
  end if;
  return v_at;
end;
$$;
revoke all on function public.save_match_roadmap(uuid, text, jsonb, jsonb, jsonb, text) from public, anon;
grant execute on function public.save_match_roadmap(uuid, text, jsonb, jsonb, jsonb, text) to authenticated;
