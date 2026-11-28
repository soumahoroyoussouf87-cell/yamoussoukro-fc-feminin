/** Graphiques de charge (SVG, sans JavaScript côté client). Une seule série par graphique. */

const fr = (n: number) => n.toLocaleString("fr-FR");
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

/** Barres verticales : une barre par période, valeur en UA, `null` = pas de données. */
export function LoadBars({ data, label, highlightLast = true }: {
  data: { key: string; label: string; value: number | null; detail?: string }[]; label: string; highlightLast?: boolean;
}) {
  const W = 640;
  const H = 200;
  const pad = { l: 44, r: 8, t: 14, b: 26 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.value ?? 0)));
  const bw = (W - pad.l - pad.r) / Math.max(1, data.length);
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / max;
  const ticks = [0, max / 2, max];
  if (!data.some((d) => d.value)) return <p className="text-sm text-muted-foreground">Aucune charge saisie sur la période.</p>;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label} : ${data.map((d) => `${d.label} ${d.value == null ? "pas de données" : `${fr(d.value)} UA`}`).join(", ")}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-border" strokeWidth={0.8} />
            <text x={pad.l - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={10} className="fill-muted-foreground">{fr(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const v = d.value ?? 0;
          const last = highlightLast && i === data.length - 1;
          const bx = pad.l + i * bw + bw * 0.18;
          const w = bw * 0.64;
          return (
            <g key={d.key}>
              <title>{`${d.label} : ${d.value == null ? "pas de données" : `${fr(v)} UA`}${d.detail ? ` · ${d.detail}` : ""}`}</title>
              {d.value != null && v > 0 ? (
                <rect x={bx} y={y(v)} width={w} height={Math.max(1, H - pad.b - y(v))} rx={Math.min(4, w / 3)}
                  fill={last ? "var(--color-fuchsia)" : "var(--color-primary)"} opacity={last ? 1 : 0.5} />
              ) : null}
              {data.length <= 14 || i % Math.ceil(data.length / 14) === 0 ? (
                <text x={bx + w / 2} y={H - 9} textAnchor="middle" fontSize={10} className="fill-muted-foreground">{d.label}</text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  );
}

export const weekLabel = (monday: string) => ddmm(monday);
export const dayLabel = ddmm;
