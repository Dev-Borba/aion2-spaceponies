import type { BotCommand } from "@/lib/types";

/**
 * Comandos registrados no bot (src/deploy.js e src/commands/*-definition.js).
 * Ao criar, renomear ou remover um comando no bot, atualize esta lista.
 * Os comandos marcados "SpacePonies" só existem no servidor da legião.
 */
const ADMIN = "Gerenciar Servidor";
const MOD = "Moderar Membros";

export const commands: BotCommand[] = [
  { name: "/agenda", module: "AION 2", description: "Mostra os próximos eventos de SA que já foram conferidos.", usage: "/agenda", examples: ["/agenda"], permissions: "Todos (SpacePonies)", status: "available" },
  { name: "/status", module: "AION 2", description: "Mostra a situação dos alertas e até quando cada agenda está valendo.", usage: "/status", examples: ["/status"], permissions: "Todos (SpacePonies)", status: "available" },
  { name: "/alertas", module: "AION 2", description: "Define o canal, a antecedência, o cargo e se os alertas estão ligados.", usage: "/alertas canal:<#canal> antecedencia:<minutos> ativo:<sim|não> [cargo:<@cargo>]", examples: ["/alertas canal:#avisos antecedencia:15 ativo:True"], permissions: `${ADMIN} (SpacePonies)`, status: "available" },
  { name: "/evento cadastrar", module: "AION 2", description: "Cadastra um evento próprio da legião. Ele fica pendente e não gera alertas até ser conferido.", usage: "/evento cadastrar nome:<texto> tipo:<worldboss|abismo|shugo|outro> dias:<1..7> hora:<HH:mm>", examples: ["/evento cadastrar nome:<nome> tipo:outro dias:1,4,6 hora:<HH:mm>"], permissions: `${ADMIN} (SpacePonies)`, status: "available" },
  { name: "/evento verificar", module: "AION 2", description: "Registra quem conferiu os horários no jogo e libera os alertas do evento.", usage: "/evento verificar id:<id> fonte:<referência> evidencia:<texto> validade:<dias>", examples: ["/evento verificar id:<id> fonte:<referência> evidencia:<como conferiu> validade:30"], permissions: `${ADMIN} (SpacePonies)`, status: "available" },
  { name: "/evento pausar", module: "AION 2", description: "Desliga um evento próprio.", usage: "/evento pausar id:<id>", examples: ["/evento pausar id:<id>"], permissions: `${ADMIN} (SpacePonies)`, status: "available" },
  { name: "/evento listar", module: "AION 2", description: "Lista os eventos próprios e a situação de cada um.", usage: "/evento listar", examples: ["/evento listar"], permissions: `${ADMIN} (SpacePonies)`, status: "available" },
  { name: "/shugo painel", module: "AION 2", description: "Publica o painel dos eventos do Shugo, ou atualiza o que já existe.", usage: "/shugo painel [canal:<#canal>]", examples: ["/shugo painel", "/shugo painel canal:#eventos"], permissions: ADMIN, status: "available" },
  { name: "/shugo listar", module: "AION 2", description: "Mostra como está configurado o alerta de cada evento.", usage: "/shugo listar", examples: ["/shugo listar"], permissions: ADMIN, status: "available" },
  { name: "/shugo configurar", module: "AION 2", description: "Liga ou pausa o alerta de um evento e escolhe canal, antecedência e cargo.", usage: "/shugo configurar evento:<evento> ativo:<sim|não> [canal:<#canal>] [antecedencia:<minutos>] [cargo:<@cargo>] [remover_cargo:<sim|não>]", examples: ["/shugo configurar evento:<evento> ativo:True antecedencia:10"], permissions: ADMIN, status: "available" },
  { name: "/painel", module: "SpacePonies", description: "Publica no canal atual o painel da SpacePonies, com atalhos para a agenda e o status dos alertas.", usage: "/painel", examples: ["/painel"], permissions: `${ADMIN} (SpacePonies)`, status: "available" },
  { name: "/pt criar", module: "PTs", description: "Abre um grupo com 1 tank, 1 healer e 3 DPS. Cada membro entra pelos botões da mensagem.", usage: "/pt criar dg:<nome da dungeon> funcao:<Tank|Healer|DPS> [horario:<DD/MM/AAAA HH:mm>] [descricao:<texto>] [canal:<#canal>]", examples: ["/pt criar dg:<nome da dungeon> funcao:DPS"], status: "available" },
  { name: "/pt configurar", module: "PTs", description: "Escolhe os cargos que podem ocupar as vagas de tank, healer e DPS.", usage: "/pt configurar tank:<@cargo> healer:<@cargo> dps:<@cargo>", examples: ["/pt configurar tank:@Tank healer:@Healer dps:@DPS"], status: "available" },
  { name: "/sorteio", module: "Sorteios", description: "Abre o editor de sorteios, visível só para quem usou o comando.", usage: "/sorteio", examples: ["/sorteio"], permissions: ADMIN, status: "available" },
  { name: "/advertir", module: "Moderação", description: "Registra uma advertência para um membro. Ela vira um caso no histórico.", usage: "/advertir membro:<@membro> motivo:<texto>", examples: ["/advertir membro:@fulano motivo:spam no chat"], permissions: MOD, status: "available" },
  { name: "/casos listar", module: "Moderação", description: "Lista os casos de moderação, com filtros por membro, estado e tipo de ação.", usage: "/casos listar [membro:<@membro>] [estado:<estado>] [acao:<ação>] [antes:<id>]", examples: ["/casos listar", "/casos listar membro:@fulano"], permissions: MOD, status: "available" },
  { name: "/casos consultar", module: "Moderação", description: "Mostra os detalhes de um caso.", usage: "/casos consultar id:<id>", examples: ["/casos consultar id:12"], permissions: MOD, status: "available" },
  { name: "/casos revogar", module: "Moderação", description: "Revoga uma advertência, sem apagar o histórico.", usage: "/casos revogar id:<id> motivo:<texto>", examples: ["/casos revogar id:12 motivo:advertência por engano"], permissions: MOD, status: "available" },
  { name: "/sala criar", module: "Salas de voz", description: "Cria uma sala de voz só sua. Se você não estiver em voz, a MABEL manda o link.", usage: "/sala criar", examples: ["/sala criar"], status: "available" },
  { name: "/sala trancar", module: "Salas de voz", description: "Ninguém novo entra, só quem você permitir. Quem já está na sala continua.", usage: "/sala trancar", examples: ["/sala trancar", "/sala destrancar"], permissions: "Dono da sala", status: "available" },
  { name: "/sala esconder", module: "Salas de voz", description: "Esconde a sala de quem não está nela.", usage: "/sala esconder", examples: ["/sala esconder", "/sala mostrar"], permissions: "Dono da sala", status: "available" },
  { name: "/sala nome", module: "Salas de voz", description: "Muda o nome da sala (até 2 vezes a cada 10 minutos, limite do Discord).", usage: "/sala nome nome:<texto>", examples: ["/sala nome nome:Sala do grupo"], permissions: "Dono da sala", status: "available" },
  { name: "/sala limite", module: "Salas de voz", description: "Muda o limite de pessoas. Zero tira o limite.", usage: "/sala limite pessoas:<0 a 99>", examples: ["/sala limite pessoas:5", "/sala limite pessoas:0"], permissions: "Dono da sala", status: "available" },
  { name: "/sala permitir", module: "Salas de voz", description: "Deixa alguém ver e entrar, mesmo com a sala trancada ou escondida.", usage: "/sala permitir membro:<@membro>", examples: ["/sala permitir membro:@fulano"], permissions: "Dono da sala", status: "available" },
  { name: "/sala bloquear", module: "Salas de voz", description: "Impede alguém de ver e entrar na sala, e desconecta se a pessoa estiver nela.", usage: "/sala bloquear membro:<@membro>", examples: ["/sala bloquear membro:@fulano"], permissions: "Dono da sala", status: "available" },
  { name: "/sala transferir", module: "Salas de voz", description: "Passa a sala para outra pessoa que está nela.", usage: "/sala transferir membro:<@membro>", examples: ["/sala transferir membro:@fulano"], permissions: "Dono da sala", status: "available" },
  { name: "/sala pegar", module: "Salas de voz", description: "Você vira dono da sala se o dono saiu dela.", usage: "/sala pegar", examples: ["/sala pegar"], permissions: "Quem está na sala", status: "available" },
  { name: "/sala info", module: "Salas de voz", description: "Mostra o dono, quantas pessoas estão na sala e se ela está trancada ou escondida.", usage: "/sala info", examples: ["/sala info"], status: "available" },
];
