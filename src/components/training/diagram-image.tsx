import { diagramSvg, type Diagram } from "@/lib/training/diagram";
import { cn } from "@/lib/utils";

/** Schéma tactique en lecture seule (SVG généré côté serveur, textes échappés par shapesToSvg). */
export function DiagramImage({ diagram, title, className }: { diagram: Diagram; title?: string; className?: string }) {
  return (
    <div
      role="img"
      aria-label={title ?? "Schéma tactique"}
      className={cn("overflow-hidden rounded-md border border-border bg-white [&>svg]:block [&>svg]:h-auto [&>svg]:w-full", className)}
      dangerouslySetInnerHTML={{ __html: diagramSvg(diagram) }}
    />
  );
}
