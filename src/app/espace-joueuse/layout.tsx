import { LogOut } from "lucide-react";
import { getClubHeader } from "@/lib/club";
import { requirePlayer } from "@/lib/player/data";
import { signOut } from "@/app/(app)/actions";
import { ClubLogo } from "@/components/shell/club-logo";
import { SubNav } from "@/components/phase2/sub-nav";

export default async function PlayerLayout({ children }: LayoutProps<"/espace-joueuse">) {
  const { ctx, player } = await requirePlayer();
  const club = ctx.clubId ? await getClubHeader(ctx) : null;
  return (
    <div className="min-h-screen">
      <header className="border-b bg-sidebar">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <ClubLogo src={club?.logoUrl ?? undefined} size={40} />
            <div className="leading-tight">
              <p className="font-display text-base font-bold uppercase tracking-wide text-white">{club?.name ?? "Espace joueuse"}</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-fuchsia">Espace joueuse{player ? ` · ${player.first_name} ${player.last_name}` : ""}</p>
            </div>
          </div>
          <form action={signOut}>
            <button type="submit" className="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-white/80 hover:bg-white/10" aria-label="Se déconnecter">
              <LogOut className="size-4" /><span className="hidden sm:inline">Se déconnecter</span>
            </button>
          </form>
        </div>
      </header>
      <main id="contenu" className="mx-auto max-w-5xl p-4 sm:p-6">
        {player ? (
          <>
            <SubNav items={[
              { href: "/espace-joueuse", label: "Ma semaine", exact: true },
              { href: "/espace-joueuse/charge", label: "Ma charge" },
              { href: "/espace-joueuse/tests", label: "Mes tests" },
              { href: "/espace-joueuse/plan", label: "Mon plan" },
              { href: "/espace-joueuse/videos", label: "Mes vidéos" },
            ]} />
            {children}
          </>
        ) : (
          <div className="rounded-xl border bg-card p-6">
            <h1 className="font-display text-xl font-bold uppercase">Bienvenue</h1>
            <p className="mt-2 text-sm text-muted-foreground">Votre compte n&apos;est pas encore relié à votre fiche joueuse. Le staff s&apos;en charge : revenez plus tard.</p>
          </div>
        )}
      </main>
    </div>
  );
}
