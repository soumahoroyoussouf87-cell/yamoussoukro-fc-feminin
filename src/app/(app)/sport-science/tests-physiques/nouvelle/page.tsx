import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPhysicalProtocols } from "@/lib/sportscience/data";
import { PageHeader } from "@/components/ui/page-header";
import { SportNav } from "@/components/sportscience/sport-nav";
import { Notice } from "@/components/phase2/notice";
import { NewPhysicalForm } from "@/components/sportscience/physical-tests";

export const metadata = { title: "Nouvelle séance de tests physiques" };

export default async function NewPhysicalPage() {
  const ctx = await requirePermission("sportscience.write");
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [protocols, { data: sessions }] = await Promise.all([
    listPhysicalProtocols(ctx, { activeOnly: true }),
    supabase.from("training_sessions").select("id, number, session_date, theme").eq("club_id", ctx.clubId).lte("session_date", today)
      .order("session_date", { ascending: false }).limit(60),
  ]);
  return (
    <div>
      <PageHeader eyebrow="Tests physiques" title="Nouvelle séance de tests"
        description="Choisissez les tests réalisés et notez les conditions. Vous ajouterez ensuite les joueuses et saisirez les essais." />
      <SportNav />
      {protocols.length === 0 ? <Notice tone="warning">Aucun protocole actif : réactivez un protocole dans « Protocoles ».</Notice> : (
        <NewPhysicalForm today={today} protocols={protocols}
          sessions={(sessions ?? []).map((s) => ({ id: s.id, date: s.session_date, label: `${s.session_date.split("-").reverse().join("/")} · Séance n°${s.number}${s.theme ? ` · ${s.theme}` : ""}` }))} />
      )}
    </div>
  );
}
