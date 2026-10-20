export function config(env=process.env) {
 for(const k of ['DISCORD_TOKEN','DISCORD_CLIENT_ID','DISCORD_GUILD_ID','DATABASE_URL']) if(!env[k]) throw new Error(`Configure ${k}.`);
 return {token:env.DISCORD_TOKEN,clientId:env.DISCORD_CLIENT_ID,guildId:env.DISCORD_GUILD_ID,databaseUrl:env.DATABASE_URL};
}
