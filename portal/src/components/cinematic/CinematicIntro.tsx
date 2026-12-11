"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bell, CalendarClock, LayoutDashboard, Shield, Swords, ChevronsDown } from "lucide-react";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { useLocale } from "@/components/providers/LocaleProvider";
import { useLenis } from "@/components/providers/SmoothScroll";
import { features } from "@/content/features";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Wordmark } from "@/components/ui/Wordmark";
import { cn } from "@/lib/cn";
import { INTRO_MEDIA, useScrubMedia, type ScrubStrategy } from "./useScrubMedia";
import { HudRings } from "./HudRings";
import { Starfield } from "./Starfield";
import { StageProgress, STAGES } from "./StageProgress";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const featureIcons = { bell: Bell, calendar: CalendarClock, swords: Swords, layout: LayoutDashboard, shield: Shield } as const;
const reel = features.slice(0, 5);

/** Pontos (em unidades da timeline, total = 10) que delimitam cada etapa. */
const T = { videoEnd: 4, mabelIn: 3.4, mabelHold: 5.8, worldIn: 5.8, featuresIn: 7.6, featuresEnd: 9.6, end: 10 };

type Media = { strategy: ScrubStrategy; variant: "desktop" | "mobile" };

function pickMedia(): Media {
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  // Desktop: sequência de frames em canvas (scrub mais suave em todos os navegadores).
  // Mobile/economia de dados: um único MP4 all-intra (menos requisições) via currentTime.
  if (mobile || conn?.saveData) return { strategy: "video", variant: "mobile" };
  return { strategy: "frames", variant: "desktop" };
}

