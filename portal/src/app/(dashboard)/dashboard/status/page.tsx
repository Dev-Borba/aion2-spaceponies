import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { ServiceStatusList } from "@/components/ui/ServiceStatusList";
import { getServiceStatus } from "@/lib/data/status";

export const metadata = { title: "Status dos serviços" };

export default async function StatusPage() {
  const status = await getServiceStatus();
  return (
    <>
      <DashboardHeading title="Status dos serviços" description="Verificação em tempo real de WEB, BOT e DB. Serviços sem integração configurada aparecem como desconhecidos." />
      <div className="max-w-3xl"><ServiceStatusList items={status} /></div>
      <p className="mt-6 text-xs text-dim">Verificado em {new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (horário de Brasília).</p>
    </>
  );
}
