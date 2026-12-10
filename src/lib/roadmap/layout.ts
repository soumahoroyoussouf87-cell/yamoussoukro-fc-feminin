/**
 * Mise en page automatique de l'affiche « Feuille de route ».
 *
 * À partir des données (infos, programme) et de la configuration graphique
 * (modèle, format, palette), produit une liste d'éléments graphiques
 * indépendants (formes, textes, images, chronologie) positionnés en pixels.
 * Les modifications faites dans l'éditeur sont ensuite appliquées par-dessus
 * (overrides) : changer de modèle ou de format ne perd jamais les données.
 *
 * Quatre zones : 1 en-tête institutionnel, 2 présentation de la rencontre,
 * 3 programme (gauche, 35 %) + photographie (droite, 65 %), 4 pied de page.
 */
import {
  CLUB_LOGO, CLUB_SYMBOL, FORMATS, dateLabel, designKey, isMultiDay, matchdayShort, programDays, timeLabel,
  type El, type ElPatch, type FontKey, type ImageEl, type Palette, type RoadmapDesign, type RoadmapInfo, type RoadmapItem,
  type ShapeEl, type TemplateKey, type TextEl, type TimelineEl, type TimelineStyle,
} from "./model";

type Zones = { W: number; H: number; u: number; pad: number; hdrH: number; matchY: number; matchH: number; z3Y: number; z3H: number; footY: number; footH: number };

/** Proportions des zones (fractions de la hauteur) selon le format. */
const ZONES: Record<keyof typeof FORMATS, { hdr: number; match: number; foot: number }> = {
  portrait: { hdr: 0.215, match: 0.15, foot: 0.105 },
  carre: { hdr: 0.205, match: 0.16, foot: 0.11 },
  story: { hdr: 0.165, match: 0.12, foot: 0.08 },
  paysage: { hdr: 0.215, match: 0.165, foot: 0.115 },
  a4_portrait: { hdr: 0.175, match: 0.125, foot: 0.085 },
  a4_paysage: { hdr: 0.21, match: 0.16, foot: 0.11 },
};

export function zonesOf(format: keyof typeof FORMATS): Zones {
  const f = FORMATS[format];
  const W = f.width, H = f.height;
  const z = ZONES[format];
  const u = Math.min(W, H) / 1080;
  const pad = Math.round((W > H ? 0.032 : 0.045) * W);
  const hdrH = Math.round(H * z.hdr);
  const matchH = Math.round(H * z.match);
  const footH = Math.round(H * z.foot);
  const matchY = hdrH;
  const z3Y = matchY + matchH;
  const footY = H - footH;
  return { W, H, u, pad, hdrH, matchY, matchH, z3Y, z3H: footY - z3Y, footY, footH };
}

type Theme = {
  bg: string;
  pattern: ShapeEl["pattern"];
  patternColor: string;
  text: string;
  muted: string;
  titleBand: string | null;
  titleColor: string;
  titleClip?: string;
  matchBand: string;
  matchText: string;
  matchClip?: string;
  matchRadius: number;
  vsBg: string;
  vsColor: string;
  vsClip?: string;
  vsRadius: number;
  stripBg: string;
  stripText: string;
  stripRadius: number;
  badgeBg: string;
  badgeColor: string;
  tabBg: string;
  tabColor: string;
  tabClip?: string;
  tabRadius: number;
  photoClip?: string;
  photoRadius: number;
  photoBorder?: string;
  photoFrame: string | null;
  photoFade: string | null;
  footBg: string;
  footText: string;
  footAccent: string;
  sloganColor: string;
  logoRing: string;
  slashes: boolean;
  timeline: TimelineStyle;
  bodyFont: FontKey;
};

