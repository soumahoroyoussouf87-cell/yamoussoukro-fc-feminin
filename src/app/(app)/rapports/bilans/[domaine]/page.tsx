import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getScope } from "@/lib/phase2/data";
import { listReviews, loadBilan } from "@/lib/reports/bilan-data";
import { bilanPeriods, canReadDomain, canWriteDomain, DOMAIN_META, domainTitle, isDomain, pickBilanPeriod } from "@/lib/reports/bilan-domains";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PeriodPicker } from "@/components/performance/period-picker";
import { BilanBody, periodReference, ReviewBlock } from "@/components/reports/bilan-document";
import { ReviewForm } from "@/components/reports/review-form";
import { DocHeader } from "@/components/phase2/doc-header";

export async function generateMetadata({ params }: PageProps<"/rapports/bilans/[domaine]">) {
  const { domaine } = await params;
  return { title: isDomain(domaine) ? DOMAIN_META[domaine].title : "Rapports bilan" };
}

export default async function BilanDomainPage({ params, searchParams }: PageProps<"/rapports/bilans/[domaine]">) {
  const { domaine } = await params;
  if (!isDomain(domaine)) notFound();
  const ctx = await requireStaff();
  if (!canReadDomain(ctx.permissions, domaine)) redirect(`/acces-refuse?permission=${domaine === "medical" ? "medical.read" : "reports.read"}`);
  const sp = await searchParams;
  const scope = await getScope(ctx);
  const periods = bilanPeriods(scope.club.season, new Date().toISOString().slice(0, 10));
  const period = pickBilanPeriod(periods, sp.periode);
  const [bilan, reviews] = await Promise.all([loadBilan(ctx, domaine, period), listReviews(ctx, period.key)]);
  const review = reviews.get(domaine);
  const meta = DOMAIN_META[domaine];
  const writable = canWriteDomain(ctx.permissions, domaine);
  return (
    <div>
      <Link href={`/rapports/bilans?periode=${encodeURIComponent(period.key)}`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" />Rapports bilan</Link>
      <PageHeader eyebrow={`Rapports bilan · ${period.label}`} title={domainTitle(domaine, period)} description={meta.description}
        actions={<Button asChild><Link href={`/impression/rapport-bilan/${domaine}?periode=${encodeURIComponent(period.key)}`} target="_blank"><Printer />Imprimer / PDF</Link></Button>} />
      <PeriodPicker periods={periods} current={period.key} base={`/rapports/bilans/${domaine}`} />
      <Card className="mb-6">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Commentaire du staff</CardTitle>
            {review?.status === "valide" ? <Badge variant="success">Validé</Badge> : review ? <Badge variant="warning">Brouillon</Badge> : <Badge variant="outline">À rédiger</Badge>}
          </div>
          <CardDescription>
            {writable ? "Rédigez la lecture du staff pour cette période. « Valider » fige la date de validation sur le document ; vous pouvez toujours corriger ensuite." : "Lecture seule : votre rôle ne permet pas de rédiger ce bilan."}
            {review?.author ? ` Dernière modification : ${review.author}.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {writable ? <ReviewForm key={period.key} domain={domaine} period={period.key} initial={review ?? null} />
            : review ? <div className="space-y-2 text-sm whitespace-pre-line">{review.summary}{review.strengths ? `\n\nPoints forts : ${review.strengths}` : ""}{review.priorities ? `\n\nAxes prioritaires : ${review.priorities}` : ""}</div>
            : <p className="text-sm text-muted-foreground">Aucun commentaire pour cette période.</p>}
        </CardContent>
      </Card>
      <h2 className="mb-2 font-display text-lg font-bold uppercase">Aperçu du document</h2>
      <div className="overflow-x-auto rounded-xl bg-[#4b5468] p-3 sm:p-6">
        <div className="print-sheet">
          <DocHeader title={domainTitle(domaine, period)} subtitle={period.label} reference={periodReference(period)} />
          <BilanBody bilan={bilan} />
          <ReviewBlock review={review} />
        </div>
      </div>
    </div>
  );
}
