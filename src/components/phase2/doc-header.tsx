/* eslint-disable @next/next/no-img-element */
/** En-tête institutionnel des documents officiels (logo officiel non retouché). */
export function DocHeader({ title, subtitle, reference, compact = false }: { title: string; subtitle?: string; reference?: string; compact?: boolean }) {
  return (
    <header className={compact ? "mb-3 flex items-center gap-3 border-b-4 border-[#ff0068] pb-2" : "mb-5 flex items-center gap-4 border-b-4 border-[#ff0068] pb-3"}>
      <img src="/brand/logo-officiel-yfc.png" alt="Logo officiel du Yamoussoukro FC Féminin" className={compact ? "h-16 w-auto" : "h-20 w-auto"} />
      <div className="flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#d1005a]">Yamoussoukro FC Féminin · Centre de Haute Performance</p>
        <h1 className={`font-display ${compact ? "text-2xl" : "text-3xl"} font-extrabold uppercase leading-tight text-[#07162E]`}>{title}</h1>
        {subtitle ? <p className="text-sm font-semibold text-[#334]">{subtitle}</p> : null}
      </div>
      {reference ? <p className="self-start text-right text-[10px] text-[#667]">{reference}</p> : null}
    </header>
  );
}

export function DocFooter({ note, compact = false }: { note?: string; compact?: boolean }) {
  return (
    <footer className={`${compact ? "mt-3 pt-1" : "mt-8 pt-2"} border-t text-center text-[9px] text-[#667]`}>
      {note ?? "Document interne — Yamoussoukro FC Féminin."} Édité le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(new Date())}.
    </footer>
  );
}
