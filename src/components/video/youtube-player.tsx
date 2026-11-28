"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { embedUrl } from "@/lib/video/youtube";

type YTPlayer = {
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (s: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  getPlayerState: () => number;
  destroy: () => void;
};
type YTNamespace = { Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer };
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

let apiPromise: Promise<YTNamespace | null> | null = null;
/** Charge l'API officielle du lecteur YouTube une seule fois ; null si elle est bloquée (réseau, extension). */
function loadApi(): Promise<YTNamespace | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 8000);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); clearTimeout(timer); resolve(window.YT ?? null); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => { clearTimeout(timer); resolve(null); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export type PlayerHandle = {
  /** Temps courant du lecteur (null si l'API n'est pas disponible). */
  currentTime: () => number | null;
  duration: () => number | null;
  /** Lit l'intervalle [start, end] puis s'arrête. */
  playRange: (start: number, end?: number | null) => void;
  /** Se place à t et met en pause (image fixe pour les annotations). */
  seekPause: (t: number) => void;
  /** Reprend la lecture jusqu'à la fin de l'intervalle en cours. */
  resume: () => void;
  pause: () => void;
  playing: () => boolean;
  ready: boolean;
};

type Props = {
  videoId: string; title: string; onReady?: (ok: boolean) => void;
  /** Intervalle chargé d'emblée (lecture d'une séquence, d'une playlist). */
  range?: { start: number; end: number; autoplay?: boolean };
  /** Appelé quand la lecture atteint la fin de l'intervalle demandé. */
  onRangeEnd?: () => void;
};

/** Lecteur YouTube (domaine sans cookie). Sans l'API, un lecteur simple reste utilisable et les temps se saisissent à la main. */
export const YouTubePlayer = forwardRef<PlayerHandle, Props>(function YouTubePlayer({ videoId, title, onReady, range, onRangeEnd }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const stopAt = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState<{ start?: number; end?: number | null; n: number; play?: boolean } | null>(null);
  const onReadyRef = useRef(onReady);
  const onEndRef = useRef(onRangeEnd);
  const rangeRef = useRef(range);
  const lastEnd = useRef<number | null>(null);
  useEffect(() => { onReadyRef.current = onReady; onEndRef.current = onRangeEnd; });

  useEffect(() => {
    let cancelled = false;
    loadApi().then((YT) => {
      if (cancelled) return;
      const r = rangeRef.current;
      if (!YT || !host.current) { setFallback({ start: r?.start, end: r?.end, n: 0, play: !!r?.autoplay }); onReadyRef.current?.(false); return; }
      const el = document.createElement("div");
      host.current.appendChild(el);
      player.current = new YT.Player(el, {
        videoId, host: "https://www.youtube-nocookie.com", width: "100%", height: "100%",
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1, ...(r ? { start: Math.floor(r.start) } : {}) },
        events: {
          onReady: () => {
            if (cancelled) return;
            setReady(true); onReadyRef.current?.(true);
            if (r && player.current) {
              stopAt.current = r.end; lastEnd.current = r.end;
              player.current.seekTo(r.start, true);
              if (r.autoplay) player.current.playVideo(); else player.current.pauseVideo();
            }
          },
        },
      });
    });
    return () => { cancelled = true; player.current?.destroy(); player.current = null; };
  }, [videoId]);

  // Arrêt automatique en fin de séquence.
  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => {
      const p = player.current;
      if (p && stopAt.current != null && p.getCurrentTime() >= stopAt.current) { p.pauseVideo(); stopAt.current = null; onEndRef.current?.(); }
    }, 250);
    return () => clearInterval(t);
  }, [ready]);

  useImperativeHandle(ref, () => ({
    ready,
    currentTime: () => (player.current && ready ? player.current.getCurrentTime() : null),
    duration: () => (player.current && ready ? player.current.getDuration() || null : null),
    playRange: (start, end) => {
      if (player.current && ready) {
        stopAt.current = end ?? null; lastEnd.current = end ?? null;
        player.current.seekTo(start, true);
        player.current.playVideo();
      } else {
        setFallback((f) => ({ start, end, n: (f?.n ?? 0) + 1, play: true }));
      }
    },
    seekPause: (t) => {
      if (player.current && ready) { stopAt.current = null; player.current.seekTo(t, true); player.current.pauseVideo(); }
      else setFallback((f) => ({ start: t, end: null, n: (f?.n ?? 0) + 1, play: false }));
    },
    resume: () => {
      const p = player.current;
      if (!p || !ready) return;
      if (lastEnd.current != null && p.getCurrentTime() < lastEnd.current) stopAt.current = lastEnd.current;
      p.playVideo();
    },
    pause: () => { if (player.current && ready) player.current.pauseVideo(); },
    playing: () => (player.current && ready ? player.current.getPlayerState() === 1 : false),
  }), [ready]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-black [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:size-full" ref={host}>
      {fallback ? (
        <iframe key={fallback.n} title={title} src={embedUrl(videoId, { start: fallback.start, end: fallback.end, autoplay: !!fallback.play })}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : null}
    </div>
  );
});

/** Lecteur d'une séquence : miniature, puis lecture limitée à l'intervalle au clic. */
export function ClipEmbed({ videoId, start, end, title }: { videoId: string; start: number; end: number; title: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      {on ? (
        <iframe className="absolute inset-0 size-full" title={title} src={embedUrl(videoId, { start, end, autoplay: true })}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" onClick={() => setOn(true)} aria-label={`Lire la séquence ${title}`} className="group absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" className="size-full object-cover opacity-80 transition-opacity group-hover:opacity-100" loading="lazy" />
          <span className="absolute inset-0 m-auto flex size-12 items-center justify-center rounded-full bg-black/70 text-white">▶</span>
        </button>
      )}
    </div>
  );
}
