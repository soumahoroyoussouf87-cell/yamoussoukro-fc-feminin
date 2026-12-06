"use client";

import { useCallback, useRef, useState } from "react";
import type { RoadmapDesign, RoadmapInfo, RoadmapItem } from "@/lib/roadmap/model";

export type RoadmapDoc = { title: string; info: RoadmapInfo; items: RoadmapItem[]; design: RoadmapDesign };

/**
 * État de la feuille de route avec historique (annuler / rétablir).
 * Les modifications rapprochées d'un même réglage (glissement, curseur, frappe)
 * sont regroupées en une seule étape d'historique grâce à « key ».
 */
export function useDocHistory(initial: RoadmapDoc) {
  const [doc, setDoc] = useState(initial);
  const current = useRef(initial);
  const past = useRef<RoadmapDoc[]>([]);
  const future = useRef<RoadmapDoc[]>([]);
  const last = useRef<{ key: string; at: number } | null>(null);
  const [counts, setCounts] = useState({ past: 0, future: 0 });
  const sync = () => setCounts({ past: past.current.length, future: future.current.length });

  const update = useCallback((fn: (d: RoadmapDoc) => RoadmapDoc, key?: string) => {
    const prev = current.current;
    const next = fn(prev);
    if (next === prev) return;
    const now = Date.now();
    const merge = !!key && last.current?.key === key && now - last.current.at < 900;
    if (!merge) {
      past.current.push(prev);
      if (past.current.length > 100) past.current.shift();
    }
    future.current = [];
    last.current = key ? { key, at: now } : null;
    current.current = next;
    setDoc(next);
    sync();
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(current.current);
    current.current = prev;
    last.current = null;
    setDoc(prev);
    sync();
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    current.current = next;
    last.current = null;
    setDoc(next);
    sync();
  }, []);

  /** Coupe le regroupement (fin d'un glissement, par exemple). */
  const seal = useCallback(() => { last.current = null; }, []);

  return { doc, update, undo, redo, seal, canUndo: counts.past > 0, canRedo: counts.future > 0 };
}
