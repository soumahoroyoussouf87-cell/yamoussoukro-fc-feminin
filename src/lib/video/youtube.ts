/** Outils YouTube (sans appel réseau) : identifiant, temps, adresses d'intégration. */

const ID = /^[A-Za-z0-9_-]{11}$/;

/** Extrait l'identifiant d'une adresse YouTube (watch, youtu.be, shorts, embed, live) ou d'un identifiant nu. */
export function parseYouTube(input: string): { id: string; start: number | null } | null {
  const raw = input.trim();
  if (ID.test(raw)) return { id: raw, start: null };
  let url: URL;
  try {
    url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      id = m?.[1] ?? null;
    }
  }
  if (!id || !ID.test(id)) return null;
  const t = url.searchParams.get("t") ?? url.searchParams.get("start");
  return { id, start: t ? parseTime(t) : null };
}

/** « 1:02:03 », « 12:30 », « 75 », « 1h2m3s » → secondes (null si invalide). */
export function parseTime(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!s) return null;
  const hms = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d)?)s)?$/i);
  if (hms && (hms[1] || hms[2] || hms[3])) return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d)?$/.test(s)) return null;
  const parts = s.split(":").map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** 3723.5 → « 1:02:03 » ; 95 → « 1:35 ». */
export function formatTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "—";
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

/** Lecteur intégré (domaine sans cookie) limité à l'intervalle demandé. */
export function embedUrl(id: string, opts: { start?: number | null; end?: number | null; autoplay?: boolean; api?: boolean } = {}) {
  const q = new URLSearchParams({ rel: "0", modestbranding: "1", playsinline: "1" });
  if (opts.start != null) q.set("start", String(Math.floor(opts.start)));
  if (opts.end != null) q.set("end", String(Math.ceil(opts.end)));
  if (opts.autoplay) q.set("autoplay", "1");
  if (opts.api) q.set("enablejsapi", "1");
  return `https://www.youtube-nocookie.com/embed/${id}?${q}`;
}

export const thumbUrl = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export const watchUrl = (id: string, start?: number | null) => `https://www.youtube.com/watch?v=${id}${start ? `&t=${Math.floor(start)}s` : ""}`;
