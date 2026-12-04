import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Activer mon compte" };

/**
 * Page d'arrivée d'un lien de connexion transmis par l'administrateur.
 * Le jeton n'est vérifié qu'au clic sur le bouton : les aperçus de liens
 * (WhatsApp, SMS) ne peuvent donc pas l'utiliser à la place de la personne.
 */
export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const { token_hash, type } = await searchParams;
  const valid = !!token_hash && (type === "invite" || type === "recovery");
  return (
    <AuthShell title="Accéder à mon compte">
      {valid ? (
        <form action="/auth/confirm" method="get" className="flex flex-col gap-4">
          <input type="hidden" name="token_hash" value={token_hash} />
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="next" value="/definir-mot-de-passe" />
          <p className="text-sm text-white/80">Appuyez sur le bouton pour ouvrir votre compte, puis choisissez votre mot de passe.</p>
          <Button type="submit" size="lg">Continuer</Button>
        </form>
      ) : (
        <p role="alert" className="rounded-md bg-red-500/15 px-3 py-2 text-sm text-red-200">Lien incomplet. Demandez un nouveau lien à l&apos;administrateur du club.</p>
      )}
    </AuthShell>
  );
}
