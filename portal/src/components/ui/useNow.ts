"use client";

import { useEffect, useState } from "react";

/** Relógio compartilhado (1 s). Retorna null no SSR para evitar divergência de hidratação. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useTimeZone(defaultTz: string) {
  const [tz, setTz] = useState(defaultTz);
  useEffect(() => {
    const saved = localStorage.getItem("mabel_tz");
    if (saved) setTz(saved);
    else {
      try {
        setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || defaultTz);
      } catch {}
    }
  }, [defaultTz]);
  const update = (v: string) => {
    setTz(v);
    localStorage.setItem("mabel_tz", v);
  };
  return [tz, update] as const;
}

/** Fusos brasileiros → servidor da América do Sul; demais → Global . */
const BR_TZ = /^America\/(Sao_Paulo|Fortaleza|Recife|Bahia|Belem|Maceio|Araguaina|Cuiaba|Campo_Grande|Manaus|Porto_Velho|Boa_Vista|Rio_Branco|Santarem|Eirunepe|Noronha)$/;

/** Servidor escolhido (SA | GLOBAL), lembrado entre páginas. */
export function useRegion<T extends string>(defaultRegion: T, valid: readonly T[]) {
  const [region, setRegion] = useState<T>(defaultRegion);
  useEffect(() => {
    const saved = localStorage.getItem("mabel_region") as T | null;
    if (saved && valid.includes(saved)) return setRegion(saved);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const guess = (BR_TZ.test(tz) ? "SA" : "GLOBAL") as T;
      if (valid.includes(guess)) setRegion(guess);
    } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (v: T) => {
    setRegion(v);
    localStorage.setItem("mabel_region", v);
  };
  return [region, update] as const;
}
