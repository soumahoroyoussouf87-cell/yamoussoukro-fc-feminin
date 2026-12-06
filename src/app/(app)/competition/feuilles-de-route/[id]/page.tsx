import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { getRoadmap, listMatchOptions, listMediaOptions } from "@/lib/roadmap/data";
import { RoadmapStudio } from "@/components/roadmap/studio";

export const metadata = { title: "Feuille de route — studio" };

export default async function RoadmapStudioPage({ params, searchParams }: PageProps<"/competition/feuilles-de-route/[id]">) {
  const ctx = await requirePermission("matches.read");
  const { id } = await params;
  const sp = await searchParams;
  const [roadmap, media, matches] = await Promise.all([getRoadmap(id), listMediaOptions(ctx), listMatchOptions(ctx)]);
  if (!roadmap) notFound();
  return <RoadmapStudio key={roadmap.id} roadmap={roadmap} media={media} matches={matches} canWrite={can(ctx, "roadmaps.write")} initialView={sp.vue === "affiche" ? "editor" : "form"} />;
}
