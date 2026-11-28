import Link from "next/link";
import { ListVideo } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { listPlaylists } from "@/lib/video/data";
import { listPlayerOptions } from "@/lib/phase2/data";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewPlaylistForm } from "@/components/video/playlists";
import { PLAYLIST_PURPOSES, PLAYLIST_PURPOSE_LABELS, type PlaylistPurpose } from "@/components/video/labels";
import { cn } from "@/lib/utils";

export const metadata = { title: "Playlists vidéo" };

export default async function PlaylistsPage({ searchParams }: PageProps<"/video/playlists">) {
  const ctx = await requirePermission("video.read");
  const sp = await searchParams;
  const purpose = PLAYLIST_PURPOSES.find((p) => p === sp.usage) as PlaylistPurpose | undefined;
  const clipId = typeof sp.sequence === "string" && /^[0-9a-f-]{36}$/.test(sp.sequence) ? sp.sequence : undefined;
  const editable = can(ctx, "video.write");
  const [playlists, players] = await Promise.all([listPlaylists(ctx, { purpose }), editable ? listPlayerOptions(ctx) : Promise.resolve([])]);
  const tab = (p?: PlaylistPurpose) => (
    <Link key={p ?? "all"} href={p ? `/video/playlists?usage=${p}` : "/video/playlists"}
      className={cn("rounded-full border px-3 py-1 text-sm", purpose === p ? "border-primary bg-primary/15 font-semibold text-primary-text" : "hover:bg-muted")}>
      {p ? PLAYLIST_PURPOSE_LABELS[p] : "Toutes"}
    </Link>
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Analyse vidéo" title={purpose === "seance_video" ? "Séances vidéo" : "Playlists"}
        description="Des séquences choisies, dans l'ordre de passage, avec un message pour chacune : séance vidéo avec le groupe, retour individuel, préparation d'un adversaire. Aucune vidéo n'est copiée." />
      <div className="flex flex-wrap gap-2">{tab()}{PLAYLIST_PURPOSES.map((p) => tab(p))}</div>
      {editable ? <NewPlaylistForm players={players.map((p) => ({ value: p.id, label: `${p.first_name} ${p.last_name}` }))} defaultPurpose={purpose ?? "seance_video"} clipId={clipId} startOpen={!!sp.nouvelle} /> : null}
      {!playlists.length ? (
        <EmptyState icon={ListVideo} title="Aucune playlist" description="Crée une playlist, puis ajoute des séquences depuis une vidéo ou la vidéothèque (« + Playlist… »)." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {playlists.map((p) => (
            <Card key={p.id} className="p-4">
              <Link href={`/video/playlists/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
              <p className="text-xs text-muted-foreground">{PLAYLIST_PURPOSE_LABELS[p.purpose]}{p.player ? ` · ${p.player.name}` : ""} · {p.items} séquence{p.items > 1 ? "s" : ""}</p>
              {p.description ? <p className="mt-1 line-clamp-2 text-sm">{p.description}</p> : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
