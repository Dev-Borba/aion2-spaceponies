"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { dictionaries, defaultLocale, LOCALE_COOKIE, locales, type DictKey, type Locale } from "@/i18n/dictionaries";

type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: (k: DictKey | string) => string };
const LocaleContext = createContext<Ctx | null>(null);

function readCookie(): Locale | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]+)`));
  const v = m ? decodeURIComponent(m[1]) : null;
  return v && (locales as readonly string[]).includes(v) ? (v as Locale) : null;
}

/**
 * Locale no cliente (cookie). As páginas são geradas estaticamente em pt-BR (idioma principal)
 * e os componentes de interface trocam de idioma sem recarregar. Para tradução completa do
 * conteúdo, basta adicionar chaves em src/i18n/dictionaries.ts.
 */
export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(defaultLocale);

  useEffect(() => {
    const saved = readCookie();
    if (saved && saved !== defaultLocale) setLocaleState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(l)}; path=/; max-age=31536000; samesite=lax`;
    setLocaleState(l);
  }, []);

  const value = useMemo<Ctx>(() => {
    const dict = dictionaries[locale] as Record<string, string>;
    const fallback = dictionaries[defaultLocale] as Record<string, string>;
    return { locale, setLocale, t: (k) => dict[k] ?? fallback[k] ?? k };
  }, [locale, setLocale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used within LocaleProvider");
  return ctx;
}
