/**
 * Icônes des événements de match, en SVG intégré (rendu identique à l'écran,
 * à l'impression et dans les exports JPEG/PNG, sans dépendre des émojis du système).
 */

function Ball({ ring }: { ring?: string }) {
  return (
    <>
      {ring ? <circle cx="12" cy="12" r="11.5" fill={ring} /> : null}
      <circle cx="12" cy="12" r={ring ? 8.5 : 10.5} fill="#fff" stroke="#111" strokeWidth="1.4" />
      <g transform={ring ? "translate(12 12) scale(0.8) translate(-12 -12)" : undefined}>
        <polygon points="12,8.2 15.6,10.8 14.2,15 9.8,15 8.4,10.8" fill="#111" />
        <path d="M12 8.2V3.2M15.6 10.8l4.6-1.6M14.2 15l2.8 4.1M9.8 15 7 19.1M8.4 10.8 3.8 9.2" stroke="#111" strokeWidth="1.2" />
      </g>
    </>
  );
}

const Card = ({ color }: { color: string }) => <rect x="6" y="3" width="12" height="18" rx="1.8" fill={color} stroke="#0003" strokeWidth="0.8" transform="rotate(8 12 12)" />;

const ICONS: Record<string, React.ReactNode> = {
  but: <Ball ring="#0a7a3c" />,
  csc_pour: <Ball ring="#0a7a3c" />,
  but_adverse: <Ball ring="#b00020" />,
  csc_contre: <Ball ring="#b00020" />,
  penalty_manque: (
    <>
      <Ball />
      <path d="M4 4l16 16M20 4 4 20" stroke="#b00020" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  carton_jaune: <Card color="#f5c400" />,
  carton_rouge: <Card color="#d50000" />,
  remplacement: (
    <>
      <path d="M8 21V6M3.5 10.5 8 6l4.5 4.5" fill="none" stroke="#0a7a3c" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 3v15M11.5 13.5 16 18l4.5-4.5" fill="none" stroke="#d50000" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  changement_tactique: (
    <>
      <rect x="2" y="2" width="20" height="20" rx="3" fill="#1d4ed8" />
      <circle cx="7" cy="16" r="2.3" fill="none" stroke="#fff" strokeWidth="1.6" />
      <path d="M14.5 5.5l4 4M18.5 5.5l-4 4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9 14c2-1 4-3 5-6" fill="none" stroke="#fff" strokeWidth="1.4" strokeDasharray="2 1.6" />
    </>
  ),
  blessure: (
    <>
      <rect x="2" y="2" width="20" height="20" rx="4" fill="#fff" stroke="#d50000" strokeWidth="1.6" />
      <path d="M12 6v12M6 12h12" stroke="#d50000" strokeWidth="4" />
    </>
  ),
  observation: (
    <>
      <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#64748b" />
      <path d="M7 9h10M7 12.5h7" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
};

export function EventIcon({ type, size = 18, title }: { type: string; size?: number; title?: string }) {
  const icon = ICONS[type];
  if (!icon) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="inline-block shrink-0 align-middle" role="img" aria-label={title ?? type}>
      {title ? <title>{title}</title> : null}
      {icon}
    </svg>
  );
}