function themeOf(t: TemplateKey, p: Palette, display: FontKey): Theme {
  const slant = "polygon(3% 0, 100% 0, 97% 100%, 0 100%)";
  switch (t) {
    case "institutional":
      return {
        bg: `linear-gradient(180deg, ${p.light} 0%, #F3F6FB 100%)`, pattern: "dots", patternColor: "rgba(7,27,73,0.06)",
        text: p.night, muted: "#4B5A78",
        titleBand: null, titleColor: p.night,
        matchBand: "#EEF2F9", matchText: p.night, matchRadius: 6,
        vsBg: p.night, vsColor: p.light, vsRadius: 999,
        stripBg: "transparent", stripText: p.night, stripRadius: 0,
        badgeBg: p.royal, badgeColor: p.light,
        tabBg: p.night, tabColor: p.light, tabRadius: 0,
        photoRadius: 4, photoBorder: `${Math.max(2, 3)}px solid ${p.night}`, photoFrame: null, photoFade: null,
        footBg: p.night, footText: p.light, footAccent: p.accent, sloganColor: p.light,
        logoRing: "#DDE3EE", slashes: false, bodyFont: "inter",
        timeline: {
          timeBg: "transparent", timeColor: p.night, labelColor: "#1F2C4D", descColor: "#5B6785", lineColor: "#C9D3E6",
          iconBg: p.light, iconColor: p.royal, iconBorder: p.royal, kickBg: p.accent, kickColor: p.light,
          radius: 4, timeShape: "plain", timeFont: display, labelFont: "inter",
        },
      };
    case "performance":
      return {
        bg: `radial-gradient(120% 80% at 80% 0%, #0E2350 0%, #060D1F 55%, #03070F 100%)`, pattern: "grid", patternColor: "rgba(0,87,184,0.16)",
        text: p.light, muted: "#8FA3C8",
        titleBand: null, titleColor: p.light,
        matchBand: "rgba(10,25,55,0.85)", matchText: p.light, matchRadius: 2,
        vsBg: "transparent", vsColor: p.accent, vsRadius: 0,
        stripBg: "rgba(255,255,255,0.05)", stripText: "#D5DEEF", stripRadius: 2,
        badgeBg: p.royal, badgeColor: p.light,
        tabBg: "transparent", tabColor: p.accent, tabRadius: 0,
        photoRadius: 2, photoBorder: `1px solid rgba(0,87,184,0.7)`, photoFrame: null, photoFade: "linear-gradient(0deg, rgba(3,7,15,0.85) 0%, rgba(3,7,15,0) 35%)",
        footBg: "#03070F", footText: p.light, footAccent: p.royal, sloganColor: p.accent,
        logoRing: "rgba(0,87,184,0.6)", slashes: false, bodyFont: "inter",
        timeline: {
          timeBg: "transparent", timeColor: p.light, labelColor: "#C9D5EC", descColor: "#7F93B8", lineColor: "rgba(0,87,184,0.55)",
          iconBg: "#0A1A3A", iconColor: "#7DB4FF", iconBorder: "rgba(0,87,184,0.8)", kickBg: p.accent, kickColor: p.light,
          card: "rgba(255,255,255,0.035)", cardBorder: "rgba(0,87,184,0.35)", radius: 2, timeShape: "plain", timeFont: display, labelFont: "inter", countdown: true,
        },
      };
    case "women":
      return {
        bg: `linear-gradient(160deg, ${p.royal} 0%, #1D3FA8 45%, #7A1E9C 80%, ${p.accent} 115%)`, pattern: null, patternColor: "transparent",
        text: p.light, muted: "rgba(255,255,255,0.82)",
        titleBand: p.light, titleColor: p.royal, titleClip: undefined,
        matchBand: "rgba(255,255,255,0.14)", matchText: p.light, matchRadius: 999,
        vsBg: p.accent, vsColor: p.light, vsRadius: 999,
        stripBg: p.light, stripText: p.night, stripRadius: 999,
        badgeBg: p.accent, badgeColor: p.light,
        tabBg: p.accent, tabColor: p.light, tabRadius: 999,
        photoRadius: 36, photoBorder: `6px solid ${p.light}`, photoFrame: null, photoFade: null,
        footBg: p.light, footText: p.royal, footAccent: p.accent, sloganColor: p.accent,
        logoRing: p.light, slashes: false, bodyFont: "inter",
        timeline: {
          timeBg: p.accent, timeColor: p.light, labelColor: p.night, descColor: "#55607A", lineColor: "rgba(255,255,255,0.55)",
          iconBg: p.light, iconColor: p.royal, iconBorder: p.light, kickBg: p.night, kickColor: p.light,
          card: "rgba(255,255,255,0.94)", radius: 18, timeShape: "pill", timeFont: display, labelFont: display,
        },
      };
    default:
      return {
        bg: `linear-gradient(135deg, ${p.night} 0%, #0B2A6F 55%, ${p.royal} 100%)`, pattern: "stripes", patternColor: "rgba(255,255,255,0.035)",
        text: p.light, muted: "rgba(255,255,255,0.8)",
        titleBand: p.night, titleColor: p.light, titleClip: slant,
        matchBand: p.night, matchText: p.light, matchClip: slant, matchRadius: 0,
        vsBg: p.accent, vsColor: p.light, vsClip: "polygon(18% 0, 100% 0, 82% 100%, 0 100%)", vsRadius: 0,
        stripBg: p.light, stripText: p.night, stripRadius: 6,
        badgeBg: p.accent, badgeColor: p.light,
        tabBg: p.accent, tabColor: p.light, tabClip: "polygon(0 0, 100% 0, 94% 100%, 0 100%)", tabRadius: 0,
        photoClip: "polygon(7% 0, 100% 0, 100% 100%, 0 100%)", photoRadius: 0, photoFrame: p.accent, photoFade: null,
        footBg: p.night, footText: p.light, footAccent: p.accent, sloganColor: p.light,
        logoRing: p.light, slashes: true, bodyFont: "inter",
        timeline: {
          timeBg: p.accent, timeColor: p.light, labelColor: p.light, descColor: "rgba(255,255,255,0.75)", lineColor: "rgba(255,255,255,0.45)",
          iconBg: p.night, iconColor: p.light, iconBorder: p.light, kickBg: p.secondary, kickColor: p.light,
          radius: 4, timeShape: "slant", timeFont: display, labelFont: display,
        },
      };
  }
}

