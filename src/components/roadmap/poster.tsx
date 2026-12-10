"use client";
/* eslint-disable @next/next/no-img-element */

import { useLayoutEffect, useRef } from "react";
import {
  CLUB_SYMBOL, FONTS, countdown, dayHeading, isKickoff, isMultiDay, mediaUrl, programDays, timeLabel,
  type El, type ImageEl, type RoadmapInfo, type RoadmapItem, type ShapeEl, type TextEl, type TimelineEl,
} from "@/lib/roadmap/model";
import { RoadmapIcon } from "./icons";

/**
 * Rendu de l'affiche : chaque élément est un bloc HTML positionné en absolu,
 * à la taille réelle du format (1 px = 1 px exporté à l'échelle 1).
 * Le même rendu sert à l'aperçu, à l'éditeur et aux exports (aperçu fidèle).
 */
export function Poster({ scene, info, items, width, height, posterRef, id }: {
  scene: El[];
  info: RoadmapInfo;
  items: RoadmapItem[];
  width: number;
  height: number;
  posterRef?: React.Ref<HTMLDivElement>;
  id?: string;
}) {
  return (
    <div ref={posterRef} id={id} data-poster="" style={{ position: "relative", width, height, overflow: "hidden", background: "#071B49", fontFamily: FONTS.inter.css }}>
      {scene.filter((e) => !e.hidden).map((e) => (
        <div key={e.id} data-el={e.id} style={{ position: "absolute", left: e.x, top: e.y, width: e.w, height: e.h, zIndex: e.z, opacity: e.opacity ?? 1 }}>
          {e.type === "shape" ? <ShapeView el={e} /> : e.type === "text" ? <TextView el={e} /> : e.type === "image" ? <ImageView el={e} /> : <TimelineView el={e} items={items} kickoff={info.kickoff} matchDate={info.date} />}
        </div>
      ))}
    </div>
  );
}

function patternCss(p: ShapeEl["pattern"], c = "rgba(255,255,255,0.05)") {
  switch (p) {
    case "stripes": return { backgroundImage: `repeating-linear-gradient(115deg, ${c} 0 3px, transparent 3px 26px)` };
    case "grid": return { backgroundImage: `linear-gradient(${c} 1px, transparent 1px), linear-gradient(90deg, ${c} 1px, transparent 1px)`, backgroundSize: "54px 54px" };
    case "dots": return { backgroundImage: `radial-gradient(${c} 1.6px, transparent 1.8px)`, backgroundSize: "24px 24px" };
    case "pitch": return { backgroundImage: `repeating-linear-gradient(90deg, ${c} 0 80px, transparent 80px 160px)` };
    default: return {};
  }
}

function ShapeView({ el }: { el: ShapeEl }) {
  return <div style={{ width: "100%", height: "100%", background: el.fill, clipPath: el.clip, borderRadius: el.radius, border: el.border, boxSizing: "border-box", ...patternCss(el.pattern, el.patternColor) }} />;
}

/**
 * Réduit la taille du texte jusqu'à ce qu'il tienne dans son cadre (aucun texte coupé ni débordant).
 * Le calcul est refait quand le cadre change de taille (aperçu masqué puis affiché sur téléphone),
 * quand les polices finissent de charger (Safari) et juste avant chaque export.
 */
