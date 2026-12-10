import { AuthShell } from "@/components/auth/auth-shell";
import { SetPasswordForm } from "@/components/auth/auth-forms";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Choisir un mot de passe" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ premiere?: string }> }) {
  await requireUser({ allowTempPassword: true });
  const first = (await searchParams).premiere === "1";
  return (
    <AuthShell title="Choisir votre mot de passe">
      {first ? (
        <p className="mb-4 rounded-md border border-fuchsia/40 bg-fuchsia/10 p-3 text-sm text-white">
          Bienvenue ! Vous vous êtes connecté(e) avec un mot de passe provisoire. Pour votre sécurité, choisissez maintenant votre propre mot de passe.
        </p>
      ) : null}
      <SetPasswordForm />
    </AuthShell>
  );
}
