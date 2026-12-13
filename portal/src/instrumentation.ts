/** Roda uma vez quando o servidor sobe. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { iniciarColeta } = await import("@/lib/aion2/coleta");
  iniciarColeta();
}
