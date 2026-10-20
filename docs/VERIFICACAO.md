# Política e estado de verificação — 12/10/2026

A pesquisa pública encontrou cronogramas comunitários conflitantes e não forneceu uma publicação oficial suficiente para confirmar os eventos da região SA. Nenhum horário desses sites foi importado como fato verificado.

Referências consultadas, apenas como contexto:
- https://discord.js.org/docs/packages/discord.js/14 — runtime e API.
- https://daevaguides.com/pt-br/guias/timers/index.html — descreve relógios regionais.
- https://www.aion2kina.com/pt-br/tools/event-timer/ — declara ausência de programação Global anunciada.
- https://aiontimers.com/world-boss-timer/ — aponta hipóteses de relógio distintas entre referências.

## Conferência humana necessária

A liderança deve registrar uma captura ou publicação autorizada, servidor de origem SA, data, nome, dias e horário. Confirmar separadamente a equivalência entre relógio do jogo e America/Sao_Paulo. Respawn após morte não deve ser cadastrado como regra fixa. Uma fonte comunitária pode apoiar a conferência, mas não substitui observação independente quando houver divergência.

O comando verificar é uma declaração auditável do administrador, não certificação automática. Validade expirada impede uso do evento mesmo se enabled permanecer true.

## Validação operacional no servidor

Depois de configurar credenciais e PostgreSQL, usar um evento claramente identificado como TESTE, no próximo horário de São Paulo. Registrar evidência de teste, conferir agenda e botão, ativar alerta sem cargo, observar um envio, reiniciar o bot e confirmar ausência de duplicação. Pausar o evento de teste depois. Testar com membro sem Gerenciar Servidor para confirmar bloqueio da administração.

Docker/PostgreSQL/Discord ao vivo não foram executados neste ambiente. Testes locais verificam regras de tempo, validade, autorização e deduplicação por reserva; não substituem essa validação operacional.
