"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { deleteSessionById } from "@/lib/training/actions";

/** Boutons visibles dans la liste des fiches : ouvrir / modifier, et supprimer quand c'est permis. */
export function SessionRowActions({ id, editable, deletable }: { id: string; editable: boolean; deletable: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button asChild size="sm" variant={editable ? "secondary" : "outline"}>
        <Link href={`/entrainement/seances/${id}`}>{editable ? <><Pencil />Modifier</> : <><Eye />Ouvrir</>}</Link>
      </Button>
      {deletable ? (
        <ConfirmButton
          label={<><Trash2 /><span className="sr-only sm:not-sr-only">Supprimer</span></>}
          confirmLabel="Supprimer définitivement"
          onConfirm={async () => {
            setErr(null);
            const r = await deleteSessionById(id);
            if (r.ok) router.refresh();
            else setErr(r.error);
          }}
        />
      ) : null}
      {err ? <p role="alert" className="w-full text-right text-xs text-danger">{err}</p> : null}
    </div>
  );
}
