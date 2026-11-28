import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { listClips, listPlaylists } from "@/lib/video/data";
import { listPlayerOptions } from "@/lib/phase2/data";
import { MOMENTS, SECTORS } from "@/lib/performance/collective";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ClipCard } from "@/components/video/clip-card";
import { CLIP_SCOPES, CLIP_SCOPE_LABELS, QUALIFICATIONS, QUALIFICATION_META, type ClipScope, type Qualification } from "@/components/video/labels";

export const metadata = { title: "Séquences vidéo" };
const TITLES: Record<ClipScope, string> = { individuel: "Vidéothèque individuelle", sectoriel: "Vidéothèque sectorielle", collectif: "Vidéothèque collective" };

export default async function ClipsPage({ searchParams }: PageProps<"/video/sequences">) {
  const ctx = await requirePermission("video.read");
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const scope = CLIP_SCOPES.find((s) => s === sp.portee) as ClipScope | undefined;
  const qualification = QUALIFICATIONS.find((q) => q === sp.qualification) as Qualification | undefined;
  const moment = MOMENTS.find((m) => m.code === sp.moment)?.code;
  const sector = SECTORS.find((s) => s.code === sp.secteur)?.code;
  const playerId = str(sp.joueuse) && /^[0-9a-f-]{36}$/.test(String(sp.joueuse)) ? String(sp.joueuse) : undefined;
  const editable = can(ctx, "video.write");
  const [clips, players, pls] = await Promise.all([listClips(ctx, { scope, qualification, moment, sector, playerId }), listPlayerOptions(ctx), editable ? listPlaylists(ctx) : Promise.resolve([])]);
  const playlists = editable ? pls.map((p) => ({ value: p.id, label: p.title })) : undefined;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Analyse vidéo" title={scope ? TITLES[scope] : "Toutes les séquences"}
        description="Chaque séquence ne lit que son intervalle de la vidéo. Couleurs : vert positive, rouge à corriger, orange à améliorer, bleu référence, violet objectif, gris neutre." />
      <form className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3" aria-label="Filtres">
        <label className="text-xs font-medium">Vidéothèque
          <select name="portee" defaultValue={scope ?? ""} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">Toutes</option>
            {CLIP_SCOPES.map((s) => <option key={s} value={s}>{CLIP_SCOPE_LABELS[s]}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium">Joueuse
          <select name="joueuse" defaultValue={playerId ?? ""} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">Toutes</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.short}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium">Secteur
          <select name="secteur" defaultValue={sector ?? ""} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">Tous</option>
            {SECTORS.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium">Moment
          <select name="moment" defaultValue={moment ?? ""} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">Tous</option>
            {MOMENTS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium">Qualification
          <select name="qualification" defaultValue={qualification ?? ""} className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">Toutes</option>
            {QUALIFICATIONS.map((q) => <option key={q} value={q}>{QUALIFICATION_META[q].label}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground">Filtrer</button>
        <Link href={scope ? `/video/sequences?portee=${scope}` : "/video/sequences"} className="h-9 px-2 text-sm leading-9 text-muted-foreground hover:underline">Réinitialiser</Link>
      </form>
      {!clips.length ? (
        <EmptyState icon={Clapperboard} title="Aucune séquence" description="Les séquences se découpent depuis une vidéo de la vidéothèque." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {clips.map((c) => (
            <ClipCard key={c.id} c={c} playlists={playlists} />
          ))}
        </div>
      )}
    </div>
  );
}
