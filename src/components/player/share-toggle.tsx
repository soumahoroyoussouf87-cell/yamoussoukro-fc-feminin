"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Interrupteur « partagé avec la joueuse » : le staff décide ce qui apparaît dans l'espace joueuse. */
export function ShareToggle({ shared, onChange, label, disabled }: {
  shared: boolean; onChange: (next: boolean) => Promise<{ ok?: boolean; error?: string }>; label: string; disabled?: boolean;
}) {
  const [value, setValue] = useState(shared);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col gap-0.5">
      <button type="button" role="switch" aria-checked={value} aria-label={label} disabled={disabled || pending}
        onClick={() => start(async () => {
          setError(null);
          const r = await onChange(!value);
          if (r.error) setError(r.error); else setValue(!value);
        })}
        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-60 ${value ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}>
        {value ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
        {pending ? "…" : value ? "Visible par la joueuse" : "Non partagé"}
      </button>
      {error ? <span role="alert" className="text-xs text-destructive">{error}</span> : null}
    </span>
  );
}