function useFit(ref: React.RefObject<HTMLElement | null>, max: number, min: number, deps: unknown[]) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const box = node.parentElement!;
    const fit = () => {
      // Cadre invisible (aperçu masqué) : mesure impossible, on attend qu'il soit affiché.
      if (!box.clientWidth || !box.clientHeight) return;
      let s = max;
      node.style.fontSize = `${s}px`;
      let guard = 0;
      while ((node.scrollWidth > box.clientWidth + 1 || node.scrollHeight > box.clientHeight + 1) && s > min && guard++ < 80) {
        s = Math.max(min, s * 0.94);
        node.style.fontSize = `${s}px`;
      }
    };
    node.style.fontSize = `${max}px`;
    fit();
    let alive = true;
    const again = () => alive && fit();
    document.fonts?.ready.then(again);
    document.fonts?.addEventListener?.("loadingdone", again);
    window.addEventListener(REFIT_EVENT, again);
    let lastW = box.clientWidth, lastH = box.clientHeight;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (box.clientWidth === lastW && box.clientHeight === lastH) return;
      lastW = box.clientWidth; lastH = box.clientHeight;
      fit();
    });
    ro?.observe(box);
    const t = window.setTimeout(again, 400);
    return () => {
      alive = false;
      ro?.disconnect();
      window.clearTimeout(t);
      document.fonts?.removeEventListener?.("loadingdone", again);
      window.removeEventListener(REFIT_EVENT, again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Recalcule la taille de tous les textes de l'affiche (appelé avant un export). */
export const REFIT_EVENT = "roadmap-refit";
export function refitPosterTexts() {
  window.dispatchEvent(new Event(REFIT_EVENT));
}

function TextView({ el }: { el: TextEl }) {
  const inner = useRef<HTMLDivElement>(null);
  const pad = el.pad ?? (el.bg ? Math.round(el.h * 0.12) : 0);
  useFit(inner, el.size, 6, [el.text, el.size, el.w, el.h, el.font, el.weight, el.spacing, el.upper, el.icon, pad, el.lineHeight, el.italic]);
  const justify = el.align === "center" ? "center" : el.align === "right" ? "flex-end" : "flex-start";
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: justify, background: el.hug ? undefined : el.bg, borderRadius: el.radius, clipPath: el.clip, padding: el.hug ? 0 : `0 ${pad}px`, boxSizing: "border-box", overflow: "hidden" }}>
      <div ref={inner} style={{
        ...(el.hug && el.bg ? { background: el.bg, padding: `0.12em ${pad}px`, borderRadius: el.radius } : {}),
        maxWidth: "100%", maxHeight: "100%", display: "flex", alignItems: "center", justifyContent: justify, gap: "0.35em",
        fontFamily: FONTS[el.font]?.css ?? FONTS.barlow.css, fontWeight: el.weight, color: el.color, textAlign: el.align,
        // Italique : petite marge à droite pour que la dernière lettre penchée ne soit pas rognée.
        ...(el.italic ? { paddingRight: "0.12em", boxSizing: "border-box" as const } : {}),
        fontStyle: el.italic ? "italic" : "normal", textTransform: el.upper ? "uppercase" : "none", letterSpacing: el.spacing ? `${el.spacing}px` : undefined,
        lineHeight: el.lineHeight ?? 1.02, whiteSpace: el.nowrap ? "pre" : "pre-wrap", overflowWrap: "break-word",
      }}>
        {el.icon ? <span style={{ display: "inline-flex", flexShrink: 0 }}><RoadmapIcon name={el.icon} size={Math.round(el.size * 0.9)} color={el.iconColor ?? el.color} /></span> : null}
        <span>{el.text}</span>
      </div>
    </div>
  );
}

function CompetitionBadge({ text, w }: { text: string; w: number }) {
  const [name, season] = text.split("|");
  const words = (name || "Championnat").trim().split(/\s+/);
  const last = words.length > 1 ? words.pop()! : words[0];
  const first = words.length && words[0] !== last ? words.join(" ") : "";
  const top = useRef<HTMLDivElement>(null);
  const big = useRef<HTMLDivElement>(null);
  useFit(top, w * 0.15, 6, [first, w]);
  useFit(big, w * 0.3, 8, [last, w]);
  return (
    <div style={{ width: "100%", height: "100%", background: "#FFFFFF", borderRadius: w * 0.08, display: "flex", flexDirection: "column", justifyContent: "center", padding: `${w * 0.08}px ${w * 0.08}px`, boxSizing: "border-box", borderLeft: `${w * 0.05}px solid #EC008C`, fontFamily: FONTS.barlow.css, fontWeight: 800, textTransform: "uppercase", lineHeight: 0.95, gap: w * 0.03 }}>
      <div style={{ height: "40%", display: "flex", alignItems: "flex-end" }}><div ref={top} style={{ color: "#071B49", maxWidth: "100%", maxHeight: "100%" }}>{first}</div></div>
      <div style={{ height: "30%", display: "flex", alignItems: "center" }}><div ref={big} style={{ color: "#EC008C", fontStyle: "italic", textTransform: "none", maxWidth: "100%", maxHeight: "100%" }}>{last}</div></div>
      {season ? <div style={{ alignSelf: "flex-start", background: "#071B49", color: "#FFFFFF", fontSize: w * 0.1, padding: `${w * 0.01}px ${w * 0.04}px`, borderRadius: 3 }}>{season}</div> : null}
    </div>
  );
}

