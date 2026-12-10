import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AccessContext } from "@/lib/auth";
import { dayOf, timeOf } from "@/lib/phase2/labels";
import {
  CLUB_LOGO, defaultInfo, normalizeDesign, normalizeInfo, ICON_KEYS,
  type IconKey, type RoadmapDesign, type RoadmapInfo, type RoadmapItem,
} from "./model";

export type RoadmapRecord = {
  id: string;
  matchId: string | null;
  title: string;
  status: "brouillon" | "valide";
  info: RoadmapInfo;
  design: RoadmapDesign;
  items: RoadmapItem[];
  updatedAt: string;
  createdAt: string;
};

const iconOf = (s: string): IconKey => ((ICON_KEYS as readonly string[]).includes(s) ? (s as IconKey) : "horaire");

export async function getRoadmap(id: string): Promise<RoadmapRecord | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("match_roadmaps")
    .select("id, match_id, title, status, info, design, created_at, updated_at, match_roadmap_items(id, position, time, label, description, location, icon, color, day_offset)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    matchId: data.match_id,
    title: data.title,
    status: data.status === "valide" ? "valide" : "brouillon",
    info: normalizeInfo(data.info),
    design: normalizeDesign(data.design),
    items: [...(data.match_roadmap_items ?? [])].sort((a, b) => a.position - b.position).map((i) => ({
      id: i.id, time: i.time, label: i.label, description: i.description ?? "", location: i.location ?? "", icon: iconOf(i.icon), color: i.color, dayOffset: i.day_offset ?? 0,
    })),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

/** Informations du match récupérées depuis le calendrier (modifiables ensuite). */
export async function infoFromMatch(matchId: string): Promise<Partial<RoadmapInfo> | null> {
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("matches")
    .select("kickoff_at, venue, home_away, matchday, opponents(name, city, logo_path), competitions(name), seasons(label)")
    .eq("id", matchId)
    .maybeSingle();
  if (!m) return null;
  const away = m.home_away === "exterieur";
  const opp = m.opponents?.name ?? "Adversaire";
  const oppLogo = m.opponents?.logo_path?.startsWith("/") ? m.opponents.logo_path : null;
  return {
    competition: m.competitions?.name ?? defaultInfo().competition,
    season: m.seasons?.label ?? "",
    matchday: m.matchday ?? "",
    date: dayOf(m.kickoff_at),
    kickoff: timeOf(m.kickoff_at).replace(/\s/g, "").replace("h", ":"),
    homeName: away ? opp : "Yamoussoukro FC",
    homeLogo: away ? oppLogo : CLUB_LOGO,
    awayName: away ? "Yamoussoukro FC" : opp,
    awayLogo: away ? CLUB_LOGO : oppLogo,
    stadium: m.venue ?? "",
    city: away ? (m.opponents?.city ?? "") : "Yamoussoukro",
  };
}

export type RoadmapListRow = {
  id: string; title: string; status: "brouillon" | "valide"; thumbnail: string | null; matchId: string | null;
  date: string; matchday: string; opponent: string; competition: string; author: string; createdAt: string; updatedAt: string; updatedBy: string;
};

export async function listRoadmaps(ctx: AccessContext, opts: { matchId?: string } = {}): Promise<RoadmapListRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("match_roadmaps")
    .select("id, title, status, thumbnail, match_id, info, created_by, updated_by, created_at, updated_at")
    .eq("club_id", ctx.clubId)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (opts.matchId) q = q.eq("match_id", opts.matchId);
  const { data } = await q;
  const rows = data ?? [];
  const people = [...new Set(rows.flatMap((r) => [r.created_by, r.updated_by]).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (people.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", people);
    for (const p of profiles ?? []) names.set(p.id, p.full_name ?? "");
  }
  return rows.map((r) => {
    const info = normalizeInfo(r.info);
    const own = /yamoussoukro/i.test(info.homeName);
    return {
      id: r.id, title: r.title, status: r.status === "valide" ? "valide" : "brouillon", thumbnail: r.thumbnail, matchId: r.match_id,
      date: info.date, matchday: info.matchday, opponent: own ? info.awayName : info.homeName, competition: info.competition,
      author: (r.created_by && names.get(r.created_by)) || "—", updatedBy: (r.updated_by && names.get(r.updated_by)) || "—",
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  });
}

export type MediaOption = { ref: string; label: string; kind: "photo" | "logo" | "arriere_plan" | "joueuse" | "adversaire" | "club"; id?: string };

/** Médiathèque : images importées dans le studio, logos (club, adversaires) et photos de l'effectif. */
export async function listMediaOptions(ctx: AccessContext): Promise<MediaOption[]> {
  const supabase = await createClient();
  const [{ data: media }, { data: opponents }, { data: players }] = await Promise.all([
    supabase.from("roadmap_media").select("id, kind, label").eq("club_id", ctx.clubId).order("created_at", { ascending: false }).limit(300),
    supabase.from("opponents").select("name, logo_path").eq("club_id", ctx.clubId).order("name"),
    supabase.from("players").select("id, first_name, last_name, photo_path").eq("club_id", ctx.clubId).is("archived_at", null).not("photo_path", "is", null).order("last_name"),
  ]);
  return [
    ...(media ?? []).map((m) => ({ ref: `media:${m.id}`, id: m.id, label: m.label, kind: m.kind as MediaOption["kind"] })),
    { ref: CLUB_LOGO, label: "Logo Yamoussoukro FC", kind: "club" as const },
    ...(opponents ?? []).filter((o) => o.logo_path?.startsWith("/")).map((o) => ({ ref: o.logo_path!, label: `Logo ${o.name}`, kind: "adversaire" as const })),
    ...(players ?? []).map((p) => ({ ref: `player:${p.id}`, label: `${p.first_name} ${p.last_name}`, kind: "joueuse" as const })),
  ];
}

export type MatchOption = { id: string; label: string; date: string };

export async function listMatchOptions(ctx: AccessContext): Promise<MatchOption[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("matches")
    .select("id, kickoff_at, home_away, matchday, opponents(name)")
    .eq("club_id", ctx.clubId)
    .order("kickoff_at", { ascending: true })
    .limit(300);
  return (data ?? []).map((m) => {
    const opp = m.opponents?.name ?? "Adversaire";
    const day = dayOf(m.kickoff_at);
    return { id: m.id, date: day, label: `${day.split("-").reverse().join("/")} · ${m.matchday ? `${m.matchday} · ` : ""}${m.home_away === "exterieur" ? `${opp} – YFC` : `YFC – ${opp}`}` };
  });
}
