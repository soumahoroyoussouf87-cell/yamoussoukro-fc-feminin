import { playerRpc, requirePlayer } from "@/lib/player/data";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Mon plan de développement" };
const OBJ_STATUS: Record<string, { label: string; v: "default" | "success" | "warning" | "danger" | "outline" }> = {
  en_cours: { label: "En cours", v: "default" }, atteint: { label: "Atteint", v: "success" }, partiel: { label: "Partiellement atteint", v: "warning" },
  non_atteint: { label: "Non atteint", v: "danger" }, abandonne: { label: "Abandonné", v: "outline" },
};
type Plan = {
  id: string; title: string; starts_on: string; ends_on: string; status: string; next_review_on: string | null;
  objectives: { label: string; measure: string | null; baseline: number | null; target: number | null; unit: string | null; due_on: string | null; status: string;
    actions: { label: string; frequency: string | null; notes: string | null }[] }[];
};

export default async function MyPlan() {
  const { player } = await requirePlayer();
  if (!player) return null;
  const plans = await playerRpc<Plan>("player_development");
  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold uppercase">Mon plan de développement</h1>
      {plans.length === 0 ? <p className="text-sm text-muted-foreground">Le staff n&apos;a pas encore partagé de plan avec toi.</p> : plans.map((p) => (
        <section key={p.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase">{p.title}</h2>
            <Badge variant={p.status === "actif" ? "default" : "outline"}>{p.status === "actif" ? "En cours" : "Terminé"}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">Du {formatDate(p.starts_on)} au {formatDate(p.ends_on)}{p.next_review_on ? ` · prochain bilan le ${formatDate(p.next_review_on)}` : ""}</p>
          <ol className="mt-3 space-y-3">
            {p.objectives.map((o, i) => (
              <li key={i} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium">{o.label}</p>
                  <Badge variant={OBJ_STATUS[o.status]?.v ?? "outline"}>{OBJ_STATUS[o.status]?.label ?? o.status}</Badge>
                </div>
                {o.measure || o.target != null ? (
                  <p className="text-xs text-muted-foreground">{o.measure ?? ""}{o.target != null ? ` · objectif ${Number(o.target).toLocaleString("fr-FR")}${o.unit ? ` ${o.unit}` : ""}` : ""}{o.baseline != null ? ` (départ ${Number(o.baseline).toLocaleString("fr-FR")})` : ""}{o.due_on ? ` · avant le ${formatDate(o.due_on)}` : ""}</p>
                ) : null}
                {o.actions.length ? (
                  <ul className="mt-2 list-disc pl-5 text-sm">
                    {o.actions.map((a, k) => <li key={k}>{a.label}{a.frequency ? ` · ${a.frequency}` : ""}{a.notes ? <span className="block text-xs text-muted-foreground">{a.notes}</span> : null}</li>)}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
