import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · Dashboard MABEL" }, robots: { index: false } };
export const dynamic = "force-dynamic";

/** Interface administrativa: sem Lenis, sem ScrollTrigger — foco em usabilidade. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const name = session.user.globalName ?? session.user.username;
  return (
    <div className="min-h-[100dvh] bg-abyss lg:flex">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <header className="flex h-14 items-center justify-end gap-4 border-b border-tide/60 px-5 md:px-8">
          <span className="flex items-center gap-2 text-sm text-fog">
            {session.user.avatar && <Image src={session.user.avatar} alt="" width={28} height={28} className="rounded-full" />}
            {name}
          </span>
          <form action="/api/auth/logout" method="post">
            <button className="flex min-h-9 items-center gap-2 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
              <LogOut className="h-4 w-4" aria-hidden /> Sair
            </button>
          </form>
        </header>
        <main id="conteudo" className="px-5 py-8 md:px-8 md:py-10">{children}</main>
      </div>
    </div>
  );
}
