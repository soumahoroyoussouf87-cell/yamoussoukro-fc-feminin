import { describe, expect, it } from "vitest";
import { baseScene, buildScene, venueLabel, zoneRects } from "@/lib/roadmap/layout";
import {
  ACTIVITY_LIBRARY, FORMAT_KEYS, TEMPLATE_KEYS, addMinutes, countdown, dateLabel, defaultDesign, defaultInfo, defaultItems,
  designKey, dayHeading, dayOptionLabel, isKickoff, itemDate, matchdayShort, programDays, mediaUrl, newId, normalizeDesign, normalizeInfo, timeLabel, type RoadmapItem,
} from "@/lib/roadmap/model";
import { timelineColumns, timelineGeometry, timelineRows } from "@/components/roadmap/poster";

const info = { ...defaultInfo(), season: "2026-2027", matchday: "Journée 6", date: "2026-12-05", awayName: "JOC", stadium: "Stade de Yamoussoukro", city: "Yamoussoukro", kickoff: "10:00" };
const longItems: RoadmapItem[] = ACTIVITY_LIBRARY.map((a, i) => ({ id: newId(), time: addMinutes("06:00", i * 30), label: a.label, description: "", location: "", icon: a.icon, color: null, dayOffset: 0 }));
const DECO = /^(bg|deco|photo-frame|photo-coin|match-band|title-band|title-accent|program-tab)/;

describe("Feuille de route — modèle", () => {
  it("programme par défaut calé sur le coup d'envoi (démo J6 : 07h30, 08h00, 09h15, 10h00)", () => {
    expect(defaultItems("10:00").map((i) => i.time)).toEqual(["07:30", "08:00", "09:15", "10:00"]);
  });
  it("libellés", () => {
    expect(dateLabel("2026-12-05")).toBe("Samedi 05 décembre 2026");
    expect(timeLabel("07:30")).toBe("07H30");
    expect(matchdayShort("Journée 6")).toBe("J6");
    expect(countdown("07:30", "10:00")).toBe("H-2:30");
    expect(countdown("10:00", "10:00")).toBe("KO");
    expect(venueLabel({ stadium: "Stade de Yamoussoukro", city: "Yamoussoukro" })).toBe("Stade de Yamoussoukro");
    expect(venueLabel({ stadium: "Stade Félix-Houphouët-Boigny", city: "Abidjan" })).toBe("Stade Félix-Houphouët-Boigny · Abidjan");
  });
  it("coup d'envoi reconnu", () => {
    expect(isKickoff({ icon: "horaire", label: "Coup d'envoi", time: "10:00" }, "10:00")).toBe(true);
    expect(isKickoff({ icon: "arrivee", label: "Arrivée au stade", time: "08:00" }, "10:00")).toBe(false);
  });
  it("références d'images servies depuis la même origine", () => {
    expect(mediaUrl("/brand/logo-officiel-yfc.png")).toBe("/brand/logo-officiel-yfc.png");
    expect(mediaUrl("media:abc")).toBe("/competition/feuilles-de-route/media/abc");
    expect(mediaUrl("player:x")).toBe("/competition/feuilles-de-route/media/joueuse/x");
    expect(mediaUrl("https://exemple.com/a.png")).toBeNull();
  });
  it("normalisation tolérante des données enregistrées", () => {
    const d = normalizeDesign({ template: "inconnu", format: "story", overrides: { "elite/story": { title: { x: 3 } } } });
    expect(d.template).toBe("elite");
    expect(d.format).toBe("story");
    expect(normalizeInfo({ awayName: "JOC", photoKind: "x", title: 3 }).photoKind).toBe("collective");
  });
});

