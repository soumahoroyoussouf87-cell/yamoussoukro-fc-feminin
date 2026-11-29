import "server-only";
import type { AccessContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ClipScope, PlaylistPurpose, Qualification, VideoKind } from "@/components/video/labels";
import type { Shape } from "@/lib/video/drawing";

export type VideoRow = {
  id: string; title: string; kind: VideoKind; external_id: string; recorded_on: string | null; duration_s: number | null; notes: string | null;
  match: { id: string; label: string } | null; session: { id: string; label: string } | null; opponent: { id: string; name: string } | null; clips: number;
};

const VIDEO_COLS = "id, title, kind, external_id, recorded_on, duration_s, notes, match_id, training_session_id, opponent_id, matches(id, kickoff_at, opponents(name)), training_sessions(id, number, session_date), opponents(id, name), video_clips(count)";

type RawVideo = {
  id: string; title: string; kind: string; external_id: string; recorded_on: string | null; duration_s: number | null; notes: string | null;
  matches: { id: string; kickoff_at: string; opponents: { name: string } | null } | null;
  training_sessions: { id: string; number: number; session_date: string } | null;
  opponents: { id: string; name: string } | null;
  video_clips: { count: number }[];
};
const d = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

function toVideo(v: RawVideo): VideoRow {
  return {
    id: v.id, title: v.title, kind: v.kind as VideoKind, external_id: v.external_id, recorded_on: v.recorded_on, duration_s: v.duration_s, notes: v.notes,
    match: v.matches ? { id: v.matches.id, label: `${v.matches.opponents?.name ?? "Match"} · ${d(v.matches.kickoff_at)}` } : null,
    session: v.training_sessions ? { id: v.training_sessions.id, label: `Séance n°${v.training_sessions.number} · ${d(v.training_sessions.session_date)}` } : null,
    opponent: v.opponents,
    clips: v.video_clips?.[0]?.count ?? 0,
  };
}

export async function listVideos(ctx: AccessContext, opts: { kind?: VideoKind; opponentId?: string; matchId?: string } = {}): Promise<VideoRow[]> {
  const supabase = await createClient();
  let q = supabase.from("videos").select(VIDEO_COLS).eq("club_id", ctx.clubId);
  if (opts.kind) q = q.eq("kind", opts.kind);
  if (opts.opponentId) q = q.eq("opponent_id", opts.opponentId);
  if (opts.matchId) q = q.eq("match_id", opts.matchId);
  const { data } = await q.order("recorded_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(300);
  return ((data ?? []) as unknown as RawVideo[]).map(toVideo);
}

export async function getVideo(ctx: AccessContext, id: string): Promise<VideoRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("videos").select(VIDEO_COLS).eq("id", id).eq("club_id", ctx.clubId).maybeSingle();
  return data ? toVideo(data as unknown as RawVideo) : null;
}

export type Clip = {
  id: string; video_id: string; title: string; start_s: number; end_s: number; scope: ClipScope; sector_code: string | null; moment: string | null;
  qualification: Qualification; fact: string | null; interpretation: string | null; players: { id: string; name: string; shared: boolean }[];
  video?: { id: string; title: string; external_id: string; kind: VideoKind; recorded_on: string | null };
};

const CLIP_COLS = "id, video_id, title, start_s, end_s, scope, sector_code, moment, qualification, fact, interpretation, clip_players(player_id, shared_with_player, players(first_name, last_name))";
type RawClip = {
  id: string; video_id: string; title: string; start_s: number | string; end_s: number | string; scope: string; sector_code: string | null; moment: string | null;
  qualification: string; fact: string | null; interpretation: string | null;
  clip_players: { player_id: string; shared_with_player: boolean; players: { first_name: string; last_name: string } | null }[];
  videos?: { id: string; title: string; external_id: string; kind: string; recorded_on: string | null } | null;
};
function toClip(c: RawClip): Clip {
  return {
    id: c.id, video_id: c.video_id, title: c.title, start_s: Number(c.start_s), end_s: Number(c.end_s), scope: c.scope as ClipScope, sector_code: c.sector_code,
    moment: c.moment, qualification: c.qualification as Qualification, fact: c.fact, interpretation: c.interpretation,
    players: (c.clip_players ?? []).map((p) => ({ id: p.player_id, name: p.players ? `${p.players.first_name} ${p.players.last_name}` : "?", shared: !!p.shared_with_player })),
    video: c.videos ? { ...c.videos, kind: c.videos.kind as VideoKind } : undefined,
  };
}

export async function listClipsOfVideo(videoId: string): Promise<Clip[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("video_clips").select(CLIP_COLS).eq("video_id", videoId).order("start_s");
  return ((data ?? []) as unknown as RawClip[]).map(toClip);
}

export async function listClips(ctx: AccessContext, f: { scope?: ClipScope; playerId?: string; qualification?: Qualification; moment?: string; sector?: string; kind?: VideoKind } = {}): Promise<Clip[]> {
  const supabase = await createClient();
  const sel = `${CLIP_COLS}, videos!inner(id, title, external_id, kind, recorded_on)${f.playerId ? ", filter:clip_players!inner(player_id)" : ""}`;
  let q = supabase.from("video_clips").select(sel).eq("club_id", ctx.clubId);
  if (f.scope) q = q.eq("scope", f.scope);
  if (f.qualification) q = q.eq("qualification", f.qualification);
  if (f.moment) q = q.eq("moment", f.moment);
  if (f.sector) q = q.eq("sector_code", f.sector);
  if (f.kind) q = q.eq("videos.kind", f.kind);
  if (f.playerId) q = q.eq("filter.player_id", f.playerId);
  const { data } = await q.order("created_at", { ascending: false }).limit(200);
  return ((data ?? []) as unknown as RawClip[]).map(toClip);
}

