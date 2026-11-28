import Link from "next/link";
import { can, requirePermission } from "@/lib/auth";
import { listCodeButtons } from "@/lib/video/data";
import { MOMENTS, SECTORS } from "@/lib/performance/collective";
import { PageHeader } from "@/components/ui/page-header";
import { CodeButtonsManager } from "@/components/video/coding";

export const metadata = { title: "Codification vidéo" };

export default async function CodingPage() {
  const ctx = await requirePermission("video.read");
  const buttons = await listCodeButtons(ctx);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Analyse vidéo" title="Codification"
        description="Chaque bouton crée une séquence en un clic (ou une touche) pendant la lecture d'une vidéo : de quelques secondes avant l'action à quelques secondes après, avec sa qualification et son moment du jeu." />
      <CodeButtonsManager buttons={buttons} editable={can(ctx, "video.write")}
        moments={MOMENTS.map((m) => ({ value: m.code, label: m.label }))} sectors={SECTORS.map((s) => ({ value: s.code, label: s.label }))} />
      <p className="text-sm text-muted-foreground">Pour coder : ouvre une vidéo de la <Link href="/video" className="font-medium text-primary hover:underline">vidéothèque</Link>, le panneau « Codification » est sous le lecteur.</p>
    </div>
  );
}
