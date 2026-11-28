import { requirePermission } from "@/lib/auth";
import { getClip, listClipOptions } from "@/lib/video/data";
import { PageHeader } from "@/components/ui/page-header";
import { ComparePlayers } from "@/components/video/compare";

export const metadata = { title: "Comparaison vidéo" };

export default async function ComparePage({ searchParams }: PageProps<"/video/comparaison">) {
  const ctx = await requirePermission("video.read");
  const sp = await searchParams;
  const id = (v: unknown) => (typeof v === "string" ? v : "");
  const [a, b, options] = await Promise.all([getClip(ctx, id(sp.a)), getClip(ctx, id(sp.b)), listClipOptions(ctx)]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Analyse vidéo" title="Comparaison vidéo"
        description="Deux séquences côte à côte : avant / après un travail spécifique, deux joueuses au même poste, notre pressing face à celui d'un adversaire." />
      <ComparePlayers a={a} b={b} options={options} />
    </div>
  );
}
