import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { getSession } from "@/lib/auth/session";

export const metadata = { title: "Configurações gerais" };

export default async function SettingsPage() {
  const session = await getSession();
  return (
    <>
      <DashboardHeading title="Configurações gerais" description="Como a MABEL está configurada e os dados da sua conta." />
      <section className="mb-10 max-w-2xl rounded border border-tide/60 p-5">
        <h2 className="text-base font-semibold text-mist">Sua conta</h2>
        <dl className="mt-3 grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-dim">Usuário</dt><dd className="text-mist">{session?.user.username}</dd>
          <dt className="text-dim">ID Discord</dt><dd className="font-mono text-mist">{session?.user.id}</dd>
          <dt className="text-dim">Escopos</dt><dd className="text-mist">identify, guilds</dd>
        </dl>
      </section>
      <section className="max-w-2xl rounded border border-tide/60 p-5">
        <h2 className="text-base font-semibold text-mist">MABEL no servidor</h2>
        <dl className="mt-3 grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-dim">Região</dt><dd className="text-mist">América do Sul (SA)</dd>
          <dt className="text-dim">Horário</dt><dd className="text-mist">São Paulo (UTC-3)</dd>
        </dl>
        <p className="mt-3 text-xs text-dim">Definidos no bot. Os alertas usam esse horário; no Discord cada pessoa vê os horários no próprio fuso.</p>
      </section>
    </>
  );
}
