import type { BotCommand } from "@/lib/types";

/**
 * ⚠ LISTA PROPOSTA. Substitua pelos comandos reais registrados no bot
 * (ex.: exportando `client.application.commands.fetch()` para JSON).
 * Nenhum comando aqui está marcado como disponível até essa confirmação.
 */
export const commands: BotCommand[] = [
  { name: "/eventos", module: "AION 2", description: "Lista os próximos eventos da região configurada.", usage: "/eventos [categoria]", examples: ["/eventos", "/eventos categoria:world-boss"], status: "planned" },
  { name: "/alertas configurar", module: "AION 2", description: "Define canal, cargo e antecedência dos alertas.", usage: "/alertas configurar canal:<#canal> cargo:<@cargo> antecedencia:<min>", examples: ["/alertas configurar canal:#avisos cargo:@Raid antecedencia:15"], permissions: "Gerenciar Servidor", status: "planned" },
  { name: "/boss", module: "AION 2", description: "Mostra o próximo surgimento de um World Boss.", usage: "/boss <nome>", examples: ["/boss nome:..."], status: "planned" },
  { name: "/ticket abrir", module: "Tickets", description: "Abre um ticket privado com a equipe.", usage: "/ticket abrir [assunto]", examples: ["/ticket abrir assunto:recrutamento"], status: "planned" },
  { name: "/autorole", module: "Cargos", description: "Configura cargos automáticos para novos membros.", usage: "/autorole adicionar cargo:<@cargo>", examples: ["/autorole adicionar cargo:@Visitante"], permissions: "Gerenciar Cargos", status: "planned" },
  { name: "/boasvindas", module: "Boas-vindas", description: "Define canal e mensagem de boas-vindas.", usage: "/boasvindas canal:<#canal> mensagem:<texto>", examples: ["/boasvindas canal:#entrada mensagem:Bem-vindo(a), {user}!"], permissions: "Gerenciar Servidor", status: "planned" },
  { name: "/mod timeout", module: "Moderação", description: "Aplica castigo temporário a um membro.", usage: "/mod timeout membro:<@membro> duracao:<tempo> [motivo]", examples: ["/mod timeout membro:@fulano duracao:10m motivo:spam"], permissions: "Moderar Membros", status: "planned" },
  { name: "/logs canal", module: "Logs", description: "Define o canal de logs administrativos.", usage: "/logs canal:<#canal>", examples: ["/logs canal:#logs-staff"], permissions: "Gerenciar Servidor", status: "planned" },
];
