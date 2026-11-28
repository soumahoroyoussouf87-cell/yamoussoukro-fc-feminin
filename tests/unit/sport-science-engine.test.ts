import { describe, expect, it } from "vitest";
import {
  acwrZone, addDays, bestTrial, dailySeries, evolution, loadMetrics, mondayOf, physicalIndex, teamWeeklyMean, weeklySeries, type LoadEntry,
} from "@/lib/sportscience/engine";

const e = (date: string, srpe: number, playerId = "a"): LoadEntry => ({ playerId, date, srpe, minutes: 60, rpe: srpe / 60, source: "entrainement" });

describe("Tests physiques", () => {
  it("meilleur essai selon le sens du protocole, essais vides ignorés", () => {
    expect(bestTrial([1.92, null, 1.88], "bas")).toBe(1.88);
    expect(bestTrial([31, 34.5, 33], "haut")).toBe(34.5);
    expect(bestTrial([null, undefined], "bas")).toBeNull();
  });

  it("indice borné dans les deux sens ; sans barème : non calculé", () => {
    expect(physicalIndex(2.0, 1.8, 2.2)).toBe(50);
    expect(physicalIndex(1.7, 1.8, 2.2)).toBe(100);
    expect(physicalIndex(40, 45, 25)).toBe(75);
    expect(physicalIndex(20, 45, 25)).toBe(0);
    expect(physicalIndex(40, null, null)).toBeNull();
  });

  it("évolution absolue et relative, amélioration selon le sens", () => {
    expect(evolution([{ date: "2026-09-01", value: 2.0 }, { date: "2026-11-01", value: 1.9 }], "bas"))
      .toEqual({ first: 2, last: 1.9, delta: -0.1, relative: -5, improved: true, n: 2 });
    expect(evolution([{ date: "2026-11-01", value: 30 }, { date: "2026-09-01", value: 32 }], "haut")?.improved).toBe(false);
    expect(evolution([{ date: "2026-11-01", value: 30 }], "haut")).toBeNull();
  });
});

describe("Charge d'entraînement", () => {
  it("dates : semaine ISO et séries quotidiennes avec jours vides", () => {
    expect(mondayOf("2026-11-28")).toBe("2026-11-23");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(dailySeries([e("2026-11-24", 300), e("2026-11-24", 100)], "2026-11-23", "2026-11-25"))
      .toEqual([{ date: "2026-11-23", load: 0 }, { date: "2026-11-24", load: 400 }, { date: "2026-11-25", load: 0 }]);
  });

  it("moins de 3 semaines d'historique : ratio non calculé", () => {
    const m = loadMetrics([e("2026-11-20", 400), e("2026-11-26", 500)], "2026-11-28");
    expect(m.acute).toBe(500);
    expect(m.chronic).toBeNull();
    expect(m.acwr).toBeNull();
    expect(m.zone).toBeNull();
  });

  it("ratio aigu/chronique, monotonie et contrainte sur 4 semaines", () => {
    const list: LoadEntry[] = [];
    // 3 semaines à 3 × 400 UA, puis une semaine à 3 × 600 UA.
    for (let w = 0; w < 4; w++) for (const d of [0, 2, 4]) list.push(e(addDays("2026-11-01", w * 7 + d), w === 3 ? 600 : 400));
    const m = loadMetrics(list, "2026-11-28");
    expect(m.acute).toBe(1800);
    expect(m.chronic).toBe(1350);
    expect(m.acwr).toBe(1.33);
    expect(m.zone).toBe("vigilance");
    expect(m.sessions7).toBe(3);
    expect(m.monotony).toBeCloseTo(0.87, 2);
    expect(m.strain).toBe(Math.round(1800 * m.monotony!));
  });

  it("monotonie non calculée avec une seule séance ou une charge parfaitement constante", () => {
    expect(loadMetrics([e("2026-11-27", 400)], "2026-11-28").monotony).toBeNull();
    const flat = Array.from({ length: 7 }, (_, i) => e(addDays("2026-11-22", i), 300));
    expect(loadMetrics(flat, "2026-11-28").monotony).toBeNull();
  });

  it("zones du ratio", () => {
    expect([0.5, 1, 1.4, 1.8, null].map(acwrZone)).toEqual(["sous_charge", "cible", "vigilance", "alerte", null]);
  });

  it("séries hebdomadaires et moyenne d'équipe (joueuses actives seulement)", () => {
    const list = [e("2026-11-16", 300, "a"), e("2026-11-24", 500, "a"), e("2026-11-25", 300, "b")];
    expect(weeklySeries(list.filter((x) => x.playerId === "a"), "2026-11-28", 2)).toEqual([
      { week: "2026-11-16", load: 300, sessions: 1 }, { week: "2026-11-23", load: 500, sessions: 1 },
    ]);
    expect(teamWeeklyMean(list, "2026-11-28", 2)).toEqual([
      { week: "2026-11-16", mean: 300, players: 1 }, { week: "2026-11-23", mean: 400, players: 2 },
    ]);
  });
});