describe("Feuille de route — mise en page", () => {
  for (const template of TEMPLATE_KEYS) {
    for (const format of FORMAT_KEYS) {
      for (const items of [defaultItems("10:00"), longItems]) {
        it(`${template} / ${format} / ${items.length} activités : quatre zones, éléments dans l'affiche`, () => {
          const design = { ...defaultDesign(), template, format };
          const scene = baseScene(info, items, design);
          const W = scene[0].w, H = scene[0].h;
          const ids = new Set(scene.map((e) => e.id));
          for (const id of ["comp-logo", "club-logo", "title", "date", "home-logo", "home-name", "vs", "away-name", "away-logo", "matchday", "venue", "kickoff", "timeline", "photo", "footer-name", "footer-tagline", "slogan"]) expect(ids.has(id), id).toBe(true);
          for (const e of scene) {
            if (DECO.test(e.id)) continue;
            expect(e.x, e.id).toBeGreaterThanOrEqual(0);
            expect(e.y, e.id).toBeGreaterThanOrEqual(0);
            expect(e.x + e.w, e.id).toBeLessThanOrEqual(W + 1);
            expect(e.y + e.h, e.id).toBeLessThanOrEqual(H + 1);
          }
          const zones = zoneRects(format);
          for (let i = 1; i < zones.length; i++) expect(zones[i].y).toBe(zones[i - 1].y + zones[i - 1].h);
          // Programme à gauche (35 % pour un programme court), photo à droite.
          const tl = scene.find((e) => e.id === "timeline")!;
          const photo = scene.find((e) => e.id === "photo")!;
          expect(tl.x + tl.w).toBeLessThanOrEqual(photo.x);
          if (items.length <= 7) expect(Math.abs(photo.x / W - 0.35)).toBeLessThan(0.02);
          // Lignes du programme : aucune ne déborde ni ne chevauche.
          const cols = tl.type === "timeline" ? tl.columns : 1;
          const g = timelineGeometry(tl.w, tl.h, timelineRows(items, cols), cols);
          expect(g.rowH * g.rows).toBeLessThanOrEqual(tl.h + 0.5);
          expect(g.icon).toBeLessThanOrEqual(g.rowH);
        });
      }
    }
  }

  it("les modifications de l'éditeur s'appliquent par modèle et format, sans toucher aux données", () => {
    const design = defaultDesign();
    design.overrides[designKey(design)] = { title: { x: 10, text: "ignoré" }, slogan: { color: "#ff8500" } };
    const scene = buildScene(info, defaultItems("10:00"), design);
    const title = scene.find((e) => e.id === "title")!;
    expect(title.x).toBe(10);
    expect(title.type === "text" && title.text).toBe("Feuille de route");
    const other = buildScene(info, defaultItems("10:00"), { ...design, template: "women" });
    expect(other.find((e) => e.id === "title")!.x).not.toBe(10);
  });

  it("programme sur deux jours (voyage la veille) : dates exactes et un jour par colonne", () => {
    const mk = (time: string, label: string, dayOffset: number): RoadmapItem => ({ id: newId(), time, label, description: "", location: "", icon: "horaire", color: null, dayOffset });
    const items = [
      mk("13:00", "Départ du club", -1), mk("16:00", "Arrivée à Abidjan", -1), mk("19:00", "Repas", -1), mk("21:00", "Extinction des feux", -1),
      mk("06:00", "Réveil", 0), mk("07:00", "Petit-déjeuner", 0), mk("08:00", "Arrivée au stade", 0), mk("10:00", "Coup d'envoi", 0),
    ];
    expect(itemDate("2026-12-12", -1)).toBe("2026-12-11");
    expect(itemDate("2026-12-01", -1)).toBe("2026-11-30");
    expect(dayHeading("2026-12-12", -1)).toBe("Vendredi 11 décembre");
    expect(dayHeading("", -1)).toBe("Veille du match");
    expect(dayOptionLabel("2026-12-12", -1)).toBe("Ven. 11/12 · Veille du match");
    expect(countdown("21:00", "10:00", -1)).toBe("H-13:00");
    expect(isKickoff({ icon: "horaire", label: "Repas", time: "10:00", dayOffset: -1 }, "10:00")).toBe(false);
    expect(programDays([items[5], items[0]]).map((d) => d.offset)).toEqual([-1, 0]);
    const two = timelineColumns(items, 2);
    expect(two).toHaveLength(2);
    expect(two[0][0]).toEqual({ kind: "day", offset: -1 });
    expect(two[1][0]).toEqual({ kind: "day", offset: 0 });
    expect(timelineColumns(items, 1)[0].filter((e) => e.kind === "day")).toHaveLength(2);
    // Programme d'un seul jour : aucun en-tête (affiche inchangée).
    expect(timelineColumns(defaultItems("10:00"), 1)[0].every((e) => e.kind === "item")).toBe(true);
    for (const format of FORMAT_KEYS) {
      const scene = buildScene({ ...info, date: "2026-12-12" }, items, { ...defaultDesign(), format });
      const tl = scene.find((e) => e.id === "timeline")!;
      const cols = tl.type === "timeline" ? tl.columns : 1;
      const g = timelineGeometry(tl.w, tl.h, timelineRows(items, cols), cols);
      expect(g.rowH * g.rows).toBeLessThanOrEqual(tl.h + 0.5);
    }
  });
});
