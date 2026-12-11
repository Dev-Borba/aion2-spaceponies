import { notFound, redirect } from "next/navigation";

/** Endereços antigos dos módulos: cada um agora tem a sua tela no dashboard. */
const destino: Record<string, string> = {
  notifications: "/dashboard/avisos",
  channels: "/dashboard/canais",
  roles: "/dashboard/cargos",
  permissions: "/dashboard/permissoes",
  moderation: "/dashboard/moderacao",
  tickets: "/dashboard/tickets",
  logs: "/dashboard/logs",
};

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const href = destino[(await params).module];
  if (!href) notFound();
  redirect(href);
}
