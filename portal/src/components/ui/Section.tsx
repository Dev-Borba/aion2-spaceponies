import { cn } from "@/lib/cn";

export function SectionHeading({ index, kicker, title, description, className, align = "left" }: { index?: string; kicker: string; title: React.ReactNode; description?: React.ReactNode; className?: string; align?: "left" | "center" }) {
  return (
    <header className={cn("max-w-3xl", align === "center" && "mx-auto text-center", className)}>
      <p className={cn("hud-label flex items-center gap-3", align === "center" && "justify-center")}>
        {index && <span className="text-antenna">{index}</span>}
        <span className="h-px w-8 bg-gold/60" aria-hidden />
        {kicker}
      </p>
      <h2 className="mt-4 font-display text-[clamp(2rem,4.4vw,3.75rem)] leading-[1.05] tracking-[0.02em] text-mist">{title}</h2>
      {description && <p className="mt-5 text-base leading-relaxed text-fog md:text-lg">{description}</p>}
    </header>
  );
}

export function Container({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1440px] px-5 md:px-8", className)}>{children}</div>;
}

/** Cabeçalho das páginas internas — usa o background fornecido, sem animação pesada. */
export function PageHeader({ kicker, title, description, children, image = "/media/images/aion-bg.webp" }: { kicker: string; title: string; description?: string; children?: React.ReactNode; image?: string }) {
  return (
    <section className="relative overflow-hidden pt-[calc(var(--nav-h)+4rem)] pb-14 md:pb-20">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_70%] opacity-60" />
      <div className="absolute inset-0 bg-gradient-to-b from-abyss/70 via-abyss/60 to-abyss" />
      <Container className="relative">
        <p className="hud-label flex items-center gap-3">
          <span className="h-px w-8 bg-gold/60" aria-hidden />
          {kicker}
        </p>
        <h1 className="mt-4 max-w-4xl font-display text-[clamp(2.4rem,6vw,5rem)] leading-[1.02] tracking-[0.02em] text-mist">{title}</h1>
        {description && <p className="mt-5 max-w-2xl text-base leading-relaxed text-fog md:text-lg">{description}</p>}
        {children && <div className="mt-8">{children}</div>}
      </Container>
      <div className="ridge-line absolute inset-x-0 bottom-0" />
    </section>
  );
}
