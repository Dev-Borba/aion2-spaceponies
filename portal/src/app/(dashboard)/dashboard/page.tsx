import Link from "next/link";
import { Bell, Server, Activity } from "lucide-react";
import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { ServiceStatusList } from "@/components/ui/ServiceStatusList";
import { getSession } from "@/lib/auth/session";
import { getServiceStatus } from "@/lib/data/status";
import { loadGuilds } from "@/lib/dashboard";

export const metadata = { title: "Visão geral" };

export default async function DashboardHome() {
  const [session, { guilds, error }, status] = await Promise.all([getSession(), loadGuilds(), getServiceStatus()]);
  const name = session?.user.globalName ?? session?.user.username;
  return (
    <>
      <DashboardHeading title={`Olá, ${name}`} description="Gerencie a MABEL nos servidores que você administra." />
      {error && <p role="alert" className="mb-6 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{error}</p>}
      <div className="grid gap-4 md:grid-cols-3">
        <Link href="/dashboard/servers" className="rounded border border-tide/60 p-5 hover:border-lime/40">
          <Server className="h-5 w-5 text-lime" aria-hidden />
          <p className="mt-3 text-3xl font-semibold text-mist">{guilds.length}</p>
          <p className="text-sm text-fog">servidores gerenciáveis</p>
        </Link>
        <Link href="/dashboard/alerts" className="rounded border border-tide/60 p-5 hover:border-lime/40">
          <Bell className="h-5 w-5 text-antenna" aria-hidden />
          <p className="mt-3 text-lg font-semibold text-mist">Alertas de AION 2</p>
          <p className="text-sm text-fog">Canal, cargo, antecedência e mensagem por categoria.</p>
        </Link>
        <Link href="/dashboard/status" className="rounded border border-tide/60 p-5 hover:border-lime/40">
          <Activity className="h-5 w-5 text-aurora" aria-hidden />
          <p className="mt-3 text-lg font-semibold text-mist">Status</p>
          <p className="text-sm text-fog">Portal, bot e banco de dados.</p>
        </Link>
      </div>
      <section className="mt-10 max-w-3xl">
        <h2 className="mb-3 text-base font-semibold text-mist">Serviços</h2>
        <ServiceStatusList items={status} />
      </section>
    </>
  );
}
