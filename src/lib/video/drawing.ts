/** Annotations dessinées sur une image de séquence : formes en coordonnées relatives (0-1), indépendantes de la taille d'écran. */
import { z } from "zod";

export const DRAW_TOOLS = ["arrow", "line", "circle", "free"] as const;
export type DrawTool = (typeof DRAW_TOOLS)[number];
export const DRAW_TOOL_LABELS: Record<DrawTool, string> = { arrow: "Flèche", line: "Trait", circle: "Cercle", free: "Crayon" };
export const DRAW_COLORS = [
  { value: "#facc15", label: "Jaune" },
  { value: "#ef4444", label: "Rouge" },
  { value: "#22c55e", label: "Vert" },
  { value: "#3b82f6", label: "Bleu" },
  { value: "#ffffff", label: "Blanc" },
] as const;

const coord = z.number().min(0).max(1).transform((v) => Math.round(v * 1000) / 1000);
const point = z.tuple([coord, coord]);
export const shapeSchema = z.discriminatedUnion("t", [
  z.object({ t: z.enum(["arrow", "line", "circle"]), c: z.enum(DRAW_COLORS.map((c) => c.value) as [string, ...string[]]), p: z.array(point).length(2) }),
  z.object({ t: z.literal("free"), c: z.enum(DRAW_COLORS.map((c) => c.value) as [string, ...string[]]), p: z.array(point).min(2).max(300) }),
]);
export type Shape = z.output<typeof shapeSchema>;
export const drawingSchema = z.array(shapeSchema).max(60, "60 formes maximum");

/** Rendu SVG (viewBox 0 0 1000 562.5, format 16:9). */
export const VB_W = 1000;
export const VB_H = 562.5;
export const toPath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${(x * VB_W).toFixed(1)} ${(y * VB_H).toFixed(1)}`).join(" ");
