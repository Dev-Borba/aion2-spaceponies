import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Bot, CalendarClock, Gamepad2 } from "lucide-react";
import { Container, PageHeader, SectionHeading } from "@/components/ui/Section";
import { Reveal } from "@/components/ui/Reveal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ServiceStatusList } from "@/components/ui/ServiceStatusList";
import { DiscordEmbedDemo } from "@/components/mabel/DiscordEmbedDemo";
import { features } from "@/content/features";
import { changelog } from "@/content/changelog";
import { getServiceStatus } from "@/lib/data/status";

export const metadata: Metadata = {
  title: "Conheça a MABEL",
  description: "História, propósito, identidade visual, funcionalidades, status e changelog da MABEL, a companheira da SpacePonies.",
};
export const revalidate = 60;

const palette = [
  ["Pelagem", "#a8dd5c"],
  ["Crina", "#13894f"],
  ["Crina profunda", "#0b5a37"],
  ["Antenas", "#f6d42a"],
  ["Céu noturno", "#082229"],
  ["Crista dourada", "#f2b544"],
];

const integrations = [
  { icon: Bot, title: "Integração com Discord", text: "Construída com Discord.js, a MABEL opera via comandos de barra e mensagens com embeds. O portal usa Discord OAuth2 para identificar administradores e listar servidores gerenciáveis." },
  { icon: Gamepad2, title: "Integração com AION 2", text: "Eventos, World Bosses e conteúdo do jogo são modelados no portal com origem identificada. Dados oficiais entram apenas por fontes autorizadas." },
  { icon: CalendarClock, title: "Automação de eventos", text: "O sistema de agendamento existente na MABEL dispara alertas antes de cada evento. O dashboard prepara canal, cargo, antecedência e mensagem por servidor." },
];

const faq = [
  ["A MABEL é oficial de AION 2?", "Não. A MABEL é um projeto da comunidade SpacePonies, sem afiliação oficial com os detentores de AION."],
  ["Os horários do Event Tracker são oficiais?", "Não. A NCSOFT não publica uma tabela completa, então a MABEL mantém a própria agenda e revisa a cada atualização do jogo. Na dúvida, vale o horário mostrado no jogo."],
  ["Que permissões o login com Discord pede?", "Somente identify e guilds: seu perfil público e a lista de servidores. O portal nunca lê mensagens nem age em seu nome."],
  ["Posso usar a MABEL no meu servidor?", "Sim, assim que o convite público for liberado. O botão “Adicionar MABEL” ficará ativo automaticamente."],
  ["Onde reporto um problema?", "No Discord oficial da SpacePonies ou, para administradores, pela seção de status do dashboard."],
];

