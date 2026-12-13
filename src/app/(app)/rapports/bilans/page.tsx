import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock, Printer } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getScope } from "@/lib/phase2/data";
import { listReviews } from "@/lib/reports/bilan-data";
import { BILAN_DOMAINS, bilanPeriods, canReadDomain, canWriteDomain, DOMAIN_META, domainTitle, pickBilanPeriod } from "@/lib/reports/bilan-domains";
import { DOMAIN_ICONS } from "@/components/reports/domain-icons";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PeriodPicker } from "@/components/performance/period-picker";

export const metadata = { title: "Rapports bilan" };

export default async function BilansPage({ searchParams }: PageProps<"/rapports/bilans">) {
  const ctx = await requireStaff();
  const readable = BILAN_DOMAINS.filter((d) => canReadDomain(ctx.permissions, d));
  if (!readable.length) redirect("/acces-refuse?permission=reports.read");
  const sp = await searchParams;
  const scope = await getScope(ctx);
  const periods = bilanPeriods(scope.club.season, new Date().toISOString().slice(0, 10));
  const period = pickBilanPeriod(periods, sp.periode);
  const reviews = await listReviews(ctx, period.key);
  const q = `?periode=${encodeURIComponent(period.key)}`;
  return (
    <div>
      <PageHeader eyebrow="Rapports" title="Rapports bilan"
        description="Un bilan par domaine, sur la saison ou sur un mois. Les chiffres sont calculés à partir des données déjà saisies ; le staff y ajoute sa synthèse, ses points forts et ses axes prioritaires, puis valide."
        actions={<Button asChild variant="outline"><Link href={`/impression/rapport-bilan/complet${q}`} target="_blank"><Printer />Bilan complet (PDF)</Link></Button>} />
      <PeriodPicker periods={periods} current={period.key} base="/rapports/bilans" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {BILAN_DOMAINS.map((d) => {
          const Icon = DOMAIN_ICONS[d];
          const meta = DOMAIN_META[d];
          const ok = canReadDomain(ctx.permissions, d);
          const r = reviews.get(d);
          return (
            <Card key={d} className={`${ok ? "" : "opacity-60"} ${d === "general" ? "border-fuchsia/60 md:col-span-2 xl:col-span-3" : ""}`}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base"><Icon className="size-4 text-primary-text" />{domainTitle(d, period)}</CardTitle>
                  {!ok ? <Badge variant="outline"><Lock className="mr-1 size-3" />Accès réservé</Badge>
                    : r?.status === "valide" ? <Badge variant="success">Validé</Badge>
                    : r ? <Badge variant="warning">Brouillon</Badge>
                    : <Badge variant="outline">Sans commentaire</Badge>}
                </div>
                <CardDescription>{meta.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {ok ? (
                  <>
                    <Button asChild size="sm"><Link href={`/rapports/bilans/${d}${q}`}>{canWriteDomain(ctx.permissions, d) ? "Ouvrir et commenter" : "Ouvrir"}</Link></Button>
                    <Button asChild size="sm" variant="outline"><Link href={`/impression/rapport-bilan/${d}${q}`} target="_blank"><Printer />PDF</Link></Button>
                  </>
                ) : <p className="text-xs text-muted-foreground">{d === "medical" ? "Réservé au staff médical, à l'entraîneur principal et à l'administrateur." : "Votre rôle ne donne pas accès à ce bilan."}</p>}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
