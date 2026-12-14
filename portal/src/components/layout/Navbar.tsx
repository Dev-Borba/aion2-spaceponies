"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe, LayoutDashboard, LogIn, Menu, Plus, X } from "lucide-react";
import { mainNav, site, type NavItem } from "@/lib/site";
import { cn } from "@/lib/cn";
import { useLocale } from "@/components/providers/LocaleProvider";
import { locales, type Locale } from "@/i18n/dictionaries";
import { Wordmark } from "@/components/ui/Wordmark";

type SessionUser = { id: string; username: string; avatar: string | null };

function useSession() {
  const [user, setUser] = useState<SessionUser | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setUser(d?.user ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return user;
}

function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useLocale();
  return (
    <div role="group" aria-label={t("lang.label")} className="flex items-center gap-1 font-mono text-[11px] tracking-[0.18em]">
      {!compact && <Globe className="mr-1 h-3.5 w-3.5 text-fog" aria-hidden />}
      {locales.map((l: Locale) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          aria-pressed={locale === l}
          className={cn("px-1.5 py-1 uppercase transition-colors", locale === l ? "text-antenna" : "text-dim hover:text-mist")}
        >
          {l === "pt-BR" ? "PT" : "EN"}
        </button>
      ))}
    </div>
  );
}

export function AddMabelButton({ className }: { className?: string }) {
  const { t } = useLocale();
  const enabled = Boolean(site.inviteUrl);
  return (
    <a
      href={enabled ? site.inviteUrl : undefined}
      target="_blank"
      rel="noopener noreferrer"
      aria-disabled={!enabled}
      title={enabled ? undefined : t("cta.add.soon")}
      className={cn("btn btn-primary", className)}
    >
      <Plus className="h-4 w-4" aria-hidden />
      {enabled ? t("cta.add") : t("cta.add.soon")}
    </a>
  );
}

export function Navbar() {
  const { t } = useLocale();
  const pathname = usePathname();
  const user = useSession();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(null);
    setMobile(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        setMobile(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    document.documentElement.style.overflow = mobile ? "hidden" : "";
  }, [mobile]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href.split("#")[0]));
  const isActiveItem = (item: NavItem) => isActive(item.href) || Boolean(item.children?.some((c) => isActive(c.href)));

  return (
    <header
      ref={navRef}
      className={cn(
        "fixed inset-x-0 top-0 z-50 h-[var(--nav-h)] transition-[background-color,border-color,backdrop-filter] duration-500",
        scrolled || mobile ? "border-b border-tide/60 bg-abyss/88 backdrop-blur-md" : "border-b border-transparent bg-gradient-to-b from-abyss/70 to-transparent",
      )}
    >
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-lime focus:px-3 focus:py-2 focus:text-abyss">
        Pular para o conteúdo
      </a>
      <nav aria-label="Principal" className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-5 md:px-8">
        <Link href="/" className="block transition-transform duration-300 hover:scale-[1.03]" aria-label="MABEL — início">
          <Wordmark className="text-[1.9rem]" />
        </Link>

        <ul className="hidden items-center gap-1 xl:flex">
          {mainNav.map((item) => (
            <li key={item.labelKey} className="relative" onMouseEnter={() => item.children && setOpen(item.labelKey)} onMouseLeave={() => item.children && setOpen(null)}>
              {item.children ? (
                <>
                  <button
                    type="button"
                    aria-expanded={open === item.labelKey}
                    aria-haspopup="true"
                    onClick={() => setOpen(open === item.labelKey ? null : item.labelKey)}
                    className={cn("flex items-center gap-1 px-3 py-2 text-sm transition-colors", isActiveItem(item) ? "text-ember" : "text-mist/80 hover:text-mist")}
                  >
                    {t(item.labelKey)}
                    <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open === item.labelKey && "rotate-180")} aria-hidden />
                  </button>
                  <div className={cn("absolute left-0 top-full pt-2 transition-all duration-300", open === item.labelKey ? "visible translate-y-0 opacity-100" : "invisible -translate-y-1 opacity-0")}>
                    <ul className="frame w-72 bg-night/95 p-2 shadow-2xl shadow-black/50 backdrop-blur-md">
                      {item.children.map((c) => (
                        <li key={c.href + c.labelKey}>
                          <Link href={c.href} className="block px-3 py-2.5 transition-colors hover:bg-tide/50">
                            <span className="block text-sm text-mist">{t(c.labelKey)}</span>
                            {c.descKey && <span className="block text-xs text-fog/80">{t(c.descKey)}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn("block px-3 py-2 text-sm transition-colors", isActive(item.href) ? "text-ember" : "text-mist/80 hover:text-mist")}
                >
                  {t(item.labelKey)}
                </Link>
              )}
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-3 xl:flex">
          <LanguageSwitch />
          {user ? (
            <Link href="/dashboard" className="btn btn-ghost">
              {user.avatar ? (
                <Image src={user.avatar} alt="" width={22} height={22} className="rounded-full" />
              ) : (
                <LayoutDashboard className="h-4 w-4" aria-hidden />
              )}
              {t("cta.dashboard")}
            </Link>
          ) : (
            <Link href="/login" className="btn btn-ghost">
              <LogIn className="h-4 w-4" aria-hidden />
              {t("cta.login")}
            </Link>
          )}
          <AddMabelButton />
        </div>

        <button
          type="button"
          className="flex h-11 w-11 items-center justify-center text-mist xl:hidden"
          aria-expanded={mobile}
          aria-controls="mobile-menu"
          aria-label={mobile ? t("cta.close") : t("cta.menu")}
          onClick={() => setMobile((v) => !v)}
        >
          {mobile ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </nav>

      <div
        id="mobile-menu"
        hidden={!mobile}
        className="fixed inset-x-0 bottom-0 top-[var(--nav-h)] overflow-y-auto bg-abyss/98 px-5 pb-10 pt-4 xl:hidden"
        data-lenis-prevent
      >
        <ul className="divide-y divide-tide/50">
          {mainNav.map((item) => (
            <li key={item.labelKey} className="py-1">
              {item.children ? (
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-display text-lg tracking-wider text-mist">
                    {t(item.labelKey)}
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <ul className="pb-3 pl-3">
                    {item.children.map((c) => (
                      <li key={c.href + c.labelKey}>
                        <Link href={c.href} className="flex min-h-11 items-center text-fog hover:text-mist">
                          {t(c.labelKey)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <Link href={item.href} className="flex min-h-12 items-center font-display text-lg tracking-wider text-mist">
                  {t(item.labelKey)}
                </Link>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-col gap-3">
          <AddMabelButton className="justify-center" />
          <Link href={user ? "/dashboard" : "/login"} className="btn btn-ghost justify-center">
            {user ? t("cta.dashboard") : t("cta.login")}
          </Link>
          <div className="mt-2 flex justify-center">
            <LanguageSwitch compact />
          </div>
        </div>
      </div>
    </header>
  );
}
