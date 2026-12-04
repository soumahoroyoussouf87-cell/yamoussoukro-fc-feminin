import type { BilanData, GeneralBilan, CoachBilan, CompetitionBilan, MedicalBilan, PerformanceBilan, PlayersBilan, Review, TacticsBilan, VideoBilan } from "@/lib/reports/bilan-data";
import { DOMAIN_META, type BilanPeriod } from "@/lib/reports/bilan-domains";
import { levelOf } from "@/lib/performance/engine";
import { MOMENT_LABELS, RELATION_LABELS, SECTOR_LABELS } from "@/lib/performance/collective";
import { ATTENDANCE_LABELS, HOME_AWAY_LABELS, INTENSITY_LABELS } from "@/lib/phase2/labels";
import { CONTEXT_LABELS, MECHANISM_LABELS, PHASE_LABELS, SIDE_LABELS, WELLNESS_LABELS, ZONE_LABELS } from "@/lib/medical/labels";
import { REASON_LABELS } from "@/lib/data/players";
import { CLIP_SCOPE_LABELS, PLAYLIST_PURPOSE_LABELS, QUALIFICATION_META, VIDEO_KIND_LABELS } from "@/components/video/labels";
import { CATEGORY_LABELS as SET_PIECE_LABELS } from "@/components/tactics/set-piece-labels";
import { H } from "./section-title";

const f = (n: number | null | undefined, unit = "") => (n == null ? "—" : `${String(n).replace(".", ",")}${unit}`);
const d = (s: string | null | undefined) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const L = (labels: Record<string, string>, k: string) => labels[k] ?? k;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <table className="mb-2">
      <tbody>{rows.map(([k, v]) => <tr key={k}><th style={{ width: "38%" }}>{k}</th><td>{v}</td></tr>)}</tbody>
    </table>
  );
}

