"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Activity, Bell, Cog, FileText, Hash, Home, KeyRound, Menu, Server, Shield, Ticket, Users, X, BellRing, UserRound, Trophy, Gift, MessageSquareReply, UserPlus, UserMinus, Megaphone, TrendingUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { Wordmark } from "@/components/ui/Wordmark";

export const dashboardNav = [
  { group: "Geral", items: [
    { href: "/dashboard", label: "Visão geral", icon: Home },
    { href: "/dashboard/servers", label: "Meus servidores", icon: Server },
    { href: "/dashboard/settings", label: "Configurações gerais", icon: Cog },
  ] },
  { group: "SpacePonies", items: [
    { href: "/dashboard/personagens", label: "Meus personagens", icon: UserRound },
    { href: "/spaceponies/legiao", label: "Ranking da legião", icon: Trophy },
    { href: "/dashboard/ranking", label: "Ranking semanal", icon: TrendingUp },
  ] },
  { group: "AION 2", items: [
    { href: "/dashboard/alerts", label: "Alertas de AION 2", icon: Bell },
  ] },
  { group: "Comunidade", items: [
    { href: "/dashboard/anuncios", label: "Anúncios", icon: Megaphone },
    { href: "/dashboard/sorteios", label: "Sorteios", icon: Gift },
    { href: "/dashboard/respostas", label: "Respostas automáticas", icon: MessageSquareReply },
    { href: "/dashboard/boas-vindas", label: "Boas-vindas", icon: UserPlus },
    { href: "/dashboard/despedidas", label: "Despedidas", icon: UserMinus },
  ] },
  { group: "Servidor", items: [
    { href: "/dashboard/avisos", label: "Avisos", icon: BellRing },
    { href: "/dashboard/canais", label: "Salas de voz", icon: Hash },
    { href: "/dashboard/cargos", label: "Cargos por botões", icon: Users },
    { href: "/dashboard/permissoes", label: "Permissões", icon: KeyRound },
    { href: "/dashboard/moderacao", label: "Moderação", icon: Shield },
    { href: "/dashboard/tickets", label: "Tickets", icon: Ticket },
    { href: "/dashboard/logs", label: "Logs", icon: FileText },
  ] },
  { group: "Sistema", items: [{ href: "/dashboard/status", label: "Status dos serviços", icon: Activity }] },
];

export function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav aria-label="Dashboard" className="space-y-6">
      {dashboardNav.map((g) => (
        <div key={g.group}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-dim">{g.group}</p>
          <ul className="mt-2 space-y-0.5">
            {g.items.map(({ href, label, icon: Icon }) => {
              const active = href === "/dashboard" ? pathname === href : !href.includes("#") && pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("flex min-h-9 items-center gap-3 rounded px-3 text-sm transition-colors", active ? "bg-tide/60 text-mist" : "text-fog hover:bg-night hover:text-mist")}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
  return (
    <>
      <div className="flex h-14 items-center justify-between border-b border-tide/60 px-5 lg:hidden">
        <Link href="/" aria-label="MABEL — início"><Wordmark className="text-2xl" /></Link>
        <button type="button" aria-label={open ? "Fechar menu" : "Abrir menu"} aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-10 w-10 items-center justify-center">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && <div className="border-b border-tide/60 p-4 lg:hidden">{nav}</div>}
      <aside className="sticky top-0 hidden h-[100dvh] w-64 shrink-0 overflow-y-auto border-r border-tide/60 p-4 lg:block">
        <Link href="/" aria-label="MABEL — início" className="mb-8 flex items-center gap-2 px-3 pt-2"><Wordmark className="text-2xl" /><span className="ml-auto rounded bg-tide px-1.5 py-0.5 text-[10px] text-fog">Dashboard</span></Link>
        {nav}
      </aside>
    </>
  );
}

