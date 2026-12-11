import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { oauthConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Entrar", robots: { index: false } };
export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  config: "O login com Discord ainda não foi configurado neste ambiente (DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET e SESSION_SECRET).",
  state: "A sessão de login expirou ou é inválida. Tente novamente.",
  oauth: "Não foi possível concluir o login com o Discord. Tente novamente.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getSession()) redirect("/dashboard");
  const { error } = await searchParams;
  const ready = oauthConfigured();
  return (
    <section className="relative flex min-h-[100svh] items-center justify-center overflow-hidden px-5 pt-[var(--nav-h)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/media/images/aion-bg.webp" alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" />
      <div className="absolute inset-0 bg-gradient-to-t from-abyss via-abyss/70 to-abyss/40" />
      <div className="frame relative w-full max-w-md p-8 md:p-10">
        <picture className="mx-auto -mt-28 block w-36">
          <source srcSet="/media/images/mabel-600.webp" type="image/webp" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/images/mabel.png" alt="" width={904} height={1215} className="h-auto w-full" />
        </picture>
        <h1 className="mt-4 text-center font-display text-3xl text-mist">Entrar no portal</h1>
        <p className="mt-3 text-center text-sm text-fog">Use sua conta do Discord para gerenciar a MABEL nos servidores que você administra.</p>
        {error && errors[error] && <p role="alert" className="mt-6 border-l-2 border-danger bg-danger/10 px-4 py-3 text-sm text-mist">{errors[error]}</p>}
        <a href="/api/auth/discord/login" aria-disabled={!ready} className="btn mt-8 w-full justify-center bg-[#5865f2] text-white hover:bg-[#4752c4]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.7.1 18.2A19.9 19.9 0 0 0 6.2 21l1.3-2.1c-.7-.3-1.4-.6-2-1l.5-.4a14.2 14.2 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.8 19.8 0 0 0 6.1-2.9c.5-5.2-.9-9.8-3.6-13.8ZM8.5 15.5c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm7 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" /></svg>
          Entrar com Discord
        </a>
        {!ready && <p className="mt-4 text-center text-xs text-dim">{errors.config}</p>}
        <p className="mt-6 text-center text-xs leading-relaxed text-dim">Escopos solicitados: identify e guilds. O portal nunca lê suas mensagens.</p>
        <Link href="/" className="mt-6 block text-center text-sm text-ember">← Voltar ao início</Link>
      </div>
    </section>
  );
}
