export const site = {
  name: "MABEL",
  community: "SpacePonies",
  tagline: "Sua aventura. Sua comunidade. Sua companheira.",
  description:
    "MABEL é a companheira inteligente da comunidade SpacePonies no universo de AION 2 e no Discord: eventos, alertas, ferramentas e gerenciamento de servidores.",
  url: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  inviteUrl: process.env.NEXT_PUBLIC_MABEL_INVITE_URL || "",
  communityDiscordUrl: process.env.NEXT_PUBLIC_SPACEPONIES_DISCORD_URL || "",
  defaultRegion: "SA" as const,
  defaultTimeZone: "America/Sao_Paulo",
} as const;

export type NavLink = { href: string; labelKey: string; descKey?: string };
export type NavItem = NavLink & { children?: NavLink[] };

export const mainNav: NavItem[] = [
  { href: "/", labelKey: "nav.home" },
  {
    href: "/mabel",
    labelKey: "nav.mabel",
    children: [
      { href: "/mabel", labelKey: "nav.mabel.about", descKey: "nav.mabel.about.d" },
      { href: "/commands", labelKey: "nav.commands", descKey: "nav.commands.d" },
      { href: "/mabel#status", labelKey: "nav.mabel.status", descKey: "nav.mabel.status.d" },
      { href: "/mabel#changelog", labelKey: "nav.mabel.changelog", descKey: "nav.mabel.changelog.d" },
    ],
  },
  {
    href: "/aion2",
    labelKey: "nav.aion2",
    children: [
      { href: "/aion2", labelKey: "nav.aion2.overview", descKey: "nav.aion2.overview.d" },
      { href: "/aion2/events", labelKey: "nav.aion2.events", descKey: "nav.aion2.events.d" },
      { href: "/aion2/world-bosses", labelKey: "nav.aion2.bosses", descKey: "nav.aion2.bosses.d" },
      { href: "/aion2/personagens", labelKey: "nav.aion2.characters", descKey: "nav.aion2.characters.d" },
      { href: "/aion2/classes", labelKey: "nav.aion2.classes", descKey: "nav.aion2.classes.d" },
      { href: "/aion2/database", labelKey: "nav.aion2.database", descKey: "nav.aion2.database.d" },
      { href: "/aion2/map", labelKey: "nav.aion2.map", descKey: "nav.aion2.map.d" },
      { href: "/aion2/guides", labelKey: "nav.aion2.guides", descKey: "nav.aion2.guides.d" },
    ],
  },
  { href: "/aion2/tools", labelKey: "nav.tools" },
  { href: "/news", labelKey: "nav.news" },
  {
    href: "/discord",
    labelKey: "nav.discord",
    children: [
      { href: "/discord", labelKey: "nav.discord.modules", descKey: "nav.discord.modules.d" },
      { href: "/commands", labelKey: "nav.commands", descKey: "nav.commands.d" },
      { href: "/dashboard", labelKey: "nav.dashboard", descKey: "nav.dashboard.d" },
    ],
  },
  { href: "/spaceponies", labelKey: "nav.spaceponies" },
];