const r = Math.round;

/** « Stade · Ville » (la ville est omise si le nom du stade la contient déjà). */
export function venueLabel(info: Pick<RoadmapInfo, "stadium" | "city">) {
  const st = info.stadium.trim(), city = info.city.trim();
  if (!city || st.toLowerCase().includes(city.toLowerCase())) return st;
  return [st, city].filter(Boolean).join(" · ");
}

/** Éléments de base générés par le modèle (avant modifications de l'éditeur). */
export function baseScene(info: RoadmapInfo, items: RoadmapItem[], design: RoadmapDesign): El[] {
  const Z = zonesOf(design.format);
  const { W, H, u, pad, hdrH, matchY, matchH, z3Y, z3H, footY, footH } = Z;
  const p = design.palette;
  const D = design.displayFont;
  const th = themeOf(design.template, p, D);
  const els: El[] = [];
  let z = 0;
  const shape = (s: Omit<ShapeEl, "type" | "z">) => els.push({ type: "shape", z: z++, ...s });
  const text = (s: Omit<TextEl, "type" | "z" | "font" | "weight" | "align"> & Partial<Pick<TextEl, "font" | "weight" | "align">>) =>
    els.push({ type: "text", z: z++, font: D, weight: 800, align: "left", ...s });
  const image = (s: Omit<ImageEl, "type" | "z">) => els.push({ type: "image", z: z++, ...s });

  // ---------------------------------------------------------------- Fond
  shape({ id: "bg", name: "Arrière-plan", x: 0, y: 0, w: W, h: H, fill: th.bg, locked: true });
  if (info.background) image({ id: "bg-image", name: "Image d'arrière-plan", x: 0, y: 0, w: W, h: H, src: info.background, bind: "background", fit: "cover", opacity: design.backgroundOpacity / 100, locked: true, fallback: "none" });
  if (th.pattern) shape({ id: "bg-texture", name: "Texture", x: 0, y: 0, w: W, h: H, fill: "transparent", pattern: th.pattern, patternColor: th.patternColor, locked: true });
  if (th.slashes) {
    shape({ id: "deco-slash-1", name: "Bande rose (haut)", x: r(W * 0.86), y: -r(20 * u), w: r(W * 0.1), h: r(hdrH * 0.6), fill: p.accent, clip: "polygon(45% 0, 100% 0, 55% 100%, 0 100%)", opacity: 0.95 });
    shape({ id: "deco-slash-2", name: "Bande rose fine", x: r(W * 0.93), y: -r(20 * u), w: r(W * 0.06), h: r(hdrH * 0.45), fill: p.accent, clip: "polygon(60% 0, 100% 0, 40% 100%, 0 100%)", opacity: 0.55 });
  }
  if (design.template === "women") {
    shape({ id: "deco-cercle-1", name: "Cercle décoratif", x: r(W * 0.62), y: -r(H * 0.08), w: r(W * 0.55), h: r(W * 0.55), fill: "rgba(236,0,140,0.22)", radius: 9999 });
    shape({ id: "deco-cercle-2", name: "Cercle décoratif (bas)", x: -r(W * 0.18), y: r(H * 0.55), w: r(W * 0.4), h: r(W * 0.4), fill: "rgba(255,255,255,0.07)", radius: 9999 });
  }
  if (design.template === "performance") {
    shape({ id: "deco-ligne", name: "Filet rose", x: pad, y: r(hdrH - 3 * u), w: W - 2 * pad, h: Math.max(2, r(2 * u)), fill: `linear-gradient(90deg, ${p.accent}, ${p.royal} 60%, transparent)` });
  }

  // ---------------------------------------------------------------- Zone 1 — en-tête
  const top = r(hdrH * 0.08);
  const compS = r(Math.min(hdrH * 0.8, W * 0.22));
  image({ id: "comp-logo", name: "Logo de la compétition", x: pad, y: top, w: compS, h: compS, src: info.competitionLogo, bind: "competitionLogo", fit: "contain", fallback: "competition", fallbackText: `${info.competition}|${info.season}` });
  const rx = pad + compS + r(24 * u);
  const rw = W - pad - rx;
  const clubS = r(hdrH * 0.24);
  image({ id: "club-logo", name: "Logo Yamoussoukro FC", x: rx, y: top, w: clubS, h: clubS, src: CLUB_LOGO, fit: "contain", round: true, bg: "#FFFFFF", border: `${Math.max(2, r(3 * u))}px solid ${th.logoRing}` });
  text({ id: "club-name", nowrap: true, name: "Nom du club", bind: "clubName", text: info.clubName, x: rx + clubS + r(14 * u), y: top, w: rw - clubS - r(14 * u) - (th.slashes ? r(W * 0.12) : 0), h: r(clubS * 0.6), size: r(clubS * 0.5), color: th.text, upper: true, italic: design.template === "elite" });
  text({ id: "club-tagline", nowrap: true, name: "Mention High Performance Center", bind: "clubTagline", text: info.clubTagline, x: rx + clubS + r(14 * u), y: top + r(clubS * 0.6), w: rw - clubS - r(14 * u) - (th.slashes ? r(W * 0.12) : 0), h: r(clubS * 0.38), size: r(clubS * 0.3), weight: 600, color: design.template === "institutional" ? p.royal : th.muted, upper: true, spacing: 2, italic: design.template === "elite" });
  const titleY = top + clubS + r(hdrH * 0.05);
  const titleH = r(hdrH * 0.34);
  if (th.titleBand) shape({ id: "title-band", name: "Bandeau du titre", x: rx - r(10 * u), y: titleY, w: W - rx + r(10 * u) - (design.template === "women" ? pad : 0), h: titleH, fill: th.titleBand, clip: th.titleClip, radius: design.template === "women" ? 999 : 0, border: design.template === "elite" ? undefined : undefined });
  if (design.template === "elite") shape({ id: "title-accent", name: "Liseré rose du titre", x: rx - r(10 * u), y: titleY + titleH - r(6 * u), w: W - rx + r(10 * u), h: r(6 * u), fill: p.accent, clip: th.titleClip });
  if (design.template === "institutional") shape({ id: "title-accent", name: "Filet du titre", x: rx, y: titleY + titleH - r(4 * u), w: r(rw * 0.3), h: r(6 * u), fill: p.accent });
  text({ id: "title", name: "Titre de l'affiche", bind: "title", text: info.title, x: rx + r(14 * u), y: titleY, w: W - rx - pad - r(14 * u), h: titleH, size: r(titleH * 0.78), color: th.titleColor, upper: true, italic: design.template === "elite" || design.template === "performance", align: design.template === "institutional" ? "left" : "center", spacing: 1 });
  const dateY = titleY + titleH + r(hdrH * 0.04);
  const dateH = Math.max(r(hdrH * 0.16), r(30 * u));
  text({ id: "date", nowrap: true, name: "Date du match", text: dateLabel(info.date) || "Date du match", x: rx, y: dateY, w: r(rw * 0.64), h: dateH, size: r(dateH * 0.72), weight: 700, color: th.text, icon: "calendrier", iconColor: design.template === "institutional" ? p.royal : p.accent, align: design.template === "institutional" ? "left" : "center" });
  text({ id: "season", nowrap: true, name: "Saison", bind: "season", text: info.season ? `Saison ${info.season}` : "", x: rx + r(rw * 0.67), y: dateY, w: r(rw * 0.33), h: dateH, size: r(dateH * 0.55), weight: 700, color: design.template === "institutional" ? p.light : th.text, bg: design.template === "institutional" ? p.royal : "rgba(255,255,255,0.12)", radius: design.template === "women" ? 999 : 4, align: "center", upper: true });

  // ---------------------------------------------------------------- Zone 2 — rencontre
  const bandY = matchY + r(matchH * 0.08);
  const bandH = r(matchH * 0.52);
  const logoS = r(Math.min(matchH * 0.66, W * 0.17));
  // Formats larges : la rencontre reste groupée au centre (pas de noms perdus aux extrémités).
  const gW = Math.min(W - 2 * pad, r(1300 * u));
  const gX = r((W - gW) / 2);
  shape({ id: "match-band", name: "Bandeau de la rencontre", x: gX - r(8 * u), y: bandY, w: gW + r(16 * u), h: bandH, fill: th.matchBand, clip: th.matchClip, radius: th.matchRadius === 999 ? bandH / 2 : th.matchRadius, border: design.template === "performance" ? `1px solid rgba(0,87,184,0.6)` : undefined });
  const logoY = bandY + r(bandH / 2 - logoS / 2);
  image({ id: "home-logo", name: "Logo de l'équipe recevante", x: gX, y: logoY, w: logoS, h: logoS, src: info.homeLogo, bind: "homeLogo", fit: "contain", round: true, bg: "#FFFFFF", border: `${Math.max(2, r(4 * u))}px solid ${th.logoRing}`, fallback: "initials", fallbackText: info.homeName, pad: 0.1 });
  image({ id: "away-logo", name: "Logo de l'équipe adverse", x: gX + gW - logoS, y: logoY, w: logoS, h: logoS, src: info.awayLogo, bind: "awayLogo", fit: "contain", round: true, bg: "#FFFFFF", border: `${Math.max(2, r(4 * u))}px solid ${th.logoRing}`, fallback: "initials", fallbackText: info.awayName, pad: 0.1 });
  const vsW = r(Math.max(bandH * 1.25, 90 * u));
  const vsX = r(W / 2 - vsW / 2);
  shape({ id: "vs-badge", name: "Pastille VS", x: vsX, y: bandY - r(4 * u), w: vsW, h: bandH + r(8 * u), fill: th.vsBg, clip: th.vsClip, radius: th.vsRadius === 999 ? 9999 : 0 });
  text({ id: "vs", nowrap: true, name: "VS", text: "VS", x: vsX, y: bandY, w: vsW, h: bandH, size: r(bandH * 0.66), color: th.vsColor, align: "center", italic: design.template !== "institutional" });
  const nameGap = r(18 * u);
  const nameW = vsX - (gX + logoS + nameGap) - nameGap;
  text({ id: "home-name", name: "Équipe recevante", bind: "homeName", text: info.homeName, x: gX + logoS + nameGap, y: bandY, w: nameW, h: bandH, size: r(bandH * 0.52), color: th.matchText, upper: true, align: "center", italic: design.template === "elite" });
  text({ id: "away-name", name: "Équipe adverse", bind: "awayName", text: info.awayName || "Adversaire", x: vsX + vsW + nameGap, y: bandY, w: nameW, h: bandH, size: r(bandH * 0.52), color: th.matchText, upper: true, align: "center", italic: design.template === "elite" });
  const stripH = r(matchH * 0.28);
  const stripY = bandY + bandH + r(matchH * 0.07);
  const stripW = r(Math.min(gW - 2 * logoS, W * 0.72));
  const stripX = r(W / 2 - stripW / 2);
  shape({ id: "info-strip", name: "Bandeau stade et heure", x: stripX, y: stripY, w: stripW, h: stripH, fill: th.stripBg, radius: th.stripRadius === 999 ? stripH / 2 : th.stripRadius, border: design.template === "institutional" ? `1px solid #C9D3E6` : undefined });
  const badgeW = r(stripH * 1.7);
  text({ id: "matchday", nowrap: true, name: "Journée", bind: "matchday", text: matchdayShort(info.matchday), x: stripX, y: stripY, w: badgeW, h: stripH, size: r(stripH * 0.68), color: th.badgeColor, bg: th.badgeBg, align: "center", italic: design.template === "elite", radius: th.stripRadius === 999 ? 999 : th.stripRadius, clip: design.template === "elite" ? "polygon(10% 0, 100% 0, 90% 100%, 0 100%)" : undefined });
  const koW = r(stripH * 3);
  text({ id: "venue", nowrap: true, name: "Stade et ville", text: venueLabel(info) || "Stade", x: stripX + badgeW + r(12 * u), y: stripY, w: stripW - badgeW - koW - r(24 * u), h: stripH, size: r(stripH * 0.5), weight: 700, color: th.stripText, icon: "lieu", iconColor: p.accent, align: "center" });
  text({ id: "kickoff", nowrap: true, name: "Heure du coup d'envoi", text: timeLabel(info.kickoff) || "--H--", x: stripX + stripW - koW - r(6 * u), y: stripY, w: koW, h: stripH, size: r(stripH * 0.62), color: th.stripText, icon: "horloge", iconColor: p.accent, align: "center" });

  // ---------------------------------------------------------------- Zone 3 — programme + photo
  // Programme sur plusieurs jours : chaque jour ajoute un en-tête daté (≈ 0,62 ligne).
  const n = Math.max(1, items.length + (isMultiDay(items) ? programDays(items).length * 0.62 : 0));
  const tabH = r(Math.min(64 * u, z3H * 0.11));
  const tlArea = z3Y + r(z3H * 0.03) + tabH + r(14 * u);
  const tlAvail = z3Y + z3H - tlArea - r(18 * u);
  // Lignes plafonnées : un programme court reste compact (centré verticalement), un long se resserre.
  const tlH = Math.min(tlAvail, r(n * 175 * u));
  const tlTop = tlArea + r((tlAvail - tlH) / 2);
  const oneColRow = tlAvail / n;
  const columns: 1 | 2 = oneColRow < 58 * u && n > 6 ? 2 : 1;
  const progFrac = columns === 2 ? 0.58 : n > 7 && oneColRow < 80 * u ? 0.44 : 0.35;
  const progW = r(W * progFrac);
  const tabLabel = design.template === "performance" ? "// Programme du jour" : "Programme du jour";
  text({ id: "program-tab", nowrap: true, name: "Titre du programme", text: tabLabel, x: design.template === "women" ? pad : 0, y: z3Y + r(z3H * 0.03), w: progW - (design.template === "women" ? pad : 0) - r(10 * u), h: tabH, size: r(tabH * 0.6), color: th.tabColor, bg: th.tabBg, clip: th.tabClip, radius: th.tabRadius, upper: true, italic: design.template === "elite", pad: design.template === "elite" ? r(pad) : r(16 * u), align: "left", spacing: design.template === "performance" ? 3 : 1 });
  const tl: TimelineEl = { type: "timeline", z: 0, id: "timeline", name: "Programme (chronologie)", x: pad, y: tlTop, w: progW - pad - r(18 * u), h: tlH, columns, style: th.timeline };
  // Photo
  const phX = progW + r(6 * u);
  const phY = design.template === "elite" ? z3Y - r(matchH * 0.04) : z3Y + r(z3H * 0.03);
  const phW = W - phX - (design.template === "elite" ? 0 : pad);
  const phH = design.template === "elite" ? footY - phY : z3Y + z3H - phY - r(14 * u);
  if (th.photoFrame) shape({ id: "photo-frame", name: "Cadre rose de la photo", x: phX - r(14 * u), y: phY + r(14 * u), w: phW, h: phH - r(14 * u), fill: th.photoFrame, clip: th.photoClip });
  image({ id: "photo", name: info.photoKind === "individuelle" ? "Photo individuelle" : "Photo de l'équipe", x: phX, y: phY, w: phW, h: phH, src: info.photo, bind: "photo", fit: "cover", clip: th.photoClip, radius: r(th.photoRadius * u), border: th.photoBorder, adjust: design.photo, opacity: design.photo.opacity / 100, fallback: "club", bg: design.template === "institutional" ? "#E3E9F4" : p.night });
  if (th.photoFade) shape({ id: "photo-fade", name: "Fondu de la photo", x: phX, y: phY, w: phW, h: phH, fill: th.photoFade, radius: r(th.photoRadius * u) });
  if (design.template === "elite") shape({ id: "photo-fade", name: "Fondu bas de la photo", x: phX, y: footY - r(phH * 0.22), w: phW, h: r(phH * 0.22), fill: `linear-gradient(0deg, ${p.night} 0%, rgba(7,27,73,0) 100%)`, clip: "polygon(1.5% 0, 100% 0, 100% 100%, 0 100%)" });
  if (design.template === "performance") {
    const c = r(34 * u), t2 = Math.max(2, r(3 * u));
    shape({ id: "photo-coin-1", name: "Coin technique (haut)", x: phX - r(8 * u), y: phY - r(8 * u), w: c, h: c, fill: "transparent", border: `${t2}px solid ${p.accent}`, clip: `polygon(0 0, 100% 0, 100% ${t2}px, ${t2}px ${t2}px, ${t2}px 100%, 0 100%)` });
    shape({ id: "photo-coin-2", name: "Coin technique (bas)", x: phX + phW - c + r(8 * u), y: phY + phH - c + r(8 * u), w: c, h: c, fill: "transparent", border: `${t2}px solid ${p.accent}`, clip: `polygon(100% 0, 100% 100%, 0 100%, 0 calc(100% - ${t2}px), calc(100% - ${t2}px) calc(100% - ${t2}px), calc(100% - ${t2}px) 0)` });
    text({ id: "photo-label", nowrap: true, name: "Mention technique", text: `Matchday protocol · ${matchdayShort(info.matchday) || "J"} · KO ${timeLabel(info.kickoff) || "--H--"}`, x: phX + r(20 * u), y: phY + phH - r(54 * u), w: phW - r(40 * u), h: r(34 * u), size: r(22 * u), weight: 600, font: "inter", color: "#D5DEEF", upper: true, spacing: 3 });
  }
  els.push({ ...tl, z: z++ });

  // ---------------------------------------------------------------- Zone 4 — pied de page
  shape({ id: "footer-band", name: "Pied de page", x: 0, y: footY, w: W, h: footH, fill: th.footBg, border: design.template === "performance" ? undefined : undefined });
  shape({ id: "footer-accent", name: "Liseré du pied de page", x: 0, y: footY, w: W, h: Math.max(3, r(6 * u)), fill: design.template === "performance" ? `linear-gradient(90deg, ${p.royal}, ${p.accent})` : th.footAccent });
  if (th.slashes) shape({ id: "footer-slash", name: "Bandes roses du pied de page", x: r(W * 0.52), y: footY, w: r(W * 0.07), h: footH, fill: p.accent, clip: "polygon(55% 0, 100% 0, 45% 100%, 0 100%)" });
  const symS = r(footH * 0.72);
  image({ id: "footer-symbol", name: "Symbole du club", x: pad, y: footY + r((footH - symS) / 2), w: symS, h: symS, src: design.template === "women" || design.template === "institutional" ? CLUB_LOGO : CLUB_SYMBOL, fit: "contain" });
  const fx = pad + symS + r(18 * u);
  const fw = r(W * 0.5) - fx - r(10 * u);
  text({ id: "footer-name", nowrap: true, name: "Nom du club (pied de page)", bind: "clubName", text: info.clubName, x: fx, y: footY + r(footH * 0.16), w: fw, h: r(footH * 0.42), size: r(footH * 0.36), color: th.footText, upper: true, italic: design.template === "elite" });
  text({ id: "footer-tagline", nowrap: true, name: "High Performance Center (pied de page)", bind: "clubTagline", text: info.clubTagline, x: fx, y: footY + r(footH * 0.6), w: fw, h: r(footH * 0.26), size: r(footH * 0.2), weight: 600, color: design.template === "women" ? p.accent : th.footText, upper: true, spacing: 3, bg: design.template === "elite" ? p.accent : undefined, hug: true, pad: design.template === "elite" ? r(10 * u) : undefined, font: "inter" });
  text({ id: "slogan", name: "Slogan", bind: "slogan", text: info.slogan, x: r(W * 0.6), y: footY + r(footH * 0.14), w: W - pad - r(W * 0.6), h: r(footH * 0.72), size: r(footH * 0.3), weight: 700, color: th.sloganColor, italic: true, align: "right", lineHeight: 1.05 });

  return els;
}

