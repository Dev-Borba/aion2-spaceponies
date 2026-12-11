import { notFound } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { StatusBadge } from "@/components/ui/StatusBadge";

const modules: Record<string, { title: string; description: string; planned: string[] }> = {
  notifications: { title: "Notificações", description: "Preferências gerais de avisos enviados pela MABEL.", planned: ["Silenciar em horários definidos", "Resumo diário de eventos", "Canal padrão de avisos"] },
  channels: { title: "Canais", description: "Gerenciamento de canais do servidor.", planned: ["Canais temporários", "Modelos de categorias", "Sincronização de permissões"] },
  roles: { title: "Cargos", description: "Gerenciamento e atribuição de cargos.", planned: ["Autorole na entrada", "Cargos por reação/botão", "Cargos temporários"] },
  permissions: { title: "Permissões", description: "Quem pode usar cada comando e configurar a MABEL.", planned: ["Permissões por comando", "Cargos com acesso ao dashboard"] },
  moderation: { title: "Moderação", description: "Ferramentas de moderação automática e manual.", planned: ["Castigos e banimentos", "Filtro de palavras e links", "Histórico de infrações"] },
  tickets: { title: "Tickets", description: "Atendimento privado entre membros e staff.", planned: ["Categorias de ticket", "Transcrições", "Fechamento automático"] },
  logs: { title: "Logs", description: "Registro de eventos administrativos.", planned: ["Mensagens editadas/apagadas", "Entradas e saídas", "Ações da staff"] },
};

export function generateStaticParams() {
  return Object.keys(modules).map((module) => ({ module }));
}

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const m = modules[(await params).module];
  if (!m) notFound();
  return (
    <>
      <DashboardHeading title={m.title} description={m.description}>
        <StatusBadge status="planned" />
      </DashboardHeading>
      <div className="max-w-2xl rounded border border-dashed border-tide p-6">
        <p className="text-sm text-fog">Este módulo ainda não existe no bot. A tela será habilitada quando a API correspondente da MABEL estiver documentada — nenhuma configuração é salva aqui por enquanto.</p>
        <h2 className="mt-6 text-sm font-semibold text-mist">Previsto</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fog">
          {m.planned.map((p) => <li key={p}>{p}</li>)}
        </ul>
      </div>
    </>
  );
}
