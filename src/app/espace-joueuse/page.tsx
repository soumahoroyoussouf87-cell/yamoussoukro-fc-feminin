import { createClient } from "@/lib/supabase/server";
import { matchTitle } from "@/lib/phase2/data";
import { playerRpc, requirePlayer, todayAbidjan } from "@/lib/player/data";
import { addDays } from "@/lib/sportscience/engine";
import { AVAILABILITY_LABELS, availabilityVariant } from "@/lib/data/players";
import { WELLNESS_FIELDS, type WellnessField } from "@/lib/medical/labels";
import { Badge } from "@/components/ui/badge";
import { MyWellness, SessionRpe } from "@/components/player/player-forms";
import { formatDate, formatDateTime } from "@/lib/utils";

export const metadata = { title: "Espace joueuse" };

const STATUS = { convoquee: "Convoquée", reserviste: "Réserviste", non_retenue: "Non retenue" } as const;
const card = "rounded-xl border bg-card p-4";
const h2 = "mb-3 font-display text-lg font-bold uppercase";

export default async function PlayerHome() {
  const { player } = await requirePlayer();
  if (!player) return null;
  const today = todayAbidjan();
  const supabase = await createClient();
  const [{ data: week }, { data: avail }, { data: wellness }, convocations, recent] = await Promise.all([
    supabase.from("training_sessions").select("id, session_date, starts_at, ends_at, theme, location, main_objective")
      .gte("session_date", today).lte("session_date", addDays(today, 6)).order("session_date").order("starts_at"),
    supabase.from("player_current_availability").select("status, expected_end_on").eq("player_id", player.id).maybeSingle(),
    supabase.from("wellness_records").select(`recorded_on, ${WELLNESS_FIELDS.join(", ")}`).eq("player_id", player.id).gte("recorded_on", addDays(today, -1)),
    playerRpc<{ match_id: string; kickoff_at: string; venue: string | null; home_away: string; opponent: string | null; status: keyof typeof STATUS; shirt_number: number | null; matchday: string | null }>("player_convocations"),
    playerRpc<{ session_id: string; date: string; theme: string; rpe: number | null }>("player_recent_sessions"),
  ]);
  type W = { recorded_on: string } & Record<WellnessField, number | null>;
  const initial = Object.fromEntries(((wellness ?? []) as unknown as W[]).map((w) => [w.recorded_on, { ...w, sleep_hours: w.sleep_hours == null ? null : Number(w.sleep_hours) }]));
  const status = (avail?.status ?? "disponible") as keyof typeof AVAILABILITY_LABELS;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-bold uppercase">Bonjour {player.first_name}</h1>
        <p className="text-sm">Disponibilité : <Badge variant={availabilityVariant(status)}>{AVAILABILITY_LABELS[status]}</Badge>
          {avail?.expected_end_on && status !== "disponible" ? <span className="ml-1 text-muted-foreground">retour prévu le {formatDate(avail.expected_end_on)}</span> : null}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="w-title" className={card}>
          <h2 id="w-title" className={h2}>Mes 7 prochains jours</h2>
          {(week ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Aucune séance publiée pour les 7 prochains jours.</p> : (
            <ul className="divide-y">
              {(week ?? []).map((s) => (
                <li key={s.id} className={`py-2 ${s.session_date === today ? "font-semibold" : ""}`}>
                  <p className="text-sm">{formatDate(s.session_date)}{s.starts_at ? ` · ${s.starts_at.slice(0, 5)}${s.ends_at ? `-${s.ends_at.slice(0, 5)}` : ""}` : ""}{s.location ? ` · ${s.location}` : ""}</p>
                  <p className="text-sm text-muted-foreground">{s.theme}{s.main_objective ? ` : ${s.main_objective}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="c-title" className={card}>
          <h2 id="c-title" className={h2}>Mes convocations</h2>
          {convocations.length === 0 ? <p className="text-sm text-muted-foreground">Aucune convocation publiée pour les prochains matchs.</p> : (
            <ul className="divide-y">
              {convocations.map((c) => (
                <li key={c.match_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <p className="text-sm font-medium">{matchTitle({ home_away: c.home_away, opponents: c.opponent ? { name: c.opponent } : null })}{c.matchday ? ` · ${c.matchday}` : ""}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(c.kickoff_at)}{c.venue ? ` · ${c.venue}` : ""}</p>
                  </div>
                  <Badge variant={c.status === "convoquee" ? "success" : c.status === "reserviste" ? "warning" : "outline"}>
                    {STATUS[c.status]}{c.shirt_number ? ` · n°${c.shirt_number}` : ""}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="r-title" className={card}>
          <h2 id="r-title" className={h2}>Mon effort ressenti (RPE)</h2>
          <p className="mb-3 text-xs text-muted-foreground">Après chaque séance, de 0 (repos) à 10 (effort maximal). Tu peux corriger pendant 3 jours.</p>
          <SessionRpe sessions={recent} />
        </section>

        <section aria-labelledby="q-title" className={card}>
          <h2 id="q-title" className={h2}>Ma récupération</h2>
          <p className="mb-3 text-xs text-muted-foreground">Facultatif. Le staff s&apos;en sert pour adapter ta charge.</p>
          <MyWellness today={today} yesterday={addDays(today, -1)} initial={initial} />
        </section>
      </div>
    </div>
  );
}