function Counts({ title, rows, labels, total }: { title: string; rows: [string, number][]; labels?: Record<string, string>; total?: number }) {
  if (!rows.length) return null;
  const sum = total ?? rows.reduce((a, [, n]) => a + n, 0);
  return (
    <table className="mb-2">
      <thead><tr><th>{title}</th><th style={{ width: 70 }}>Nombre</th><th style={{ width: 70 }}>Part</th></tr></thead>
      <tbody>{rows.map(([k, n]) => <tr key={k}><td>{labels ? L(labels, k) : k}</td><td>{n}</td><td>{pct(n, sum)}</td></tr>)}</tbody>
    </table>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="mb-2 text-xs italic text-[#667]">{children}</p>;

function Record({ r }: { r: CompetitionBilan["record"] }) {
  return (
    <KV rows={[
      ["Matchs joués", `${r.played} · ${r.won} V, ${r.drawn} N, ${r.lost} D${r.upcoming ? ` · ${r.upcoming} à venir` : ""}`],
      ["Buts", `${r.gf} marqué(s), ${r.ga} encaissé(s) · différence ${r.gf - r.ga >= 0 ? "+" : ""}${r.gf - r.ga}`],
      ["Points", `${r.points}${r.played ? ` · ${f(Math.round((r.points / r.played) * 100) / 100)} par match` : ""}`],
      ["Matchs sans but encaissé", String(r.cleanSheets)],
    ]} />
  );
}

// ----------------------------------------------------------------- Domaines
function Competition({ x }: { x: CompetitionBilan }) {
  return (
    <>
      <H>Résultats</H>
      <Record r={x.record} />
      {x.standing ? <p className="mb-2 text-xs">Classement {x.competition ? `(${x.competition}) ` : ""}au {d(x.standing.as_of)} : <b>{x.standing.position}<sup>e</sup></b> sur {x.standing.teams}, {x.standing.points} pts en {x.standing.played} match(s).</p> : null}
      {x.matches.length ? (
        <table className="mb-2">
          <thead><tr><th style={{ width: 74 }}>Date</th><th>Adversaire</th><th style={{ width: 80 }}>Lieu</th><th style={{ width: 90 }}>Résultat</th></tr></thead>
          <tbody>{x.matches.map((m) => <tr key={m.id}><td>{d(m.kickoff_at)}</td><td>{m.opponent}{m.matchday ? ` (${m.matchday})` : ""}</td><td>{L(HOME_AWAY_LABELS, m.home_away)}</td><td>{m.result ? `${m.result} ${m.goals_for}-${m.goals_against}` : m.status === "programme" ? "À venir" : m.status}</td></tr>)}</tbody>
        </table>
      ) : <Empty>Aucun match sur la période.</Empty>}
      <H>Individuel</H>
      <div className="grid grid-cols-3 items-start gap-2">
        {([["Buteuses", x.scorers, "goals"], ["Passeuses décisives", x.assists, "assists"], ["Temps de jeu (min)", x.minutes, "minutes"]] as const).map(([t, rows, k]) => (
          <table key={t}>
            <thead><tr><th colSpan={2}>{t}</th></tr></thead>
            <tbody>{rows.length ? rows.map((r) => <tr key={r.p.id}><td>{r.p.short}</td><td style={{ width: 40 }}>{r.s[k]}</td></tr>) : <tr><td colSpan={2}>—</td></tr>}</tbody>
          </table>
        ))}
      </div>
      <p className="mt-1 text-xs">Cartons : {x.cards.yellow} jaune(s), {x.cards.red} rouge(s).{x.missing ? ` ${x.missing} match(s) joué(s) sans composition officielle : temps de jeu non compté.` : ""}</p>
    </>
  );
}

function Coach({ x }: { x: CoachBilan }) {
  const s = x.sessions;
  return (
    <>
      <H>Entraînement</H>
      {x.planning ? (
        <>
          <KV rows={[
            ["Séances programmées", `${s.total} · ${s.done} réalisée(s) à date · ${s.published} validée(s) ou publiée(s)`],
            ["Volume planifié", s.minutes ? `${Math.floor(s.minutes / 60)} h ${String(s.minutes % 60).padStart(2, "0")}` : "Horaires non renseignés"],
            ["Taux de présence", x.attendance.rate == null ? "Non renseigné" : `${f(x.attendance.rate)} % (${x.attendance.marks} pointage(s))`],
          ]} />
          <div className="grid grid-cols-2 items-start gap-2">
            <Counts title="Thèmes les plus travaillés" rows={s.themes} />
            <Counts title="Intensité" rows={s.intensity} labels={INTENSITY_LABELS} />
          </div>
          <Counts title="Présences" rows={x.attendance.byStatus} labels={ATTENDANCE_LABELS} />
        </>
      ) : <Empty>Planification non accessible avec vos droits.</Empty>}
      <H>Compétition</H>
      <Record r={x.record} />
      <H>Axes relevés après les matchs</H>
      {x.axes.length ? (
        <table className="mb-2">
          <thead><tr><th style={{ width: 74 }}>Date</th><th style={{ width: 150 }}>Match</th><th>Axes de travail</th></tr></thead>
          <tbody>{x.axes.map((a) => <tr key={a.id}><td>{d(a.date)}</td><td>{a.opponent} · {a.result}</td><td className="whitespace-pre-line">{a.axes ?? (a.report ? "Rapport rédigé, axes non renseignés." : "—")}</td></tr>)}</tbody>
        </table>
      ) : <Empty>Aucun axe de travail saisi dans les rapports de match.</Empty>}
      {x.reportsToWrite ? <p className="mb-2 text-xs">{x.reportsToWrite} rapport(s) d&apos;après-match restent à rédiger.</p> : null}
      <H>Suivi du staff</H>
      <KV rows={[
        ["Tâches du staff", `${x.tasks.total} créée(s), ${x.tasks.done} terminée(s)${x.tasks.late ? `, ${x.tasks.late} en retard` : ""}`],
        ...(x.plans ? [["Plans de développement", `${x.plans.total} sur la période · ${x.plans.active} actif(s), ${x.plans.closed} terminé(s) · ${x.plans.individual} individuel(s)`] as [string, string]] : []),
        ...(x.scouting != null ? [["Observations d'adversaires", String(x.scouting)] as [string, string]] : []),
      ]} />
    </>
  );
}

function Performance({ x }: { x: PerformanceBilan }) {
  const s = x.science;
  return (
    <>
      {x.indices ? (
        <>
          <H>Indicateurs de performance</H>
          <KV rows={[
            ["IPI moyen de l'effectif", x.indices.ipi == null ? "Données insuffisantes" : `${f(x.indices.ipi)} · ${levelOf(x.indices.ipi)} · ${x.indices.players} joueuse(s) au-dessus du seuil (${x.indices.min} observations)`],
            ...x.indices.dims.map((dim) => [dim.label, dim.index == null ? "Non évalué" : `${f(dim.index)} · ${levelOf(dim.index)}`] as [string, string]),
            ["Évaluations individuelles validées", `${x.indices.evaluations} séance(s)`],
            ["Tests techniques validés", `${x.indices.technicalTests} séance(s)`],
          ]} />
          {x.indices.top.length ? (
            <table className="mb-2">
              <thead><tr><th>Meilleurs IPI</th><th style={{ width: 70 }}>IPI</th><th style={{ width: 70 }}>IDI</th></tr></thead>
              <tbody>{x.indices.top.map((t) => <tr key={t.name}><td>{t.name}</td><td>{f(t.ipi)}</td><td>{t.idi == null ? "—" : `${t.idi > 0 ? "+" : ""}${f(t.idi)} %`}</td></tr>)}</tbody>
            </table>
          ) : null}
        </>
      ) : null}
      {s ? (
        <>
          <H>Préparation physique</H>
          <KV rows={[
            ["Tests physiques validés", `${s.physicalSessions} séance(s), ${s.physicalResults} résultat(s)`],
            ["Charge d'entraînement (sRPE)", s.load.entries ? `${s.load.entries} saisie(s), ${s.load.players} joueuse(s) · total ${s.load.total} UA` : "Aucune charge saisie"],
            ["Charge hebdomadaire moyenne", s.load.weeklyPerPlayer == null ? "—" : `${s.load.weeklyPerPlayer} UA par joueuse et par semaine`],
            ["RPE moyen", f(s.load.rpe, " / 10")],
          ]} />
          <H>GPS</H>
          {s.gps.records ? (
            <KV rows={[
              ["Sessions importées", `${s.gps.sessions} · ${s.gps.records} relevé(s) joueuse`],
              ["Distance moyenne par séance", f(s.gps.distance, " m")],
              ["Haute intensité moyenne", f(s.gps.hsr, " m")],
              ["Sprint moyen", f(s.gps.sprint, " m")],
              ["Vitesse maximale relevée", f(s.gps.vmax, " km/h")],
            ]} />
          ) : <Empty>Aucune donnée GPS importée sur la période.</Empty>}
          <H>Récupération</H>
          {s.wellness.records ? (
            <>
              <KV rows={[
                ["Questionnaires", `${s.wellness.records} saisie(s), ${s.wellness.players} joueuse(s) · ${s.wellness.flagged} avec au moins une valeur à surveiller`],
                ...(Object.entries(s.wellness.avg) as [keyof typeof WELLNESS_LABELS, number | null][]).map(([k, v]) => [WELLNESS_LABELS[k], f(v)] as [string, string]),
              ]} />
            </>
          ) : <Empty>Aucun questionnaire de récupération sur la période.</Empty>}
        </>
      ) : null}
    </>
  );
}

function Medical({ x }: { x: MedicalBilan }) {
  return (
    <>
      <H>Synthèse</H>
      <KV rows={[
        ["Nouvelles blessures", String(x.fresh)],
        ["Joueuses concernées", String(x.players)],
        ["Jours d'absence sur la période", String(x.daysLost)],
        ["Retours au jeu complets", String(x.returned)],
        ["Blessures toujours en cours", String(x.ongoing)],
        ["Récupération : valeurs à surveiller", `${x.wellness.flagged} questionnaire(s) sur ${x.wellness.records}`],
      ]} />
      {x.rows.length ? (
        <table className="mb-2">
          <thead><tr><th>Joueuse</th><th style={{ width: 70 }}>Date</th><th>Zone</th><th>Contexte</th><th>Étape</th><th style={{ width: 70 }}>Retour</th><th style={{ width: 50 }}>Jours</th></tr></thead>
          <tbody>{x.rows.map((r) => <tr key={r.id}><td>{r.name}</td><td>{d(r.occurred_on)}</td><td>{ZONE_LABELS[r.body_zone]}{r.side !== "sans_objet" ? ` (${SIDE_LABELS[r.side].toLowerCase()})` : ""}</td><td>{CONTEXT_LABELS[r.context]} · {MECHANISM_LABELS[r.mechanism].toLowerCase()}</td><td>{PHASE_LABELS[r.phase]}</td><td>{r.returned_on ? d(r.returned_on) : r.expected_return_on ? `prévu ${d(r.expected_return_on)}` : "—"}</td><td>{r.lostInPeriod}</td></tr>)}</tbody>
        </table>
      ) : <Empty>Aucune blessure sur la période.</Empty>}
      <div className="grid grid-cols-3 items-start gap-2">
        <Counts title="Zone" rows={x.byZone} labels={ZONE_LABELS} />
        <Counts title="Contexte" rows={x.byContext} labels={CONTEXT_LABELS} />
        <Counts title="Mécanisme" rows={x.byMechanism} labels={MECHANISM_LABELS} />
      </div>
      <Counts title="Autres indisponibilités (hors blessure)" rows={x.otherAbsences} labels={REASON_LABELS} />
      <p className="text-[10px] text-[#667]">Aucun diagnostic n&apos;est enregistré dans la plateforme. Jours d&apos;absence comptés de la blessure au retour complet, limités à la période.</p>
    </>
  );
}

function Video({ x }: { x: VideoBilan }) {
  const q = Object.fromEntries(Object.entries(QUALIFICATION_META).map(([k, v]) => [k, v.label]));
  return (
    <>
      <H>Production</H>
      <KV rows={[
        ["Vidéos ajoutées", `${x.videos}${x.hours ? ` · ${f(x.hours)} h de vidéo` : ""}`],
        ["Séquences codées", String(x.clips)],
        ["Annotations et dessins", String(x.annotations)],
        ["Playlists créées", String(x.playlists)],
        ["Séquences partagées aux joueuses", String(x.shared)],
      ]} />
      {x.clips || x.videos ? (
        <>
          <div className="grid grid-cols-2 items-start gap-2">
            <Counts title="Qualification des séquences" rows={x.byQualification} labels={q} />
            <Counts title="Moment du jeu" rows={x.byMoment} labels={{ ...MOMENT_LABELS, sans_moment: "Non précisé" }} />
            <Counts title="Portée" rows={x.byScope} labels={CLIP_SCOPE_LABELS} />
            <Counts title="Type de vidéo" rows={x.byKind} labels={VIDEO_KIND_LABELS} />
          </div>
          <Counts title="Playlists par usage" rows={x.byPurpose} labels={PLAYLIST_PURPOSE_LABELS} />
          {x.topPlayers.length ? (
            <table className="mb-2">
              <thead><tr><th>Joueuses les plus citées</th><th style={{ width: 80 }}>Séquences</th><th style={{ width: 80 }}>Partagées</th></tr></thead>
              <tbody>{x.topPlayers.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.n}</td><td>{p.shared}</td></tr>)}</tbody>
            </table>
          ) : null}
        </>
      ) : <Empty>Aucune activité vidéo sur la période.</Empty>}
    </>
  );
}

