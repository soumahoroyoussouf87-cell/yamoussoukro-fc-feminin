import { describe, expect, it } from "vitest";
import {
  autoMapping, detectDelimiter, extractRows, findHeaderRow, guessField, matchPlayer, parseCsv, toIsoDate, toMinutes, toNumber,
} from "@/lib/sportscience/gps-csv";

// Export au format STATSports (colonnes usuelles), données de test sans rapport avec des joueuses réelles.
const STATSPORTS = [
  "Session Title,,,",
  "Player Name,Drill Title,Session Date,Total Duration,Total Distance,High Speed Running (Absolute),Sprint Distance,Max Speed (m/s),Accelerations,Decelerations,Dynamic Stress Load",
  'Awa KONE,Entire Session,27/11/2026,01:32:10,"7,812.4",512.3,98.1,8.2,54,49,312.5',
  "Mariam TRAORE,Entire Session,27/11/2026,01:20:00,6950,410,,7.5,41,38,280",
  "Inconnue X,Entire Session,27/11/2026,01:00:00,abc,,,,,,",
].join("\n");

const players = [
  { id: "p1", firstName: "Awa", lastName: "KONÉ", shirt: 8 },
  { id: "p2", firstName: "Mariam", lastName: "TRAORÉ", shirt: 5 },
  { id: "p3", firstName: "Aminata", lastName: "KONÉ", shirt: 10 },
];

describe("Lecture CSV", () => {
  it("séparateur, guillemets, BOM et lignes vides", () => {
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(parseCsv('﻿a,"b,c",d\r\n\r\n1,"2 ""x""",3')).toEqual([["a", "b,c", "d"], ["1", '2 "x"', "3"]]);
  });

  it("en-tête après des lignes de titre, colonnes reconnues automatiquement", () => {
    const rows = parseCsv(STATSPORTS);
    const h = findHeaderRow(rows);
    expect(h).toBe(1);
    expect(autoMapping(rows[h])).toEqual(["player", "drill", "date", "duration_min", "total_distance_m", "hsr_distance_m", "sprint_distance_m", "max_speed_kmh", "accelerations", "decelerations", "player_load"]);
    expect(guessField("Distance (m)")).toBe("total_distance_m");
    expect(guessField("FC max")).toBe("hr_max");
    expect(guessField("Commentaire")).toBeNull();
  });

  it("nombres, durées et dates", () => {
    expect(toNumber("7,812.4")).toBe(7812.4);
    expect(toNumber("7812,4")).toBe(7812.4);
    expect(toNumber("1 250")).toBe(1250);
    expect(toNumber("")).toBeNull();
    expect(toNumber("abc")).toBeNaN();
    expect(toMinutes("01:32:10")).toBe(92.2);
    expect(toMinutes("45:30")).toBe(45.5);
    expect(toMinutes("5400", "Duration (s)")).toBe(90);
    expect(toIsoDate("27/11/2026")).toBe("2026-11-27");
    expect(toIsoDate("2026-11-27 18:00")).toBe("2026-11-27");
  });
});

describe("Extraction", () => {
  const rows = parseCsv(STATSPORTS);
  const out = extractRows(rows[1], rows.slice(2), autoMapping(rows[1]), 3);

  it("convertit la vitesse en km/h, garde les cellules vides vides, n'invente rien", () => {
    expect(out[0].metrics).toEqual({ duration_min: 92.2, total_distance_m: 7812.4, hsr_distance_m: 512.3, sprint_distance_m: 98.1, max_speed_kmh: 29.5, accelerations: 54, decelerations: 49, player_load: 312.5 });
    expect(out[1].metrics.sprint_distance_m).toBeUndefined();
    expect(out[0].date).toBe("2026-11-27");
    expect(out[0].line).toBe(3);
  });

  it("signale les valeurs illisibles ou incohérentes sans les corriger", () => {
    expect(out[2].problems[0]).toMatch(/Distance totale \(m\) illisible/);
    expect(out[2].metrics.total_distance_m).toBeUndefined();
    const bad = extractRows(["Player", "Total Distance", "HSR", "Max Speed (km/h)"], [["A", "1000", "2000", "52"]], ["player", "total_distance_m", "hsr_distance_m", "max_speed_kmh"]);
    expect(bad[0].problems).toEqual(["Vitesse maximale (km/h) hors limites (52)", "Distance à haute intensité supérieure à la distance totale"]);
  });
});

describe("Correspondance des joueuses", () => {
  it("nom complet sans accents, dans les deux ordres", () => {
    expect(matchPlayer("Awa KONE", null, players)).toBe("p1");
    expect(matchPlayer("traore mariam", null, players)).toBe("p2");
  });
  it("nom seul ambigu : départagé par le numéro, sinon laissé au staff", () => {
    expect(matchPlayer("KONE", null, players)).toBeNull();
    expect(matchPlayer("KONE", 10, players)).toBe("p3");
    expect(matchPlayer("A. KONE", null, players)).toBeNull();
    expect(matchPlayer("Inconnue X", null, players)).toBeNull();
  });
});