export function CinematicIntro() {
  const { t } = useLocale();
  const lenis = useLenis();
  const root = useRef<HTMLElement>(null);
  const cooldown = useRef<HTMLOListElement>(null);
  const [media, setMedia] = useState<Media | null>(null);
  const [reduced, setReduced] = useState(false);
  const [stage, setStage] = useState(0);
  const [active, setActive] = useState(0);
  const bar = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setMedia(pickMedia());
  }, []);

  const { canvasRef, videoRef, render, ready } = useScrubMedia(media?.strategy ?? null, media?.variant ?? "desktop");

  useIsoLayoutEffect(() => {
    if (!media || reduced || !root.current) return;
    const el = root.current;
    const q = gsap.utils.selector(el);
    const mm = gsap.matchMedia();

    mm.add({ desktop: "(min-width: 768px)", mobile: "(max-width: 767px)" }, (ctx) => {
      const { desktop } = ctx.conditions as { desktop: boolean };
      const chars = q("[data-title] [data-char]");
      const flourish = q("[data-title] [data-flourish] path");
      const star = q("[data-title] [data-star]");
      const proxy = { frame: 0 };

      gsap.set(q("[data-stage='mabel']"), { clipPath: "circle(0% at 50% 55%)" });
      gsap.set(q("[data-stage='world']"), { clipPath: "inset(100% 0% 0% 0%)" });
      gsap.set(q("[data-figure]"), { autoAlpha: 0, scale: 0.82, yPercent: 8, filter: desktop ? "brightness(0) saturate(0)" : "none" });
      gsap.set(chars, { yPercent: 120 });
      gsap.set(star, { scale: 0, rotate: -90, autoAlpha: 0, transformOrigin: "50% 50%" });
      gsap.set(flourish, { strokeDasharray: 600, strokeDashoffset: 600, opacity: 0 });
      gsap.set(q("[data-mabel-copy] > *:not([data-title-wrap])"), { autoAlpha: 0, y: 24 });
      gsap.set(q("[data-rings]"), { autoAlpha: 0, scale: 0.6, rotate: -40 });
      gsap.set(q("[data-world-copy] > *"), { autoAlpha: 0, y: 40 });
      gsap.set(q("[data-hotbar]"), { autoAlpha: 0, y: 40 });
      gsap.set(q("[data-sky]"), { yPercent: 12, scale: 1.12 });
      gsap.set(q("[data-ridge]"), { yPercent: 38 });
      gsap.set(q("[data-exit]"), { autoAlpha: 0 });
      gsap.set(q("[data-scrim]"), { autoAlpha: 0 });

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: el,
          start: "top top",
          end: desktop ? "+=640%" : "+=460%",
          pin: true,
          scrub: 0.6,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onToggle: (self) => setVisible(self.isActive),
          onUpdate: (self) => {
            const u = self.progress * T.end;
            if (bar.current) bar.current.style.transform = `scaleY(${self.progress})`;
            setStage(STAGES.findLastIndex((s) => u >= s.at));
            const local = gsap.utils.clamp(0, 0.9999, (u - T.featuresIn - 0.2) / (T.featuresEnd - T.featuresIn - 0.2));
            const idx = Math.floor(local * reel.length);
            setActive(idx);
            cooldown.current?.style.setProperty("--cd", String((local * reel.length) % 1));
          },
        },
      });

      // ── Etapa 01/02 — vídeo controlado pelo scroll + zoom progressivo
      tl.to(proxy, { frame: INTRO_MEDIA.frameCount - 1, duration: T.videoEnd, onUpdate: () => render(proxy.frame) }, 0)
        .to(q("[data-hero]"), { autoAlpha: 0, y: -60, duration: 0.8, ease: "power1.in" }, 0.1)
        .to(q("[data-scrollcue]"), { autoAlpha: 0, duration: 0.4 }, 0)
        .to(q("[data-video]"), { scale: 1.04, duration: 5, ease: "power1.inOut" }, 0)
        .to(q("[data-video-shade]"), { opacity: 0.85, duration: 1.2 }, T.mabelIn)

        // ── Etapa 03 — máscara circular revela o palco da MABEL
        .to(q("[data-stage='mabel']"), { clipPath: "circle(150% at 50% 55%)", duration: 1.4, ease: "power2.inOut" }, T.mabelIn)
        .to(q("[data-rings]"), { autoAlpha: 1, scale: 1, rotate: 0, duration: 1.6, ease: "power2.out" }, T.mabelIn + 0.3)
        .to(q("[data-figure]"), { autoAlpha: 1, scale: 1, yPercent: 0, duration: 1.4, ease: "power3.out" }, T.mabelIn + 0.4)
        .to(q("[data-figure]"), { filter: desktop ? "brightness(1) saturate(1)" : "none", duration: 1.2, ease: "power1.inOut" }, T.mabelIn + 0.5)
        .to(q("[data-glow]"), { opacity: 1, scale: 1, duration: 1.4, ease: "power2.out" }, T.mabelIn + 0.6)
        .to(chars, { yPercent: 0, stagger: 0.08, duration: 0.7, ease: "power3.out" }, T.mabelIn + 0.9)
        .to(star, { scale: 1, rotate: 0, autoAlpha: 1, duration: 0.7, ease: "back.out(1.8)" }, T.mabelIn + 0.75)
        .to(flourish, { strokeDashoffset: 0, opacity: 1, duration: 0.9, stagger: 0.1, ease: "power2.out" }, T.mabelIn + 1.2)
        .to(q("[data-mabel-copy] > *:not([data-title-wrap])"), { autoAlpha: 1, y: 0, stagger: 0.15, duration: 0.6, ease: "power2.out" }, T.mabelIn + 1.3)
        .to(q("[data-rings]"), { rotate: 30, duration: 2.4 }, T.mabelIn + 1.9)

        // ── Etapa 04 — mudança de cenário: o mundo sobe por trás, MABEL vira companheira
        .to(q("[data-mabel-copy]"), { autoAlpha: 0, y: -50, duration: 0.6, ease: "power1.in" }, T.worldIn)
        .to(q("[data-rings]"), { autoAlpha: 0, scale: 1.6, duration: 0.9, ease: "power1.in" }, T.worldIn)
        .to(q("[data-stage='world']"), { clipPath: "inset(0% 0% 0% 0%)", duration: 1.2, ease: "power2.inOut" }, T.worldIn + 0.1)
        .to(q("[data-sky]"), { yPercent: 0, scale: 1, duration: 2.2, ease: "power2.out" }, T.worldIn + 0.1)
        .to(q("[data-ridge]"), { yPercent: 0, duration: 2.0, ease: "power3.out" }, T.worldIn + 0.1)
        .to(q("[data-glow]"), { opacity: 0, duration: 0.8 }, T.worldIn + 0.2)
        .to(
          q("[data-figure]"),
          desktop
            ? { xPercent: 14, yPercent: -4, scale: 0.66, duration: 1.4, ease: "power2.inOut" }
            : { autoAlpha: 0, scale: 0.7, yPercent: 30, duration: 0.9, ease: "power2.in" },
          T.worldIn + 0.1,
        )
        .to(q("[data-world-copy] > *"), { autoAlpha: 1, y: 0, stagger: 0.12, duration: 0.6, ease: "power2.out" }, T.worldIn + 0.9)

        // ── Etapa 05 — ferramentas (hotbar estilo MMORPG)
        .to(q("[data-world-copy]"), { autoAlpha: 0, y: -80, duration: 0.6, ease: "power2.in" }, T.featuresIn - 0.3)
        .to(q("[data-hotbar]"), { autoAlpha: 1, y: 0, duration: 0.5, ease: "power2.out" }, T.featuresIn)
        .to(q("[data-sky]"), { scale: 1.06, yPercent: -4, duration: T.featuresEnd - T.featuresIn }, T.featuresIn)
        .to(q("[data-ridge]"), { yPercent: -3, duration: T.featuresEnd - T.featuresIn }, T.featuresIn)
        .to(q("[data-scrim]"), { autoAlpha: 1, duration: 0.5 }, T.featuresIn - 0.1)
        .to(
          q("[data-figure]"),
          desktop
            ? { xPercent: -6, yPercent: -8, scale: 0.74, rotate: -3, duration: T.featuresEnd - T.featuresIn, ease: "sine.inOut" }
            : { duration: 0.01 },
          T.featuresIn,
        )

        // ── Etapa 06 — dissolve para o portal
        .to(q("[data-exit]"), { autoAlpha: 1, duration: T.end - T.featuresEnd, ease: "power1.in" }, T.featuresEnd);

      // Mobile: o botão "pular" sai de cena para não disputar espaço com a hotbar
      if (!desktop) tl.to(q("[data-skip]"), { autoAlpha: 0, duration: 0.3 }, T.featuresIn - 0.4);

      // Parallax de estrelas independente (camada mais distante)
      gsap.to(q("[data-stars]"), {
        yPercent: -18,
        ease: "none",
        scrollTrigger: { trigger: el, start: "top top", end: desktop ? "+=640%" : "+=460%", scrub: true },
      });

    });

    return () => mm.revert();
  }, [media, reduced, render]);

  const skip = () => {
    const target = document.getElementById("portal");
    if (!target) return;
    if (lenis) lenis.scrollTo(target, { offset: 0, duration: 1.6 });
    else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  };

  const activeFeature = reel[active] ?? reel[0];

  if (reduced) return <StaticIntro />;

  return (
    <>
      <StageProgress stage={stage} barRef={bar} visible={visible} label={t("progress.label")} />
      <section ref={root} aria-label="Introdução cinematográfica" className="relative h-[100svh] w-full overflow-hidden bg-abyss">
        {/* ───────── Etapas 01/02 — vídeo ───────── */}
        <div data-video className="absolute inset-0 will-change-transform">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={INTRO_MEDIA.poster} alt="" fetchPriority="high" className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-700", ready && "opacity-0")} />
          {media?.strategy === "frames" && <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />}
          {media?.strategy === "video" && (
            <video
              ref={videoRef}
              src={INTRO_MEDIA.video[media.variant]}
              poster={INTRO_MEDIA.poster}
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              className="absolute inset-0 h-full w-full object-cover"
              aria-hidden
            />
          )}
          <div data-video-shade className="absolute inset-0 bg-abyss opacity-0" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(4,20,26,0.75)_100%)]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-abyss/90 to-transparent" />
        </div>

        {/* Etapa 01 — identidade sobre o vídeo */}
        <div data-hero className="absolute inset-0 flex flex-col justify-end px-5 pb-32 md:px-12 md:pb-36">
          <p className="hud-label mb-4 flex items-center gap-3">
            <span className="h-px w-10 bg-gold/70" aria-hidden />
            {t("hero.kicker")}
          </p>
          <h1 className="text-[clamp(3.5rem,11vw,9rem)]">
            <Wordmark />
          </h1>
          <p className="mt-4 max-w-md text-base text-fog md:text-lg">{t("mabel.subtitle")}</p>
        </div>

        <div data-scrollcue className="absolute bottom-8 left-5 flex flex-col items-start gap-3 md:left-1/2 md:-translate-x-1/2 md:items-center">
          <span className="hud-label">{t("hero.scroll")}</span>
          <span className="relative block h-12 w-px overflow-hidden bg-mist/20" aria-hidden>
            <span className="absolute inset-x-0 top-0 h-1/3 bg-antenna animate-[scroll-cue_1.8s_var(--ease-cine)_infinite]" />
          </span>
        </div>

        <button type="button" data-skip onClick={skip} className="absolute bottom-8 right-5 z-20 flex min-h-11 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-fog transition-colors hover:text-ember md:right-12">
          {t("hero.skip")}
          <ChevronsDown className="h-4 w-4" aria-hidden />
        </button>

        {/* ───────── Etapa 03 — palco da MABEL ───────── */}
        <div data-stage="mabel" className="absolute inset-0 will-change-[clip-path]" style={{ clipPath: "circle(0% at 50% 55%)" }}>
          {/* continuidade: último frame do vídeo, desfocado, como cenário */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={INTRO_MEDIA.lastFrame} alt="" loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_68%_55%,rgba(19,67,77,0.55),rgba(4,20,26,0.96)_70%)]" />
          <div className="absolute inset-0 grain" />
          <div data-rings className="absolute left-1/2 top-[55%] aspect-square w-[min(120vw,92svh)] -translate-x-1/2 -translate-y-1/2 md:left-[66%] md:w-[min(70vw,98svh)]">
            <HudRings />
          </div>
          <div data-mabel-copy className="absolute inset-x-0 top-[calc(var(--nav-h)+1.5rem)] px-5 md:inset-y-0 md:left-12 md:right-auto md:top-0 md:flex md:w-[44%] md:flex-col md:justify-center md:px-0">
            <p className="hud-label mb-3 md:mb-6">Etapa 03 · Companheira</p>
            <div data-title-wrap>
              <h2 data-title className="whitespace-nowrap text-[clamp(4rem,10vw,9.5rem)]">
                <Wordmark />
              </h2>
            </div>
            <p className="mt-4 font-display text-lg tracking-wide text-mist md:mt-6 md:text-2xl">{t("mabel.subtitle")}</p>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-fog md:text-base">{t("mabel.desc")}</p>
            <div className="ridge-line mt-6 hidden w-48 md:block" aria-hidden />
          </div>
        </div>

        {/* ───────── Etapa 04/05 — universo de AION 2 ───────── */}
        <div data-stage="world" className="absolute inset-0 overflow-hidden will-change-[clip-path]" style={{ clipPath: "inset(100% 0% 0% 0%)" }}>
          <div className="absolute left-1/2 top-1/2 h-[max(100svh,56.25vw)] w-[max(100vw,177.78svh)] -translate-x-1/2 -translate-y-1/2">
            <div className="absolute inset-0 bg-[linear-gradient(180deg,#0a2a31_0%,#0d3a42_55%,#082229_100%)]" />
            <picture>
              <source srcSet="/media/images/aion-bg-sky.webp" type="image/webp" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img data-sky src="/media/images/aion-bg-sky.webp" alt="" loading="lazy" className="absolute inset-x-0 top-0 h-[62.3%] w-full origin-top object-cover will-change-transform" />
            </picture>
            <div data-stars className="absolute inset-0">
              <Starfield />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              data-ridge
              src="/media/images/aion-bg-ridge.webp"
              alt=""
              loading="lazy"
              className="absolute inset-x-0 top-[57.8%] h-[42.2%] w-full object-cover will-change-transform [mask-image:linear-gradient(180deg,transparent_0%,#000_14%)]"
            />
            <div className="absolute inset-x-0 bottom-0 h-[30%] bg-gradient-to-t from-abyss via-abyss/70 to-transparent" />
          </div>
          <div className="absolute inset-0 grain" />

          <div data-world-copy className="absolute inset-x-0 top-[24%] origin-top px-5 text-center md:top-[26%]">
            <p className="hud-label mb-4">{t("world.kicker")}</p>
            <h2 className="mx-auto max-w-4xl font-display text-[clamp(2.25rem,6vw,5.5rem)] leading-[1.02] tracking-[0.04em] text-mist">{t("world.title")}</h2>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-fog md:text-base">{t("world.desc")}</p>
          </div>

          {/* Etapa 05 — véu escuro atrás do texto, para leitura sobre o brilho das montanhas */}
          <div data-scrim className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(4,20,26,0.88)_0%,rgba(4,20,26,0.6)_38%,transparent_68%),linear-gradient(0deg,rgba(4,20,26,0.85)_0%,transparent_55%)]" />

          {/* Etapa 05 — hotbar */}
          <div data-hotbar className="absolute inset-x-0 bottom-[7%] px-5 md:bottom-[9%] md:px-12">
            <div className="mx-auto max-w-3xl border border-tide/50 bg-abyss/55 p-5 backdrop-blur-md md:mr-auto md:ml-0 md:max-w-2xl md:p-7 lg:ml-[6%]">
              <p className="hud-label mb-3 text-gold">{t("features.kicker")}</p>
              <div className="min-h-[9.5rem] md:min-h-[8.5rem]" aria-live="polite">
                <div key={activeFeature.id} className="animate-[fadein_0.5s_var(--ease-cine)]">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="font-display text-2xl tracking-wide text-mist [text-shadow:0_2px_16px_rgba(4,20,26,0.9)] md:text-4xl">{activeFeature.title}</h3>
                    <StatusBadge status={activeFeature.status} />
                  </div>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-mist/90 [text-shadow:0_1px_10px_rgba(4,20,26,0.95)] md:text-[17px]">{activeFeature.description}</p>
                </div>
              </div>
              <ol ref={cooldown} className="mt-5 flex gap-2 md:gap-3" aria-label={t("features.title")}>
                {reel.map((f, i) => {
                  const Icon = featureIcons[f.icon as keyof typeof featureIcons] ?? Bell;
                  const on = i === active;
                  return (
                    <li key={f.id} className="flex flex-col items-center gap-2">
                      <span
                        className={cn(
                          "relative flex h-12 w-12 items-center justify-center border transition-all duration-500 md:h-16 md:w-16",
                          on ? "border-antenna bg-antenna/10 text-antenna shadow-[0_0_24px_-4px_rgba(246,212,42,0.55)]" : i < active ? "border-lime/50 bg-abyss/60 text-lime" : "border-tide bg-abyss/60 text-fog",
                        )}
                      >
                        <Icon className="h-5 w-5 md:h-6 md:w-6" aria-hidden />
                        {on && (
                          <span
                            className="pointer-events-none absolute inset-0"
                            style={{ background: "conic-gradient(from 0deg, rgba(4,20,26,0.55) calc(var(--cd,0) * 360deg), transparent 0)" }}
                            aria-hidden
                          />
                        )}
                        <span className="absolute -top-2 -left-2 bg-abyss px-1 font-mono text-[10px] text-fog">{i + 1}</span>
                      </span>
                      <span className={cn("hidden max-w-20 text-center text-[11px] leading-tight md:block", on ? "font-medium text-antenna" : "text-fog")}>{f.short}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>

        {/* MABEL — camada própria para atravessar os cenários */}
        <div data-glow className="pointer-events-none absolute left-1/2 top-[58%] h-[70svh] w-[70svh] -translate-x-1/2 -translate-y-1/2 scale-75 rounded-full bg-[radial-gradient(circle,rgba(168,221,92,0.28),rgba(246,212,42,0.08)_45%,transparent_70%)] opacity-0 md:left-[66%]" />
        <div className="pointer-events-none absolute inset-0 flex items-end justify-center pb-[4svh] md:justify-end md:pb-[6svh] md:pr-[12%]">
          <picture data-figure className="invisible block h-[52svh] origin-bottom opacity-0 will-change-transform md:h-[80svh]">
            <source srcSet="/media/images/mabel.avif" type="image/avif" />
            <source srcSet="/media/images/mabel.webp" type="image/webp" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/media/images/mabel.png" alt="MABEL, pônei verde-lima com crina esmeralda e antenas douradas, acenando" width={904} height={1215} className="h-full w-auto origin-bottom object-contain drop-shadow-[0_30px_60px_rgba(0,0,0,0.55)] animate-[mabel-float_5s_ease-in-out_infinite]" />
          </picture>
        </div>

        <div data-exit className="pointer-events-none absolute inset-0 bg-gradient-to-b from-abyss/40 via-abyss/80 to-abyss opacity-0" />
      </section>
    </>
  );
}

/** Versão para prefers-reduced-motion: mesma narrativa, sem pin, scrub ou parallax. */
function StaticIntro() {
  const { t } = useLocale();
  return (
    <>
      <section aria-label="Introdução" className="relative flex min-h-[100svh] items-end overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={INTRO_MEDIA.lastFrame} alt="MABEL sob o céu estrelado, cena final do vídeo de apresentação" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-abyss via-abyss/40 to-transparent" />
        <div className="relative px-5 pb-20 md:px-12">
          <p className="hud-label mb-4">{t("hero.kicker")}</p>
          <h1 className="text-[clamp(4rem,13vw,10rem)]"><Wordmark /></h1>
          <p className="mt-4 font-display text-xl text-mist">{t("mabel.subtitle")}</p>
          <p className="mt-2 max-w-md text-fog">{t("mabel.desc")}</p>
        </div>
      </section>
      <section className="relative px-5 py-20 md:px-12">
        <h2 className="font-display text-4xl text-mist">{t("world.title")}</h2>
        <p className="mt-4 max-w-xl text-fog">{t("world.desc")}</p>
        <ul className="mt-10 grid gap-6 md:grid-cols-2">
          {reel.map((f) => (
            <li key={f.id} className="border-l border-gold/40 pl-4">
              <div className="flex items-center gap-3">
                <h3 className="font-display text-xl text-mist">{f.title}</h3>
                <StatusBadge status={f.status} />
              </div>
              <p className="mt-2 text-sm text-fog">{f.description}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
