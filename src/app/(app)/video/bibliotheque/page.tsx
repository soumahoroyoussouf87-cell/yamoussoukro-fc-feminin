import { BookOpen } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { listClips, listPlaylists } from "@/lib/video/data";
import { MOMENTS } from "@/lib/performance/collective";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ClipCard } from "@/components/video/clip-card";

export const metadata = { title: "Bibliothèque tactique" };

export default async function TacticalLibraryPage() {
  const ctx = await requirePermission("video.read");
  const editable = can(ctx, "video.write");
  const [refs, goals, pls] = await Promise.all([
    listClips(ctx, { qualification: "reference" }), listClips(ctx, { qualification: "objectif" }), editable ? listPlaylists(ctx) : Promise.resolve([]),
  ]);
  const playlists = editable ? pls.map((p) => ({ value: p.id, label: p.title })) : undefined;
  const all = [...refs, ...goals];
  const groups = [...MOMENTS.map((m) => ({ code: m.code as string | null, label: m.label })), { code: null, label: "Sans moment du jeu" }]
    .map((g) => ({ ...g, clips: all.filter((c) => c.moment === g.code) }))
    .filter((g) => g.clips.length);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Analyse vidéo" title="Bibliothèque tactique"
        description="Les séquences qualifiées « référence » (bleu) ou « objectif » (violet), rangées par moment du jeu : les images du projet de jeu à montrer aux joueuses." />
      {!groups.length ? (
        <EmptyState icon={BookOpen} title="Bibliothèque vide" description="Qualifie une séquence en « Référence » ou « Objectif » pour qu'elle apparaisse ici." />
      ) : groups.map((g) => (
        <section key={g.code ?? "none"} aria-label={g.label} className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-bold uppercase">{g.label} ({g.clips.length})</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.clips.map((c) => <ClipCard key={c.id} c={c} playlists={playlists} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
