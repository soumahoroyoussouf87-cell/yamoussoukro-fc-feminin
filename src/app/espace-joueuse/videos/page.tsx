import { playerRpc, requirePlayer } from "@/lib/player/data";
import { embedUrl } from "@/lib/video/youtube";
import { QUALIFICATION_META, type Qualification } from "@/components/video/labels";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Mes vidéos" };
type Clip = { id: string; title: string; start_s: number; end_s: number; qualification: Qualification; fact: string | null; video_title: string; recorded_on: string | null; external_id: string };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default async function MyVideos() {
  const { player } = await requirePlayer();
  if (!player) return null;
  const clips = await playerRpc<Clip>("player_videos");
  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold uppercase">Mes vidéos</h1>
      {clips.length === 0 ? <p className="text-sm text-muted-foreground">Le staff n&apos;a pas encore partagé de séquence avec toi.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {clips.map((c) => {
            const q = QUALIFICATION_META[c.qualification];
            return (
              <article key={c.id} className="overflow-hidden rounded-xl border bg-card">
                <div className="aspect-video bg-black">
                  <iframe className="size-full" src={embedUrl(c.external_id, { start: Number(c.start_s), end: Number(c.end_s) })} title={c.title}
                    loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
                </div>
                <div className="p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-medium">{c.title}</h2>
                    {q ? <span className="rounded px-2 py-0.5 text-xs font-semibold text-white" style={{ background: q.color }}>{q.label}</span> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{c.video_title}{c.recorded_on ? ` · ${formatDate(c.recorded_on)}` : ""} · {mmss(Number(c.start_s))} à {mmss(Number(c.end_s))}</p>
                  {c.fact ? <p className="mt-1 text-sm">{c.fact}</p> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
