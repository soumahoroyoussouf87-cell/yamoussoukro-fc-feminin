import type { ReactNode } from "react";
import { DocFooter, DocHeader } from "@/components/phase2/doc-header";
import { FitToPage } from "@/components/phase2/fit-to-page";
import { DELEGATION_GROUP_LABELS } from "@/lib/phase2/labels";
import { KITS, type KitId } from "@/lib/phase2/kits";

export type DelegationRow = { id: string; group: string; name: string; fn: string; room: string };

/** Au-delà de ce nombre de personnes, la composition passe sur deux colonnes. */
export const DELEGATION_SINGLE_COLUMN_MAX = 32;

type Line = { kind: "group"; key: string; label: string } | { kind: "member"; key: string; n: number; row: DelegationRow };

function buildLines(rows: DelegationRow[]): Line[] {
  const groups = Object.keys(DELEGATION_GROUP_LABELS).filter((g) => rows.some((r) => r.group === g));
  return groups.flatMap((g) => [
    { kind: "group" as const, key: `g-${g}`, label: DELEGATION_GROUP_LABELS[g] },
    ...rows.filter((r) => r.group === g).map((row, i) => ({ kind: "member" as const, key: row.id, n: i + 1, row })),
  ]);
}

/** Coupe la liste en deux colonnes équilibrées ; le groupe coupé est rappelé « (suite) ». */
function splitLines(lines: Line[]): [Line[], Line[]] {
  let cut = Math.ceil(lines.length / 2);
  if (lines[cut - 1]?.kind === "group") cut -= 1; // pas d'intitulé de groupe orphelin en bas de colonne
  const left = lines.slice(0, cut);
  const right = lines.slice(cut);
  if (right[0]?.kind === "member") {
    const lastGroup = [...left].reverse().find((l) => l.kind === "group");
    if (lastGroup?.kind === "group") right.unshift({ kind: "group", key: `${lastGroup.key}-suite`, label: `${lastGroup.label} (suite)` });
  }
  return [left, right];
}

function MembersTable({ lines }: { lines: Line[] }) {
  return (
    <table>
      <thead><tr><th style={{ width: 22 }}>#</th><th>Nom et prénom</th><th>Fonction</th><th style={{ width: 52 }}>Chambre</th></tr></thead>
      <tbody>
        {lines.map((l) =>
          l.kind === "group" ? (
            <tr key={l.key}><td colSpan={4} className="bg-[#f6f7fb] font-bold uppercase text-[#d1005a]">{l.label}</td></tr>
          ) : (
            <tr key={l.key}><td>{l.n}</td><td>{l.row.name}</td><td>{l.row.fn}</td><td>{l.row.room}</td></tr>
          ),
        )}
      </tbody>
    </table>
  );
}

export function DelegationSheet(props: {
  subtitle: string;
  status: string;
  official: boolean;
  competitionLine: ReactNode;
  info: [string, string | null][];
  rows: DelegationRow[];
  schedule?: string | null;
  tripProgram?: string | null;
  equipment?: string | null;
  budget: string;
  kit?: KitId | null;
}) {
  const { info, rows } = props;
  const lines = buildLines(rows);
  const kit = props.kit ? KITS[props.kit] : null;
  const twoColumns = rows.length > DELEGATION_SINGLE_COLUMN_MAX;
  // Informations en deux paires par ligne ; la dernière (souvent longue) prend toute la largeur.
  const pairs: [string, string | null][][] = [];
  for (let i = 0; i < info.length; i += 2) pairs.push(info.slice(i, i + 2));
  return (
    <div id="document" className="print-sheet a4-one compact">
      <FitToPage />
      <div className="fit-body">
        <DocHeader title="Délégation officielle" subtitle={props.subtitle} reference={`Statut : ${props.status}`} compact />
        {!props.official ? <p className="mb-2 rounded bg-[#fff4d6] px-3 py-1 text-[11px] font-bold uppercase text-[#8a5a00]">Document non validé — ne vaut pas délégation officielle</p> : null}
        <p className="mb-2 text-[12px]">{props.competitionLine}</p>
        <table className="mb-3">
          <tbody>
            {pairs.map((p) => (
              <tr key={p[0][0]}>
                <th style={{ width: "17%" }}>{p[0][0]}</th>
                <td colSpan={p.length === 1 ? 3 : 1} className="whitespace-pre-line" style={p.length === 2 ? { width: "33%" } : undefined}>{p[0][1] ?? "—"}</td>
                {p[1] ? <><th style={{ width: "17%" }}>{p[1][0]}</th><td className="whitespace-pre-line">{p[1][1] ?? "—"}</td></> : null}
              </tr>
            ))}
          </tbody>
        </table>
        <h2 className="mb-1 font-display text-base font-bold uppercase text-[#07162E]">Composition de la délégation ({rows.length})</h2>
        {twoColumns ? (
          <div className="mb-3 grid grid-cols-2 items-start gap-3">
            {splitLines(lines).map((part, i) => <MembersTable key={i} lines={part} />)}
          </div>
        ) : (
          <div className="mb-3"><MembersTable lines={lines} /></div>
        )}
        {/* Bas de page : notes puis signatures à gauche, photo de la tenue à droite. */}
        <div className="flex flex-1 items-stretch gap-4">
          <div className="flex min-w-0 flex-1 flex-col">
            {props.schedule || props.tripProgram || props.equipment ? (
              <div className="mb-2 grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] leading-snug">
                {props.schedule ? <div><h3 className="font-bold uppercase">Horaires</h3><p className="whitespace-pre-line">{props.schedule}</p></div> : null}
                {props.tripProgram ? <div><h3 className="font-bold uppercase">Programme du déplacement</h3><p className="whitespace-pre-line">{props.tripProgram}</p></div> : null}
                {props.equipment ? <div><h3 className="font-bold uppercase">Matériel</h3><p className="whitespace-pre-line">{props.equipment}</p></div> : null}
              </div>
            ) : null}
            <p className="text-[11px]">{props.budget}</p>
            <div className="mt-auto grid grid-cols-3 gap-4 pt-4 text-[11px]">
              {["Le Team Manager", "L'entraîneur principal", "La Direction sportive"].map((s) => (
                <div key={s}><p className="font-semibold">{s}</p><p className="text-[9px] text-[#667]">Nom, date et signature</p><div className="mt-10 border-t border-dashed" /></div>
              ))}
            </div>
          </div>
          {kit ? (
            <figure className="flex w-[30mm] shrink-0 self-end flex-col items-center rounded border border-[#cfd5e3] px-1 pb-1 pt-0.5 text-center">
              <figcaption className="text-[9px] font-bold uppercase tracking-wide text-[#07162E]">Tenue du match</figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={kit.image} alt={`Tenue ${kit.label.toLowerCase()}`} className="h-[36mm] w-auto object-contain" />
              <p className="text-[10px] font-semibold leading-tight">{kit.label}<br /><span className="font-normal text-[#556]">{kit.colors}</span></p>
            </figure>
          ) : null}
        </div>
        <DocFooter note="Délégation officielle — Yamoussoukro FC Féminin." compact />
      </div>
    </div>
  );
}
