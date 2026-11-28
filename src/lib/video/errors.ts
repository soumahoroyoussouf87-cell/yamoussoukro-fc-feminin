import { dbError as baseError } from "@/lib/phase2/forms";

/** Messages des gardes de la base (23514) affichés tels quels ; doublons explicités. */
export const videoDbError = (e: { message?: string; code?: string } | null, fallback: string, duplicate = "Cette vidéo est déjà dans la vidéothèque.") =>
  e?.code === "23505" ? duplicate
    : e?.code === "23514" && e.message && !/violates|viole/.test(e.message) ? e.message : baseError(e, fallback);