function Tactics({ x }: { x: TacticsBilan }) {
  const t = x.team;
  return (
    <>
      <H>Performance collective</H>
      {!x.reference ? <Empty>Aucun projet de jeu publié : les indices collectifs ne sont pas calculés.</Empty> : (
        <>
          <KV rows={[
            ["Évaluations collectives validées", `${x.evaluations.total} · ${x.evaluations.match} en match, ${x.evaluations.training} à l'entraînement`],
            ["IPC · performance collective", t?.ipc == null ? `Données insuffisantes (seuil ${x.min})` : `${f(t.ipc)} · ${levelOf(t.ipc)}`],
            ["IMP · maîtrise du projet de jeu", t?.imp == null ? "—" : `${f(t.imp)} %`],
            ["IPS · secteurs", f(t?.ips)],
            ["IPR · relations entre lignes", f(t?.ipr)],
            ["Principes évalués", t ? `${t.evaluatedPrinciples} sur ${t.totalPrinciples}` : "—"],
            ["Compacité dans la cible", t?.compactness.checked ? `${t.compactness.inTarget} mesure(s) sur ${t.compactness.checked}` : "—"],
          ]} />
          {t ? (
            <div className="grid grid-cols-2 items-start gap-2">
              <table>
                <thead><tr><th>Moment du jeu</th><th style={{ width: 60 }}>Indice</th><th style={{ width: 60 }}>Maîtrise</th></tr></thead>
                <tbody>{Object.entries(t.moments).map(([k, m]) => <tr key={k}><td>{L(MOMENT_LABELS, k)}</td><td>{f(m.index)}</td><td>{t.mastery[k as keyof typeof t.mastery] == null ? "—" : `${f(t.mastery[k as keyof typeof t.mastery])} %`}</td></tr>)}</tbody>
              </table>
              <table>
                <thead><tr><th>Secteur / relation</th><th style={{ width: 60 }}>Indice</th></tr></thead>
                <tbody>
                  {Object.entries(t.sectors).filter(([, s]) => s.n).map(([k, s]) => <tr key={k}><td>{L(SECTOR_LABELS, k)}</td><td>{f(s.index)}</td></tr>)}
                  {Object.entries(t.relations).filter(([, s]) => s.n).map(([k, s]) => <tr key={k}><td>{L(RELATION_LABELS, k)}</td><td>{f(s.index)}</td></tr>)}
                  {!Object.values(t.sectors).some((s) => s.n) && !Object.values(t.relations).some((s) => s.n) ? <tr><td colSpan={2}>Non évalué</td></tr> : null}
                </tbody>
              </table>
            </div>
          ) : null}
          {t ? (() => {
            const ev = t.principles.filter((p) => p.mean != null).sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0));
            if (ev.length < 2) return null;
            return (
              <div className="mt-2 grid grid-cols-2 items-start gap-2">
                <table><thead><tr><th colSpan={2}>Principes les mieux maîtrisés</th></tr></thead><tbody>{ev.slice(0, 4).map((p) => <tr key={p.code}><td>{p.label}</td><td style={{ width: 50 }}>{f(p.mean)}</td></tr>)}</tbody></table>
                <table><thead><tr><th colSpan={2}>Principes à travailler</th></tr></thead><tbody>{ev.slice(-4).reverse().map((p) => <tr key={p.code}><td>{p.label}</td><td style={{ width: 50 }}>{f(p.mean)}</td></tr>)}</tbody></table>
              </div>
            );
          })() : null}
        </>
      )}
      <H>Systèmes utilisés en match</H>
      {x.systems.length ? (
        <table className="mb-2">
          <thead><tr><th>Système</th><th style={{ width: 70 }}>Matchs</th><th style={{ width: 160 }}>Bilan</th></tr></thead>
          <tbody>{x.systems.map((s) => <tr key={s.system}><td>{s.system}</td><td>{s.n}</td><td>{s.won} V · {s.drawn} N · {s.lost} D</td></tr>)}</tbody>
        </table>
      ) : <Empty>Aucune composition officielle sur la période.</Empty>}
      <H>Coups de pied arrêtés et adversaires</H>
      <Counts title="Combinaisons de CPA actives" rows={x.setPieces} labels={SET_PIECE_LABELS} />
      <p className="text-xs">Observations d&apos;adversaires sur la période : {x.scouting}.</p>
    </>
  );
}

