import Link from "next/link";
import { Container } from "@/components/ui/Section";
import { site } from "@/lib/site";

/** Data da última revisão dos termos e da política de privacidade. */
export const ATUALIZADO_EM = "14 de dezembro de 2026";

export function Documento({ children }: { children: React.ReactNode }) {
  return (
    <section className="pb-24">
      <Container>
        <article className="mx-auto max-w-3xl space-y-12">
          <p className="text-sm text-dim">Última atualização: {ATUALIZADO_EM}</p>
          {children}
        </article>
      </Container>
    </section>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-2xl text-mist">{titulo}</h2>
      <div className="prose-mabel mt-4 space-y-4 [&_li]:text-fog [&_li]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_strong]:text-mist">
        {children}
      </div>
    </section>
  );
}

/** Contato: o Discord da comunidade, quando o link estiver configurado. */
export function Contato() {
  return site.communityDiscordUrl ? (
    <Link href={site.communityDiscordUrl} target="_blank" rel="noreferrer" className="text-ember hover:underline">
      Discord da SpacePonies
    </Link>
  ) : (
    <>Discord da SpacePonies</>
  );
}