export default async function MabelPage() {
  const status = await getServiceStatus();
  return (
    <>
      <PageHeader kicker="A companheira" title="MABEL" description="Sua aventura. Sua comunidade. Sua companheira. Sua companheira inteligente no universo de AION 2 e no Discord." />

      {/* História e propósito */}
      <section className="py-20 md:py-28">
        <Container className="grid items-center gap-14 md:grid-cols-[0.9fr_1.1fr]">
          <picture className="relative mx-auto block w-64 md:w-full md:max-w-md">
            <div className="absolute inset-[10%] rounded-full bg-[radial-gradient(circle,rgba(168,221,92,0.25),transparent_70%)]" aria-hidden />
            <source srcSet="/media/images/mabel.avif" type="image/avif" />
            <source srcSet="/media/images/mabel.webp" type="image/webp" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/media/images/mabel.png" alt="MABEL acenando" width={904} height={1215} className="relative h-auto w-full" />
          </picture>
          <Reveal>
            <SectionHeading kicker="História e propósito" title="Criada por e para a SpacePonies." />
            <div className="prose-mabel mt-6 max-w-xl">
              <p>A MABEL nasceu dentro da comunidade SpacePonies com uma missão simples: ninguém da legião deveria perder um evento por falta de aviso.</p>
              <p>Do alerta agendado no Discord a um portal completo de ferramentas, ela reúne o que a comunidade precisa para jogar AION 2 com organização — sempre com a mesma personalidade curiosa e acolhedora.</p>
            </div>
          </Reveal>
        </Container>
      </section>

      {/* Identidade visual */}
      <section className="border-y border-tide/60 bg-night/40 py-20 md:py-28">
        <Container>
          <SectionHeading kicker="Identidade visual" title="Cores que vêm da própria personagem." description="A paleta do portal foi extraída da arte original da MABEL e do céu noturno do cenário." />
          <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1.2fr]">
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/media/images/mabel-original.webp" alt="Arte original da MABEL" width={1288} height={1221} loading="lazy" className="w-full bg-[#f7f7f7]" />
              <figcaption className="mt-3 text-xs text-dim">Arte original, sem alterações.</figcaption>
            </figure>
            <ul className="grid grid-cols-2 gap-px self-start bg-tide/50 sm:grid-cols-3">
              {palette.map(([name, hex]) => (
                <li key={hex} className="bg-abyss p-4">
                  <span className="block h-20 w-full" style={{ background: hex }} aria-hidden />
                  <p className="mt-3 text-sm text-mist">{name}</p>
                  <p className="font-mono text-xs uppercase text-dim">{hex}</p>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      {/* Funcionalidades */}
      <section className="py-20 md:py-28">
        <Container>
          <SectionHeading kicker="Funcionalidades" title="O que já existe e o que está a caminho." description="Cada item traz seu status real. Nada planejado é apresentado como disponível." />
          <ul className="mt-12 divide-y divide-tide/60 border-y border-tide/60">
            {features.map((f) => (
              <li key={f.id} className="grid gap-3 py-6 md:grid-cols-[16rem_1fr_auto] md:items-center md:gap-8">
                <Link href={f.href} className="font-display text-xl text-mist hover:text-ember">
                  {f.title}
                </Link>
                <p className="text-sm leading-relaxed text-fog">{f.description}</p>
                <StatusBadge status={f.status} />
              </li>
            ))}
          </ul>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            {integrations.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon className="h-6 w-6 text-antenna" aria-hidden />
                <h3 className="mt-4 font-display text-xl text-mist">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fog">{text}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* Demo de embeds */}
      <section className="border-y border-tide/60 bg-night/40 py-20 md:py-28">
        <Container>
          <SectionHeading kicker="No Discord" title="Como a MABEL fala com o seu servidor." description="Exemplos interativos de mensagens e embeds. Conteúdo ilustrativo." />
          <div className="mt-12">
            <DiscordEmbedDemo />
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/commands" className="btn btn-ghost">
              <BookOpen className="h-4 w-4" aria-hidden /> Documentação de comandos
            </Link>
          </div>
        </Container>
      </section>

      {/* Status + changelog */}
      <section className="py-20 md:py-28">
        <Container className="grid gap-16 lg:grid-cols-2">
          <div id="status" className="scroll-mt-28">
            <SectionHeading kicker="Status" title="Serviços" />
            <div className="mt-8">
              <ServiceStatusList items={status} />
            </div>
          </div>
          <div id="changelog" className="scroll-mt-28">
            <SectionHeading kicker="Atualizações" title="Changelog" />
            <ol className="mt-8 space-y-8">
              {changelog.map((c) => (
                <li key={c.version} className="border-l border-gold/40 pl-5">
                  <p className="font-mono text-xs text-antenna">
                    {c.version} · <time dateTime={c.date}>{new Date(c.date + "T12:00:00").toLocaleDateString("pt-BR")}</time>
                  </p>
                  <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm text-fog marker:text-gold">
                    {c.items.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </Container>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 border-t border-tide/60 py-20 md:py-28">
        <Container className="max-w-4xl">
          <SectionHeading kicker="Dúvidas" title="Perguntas frequentes" />
          <div className="mt-10 divide-y divide-tide/60 border-y border-tide/60">
            {faq.map(([q, a]) => (
              <details key={q} className="group py-2">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 text-lg text-mist">
                  {q}
                  <span className="text-2xl text-gold transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="pb-5 pr-10 text-fog">{a}</p>
              </details>
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
