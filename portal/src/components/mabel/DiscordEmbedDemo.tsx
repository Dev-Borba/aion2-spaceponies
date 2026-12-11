"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Simulação visual de mensagens da MABEL no Discord.
 * Conteúdo ilustrativo (eventos demo) — rotulado como exemplo.
 */
type Scenario = { id: string; label: string; content: string; embed: { color: string; title: string; description: string; fields: [string, string][]; footer: string } };

const scenarios: Scenario[] = [
  {
    id: "alert",
    label: "Alerta de evento",
    content: "@Raid",
    embed: {
      color: "#f6d42a",
      title: "⏰ World Boss A (demo) em 10 minutos",
      description: "Preparem-se! O evento começa às **19:30** (horário de Brasília).",
      fields: [
        ["Região", "SA"],
        ["Categoria", "World Boss"],
        ["Duração", "30 min"],
      ],
      footer: "MABEL · Alertas de AION 2",
    },
  },
  {
    id: "welcome",
    label: "Boas-vindas",
    content: "",
    embed: {
      color: "#a8dd5c",
      title: "Bem-vindo(a) à SpacePonies! 🪐",
      description: "Oi, **novo membro**! Eu sou a MABEL. Leia as regras em #regras e escolha seus cargos em #cargos.",
      fields: [["Membros", "—"]],
      footer: "MABEL · Boas-vindas (planejado)",
    },
  },
  {
    id: "ticket",
    label: "Ticket",
    content: "",
    embed: {
      color: "#34e3c4",
      title: "🎫 Ticket aberto",
      description: "Assunto: **recrutamento**. Um membro da staff responderá em breve.",
      fields: [
        ["Aberto por", "@membro"],
        ["Status", "Aguardando"],
      ],
      footer: "MABEL · Tickets (planejado)",
    },
  },
];

function md(s: string) {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") ? <strong key={i} className="font-semibold text-white">{part.slice(2, -2)}</strong> : part));
}

export function DiscordEmbedDemo() {
  const [id, setId] = useState(scenarios[0].id);
  const s = scenarios.find((x) => x.id === id)!;
  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
      <div role="tablist" aria-label="Exemplos de mensagens" className="flex gap-2 overflow-x-auto lg:flex-col">
        {scenarios.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={x.id === id}
            onClick={() => setId(x.id)}
            className={cn("min-h-11 shrink-0 border-l-2 px-4 text-left text-sm transition-colors", x.id === id ? "border-antenna bg-night text-mist" : "border-tide text-fog hover:text-mist")}
          >
            {x.label}
          </button>
        ))}
        <p className="mt-2 hidden text-xs leading-relaxed text-dim lg:block">Simulação ilustrativa. Os embeds reais podem variar conforme a configuração do servidor.</p>
      </div>

      {/* Réplica fiel ao layout de mensagens do Discord (tema escuro) */}
      <div role="tabpanel" className="rounded-md bg-[#313338] p-4 font-[system-ui] text-[15px] text-[#dbdee1] shadow-2xl shadow-black/40 md:p-6">
        <div className="flex gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/images/mabel-600.webp" alt="" className="h-10 w-10 shrink-0 rounded-full bg-[#1e1f22] object-cover object-top" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#a8dd5c]">MABEL</span>
              <span className="rounded-sm bg-[#5865f2] px-1 text-[10px] font-semibold uppercase text-white">App</span>
              <span className="text-xs text-[#949ba4]">Hoje às 19:20</span>
            </p>
            {s.content && <p className="mt-1"><span className="rounded bg-[#5865f2]/30 px-0.5 text-[#c9cdfb]">{s.content}</span></p>}
            <div key={s.id} className="mt-2 max-w-lg animate-[fadein_0.4s_ease] rounded border-l-4 bg-[#2b2d31] p-4" style={{ borderColor: s.embed.color }}>
              <p className="font-semibold text-white">{s.embed.title}</p>
              <p className="mt-2 text-sm leading-relaxed">{md(s.embed.description)}</p>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
                {s.embed.fields.map(([k, v]) => (
                  <div key={k}>
                    <dt className="font-semibold text-white">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-[#949ba4]">{s.embed.footer}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
