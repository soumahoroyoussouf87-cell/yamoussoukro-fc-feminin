"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import type { Clip } from "@/lib/video/data";
import { formatTime } from "@/lib/video/youtube";
import { CLIP_SCOPE_LABELS, QUALIFICATION_META } from "./labels";
import { YouTubePlayer, type PlayerHandle } from "./youtube-player";

type Option = { id: string; title: string; start_s: number; video: string };

/** Deux séquences côte à côte, lancées ensemble. */
export function ComparePlayers({ a, b, options }: { a: Clip | null; b: Clip | null; options: Option[] }) {
  const router = useRouter();
  const pa = useRef<PlayerHandle>(null);
  const pb = useRef<PlayerHandle>(null);
  const [ok, setOk] = useState<{ a?: boolean; b?: boolean }>({});
  const pick = (side: "a" | "b", id: string) => {
    const q = new URLSearchParams();
    const next = { a: a?.id ?? "", b: b?.id ?? "", [side]: id };
    if (next.a) q.set("a", next.a);
    if (next.b) q.set("b", next.b);
    router.push(`/video/comparaison?${q}`);
  };
  const both = ok.a && ok.b;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={!a || !b} onClick={() => { if (a) pa.current?.playRange(a.start_s, a.end_s); if (b) pb.current?.playRange(b.start_s, b.end_s); }}><Play />Lancer les deux</Button>
        {both ? <Button type="button" variant="outline" onClick={() => { pa.current?.pause(); pb.current?.pause(); }}><Pause />Pause</Button> : null}
        {ok.a === false || ok.b === false ? <span className="text-xs text-warning">Lecteur simple : lance chaque vidéo avec son bouton lecture.</span> : null}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(["a", "b"] as const).map((side) => {
          const c = side === "a" ? a : b;
          return (
            <section key={side} aria-label={side === "a" ? "Séquence de gauche" : "Séquence de droite"} className="flex min-w-0 flex-col gap-2">
              <Select aria-label={side === "a" ? "Choisir la séquence de gauche" : "Choisir la séquence de droite"} value={c?.id ?? ""} onChange={(e) => pick(side, e.target.value)}>
                <option value="">— Choisir une séquence —</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.title} · {o.video} ({formatTime(o.start_s)})</option>)}
              </Select>
              {c ? (
                <>
                  <YouTubePlayer key={c.id} ref={side === "a" ? pa : pb} videoId={c.video!.external_id} title={c.title}
                    range={{ start: c.start_s, end: c.end_s }} onReady={(v) => setOk((s) => ({ ...s, [side]: v }))} />
                  <div className="rounded-xl border bg-card p-3">
                    <p className="flex items-center gap-2 font-semibold"><span className="size-3 rounded-full" style={{ background: QUALIFICATION_META[c.qualification].color }} />{c.title}</p>
                    <p className="text-xs text-muted-foreground">{c.video!.title} · {formatTime(c.start_s)} → {formatTime(c.end_s)} · {QUALIFICATION_META[c.qualification].label} · {CLIP_SCOPE_LABELS[c.scope]}</p>
                    {c.players.length ? <p className="text-xs">{c.players.map((p) => p.name).join(", ")}</p> : null}
                    {c.fact ? <p className="mt-1 text-xs"><strong>Fait :</strong> {c.fact}</p> : null}
                    {c.interpretation ? <p className="text-xs"><strong>Lecture :</strong> {c.interpretation}</p> : null}
                  </div>
                </>
              ) : <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">Choisis une séquence</div>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