// ----------------------------------------------------------------- Codification
export type CodeButton = {
  id: string; label: string; hotkey: string | null; qualification: Qualification; moment: string | null; sector_code: string | null;
  pre_s: number; post_s: number; sort_order: number;
};
export async function listCodeButtons(ctx: AccessContext): Promise<CodeButton[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("video_code_buttons").select("id, label, hotkey, qualification, moment, sector_code, pre_s, post_s, sort_order")
    .eq("club_id", ctx.clubId).order("sort_order").order("label");
  return (data ?? []).map((b) => ({ ...b, qualification: b.qualification as Qualification }));
}

// ----------------------------------------------------------------- Séquence seule
export type Annotation = { id: string; at_s: number; caption: string | null; drawing: Shape[] };
export async function getClip(ctx: AccessContext, id: string): Promise<(Clip & { annotations: Annotation[] }) | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("video_clips").select(`${CLIP_COLS}, videos!inner(id, title, external_id, kind, recorded_on)`).eq("id", id).eq("club_id", ctx.clubId).maybeSingle();
  if (!data) return null;
  const { data: ann } = await supabase.from("clip_annotations").select("id, at_s, caption, drawing").eq("clip_id", id).order("at_s").order("created_at");
  return {
    ...toClip(data as unknown as RawClip),
    annotations: (ann ?? []).map((a) => ({ id: a.id, at_s: Number(a.at_s), caption: a.caption, drawing: (a.drawing ?? []) as unknown as Shape[] })),
  };
}

/** Séquences proposées au choix (comparaison) : les plus récentes. */
export async function listClipOptions(ctx: AccessContext) {
  const supabase = await createClient();
  const { data } = await supabase.from("video_clips").select("id, title, start_s, qualification, videos!inner(title)").eq("club_id", ctx.clubId)
    .order("created_at", { ascending: false }).limit(400);
  return (data ?? []).map((c) => ({ id: c.id, title: c.title, start_s: Number(c.start_s), video: (c.videos as unknown as { title: string }).title }));
}

// ----------------------------------------------------------------- Playlists
export type PlaylistRow = {
  id: string; title: string; purpose: PlaylistPurpose; description: string | null; player: { id: string; name: string } | null; items: number; updated_at: string;
};
type RawPlaylist = {
  id: string; title: string; purpose: string; description: string | null; updated_at: string; player_id: string | null;
  players: { first_name: string; last_name: string } | null; playlist_items: { count: number }[];
};
const PL_COLS = "id, title, purpose, description, updated_at, player_id, players(first_name, last_name), playlist_items(count)";
const toPlaylist = (p: RawPlaylist): PlaylistRow => ({
  id: p.id, title: p.title, purpose: p.purpose as PlaylistPurpose, description: p.description, updated_at: p.updated_at,
  player: p.player_id && p.players ? { id: p.player_id, name: `${p.players.first_name} ${p.players.last_name}` } : null,
  items: p.playlist_items?.[0]?.count ?? 0,
});

export async function listPlaylists(ctx: AccessContext, opts: { purpose?: PlaylistPurpose } = {}): Promise<PlaylistRow[]> {
  const supabase = await createClient();
  let q = supabase.from("video_playlists").select(PL_COLS).eq("club_id", ctx.clubId);
  if (opts.purpose) q = q.eq("purpose", opts.purpose);
  const { data } = await q.order("updated_at", { ascending: false }).limit(200);
  return ((data ?? []) as unknown as RawPlaylist[]).map(toPlaylist);
}

export type PlaylistItem = { id: string; sort_order: number; note: string | null; clip: Clip; annotations: Omit<Annotation, "id">[] };
export async function getPlaylist(ctx: AccessContext, id: string): Promise<(PlaylistRow & { list: PlaylistItem[] }) | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data: p } = await supabase.from("video_playlists").select(PL_COLS).eq("id", id).eq("club_id", ctx.clubId).maybeSingle();
  if (!p) return null;
  const { data: items } = await supabase.from("playlist_items")
    .select(`id, sort_order, note, video_clips!inner(${CLIP_COLS}, videos!inner(id, title, external_id, kind, recorded_on))`)
    .eq("playlist_id", id).order("sort_order").order("created_at");
  const clips = (items ?? []).map((i) => toClip(i.video_clips as unknown as RawClip));
  const { data: ann } = clips.length
    ? await supabase.from("clip_annotations").select("clip_id, at_s, caption, drawing").in("clip_id", clips.map((c) => c.id)).order("at_s")
    : { data: [] as { clip_id: string; at_s: number; caption: string | null; drawing: unknown }[] };
  return {
    ...toPlaylist(p as unknown as RawPlaylist),
    list: (items ?? []).map((i, k) => ({
      id: i.id, sort_order: i.sort_order, note: i.note, clip: clips[k],
      annotations: (ann ?? []).filter((a) => a.clip_id === clips[k].id).map((a) => ({ at_s: Number(a.at_s), caption: a.caption, drawing: (a.drawing ?? []) as unknown as Shape[] })),
    })),
  };
}
