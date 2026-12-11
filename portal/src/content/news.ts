import type { NewsItem, NewsKind } from "@/lib/types";

export const newsKindLabel: Record<NewsKind, string> = {
  oficial: "Notícia oficial",
  atualizacao: "Atualização",
  patch: "Patch notes",
  manutencao: "Manutenção",
  evento: "Evento especial",
  conteudo: "Novo conteúdo",
  balanceamento: "Balanceamento",
  portal: "Portal MABEL",
};

/**
 * Notícias escritas pelo próprio portal. As notícias do jogo vêm do site oficial
 * (src/lib/data/official-news.ts) e sempre linkam para a fonte original.
 */
export const news: NewsItem[] = [
  {
    slug: "portal-mabel-no-ar",
    title: "Portal da MABEL: primeira versão",
    kind: "portal",
    publishedAt: "2026-12-10",
    summary: "O novo portal reúne a apresentação da MABEL, o hub de AION 2, o Event Tracker e o dashboard para servidores Discord.",
    body: [
      "Esta é a primeira versão do portal da MABEL, desenvolvido para a comunidade SpacePonies.",
      "O Event Tracker e o World Boss Tracker já mostram a agenda de AION 2 para os servidores América do Sul e Global. As notícias do jogo vêm do site oficial, com link para o texto completo.",
      "O dashboard já permite entrar com Discord e preparar as configurações de alertas por servidor.",
    ],
    source: { label: "Equipe MABEL" },
    demo: false,
  },
];