/** Applique les modifications de l'éditeur et les éléments ajoutés. */
export function buildScene(info: RoadmapInfo, items: RoadmapItem[], design: RoadmapDesign): El[] {
  const key = designKey(design);
  const ov = design.overrides[key] ?? {};
  const base = baseScene(info, items, design).map((e) => {
    const o = ov[e.id];
    if (!o) return e;
    const merged = { ...e, ...o } as El;
    if (e.type === "timeline" && o.style) (merged as TimelineEl).style = { ...e.style, ...o.style };
    // Un texte lié à une donnée affiche toujours la donnée (modifiée directement dans les infos).
    if (e.type === "text" && e.bind) (merged as TextEl).text = e.text;
    // Une image liée affiche toujours l'image choisie dans les médias.
    if (e.type === "image" && e.bind) (merged as ImageEl).src = e.src;
    if (e.type === "image" && e.adjust) (merged as ImageEl).adjust = e.adjust;
    return merged;
  });
  const custom = (design.custom[key] ?? []).map((e) => ({ ...e, ...(ov[e.id] ?? {}), custom: true }) as El);
  return [...base, ...custom].sort((a, b) => a.z - b.z);
}

/** Rectangles des quatre zones (vérification : aucune ne se chevauche, tout reste dans l'affiche). */
export function zoneRects(format: keyof typeof FORMATS) {
  const Z = zonesOf(format);
  return [
    { name: "en-tête", y: 0, h: Z.hdrH },
    { name: "rencontre", y: Z.matchY, h: Z.matchH },
    { name: "programme et photo", y: Z.z3Y, h: Z.z3H },
    { name: "pied de page", y: Z.footY, h: Z.footH },
  ];
}

export type { ElPatch };