function Players({ x }: { x: PlayersBilan }) {
  return (
    <>
      <H>Tableau de l&apos;effectif</H>
      <table className="mb-2" style={{ fontSize: 10 }}>
        <thead>
          <tr>
            <th>Joueuse</th><th>Poste</th><th title="Matchs joués">MJ</th><th title="Titularisations">Tit.</th><th>Min.</th><th>Buts</th><th title="Passes décisives">PD</th><th title="Cartons jaunes / rouges">CJ/CR</th>
            {x.attendanceShown ? <th title="Présence à l'entraînement">Prés.</th> : null}
            <th>IPI</th>
            {x.loadShown ? <th title="Charge moyenne par semaine (sRPE, UA)">Charge/sem.</th> : null}
            {x.availabilityShown ? <th title="Jours indisponible sur la période">J. indispo</th> : null}
          </tr>
        </thead>
        <tbody>
          {x.rows.map((r) => (
            <tr key={r.id}>
              <td>{r.shirt ? `${r.shirt}. ` : ""}{r.name}</td><td>{r.position ?? "—"}</td><td>{r.played}</td><td>{r.starts}</td><td>{r.minutes}</td><td>{r.goals}</td><td>{r.assists}</td><td>{r.yellow}/{r.red}</td>
              {x.attendanceShown ? <td>{r.attendance == null ? "—" : `${Math.round(r.attendance)} %`}</td> : null}
              <td>{f(r.ipi)}</td>
              {x.loadShown ? <td>{r.weeklyLoad ?? "—"}</td> : null}
              {x.availabilityShown ? <td>{r.daysOut || "—"}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-[#667]">{x.played} match(s) joué(s) sur la période. Minutes calculées depuis les compositions officielles et les remplacements{x.missing ? ` (${x.missing} match(s) sans composition officielle non comptés)` : ""}. IPI publié seulement au-delà du seuil d&apos;observations. Le détail de chaque joueuse est dans son rapport individuel.</p>
    </>
  );
}

function General({ x }: { x: GeneralBilan }) {
  const c = x.competition;
  const rows: [string, React.ReactNode][] = [];
  if (c) {
    const r = c.record;
    rows.push(["Compétition", `${r.played} match(s) · ${r.won} V, ${r.drawn} N, ${r.lost} D · ${r.gf}-${r.ga} · ${r.points} pts${c.standing ? ` · ${c.standing.position}e sur ${c.standing.teams}` : ""}`]);
    if (c.scorers[0]) rows.push(["Meilleure buteuse", `${c.scorers[0].p.name} (${c.scorers[0].s.goals})`]);
  }
  if (x.coach?.planning) rows.push(["Entraînement", `${x.coach.sessions.total} séance(s) · présence ${x.coach.attendance.rate == null ? "non renseignée" : `${f(x.coach.attendance.rate)} %`}`]);
  if (x.performance?.indices) rows.push(["IPI moyen de l'effectif", x.performance.indices.ipi == null ? "Données insuffisantes" : `${f(x.performance.indices.ipi)} · ${levelOf(x.performance.indices.ipi)}`]);
  if (x.tactics?.reference) rows.push(["IPC · IMP", `${x.tactics.team?.ipc == null ? "Données insuffisantes" : f(x.tactics.team.ipc)} · ${x.tactics.team?.imp == null ? "—" : `${f(x.tactics.team.imp)} %`}`]);
  if (x.performance?.science) {
    const s = x.performance.science;
    rows.push(["Charge hebdomadaire moyenne", s.load.weeklyPerPlayer == null ? "Aucune charge saisie" : `${s.load.weeklyPerPlayer} UA par joueuse`]);
    if (s.gps.records) rows.push(["GPS", `${s.gps.sessions} session(s) · ${f(s.gps.distance, " m")} en moyenne · Vmax ${f(s.gps.vmax, " km/h")}`]);
  }
  if (x.medical) rows.push(["Médical", `${x.medical.fresh} nouvelle(s) blessure(s) · ${x.medical.daysLost} jour(s) d'absence · ${x.medical.ongoing} en cours`]);
  if (x.video) rows.push(["Analyse vidéo", `${x.video.videos} vidéo(s) · ${x.video.clips} séquence(s) · ${x.video.shared} partagée(s) aux joueuses`]);
  return (
    <>
      <H>Chiffres clés</H>
      {rows.length ? <KV rows={rows} /> : <Empty>Aucune donnée accessible.</Empty>}
      <H>Synthèse par domaine</H>
      <table className="mb-2">
        <thead><tr><th style={{ width: "24%" }}>Bilan</th><th>Synthèse du staff</th></tr></thead>
        <tbody>
          {x.syntheses.map(({ domain, review }) => (
            <tr key={domain}>
              <th>{DOMAIN_META[domain].label}</th>
              <td className="whitespace-pre-line">
                {review?.summary ? review.summary : <span className="italic text-[#667]">Non commenté</span>}
                {review?.priorities ? <><br /><b>Axes prioritaires :</b> {review.priorities}</> : null}
                {review ? <span className="block text-[9px] text-[#667]">{review.status === "valide" ? `Validé le ${d(review.validated_at)}` : "Brouillon"}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-[#667]">Le détail de chaque domaine figure dans son bilan. Seuls les domaines auxquels votre rôle donne accès apparaissent.</p>
    </>
  );
}

export function BilanBody({ bilan }: { bilan: BilanData }) {
  switch (bilan.domain) {
    case "general": return <General x={bilan.data} />;
    case "competition": return <Competition x={bilan.data} />;
    case "coach": return <Coach x={bilan.data} />;
    case "performance": return <Performance x={bilan.data} />;
    case "medical": return <Medical x={bilan.data} />;
    case "video": return <Video x={bilan.data} />;
    case "tactique": return <Tactics x={bilan.data} />;
    case "joueuses": return <Players x={bilan.data} />;
  }
}

/** Commentaire du staff (ou cadre vide à remplir à la main). */
export function ReviewBlock({ review }: { review: Review | undefined }) {
  const has = review && (review.summary || review.strengths || review.priorities);
  return (
    <section className="mt-5 text-sm" style={{ breakInside: "avoid" }}>
      <H>Commentaire du staff</H>
      {has ? (
        <>
          <table>
            <tbody>
              {review.summary ? <tr><th style={{ width: "24%" }}>Synthèse</th><td className="whitespace-pre-line">{review.summary}</td></tr> : null}
              {review.strengths ? <tr><th>Points forts</th><td className="whitespace-pre-line">{review.strengths}</td></tr> : null}
              {review.priorities ? <tr><th>Axes prioritaires</th><td className="whitespace-pre-line">{review.priorities}</td></tr> : null}
            </tbody>
          </table>
          <p className="mt-1 text-[10px] text-[#667]">{review.status === "valide" ? `Bilan validé le ${d(review.validated_at)}` : "Brouillon"}{review.author ? ` · ${review.author}` : ""}</p>
        </>
      ) : <div className="h-28 rounded border border-dashed" />}
    </section>
  );
}

export function periodReference(p: BilanPeriod) {
  return `Du ${d(p.from)} au ${d(p.to)}`;
}
