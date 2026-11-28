import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPlayerOptions, matchTitle } from "@/lib/phase2/data";
import { PageHeader } from "@/components/ui/page-header";
import { SportNav } from "@/components/sportscience/sport-nav";
import { GpsImport } from "@/components/sportscience/gps-import";

export const metadata = { title: "Importer des données GPS" };

const fmt = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

export default async function GpsImportPage() {
  const ctx = await requirePermission("sportscience.write");
  const supabase = await createClient();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const [players, { data: sessions }, { data: matches }] = await Promise.all([
    listPlayerOptions(ctx),
    supabase.from("training_sessions").select("id, number, session_date, theme").eq("club_id", ctx.clubId).lte("session_date", today)
      .order("session_date", { ascending: false }).limit(60),
    supabase.from("matches").select("id, kickoff_at, home_away, matchday, status, opponents(name)").eq("club_id", ctx.clubId)
      .lte("kickoff_at", now).neq("status", "annule").order("kickoff_at", { ascending: false }).limit(30),
  ]);
  return (
    <div>
      <PageHeader eyebrow="Données GPS" title="Importer un fichier GPS"
        description="Cinq étapes : le fichier, les colonnes, les joueuses, la session, puis la vérification. Rien n'est enregistré avant la dernière étape." />
      <SportNav />
      <GpsImport today={today}
        players={players.map((p) => ({ id: p.id, firstName: p.first_name, lastName: p.last_name, shirt: p.shirt, name: p.name }))}
        sessions={(sessions ?? []).map((s) => ({ id: s.id, date: s.session_date, label: `${fmt(s.session_date)} · Séance n°${s.number}${s.theme ? ` · ${s.theme}` : ""}` }))}
        matches={(matches ?? []).map((m) => ({ id: m.id, date: m.kickoff_at.slice(0, 10), label: `${fmt(m.kickoff_at)} · ${matchTitle(m as never)}` }))} />
    </div>
  );
}
