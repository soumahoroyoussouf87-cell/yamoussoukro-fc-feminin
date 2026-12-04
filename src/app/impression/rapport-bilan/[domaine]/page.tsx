import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getScope } from "@/lib/phase2/data";
import { listReviews, loadBilan } from "@/lib/reports/bilan-data";
import { BILAN_DOMAINS, bilanPeriods, canReadDomain, DOMAIN_META, domainTitle, isDomain, pickBilanPeriod } from "@/lib/reports/bilan-domains";
import { PrintToolbar } from "@/components/phase2/print-toolbar";
import { DocFooter, DocHeader } from "@/components/phase2/doc-header";
import { BilanBody, periodReference, ReviewBlock } from "@/components/reports/bilan-document";

export async function generateMetadata({ params }: PageProps<"/impression/rapport-bilan/[domaine]">) {
  const { domaine } = await params;
  return { title: isDomain(domaine) ? DOMAIN_META[domaine].title : "Bilan complet" };
}

/** Rapport bilan imprimable : un domaine, ou « complet » = tous les domaines accessibles, un par page. */
export default async function PrintBilan({ params, searchParams }: PageProps<"/impression/rapport-bilan/[domaine]">) {
  const { domaine } = await params;
  if (domaine !== "complet" && !isDomain(domaine)) notFound();
  const ctx = await requireStaff();
  const domains = (domaine === "complet" ? [...BILAN_DOMAINS] : [domaine]).filter((d) => canReadDomain(ctx.permissions, d));
  if (!domains.length) redirect(`/acces-refuse?permission=${domaine === "medical" ? "medical.read" : "reports.read"}`);
  const sp = await searchParams;
  const scope = await getScope(ctx);
  const period = pickBilanPeriod(bilanPeriods(scope.club.season, new Date().toISOString().slice(0, 10)), sp.periode);
  const [bilans, reviews] = await Promise.all([Promise.all(domains.map((d) => loadBilan(ctx, d, period))), listReviews(ctx, period.key)]);
  const slug = period.key.replace(/[^a-z0-9-]/gi, "-");
  return (
    <>
      <PrintToolbar filename={`bilan-${domaine}-${slug}`} />
      <div id="document" className="space-y-6 print:space-y-0">
        {bilans.map((b, i) => (
          <div key={b.domain} className="print-sheet" style={i ? { breakBefore: "page" } : undefined}>
            <DocHeader title={domainTitle(b.domain, period)} subtitle={period.label} reference={periodReference(period)} />
            <BilanBody bilan={b} />
            <ReviewBlock review={reviews.get(b.domain)} />
            <DocFooter note={`${DOMAIN_META[b.domain].title} — Yamoussoukro FC Féminin.${b.domain === "medical" ? " Document confidentiel (secret médical)." : ""}`} />
          </div>
        ))}
      </div>
    </>
  );
}