const initials = (name: string) =>
  name.split(/[\s'’()-]+/).filter((w) => w.length > 1 && !/^(fc|club|de|d|du)$/i.test(w)).slice(0, 3).map((w) => w[0]).join("").toUpperCase() || name.slice(0, 2).toUpperCase();

function ImageView({ el }: { el: ImageEl }) {
  const src = mediaUrl(el.src);
  const a = el.adjust;
  const inset = el.pad ? `${el.pad * 100}%` : 0;
  const box: React.CSSProperties = { position: "relative", width: "100%", height: "100%", overflow: "hidden", clipPath: el.clip, borderRadius: el.round ? "50%" : el.radius, background: el.bg, border: el.border, boxSizing: "border-box" };
  if (!src) {
    if (el.fallback === "competition") return <CompetitionBadge text={el.fallbackText ?? ""} w={el.w} />;
    if (el.fallback === "initials") return <div style={{ ...box, display: "flex", alignItems: "center", justifyContent: "center", color: "#071B49", fontFamily: FONTS.barlow.css, fontWeight: 800, fontSize: el.w * 0.32 }}>{initials(el.fallbackText ?? "?")}</div>;
    if (el.fallback === "club") {
      return (
        <div style={{ ...box, background: `linear-gradient(160deg, ${el.bg ?? "#071B49"} 0%, #0057B8 100%)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <img src={CLUB_SYMBOL} alt="" style={{ width: "46%", height: "46%", objectFit: "contain", opacity: 0.22 }} />
        </div>
      );
    }
    return null;
  }
  const pos = a ? `${a.fx * 100}% ${a.fy * 100}%` : "50% 50%";
  return (
    <div style={box}>
      <img
        src={src}
        alt={el.name}
        crossOrigin="anonymous"
        draggable={false}
        style={{
          position: "absolute", inset, width: el.pad ? `${100 - el.pad * 200}%` : "100%", height: el.pad ? `${100 - el.pad * 200}%` : "100%",
          objectFit: el.fit, objectPosition: pos,
          transform: a && a.zoom !== 1 ? `scale(${a.zoom})` : undefined, transformOrigin: pos,
          filter: a && (a.brightness !== 100 || a.contrast !== 100) ? `brightness(${a.brightness}%) contrast(${a.contrast}%)` : undefined,
        }}
      />
    </div>
  );
}

/** Taille des lignes de la chronologie selon la place disponible (programmes longs : plus petit, jamais de chevauchement). */
export function timelineGeometry(w: number, h: number, rowsCount: number, columns: 1 | 2) {
  const rows = Math.max(1, rowsCount);
  const colW = columns === 2 ? (w - 24) / 2 : w;
  const rowH = h / rows;
  const icon = Math.max(18, Math.min(rowH * 0.62, colW * 0.24, 104));
  const time = Math.max(12, Math.min(rowH * 0.36, icon * 0.6, colW * 0.15));
  const label = Math.max(10, Math.min(rowH * 0.21, time * 0.66));
  const desc = Math.max(9, label * 0.72);
  const showDesc = rowH > icon * 1.05 && rowH >= (time * 1.15 + label * 1.1 + desc * 1.2);
  return { rows, colW, rowH, icon, time, label, desc, showDesc };
}

/** Hauteur d'un en-tête de jour, en nombre de lignes du programme. */
const DAY_HEADER = 0.62;
type Entry = { kind: "day"; offset: number } | { kind: "item"; item: RoadmapItem };
const units = (list: Entry[]) => list.reduce((t, e) => t + (e.kind === "day" ? DAY_HEADER : 1), 0);

/**
 * Répartit le programme en colonnes. Programme sur plusieurs jours : un en-tête daté par jour ;
 * en deux colonnes avec deux jours, chaque jour a sa colonne (veille à gauche, jour du match à droite).
 */
export function timelineColumns(items: RoadmapItem[], columns: 1 | 2): Entry[][] {
  if (!isMultiDay(items)) {
    const all: Entry[] = items.map((item) => ({ kind: "item", item }));
    if (columns === 1) return [all];
    const rows = Math.ceil(items.length / 2);
    return [all.slice(0, rows), all.slice(rows)];
  }
  const days = programDays(items).map((d): Entry[] => [{ kind: "day", offset: d.offset }, ...d.items.map((item): Entry => ({ kind: "item", item }))]);
  if (columns === 1) return [days.flat()];
  if (days.length === 2) return days;
  const flat = days.flat();
  const half = units(flat) / 2;
  let i = 0;
  while (i < flat.length && units(flat.slice(0, i + 1)) <= half + 0.01) i++;
  if (i > 0 && flat[i - 1].kind === "day") i--;
  const right = flat.slice(i);
  // La colonne de droite reprend la date du jour en cours si elle commence au milieu d'un jour.
  if (right.length && right[0].kind === "item") {
    const cur = [...flat.slice(0, i)].reverse().find((e) => e.kind === "day");
    if (cur) right.unshift(cur);
  }
  return [flat.slice(0, i), right];
}

/** Nombre de lignes (en-têtes compris) de la colonne la plus haute : sert au calcul des tailles. */
export function timelineRows(items: RoadmapItem[], columns: 1 | 2) {
  return Math.max(1, ...timelineColumns(items, columns).map(units));
}

function TimelineView({ el, items, kickoff, matchDate }: { el: TimelineEl; items: RoadmapItem[]; kickoff: string; matchDate: string }) {
  const s = el.style;
  const cols = timelineColumns(items, el.columns);
  const g = timelineGeometry(el.w, el.h, Math.max(1, ...cols.map(units)), el.columns);
  if (!items.length) return null;
  return (
    <div style={{ display: "flex", gap: 24, width: "100%", height: "100%" }}>
      {cols.map((list, ci) => {
        let acc = 0;
        const placed = list.map((e) => { const top = acc * g.rowH; acc += e.kind === "day" ? DAY_HEADER : 1; return { e, top }; });
        return (
          <div key={ci} style={{ position: "relative", width: g.colW, height: "100%" }}>
            {/* Ligne chronologique reliant les étapes d'un même jour */}
            {placed.map((p, i) => {
              const next = placed[i + 1];
              if (p.e.kind !== "item" || !next || next.e.kind !== "item") return null;
              return <div key={`l${i}`} style={{ position: "absolute", left: g.icon / 2 - 1.5, top: p.top + g.rowH / 2, height: next.top - p.top, width: 3, background: s.lineColor, borderRadius: 2 }} />;
            })}
            {placed.map(({ e, top }, i) => {
              if (e.kind === "day") return <DayHeader key={`d${e.offset}-${i}`} top={top} height={g.rowH * DAY_HEADER} width={g.colW} text={dayHeading(matchDate, e.offset)} bg={s.kickBg} color={s.kickColor} />;
              const it = e.item;
              const ko = isKickoff(it, kickoff);
              const accent = it.color ?? (ko ? s.kickBg : s.timeBg);
              return <TimelineRow key={it.id} item={it} top={top} g={g} s={s} ko={ko} accent={accent} last={i === placed.length - 1} kickoff={kickoff} />;
            })}
          </div>
        );
      })}
    </div>
  );
}

/** En-tête daté d'un jour du programme (« Vendredi 11 décembre »). */
function DayHeader({ top, height, width, text, bg, color }: { top: number; height: number; width: number; text: string; bg: string; color: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const pillH = height * 0.78;
  const size = pillH * 0.6;
  useFit(ref, size, 7, [text, width, pillH]);
  return (
    <div style={{ position: "absolute", left: 0, top, width: "100%", height, display: "flex", alignItems: "center" }}>
      <div style={{ maxWidth: "100%", height: pillH, display: "flex", alignItems: "center", gap: pillH * 0.22, background: bg, color, borderRadius: 999, padding: `0 ${pillH * 0.45}px`, boxSizing: "border-box", overflow: "hidden" }}>
        <span style={{ display: "inline-flex", flexShrink: 0 }}><RoadmapIcon name="calendrier" size={Math.round(pillH * 0.52)} color={color} /></span>
        <div style={{ minWidth: 0, flex: 1, height: "100%", display: "flex", alignItems: "center", overflow: "hidden" }}>
          <div ref={ref} style={{ fontFamily: FONTS.barlow.css, fontWeight: 800, textTransform: "uppercase", letterSpacing: 1, whiteSpace: "nowrap", lineHeight: 1, maxWidth: "100%" }}>{text}</div>
        </div>
      </div>
    </div>
  );
}

function TimelineRow({ item, top, g, s, ko, accent, kickoff }: {
  item: RoadmapItem; top: number; g: ReturnType<typeof timelineGeometry>; s: TimelineEl["style"]; ko: boolean; accent: string; last: boolean; kickoff: string;
}) {
  const labelRef = useRef<HTMLDivElement>(null);
  const textW = g.colW - g.icon - 14;
  const labelBoxH = g.rowH - g.time * 1.25 - (g.showDesc ? g.desc * 1.3 : 0) - 6;
  useFit(labelRef, g.label * (ko ? 1.12 : 1), 8, [item.label, textW, labelBoxH, g.label, ko]);
  const iconSize = ko ? g.icon * 1.06 : g.icon;
  const timeStyle: React.CSSProperties = s.timeShape === "plain"
    ? { color: ko ? accent : s.timeColor === "transparent" ? accent : (item.color ?? s.timeColor) }
    : { background: accent, color: ko ? s.kickColor : s.timeColor, padding: `0 ${g.time * 0.35}px`, borderRadius: s.timeShape === "pill" ? 999 : 3, clipPath: s.timeShape === "slant" ? "polygon(8% 0, 100% 0, 92% 100%, 0 100%)" : undefined };
  return (
    <div style={{ position: "absolute", left: 0, top, width: "100%", height: g.rowH, display: "flex", alignItems: "center", gap: 14 }}>
      <div style={{
        width: iconSize, height: iconSize, flexShrink: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", zIndex: 1,
        background: ko ? accent : s.iconBg, border: `${Math.max(2, iconSize * 0.05)}px solid ${ko ? accent : s.iconBorder}`, boxSizing: "border-box",
        boxShadow: ko ? `0 0 0 ${Math.max(3, iconSize * 0.08)}px ${hexA(accent, 0.3)}` : undefined,
      }}>
        <RoadmapIcon name={item.icon} size={Math.round(iconSize * 0.5)} color={ko ? s.kickColor : (item.color ?? s.iconColor)} />
      </div>
      <div style={{
        flex: 1, minWidth: 0, height: g.rowH - 8, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
        background: s.card, border: s.cardBorder ? `1px solid ${s.cardBorder}` : undefined, borderRadius: s.radius, padding: s.card ? `0 ${Math.max(8, g.label * 0.6)}px` : 0, boxSizing: "border-box",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontFamily: FONTS[s.timeFont].css, fontWeight: 800, fontSize: g.time * (ko ? 1.12 : 1), lineHeight: 1.12, fontStyle: s.timeShape === "slant" ? "italic" : "normal", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", ...timeStyle }}>
            {timeLabel(item.time)}
          </span>
          {s.countdown ? <span style={{ fontFamily: FONTS.inter.css, fontSize: g.label * 0.7, fontWeight: 600, color: ko ? accent : s.descColor, letterSpacing: 1, whiteSpace: "nowrap" }}>{countdown(item.time, kickoff, item.dayOffset || 0)}</span> : null}
        </div>
        <div style={{ height: Math.max(labelBoxH, g.label * 1.1), maxHeight: g.label * 2.4, overflow: "hidden", display: "flex", alignItems: "flex-start" }}>
          <div ref={labelRef} style={{ fontFamily: FONTS[s.labelFont].css, fontWeight: s.labelFont === "inter" ? 700 : 700, color: ko && !s.card ? s.labelColor : s.labelColor, lineHeight: 1.05, textTransform: s.labelFont === "inter" ? "none" : "uppercase", maxWidth: "100%" }}>
            {item.label}
          </div>
        </div>
        {g.showDesc && (item.description || item.location) ? (
          <div style={{ fontFamily: FONTS.inter.css, fontSize: g.desc, color: s.descColor, lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {[item.description, item.location].filter(Boolean).join(" · ")}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function hexA(hex: string, a: number) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
