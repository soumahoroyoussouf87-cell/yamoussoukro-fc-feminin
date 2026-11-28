"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { importGps } from "@/lib/sportscience/actions";
import {
  autoMapping, extractRows, FIELD_LABELS, findHeaderRow, matchPlayer, METRIC_FIELDS, norm, parseCsv,
  type GpsField, type ParsedRow, type PlayerRef,
} from "@/lib/sportscience/gps-csv";
import { cn } from "@/lib/utils";

const SOURCES = [
  ["statsports", "STATSports"], ["catapult", "Catapult"], ["polar", "Polar"], ["playertek", "PlayerTek"], ["autre", "Autre"],
] as const;
type Source = (typeof SOURCES)[number][0];
/** Libellés de période qui désignent la session entière dans les exports. */
const TOTAL_NAMES = new Set(["entire session", "session entiere", "total", "full session", "session", "seance entiere"]);
const fr = (n: number | undefined) => (n == null ? "—" : String(n).replace(".", ","));

export function GpsImport({ today, players, sessions, matches }: {
  today: string;
  players: (PlayerRef & { name: string })[];
  sessions: { id: string; date: string; label: string }[];
  matches: { id: string; date: string; label: string }[];
}) {
  const router = useRouter();
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<string[][]>([]);
  const [headerIdx, setHeaderIdx] = useState(0);
  const [mapping, setMapping] = useState<(GpsField | null)[]>([]);
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState({ session_date: today, label: "", source: "statsports" as Source, link: "", notes: "" });
  const [readError, setReadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const headers = useMemo(() => rows[headerIdx] ?? [], [rows, headerIdx]);
  const body = useMemo(() => rows.slice(headerIdx + 1), [rows, headerIdx]);
  const parsed: ParsedRow[] = useMemo(
    () => (headers.length ? extractRows(headers, body, mapping, headerIdx + 2) : []),
    [headers, body, mapping, headerIdx],
  );
  const names = useMemo(() => [...new Map(parsed.filter((r) => r.playerText || r.shirt != null).map((r) => [`${r.playerText}|${r.shirt ?? ""}`, r])).values()], [parsed]);

  const onFile = async (f: File | undefined) => {
    setReadError(null); setError(null);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setReadError("Fichier trop volumineux (5 Mo maximum)."); return; }
    let text = await f.text();
    if (text.includes("�")) text = new TextDecoder("windows-1252").decode(await f.arrayBuffer());
    const all = parseCsv(text);
    if (all.length < 2) { setReadError("Fichier vide ou illisible : exportez les données au format CSV."); return; }
    const h = findHeaderRow(all);
    const map = autoMapping(all[h]);
    if (!map.includes("player") && !map.includes("shirt")) setReadError("Colonne des joueuses non reconnue : indiquez-la ci-dessous.");
    setFileName(f.name); setRows(all); setHeaderIdx(h); setMapping(map);
    const ex = extractRows(all[h], all.slice(h + 1), map);
    const fileDate = ex.find((r) => r.date)?.date;
    const auto: Record<string, string> = {};
    for (const r of ex) auto[`${r.playerText}|${r.shirt ?? ""}`] = matchPlayer(r.playerText, r.shirt, players) ?? "";
    setAssign(auto);
    const joined = all[h].join(" ").toLowerCase();
    setMeta((m) => ({
      ...m, session_date: fileDate && fileDate <= today ? fileDate : m.session_date, label: f.name.replace(/\.(csv|txt)$/i, "").slice(0, 160),
      source: /dynamic stress load|drill title|high speed running/.test(joined) ? "statsports" : /player ?load|period name/.test(joined) ? "catapult" : m.source,
    }));
  };

  const ready = parsed.map((r) => {
    const playerId = assign[`${r.playerText}|${r.shirt ?? ""}`] ?? "";
    const drill = TOTAL_NAMES.has(norm(r.drill)) ? "" : r.drill;
    const empty = Object.keys(r.metrics).length === 0;
    const reason = !playerId ? "Joueuse non attribuée" : r.problems.length ? r.problems[0] : empty ? "Aucune mesure" : null;
    return { ...r, playerId, drillKey: drill, reason };
  });
  const dup = new Set<string>();
  const seen = new Set<string>();
  for (const r of ready) if (!r.reason) { const k = `${r.playerId}|${r.drillKey}`; if (seen.has(k)) dup.add(k); seen.add(k); }
  const toImport = ready.filter((r) => !r.reason && !dup.has(`${r.playerId}|${r.drillKey}`));
  const mapped = METRIC_FIELDS.filter((f) => mapping.includes(f));
  const byId = new Map(players.map((p) => [p.id, p.name]));

  const submit = () => start(async () => {
    setError(null);
    const [kind, id] = meta.link.split(":");
    const r = await importGps({
      session_date: meta.session_date, label: meta.label, source: meta.source, file_name: fileName, notes: meta.notes,
      training_session_id: kind === "s" ? id : null, match_id: kind === "m" ? id : null,
      rows: toImport.map((x) => ({ playerId: x.playerId, drill: x.drillKey, metrics: x.metrics, raw: x.raw })),
    });
    if (r.error) setError(r.error);
    else if (r.id) router.push(`/sport-science/gps/${r.id}?importe=${toImport.length}`);
  });

  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-4" aria-labelledby="f-title">
        <h2 id="f-title" className="mb-2 font-display text-lg font-bold uppercase">1. Fichier</h2>
        <p className="mb-3 text-sm text-muted-foreground">Exportez la séance depuis le logiciel du capteur au format CSV (une ligne par joueuse, ou par joueuse et par exercice). Le fichier est lu sur cet appareil ; seules les valeurs retenues sont enregistrées.</p>
        <Input type="file" accept=".csv,.txt,text/csv" aria-label="Fichier CSV" onChange={(e) => onFile(e.target.files?.[0])} />
        {readError ? <p role="alert" className="mt-2 text-sm font-medium text-warning">{readError}</p> : null}
        {fileName ? <p className="mt-2 text-xs text-muted-foreground">{fileName} · {body.length} ligne(s) de données · en-tête ligne {headerIdx + 1}</p> : null}
      </section>

      {headers.length ? (
        <>
          <section className="rounded-xl border bg-card p-4" aria-labelledby="c-title">
            <h2 id="c-title" className="mb-2 font-display text-lg font-bold uppercase">2. Colonnes</h2>
            <p className="mb-3 text-sm text-muted-foreground">Les colonnes reconnues sont déjà attribuées. Vérifiez les unités : une vitesse en m/s est convertie en km/h, une durée « h:mm:ss » en minutes.</p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {headers.map((h, i) => (
                <label key={i} className={cn("rounded-lg border p-2 text-sm", mapping[i] && "border-fuchsia/60")}>
                  <span className="block truncate font-medium" title={h}>{h || `(colonne ${i + 1})`}</span>
                  <span className="block truncate text-xs text-muted-foreground">ex. : {body.find((b) => b[i])?.[i] ?? "—"}</span>
                  <Select className="mt-1 h-8 text-xs" aria-label={`Colonne ${h}`} value={mapping[i] ?? ""} onChange={(e) => {
                    const v = (e.target.value || null) as GpsField | null;
                    setMapping((m) => m.map((x, j) => (j === i ? v : x === v ? null : x)));
                  }}>
                    <option value="">Ignorer</option>
                    {(Object.keys(FIELD_LABELS) as GpsField[]).map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-xl border bg-card p-4" aria-labelledby="j-title">
            <h2 id="j-title" className="mb-2 font-display text-lg font-bold uppercase">3. Joueuses</h2>
            {names.length === 0 ? <p className="text-sm text-warning">Indiquez la colonne du nom ou du numéro des joueuses.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {names.map((r) => {
                  const k = `${r.playerText}|${r.shirt ?? ""}`;
                  return (
                    <li key={k} className="rounded-lg border p-2 text-sm">
                      <span className="block font-medium">{r.playerText || "—"}{r.shirt != null ? ` · n°${r.shirt}` : ""}</span>
                      <Select className={cn("mt-1 h-8 text-xs", !assign[k] && "border-warning")} aria-label={`Joueuse pour ${r.playerText}`} value={assign[k] ?? ""} onChange={(e) => setAssign((a) => ({ ...a, [k]: e.target.value }))}>
                        <option value="">— Ne pas importer —</option>
                        {players.map((p) => <option key={p.id} value={p.id}>{p.shirt ? `${p.shirt}. ` : ""}{p.name}</option>)}
                      </Select>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-xl border bg-card p-4" aria-labelledby="s-title">
            <h2 id="s-title" className="mb-3 font-display text-lg font-bold uppercase">4. Séance</h2>
            <div className="grid gap-3 sm:grid-cols-[170px_1fr_170px]">
              <Field label="Date" htmlFor="g-date"><Input id="g-date" type="date" max={today} value={meta.session_date} onChange={(e) => setMeta({ ...meta, session_date: e.target.value })} /></Field>
              <Field label="Intitulé" htmlFor="g-label"><Input id="g-label" maxLength={160} value={meta.label} onChange={(e) => setMeta({ ...meta, label: e.target.value })} /></Field>
              <Field label="Capteur" htmlFor="g-source">
                <Select id="g-source" value={meta.source} onChange={(e) => setMeta({ ...meta, source: e.target.value as Source })}>
                  {SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Lier à une séance ou un match (facultatif)" htmlFor="g-link">
                <Select id="g-link" value={meta.link} onChange={(e) => {
                  const v = e.target.value;
                  const d = (v.startsWith("s:") ? sessions : matches).find((x) => x.id === v.slice(2))?.date;
                  setMeta({ ...meta, link: v, session_date: d ?? meta.session_date });
                }}>
                  <option value="">— Aucun lien —</option>
                  <optgroup label="Séances d'entraînement">{sessions.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.label}</option>)}</optgroup>
                  <optgroup label="Matchs">{matches.map((m) => <option key={m.id} value={`m:${m.id}`}>{m.label}</option>)}</optgroup>
                </Select>
              </Field>
              <Field label="Notes (facultatif)" htmlFor="g-notes"><Textarea id="g-notes" rows={1} maxLength={1000} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} /></Field>
            </div>
          </section>

          <section className="rounded-xl border bg-card" aria-labelledby="p-title">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
              <h2 id="p-title" className="font-display text-lg font-bold uppercase">5. Vérification</h2>
              <p className="text-sm"><strong>{toImport.length}</strong> ligne(s) à importer · {ready.length - toImport.length} écartée(s)</p>
            </div>
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="p-2 font-medium">Ligne</th><th scope="col" className="p-2 font-medium">Joueuse</th><th scope="col" className="p-2 font-medium">Exercice</th>
                    {mapped.map((f) => <th key={f} scope="col" className="p-2 text-right font-medium">{FIELD_LABELS[f]}</th>)}
                    <th scope="col" className="p-2 font-medium">État</th>
                  </tr>
                </thead>
                <tbody>
                  {ready.map((r) => {
                    const isDup = !r.reason && dup.has(`${r.playerId}|${r.drillKey}`);
                    const why = r.reason ?? (isDup ? "Doublon joueuse / exercice" : null);
                    return (
                      <tr key={r.line} className={cn("border-b last:border-0", why && "text-muted-foreground")}>
                        <td className="p-2 tabular-nums">{r.line}</td>
                        <td className="whitespace-nowrap p-2">{r.playerId ? byId.get(r.playerId) : r.playerText || "—"}</td>
                        <td className="p-2">{r.drillKey || "Session entière"}</td>
                        {mapped.map((f) => <td key={f} className="p-2 text-right tabular-nums">{fr(r.metrics[f])}</td>)}
                        <td className={cn("p-2 text-xs", why ? "text-warning" : "text-success")}>{why ?? "À importer"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t p-4">
              <Button type="button" disabled={pending || !toImport.length || meta.label.trim().length < 2} onClick={submit}>
                {pending ? "Importation…" : `Importer ${toImport.length} ligne(s)`}
              </Button>
              <span className="text-xs text-muted-foreground">Les lignes écartées ne sont pas enregistrées. Aucune valeur n&apos;est complétée ou corrigée.</span>
              {error ? <p role="alert" className="w-full text-sm font-medium text-danger">{error}</p> : null}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
