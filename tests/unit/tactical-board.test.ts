import { describe, expect, it } from "vitest";
import { MAX_BG_CHARS, buildShapes, diagramSize, diagramSvg, emptyDiagram, parseDiagram } from "@/lib/training/diagram";
import { shortName } from "@/lib/tactics/roster";

describe("Tableau tactique : nom des joueuses sur les pions", () => {
  const d = emptyDiagram("third");
  d.items.push({ id: "p1", type: "player", x: 100, y: 100, team: "a", label: "9", name: "A. KONÉ", pid: "6f1c1f9e-2b7a-4c1e-9a43-0d5c8f2a1b11" });
  d.items.push({ id: "p2", type: "player", x: 200, y: 100, team: "b", label: "4" });

  it("le nom est accepté et conservé par la validation", () => {
    const p = parseDiagram(JSON.parse(JSON.stringify(d)));
    expect(p?.items[0]).toMatchObject({ name: "A. KONÉ", label: "9" });
    expect(p?.items[1]).not.toHaveProperty("name");
  });

  it("le nom est dessiné sous le pion (et dans les exports SVG/PNG)", () => {
    const texts = buildShapes(d).filter((s) => s.k === "text").map((s) => (s as { text: string }).text);
    expect(texts).toContain("A. KONÉ");
    expect(diagramSvg(d)).toContain("A. KONÉ");
  });

  it("un nom trop long est refusé", () => {
    const bad = JSON.parse(JSON.stringify(d));
    bad.items[0].name = "X".repeat(30);
    expect(parseDiagram(bad)).toBeNull();
  });

  it("nom court : initiale du prénom + nom en capitales", () => {
    expect(shortName(" awa ", "koné")).toBe("A. KONÉ");
  });
});

describe("schéma importé (image de fond)", () => {
  const png = "data:image/jpeg;base64," + "A".repeat(400);
  const base = { v: 1 as const, pitch: { kind: "image" as const, style: "plain" as const }, items: [], frames: [{ id: "f1", pos: {} }] };

  it("accepte une image de fond valide et en déduit la taille du tableau", () => {
    const d = parseDiagram({ ...base, bg: { src: png, w: 1600, h: 800, opacity: 0.6 } });
    expect(d).not.toBeNull();
    expect(diagramSize(d!)).toEqual({ w: 1000, h: 500 });
    const shapes = buildShapes(d!);
    expect(shapes[1]).toMatchObject({ k: "image", w: 1000, h: 500, href: png });
    expect(shapes[2]).toMatchObject({ k: "rect", fill: "#ffffff", opacity: 0.4 });
    expect(diagramSvg(d!)).toContain(`<image x="0" y="0" width="1000" height="500" href="${png}"`);
  });

  it("refuse une image trop lourde ou qui n'est pas une image", () => {
    expect(parseDiagram({ ...base, bg: { src: "data:image/jpeg;base64," + "A".repeat(MAX_BG_CHARS), w: 10, h: 10, opacity: 1 } })).toBeNull();
    expect(parseDiagram({ ...base, bg: { src: "https://exemple.com/a.png", w: 10, h: 10, opacity: 1 } })).toBeNull();
    expect(parseDiagram({ ...base, bg: { src: "data:image/svg+xml;base64,AAAA", w: 10, h: 10, opacity: 1 } })).toBeNull();
  });

  it("sans image, le type « image » retombe sur une zone libre", () => {
    const d = parseDiagram(base)!;
    expect(diagramSize(d)).toEqual({ w: 1000, h: 650 });
    expect(buildShapes(d).some((s) => s.k === "image")).toBe(false);
  });

  it("les anciens schémas restent valides", () => {
    expect(parseDiagram(emptyDiagram("full"))).not.toBeNull();
  });
});
