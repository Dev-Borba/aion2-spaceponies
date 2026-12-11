import type { Guide } from "@/lib/types";

/** Guias sobre o próprio portal são reais; guias de jogo entram após curadoria. */
export const guides: Guide[] = [
  {
    slug: "configurar-alertas-no-dashboard",
    title: "Configurando alertas de AION 2 pelo dashboard",
    category: "Discord",
    summary: "Passo a passo para escolher canal, cargo e antecedência dos avisos da MABEL.",
    updatedAt: "2026-12-10",
    demo: false,
    sections: [
      { heading: "1. Entre com Discord", body: ["Clique em “Entrar com Discord”. O portal solicita apenas os escopos identify e guilds, para saber quem você é e quais servidores você administra."] },
      { heading: "2. Escolha o servidor", body: ["Em “Meus servidores”, aparecem apenas servidores onde você tem a permissão Gerenciar Servidor."] },
      { heading: "3. Ajuste os alertas", body: ["Em “Alertas de AION 2”, ative as categorias desejadas, selecione o canal, o cargo a ser mencionado e a antecedência em minutos.", "Salve. As configurações ficam disponíveis para a MABEL assim que a integração com o bot estiver ativa."] },
    ],
  },
  {
    slug: "usando-o-event-tracker",
    title: "Usando o Event Tracker",
    category: "Portal",
    summary: "Filtros, região, fuso horário e o que significa cada status.",
    updatedAt: "2026-12-10",
    demo: false,
    sections: [
      { heading: "Região e fuso", body: ["A região padrão é SA. O fuso horário é detectado do seu navegador e pode ser alterado a qualquer momento; os horários são recalculados na hora."] },
      { heading: "Status", body: ["“Ativo” indica que o evento está acontecendo agora. “Em breve” indica início em até 30 minutos."] },
      { heading: "Dados", body: ["Não existe uma tabela oficial completa de horários. A MABEL mantém a própria agenda e mostra a data da última revisão. Se o jogo mostrar outro horário, vale o do jogo."] },
    ],
  },
];
