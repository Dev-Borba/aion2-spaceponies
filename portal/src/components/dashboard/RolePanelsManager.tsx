"use client";

/* eslint-disable @next/next/no-img-element -- emojis e imagens externas (HTTPS) */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, ExternalLink, Loader2, Pencil, Plus, Send, Smile, Trash2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Opcao = { label: string; emoji: string; buttonStyle: number; roleId: string };
type Kind = "cargos" | "tickets";
type Dados = {
  name: string;
  title: string;
  description: string;
  embedColor: number;
  embedImageUrl: string | null;
  embedThumbnailUrl: string | null;
  embedFooterText: string | null;
  embedFooterIconUrl: string | null;
  publishChannelId: string | null;
  selectionMode: "multiple" | "single";
  allowRemoval: boolean;
  // Só nos painéis de tickets.
  ticketCategoryId: string | null;
  staffRoleId: string | null;
  options: Opcao[];
};
type Painel = Dados & { id: string; state: "draft" | "published" | "archived"; publishedChannelId: string | null; publishedMessageId: string | null; revision: number };
type Recursos = {
  channels: { id: string; name: string }[];
  categories?: { id: string; name: string }[];
  roles: { id: string; name: string; color: number; assignable: boolean }[];
  emojis: { id: string; name: string; animated: boolean }[];
} | null;

const KINDS = {
  cargos: {
    api: "role-panels",
    title: "Escolha seus cargos",
    description: "Use os botões abaixo para escolher seus cargos.",
    novo: "Novo painel de cargos",
    nomeExemplo: "Ex.: Classes",
    botoesAjuda: "Cada botão dá um cargo. Clicar de novo tira o cargo, se você deixar.",
    botaoExemplo: "Ex.: Templário",
    nota: "A MABEL só consegue dar cargos que estão abaixo do cargo dela na lista de cargos do servidor. Toda mudança fica registrada no histórico, com quem fez.",
    vazio: "Nenhum painel ainda. Use “Novo painel” para criar o primeiro.",
  },
  tickets: {
    api: "ticket-panels",
    title: "Central de atendimento",
    description: "Escolha abaixo o tipo de atendimento que você precisa.",
    novo: "Novo painel de atendimento",
    nomeExemplo: "Ex.: Atendimento",
    botoesAjuda: "Cada botão abre um ticket com esse assunto, num canal privado que só a pessoa e a equipe veem.",
    botaoExemplo: "Ex.: Suporte",
    nota: "Cada pessoa pode ter um ticket aberto por vez. A MABEL precisa poder gerenciar canais e permissões na categoria escolhida. Toda mudança no painel fica registrada no histórico, com quem fez.",
    vazio: "Nenhum painel de atendimento ainda. Use “Novo painel” para criar o primeiro.",
  },
} as const;

const novo = (kind: Kind): Dados => ({
  name: "",
  title: KINDS[kind].title,
  description: KINDS[kind].description,
  embedColor: 0x006400,
  embedImageUrl: null,
  embedThumbnailUrl: null,
  embedFooterText: null,
  embedFooterIconUrl: null,
  publishChannelId: null,
  selectionMode: "multiple",
  allowRemoval: true,
  ticketCategoryId: null,
  staffRoleId: null,
  options: [{ label: "", emoji: "", buttonStyle: 1, roleId: "" }],
});
const dadosDe = (p: Painel): Dados => ({
  name: p.name,
  title: p.title,
  description: p.description,
  embedColor: p.embedColor,
  embedImageUrl: p.embedImageUrl,
  embedThumbnailUrl: p.embedThumbnailUrl,
  embedFooterText: p.embedFooterText,
  embedFooterIconUrl: p.embedFooterIconUrl,
  publishChannelId: p.publishChannelId,
  selectionMode: p.selectionMode ?? "multiple",
  allowRemoval: p.allowRemoval ?? true,
  ticketCategoryId: p.ticketCategoryId ?? null,
  staffRoleId: p.staffRoleId ?? null,
  options: p.options.map((o) => ({ label: o.label, emoji: o.emoji, buttonStyle: o.buttonStyle, roleId: o.roleId ?? "" })),
});

const hex = (n: number) => `#${n.toString(16).padStart(6, "0").toUpperCase()}`;
const https = (v: string | null) => Boolean(v && /^https:\/\/[^\s/@]+\.[^\s]+$/i.test(v.trim()));
const estilos = [
  { v: 1, nome: "Azul", cor: "bg-[#5865F2]" },
  { v: 2, nome: "Cinza", cor: "bg-[#4E5058]" },
  { v: 3, nome: "Verde", cor: "bg-[#248046]" },
  { v: 4, nome: "Vermelho", cor: "bg-[#DA373C]" },
] as const;
const custom = /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;

function Emoji({ e }: { e: string }) {
  const m = custom.exec(e);
  if (m) return <img src={`https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? "gif" : "png"}?size=32`} alt={`:${m[2]}:`} className="h-[18px] w-[18px] object-contain" />;
  return e ? <span aria-hidden>{e}</span> : null;
}

function Previa({ d }: { d: Dados }) {
  return (
    <div className="rounded bg-[#313338] p-4 text-[15px] text-[#dbdee1]">
      <div className="flex gap-3">
        <img src="/media/images/mabel-600.webp" alt="" className="h-10 w-10 shrink-0 rounded-full bg-[#1e1f22] object-cover object-top" />
        <div className="min-w-0 flex-1">
          <p>
            <span className="font-medium text-white">MABEL</span>
            <span className="ml-1.5 rounded-[3px] bg-[#5865F2] px-1 text-[10px] font-semibold text-white">APP</span>
            <span className="ml-2 text-xs text-[#949ba4]">hoje</span>
          </p>
          <div className="mt-1 grid max-w-[432px] grid-cols-[1fr_auto] gap-x-4 rounded-[4px] border-l-4 bg-[#2b2d31] py-2 pl-3 pr-4" style={{ borderLeftColor: hex(d.embedColor) }}>
            <div className="min-w-0 space-y-1.5">
              <p className="break-words font-semibold text-white">{d.title.trim() || <span className="text-[#949ba4]">Título</span>}</p>
              {d.description.trim() && <p className="whitespace-pre-wrap break-words text-sm">{d.description}</p>}
            </div>
            {https(d.embedThumbnailUrl) && <img src={d.embedThumbnailUrl!} alt="" className="mt-1 h-16 w-16 rounded object-cover" />}
            {https(d.embedImageUrl) && <img src={d.embedImageUrl!} alt="" className="col-span-2 mt-3 max-h-60 w-full rounded object-cover" />}
            {d.embedFooterText?.trim() && (
              <p className="col-span-2 mt-2 flex items-center gap-1.5 text-xs text-[#b5bac1]">
                {https(d.embedFooterIconUrl) && <img src={d.embedFooterIconUrl!} alt="" className="h-5 w-5 rounded-full object-cover" />}
                {d.embedFooterText}
              </p>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {d.options.map((o, i) => (
              <span key={i} className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-[3px] px-4 text-sm font-medium text-white", estilos.find((s) => s.v === o.buttonStyle)?.cor)}>
                <Emoji e={o.emoji} />
                {o.label.trim() || "Botão"}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Campo({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-mist">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-dim">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

/* ───────── Editor ───────── */

function Editor({ kind, inicial, erroInicial, publicado, rec, onCancel, onSave }: { kind: Kind; inicial: Dados; erroInicial: string | null; publicado: boolean; rec: Recursos; onCancel: () => void; onSave: (d: Dados, publicar: boolean) => Promise<string | null> }) {
  const [d, setD] = useState(inicial);
  const [salvando, setSalvando] = useState<null | "salvar" | "publicar">(null);
  const [erro, setErro] = useState<string | null>(erroInicial);
  const [emojiAberto, setEmojiAberto] = useState<number | null>(null);
  const set = <K extends keyof Dados>(k: K, v: Dados[K]) => setD((x) => ({ ...x, [k]: v }));
  const setOp = (i: number, o: Partial<Opcao>) => setD((x) => ({ ...x, options: x.options.map((op, j) => (j === i ? { ...op, ...o } : op)) }));
  const mover = (i: number, dir: -1 | 1) =>
    setD((x) => {
      const ops = [...x.options];
      [ops[i], ops[i + dir]] = [ops[i + dir], ops[i]];
      return { ...x, options: ops };
    });
  const usados = new Set(d.options.map((o) => o.roleId).filter(Boolean));

  const enviar = async (publicar: boolean) => {
    setSalvando(publicar ? "publicar" : "salvar");
    setErro(await onSave(d, publicar));
    setSalvando(null);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enviar(false);
      }}
      className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_440px]"
    >
      <div className="min-w-0 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Nome" hint="Só para a administração se achar na lista.">
            <input className="input" required maxLength={100} placeholder={KINDS[kind].nomeExemplo} value={d.name} onChange={(e) => set("name", e.target.value)} />
          </Campo>
          <Campo label="Canal" hint="Onde a mensagem com os botões vai ficar.">
            {rec ? (
              <select className="input" value={d.publishChannelId ?? ""} onChange={(e) => set("publishChannelId", e.target.value || null)}>
                <option value="">Escolha um canal…</option>
                {rec.channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input className="input font-mono" inputMode="numeric" placeholder="ID do canal" value={d.publishChannelId ?? ""} onChange={(e) => set("publishChannelId", e.target.value.replace(/\D/g, "") || null)} />
            )}
          </Campo>
        </div>

        {kind === "tickets" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Categoria dos tickets" hint="Onde a MABEL cria o canal privado de cada ticket.">
              {rec ? (
                <select className="input" value={d.ticketCategoryId ?? ""} onChange={(e) => set("ticketCategoryId", e.target.value || null)}>
                  <option value="">Escolha uma categoria…</option>
                  {(rec.categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input className="input font-mono" inputMode="numeric" placeholder="ID da categoria" value={d.ticketCategoryId ?? ""} onChange={(e) => set("ticketCategoryId", e.target.value.replace(/\D/g, "") || null)} />
              )}
            </Campo>
            <Campo label="Cargo da equipe" hint="Quem vê e responde os tickets.">
              {rec ? (
                <select className="input" value={d.staffRoleId ?? ""} onChange={(e) => set("staffRoleId", e.target.value || null)}>
                  <option value="">Escolha um cargo…</option>
                  {rec.roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      @{r.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input className="input font-mono" inputMode="numeric" placeholder="ID do cargo" value={d.staffRoleId ?? ""} onChange={(e) => set("staffRoleId", e.target.value.replace(/\D/g, "") || null)} />
              )}
            </Campo>
          </div>
        )}

        {/* Botões */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-mist">Botões ({d.options.length}/5)</legend>
          <p className="text-xs text-dim">{KINDS[kind].botoesAjuda}</p>
          {d.options.map((o, i) => (
            <div key={i} className="space-y-3 rounded border border-tide/60 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-dim">Botão {i + 1}</span>
                <span className="flex gap-1">
                  <button type="button" aria-label={`Subir botão ${i + 1}`} disabled={i === 0} onClick={() => mover(i, -1)} className="flex h-8 w-8 items-center justify-center rounded text-fog hover:bg-night disabled:opacity-30">
                    <ArrowUp className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label={`Descer botão ${i + 1}`} disabled={i === d.options.length - 1} onClick={() => mover(i, 1)} className="flex h-8 w-8 items-center justify-center rounded text-fog hover:bg-night disabled:opacity-30">
                    <ArrowDown className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label={`Remover botão ${i + 1}`} onClick={() => set("options", d.options.filter((_, j) => j !== i))} className="flex h-8 w-8 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </span>
              </div>
              <div className={cn("grid gap-3", kind === "cargos" && "sm:grid-cols-[1fr_1fr]")}>
                {kind === "cargos" && (
                <Campo label="Cargo">
                  {rec ? (
                    <select className="input" required value={o.roleId} onChange={(e) => setOp(i, { roleId: e.target.value })}>
                      <option value="">Escolha um cargo…</option>
                      {rec.roles.map((r) => (
                        <option key={r.id} value={r.id} disabled={(!r.assignable || (usados.has(r.id) && r.id !== o.roleId)) && r.id !== o.roleId}>
                          @{r.name}
                          {!r.assignable ? " (acima do cargo da MABEL)" : usados.has(r.id) && r.id !== o.roleId ? " (já usado)" : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input className="input font-mono" required inputMode="numeric" placeholder="ID do cargo" value={o.roleId} onChange={(e) => setOp(i, { roleId: e.target.value.replace(/\D/g, "") })} />
                  )}
                </Campo>
                )}
                <Campo label="Texto do botão">
                  <input className="input" required maxLength={80} placeholder={KINDS[kind].botaoExemplo} value={o.label} onChange={(e) => setOp(i, { label: e.target.value })} />
                </Campo>
              </div>
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <span className="text-sm font-medium text-mist">Emoji</span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <input className="input w-24 text-center" aria-label={`Emoji do botão ${i + 1}`} placeholder="—" value={custom.test(o.emoji) ? "" : o.emoji} onChange={(e) => setOp(i, { emoji: e.target.value.trim() })} />
                    {custom.test(o.emoji) && (
                      <span className="flex h-10 items-center gap-1 rounded border border-tide px-2">
                        <Emoji e={o.emoji} />
                        <button type="button" aria-label="Tirar emoji" onClick={() => setOp(i, { emoji: "" })} className="text-fog hover:text-mist">
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </span>
                    )}
                    {rec && rec.emojis.length > 0 && (
                      <button type="button" aria-expanded={emojiAberto === i} onClick={() => setEmojiAberto(emojiAberto === i ? null : i)} className="flex h-10 items-center gap-1.5 rounded border border-tide px-3 text-sm text-fog hover:text-mist">
                        <Smile className="h-4 w-4" aria-hidden /> Do servidor
                      </button>
                    )}
                  </span>
                </div>
                <div role="radiogroup" aria-label={`Cor do botão ${i + 1}`} className="flex gap-1.5">
                  {estilos.map((s) => (
                    <button key={s.v} type="button" role="radio" aria-checked={o.buttonStyle === s.v} aria-label={s.nome} title={s.nome} onClick={() => setOp(i, { buttonStyle: s.v })} className={cn("h-10 w-10 rounded", s.cor, o.buttonStyle === s.v ? "ring-2 ring-lime ring-offset-2 ring-offset-abyss" : "opacity-70 hover:opacity-100")} />
                  ))}
                </div>
              </div>
              {emojiAberto === i && rec && (
                <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto rounded border border-tide/60 p-2">
                  {rec.emojis.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      title={`:${em.name}:`}
                      onClick={() => {
                        setOp(i, { emoji: `<${em.animated ? "a" : ""}:${em.name}:${em.id}>` });
                        setEmojiAberto(null);
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded hover:bg-night"
                    >
                      <img src={`https://cdn.discordapp.com/emojis/${em.id}.${em.animated ? "gif" : "png"}?size=32`} alt={`:${em.name}:`} className="h-6 w-6 object-contain" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {d.options.length < 5 && (
            <button type="button" onClick={() => set("options", [...d.options, { label: "", emoji: "", buttonStyle: 1, roleId: "" }])} className="btn btn-ghost min-h-10 px-4 text-sm">
              <Plus className="h-4 w-4" aria-hidden /> Adicionar botão
            </button>
          )}
        </fieldset>

        {kind === "cargos" && (
        <>
        <fieldset>
          <legend className="text-sm font-medium text-mist">Quantos cargos cada pessoa pode ter</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["multiple", "Vários", "A pessoa pode ter mais de um cargo deste painel."],
                ["single", "Um só", "Ao escolher um, a MABEL tira os outros deste painel."],
              ] as const
            ).map(([v, t, h]) => (
              <label key={v} className={cn("flex cursor-pointer items-start gap-3 rounded border p-3", d.selectionMode === v ? "border-lime/70 bg-lime/5" : "border-tide/60 hover:border-tide")}>
                <input type="radio" name="selectionMode" className="mt-1 accent-lime" checked={d.selectionMode === v} onChange={() => set("selectionMode", v)} />
                <span>
                  <span className="block text-sm text-mist">{t}</span>
                  <span className="block text-xs text-dim">{h}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm text-fog">
          <input type="checkbox" className="accent-lime" checked={d.allowRemoval} onChange={(e) => set("allowRemoval", e.target.checked)} /> Clicar de novo tira o cargo
        </label>
        </>
        )}

        {/* Mensagem */}
        <fieldset className="space-y-4 rounded border border-tide/60 p-4">
          <legend className="px-1 text-sm font-medium text-mist">Mensagem</legend>
          <div className="flex flex-wrap items-end gap-4">
            <Campo label="Cor">
              <span className="flex items-center gap-2">
                <input type="color" aria-label="Cor da mensagem" value={hex(d.embedColor)} onChange={(e) => set("embedColor", parseInt(e.target.value.slice(1), 16))} className="h-10 w-14 cursor-pointer rounded border border-tide bg-transparent" />
                <code className="text-sm text-fog">{hex(d.embedColor)}</code>
              </span>
            </Campo>
          </div>
          <Campo label="Título" hint={`${d.title.length}/256`}>
            <input className="input" required maxLength={256} value={d.title} onChange={(e) => set("title", e.target.value)} />
          </Campo>
          <Campo label="Descrição" hint={`${d.description.length}/4096`}>
            <textarea className="input min-h-24 py-2" maxLength={4096} value={d.description} onChange={(e) => set("description", e.target.value)} />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Imagem grande" hint="Opcional. Link HTTPS.">
              <input className="input" type="url" placeholder="https://…" value={d.embedImageUrl ?? ""} onChange={(e) => set("embedImageUrl", e.target.value || null)} />
            </Campo>
            <Campo label="Miniatura" hint="Opcional. Link HTTPS.">
              <input className="input" type="url" placeholder="https://…" value={d.embedThumbnailUrl ?? ""} onChange={(e) => set("embedThumbnailUrl", e.target.value || null)} />
            </Campo>
            <Campo label="Rodapé" hint="Opcional.">
              <input className="input" maxLength={2048} value={d.embedFooterText ?? ""} onChange={(e) => set("embedFooterText", e.target.value || null)} />
            </Campo>
            <Campo label="Ícone do rodapé" hint="Opcional. Link HTTPS; precisa de texto no rodapé.">
              <input className="input" type="url" placeholder="https://…" value={d.embedFooterIconUrl ?? ""} onChange={(e) => set("embedFooterIconUrl", e.target.value || null)} />
            </Campo>
          </div>
        </fieldset>

        {erro && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
          </p>
        )}
        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          {publicado ? (
            <button type="submit" disabled={!!salvando} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Salvar e atualizar no Discord
            </button>
          ) : (
            <>
              <button type="button" disabled={!!salvando} onClick={() => void enviar(true)} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
                {salvando === "publicar" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Salvar e publicar
              </button>
              <button type="submit" disabled={!!salvando} className="btn btn-ghost min-h-11 px-6 disabled:opacity-40">
                {salvando === "salvar" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar rascunho
              </button>
            </>
          )}
          <button type="button" disabled={!!salvando} onClick={onCancel} className="btn btn-ghost min-h-11 px-6">
            Cancelar
          </button>
        </div>
      </div>
      <aside className="xl:sticky xl:top-6 xl:self-start">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Prévia</p>
        <p className="mb-3 text-sm text-fog">Como a mensagem aparece no canal.</p>
        <Previa d={d} />
      </aside>
    </form>
  );
}

/* ───────── Tela principal ───────── */

export function TicketPanelsManager({ guildId }: { guildId: string }) {
  return <PanelsManager guildId={guildId} kind="tickets" />;
}

export function RolePanelsManager({ guildId }: { guildId: string }) {
  return <PanelsManager guildId={guildId} kind="cargos" />;
}

function PanelsManager({ guildId, kind }: { guildId: string; kind: Kind }) {
  const [lista, setLista] = useState<Painel[] | null>(null);
  const [rec, setRec] = useState<Recursos>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditandoBruto] = useState<Painel | "novo" | null>(null);
  // Erro que precisa sobreviver quando o editor reabre com a versão nova (rascunho salvo, publicação recusada).
  const [erroEditor, setErroEditor] = useState<string | null>(null);
  const setEditando = (p: Painel | "novo" | null, erro: string | null = null) => {
    setErroEditor(erro);
    setEditandoBruto(p);
  };
  const [confirmar, setConfirmar] = useState<{ id: string; acao: "excluir" | "tirar" } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const base = `/api/dashboard/guilds/${guildId}/${KINDS[kind].api}`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os painéis.");
      setLista(d.panels);
      setRec(d.resources);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os painéis.");
    }
  }, [base]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const canal = useMemo(() => new Map((rec?.channels ?? []).map((c) => [c.id, c.name])), [rec]);
  const cargo = useMemo(() => new Map((rec?.roles ?? []).map((r) => [r.id, r.name])), [rec]);
  const categoria = useMemo(() => new Map((rec?.categories ?? []).map((c) => [c.id, c.name])), [rec]);

  const chamar = async (url: string, init: RequestInit) => {
    const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init.headers } }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.status === 409) void carregar();
    return r?.ok ? { ok: true as const, d } : { ok: false as const, erro: d?.error ?? "Não foi possível concluir." };
  };

  const salvar = async (dados: Dados, publicar: boolean): Promise<string | null> => {
    const atual = editando && editando !== "novo" ? editando : null;
    const r = atual ? await chamar(`${base}/${atual.id}`, { method: "PUT", body: JSON.stringify({ expectedRevision: atual.revision, panel: dados }) }) : await chamar(base, { method: "POST", body: JSON.stringify(dados) });
    if (!r.ok) return r.erro;
    let painel: Painel = r.d.panel;
    if (publicar) {
      const p = await chamar(`${base}/${painel.id}/publish`, { method: "POST", body: JSON.stringify({ expectedRevision: painel.revision }) });
      if (!p.ok) {
        // O rascunho ficou salvo; continua no editor com a versão nova para tentar de novo.
        const msg = `Rascunho salvo, mas não publiquei: ${p.erro}`;
        setEditando(painel, msg);
        return msg;
      }
      painel = p.d.panel;
    }
    setEditando(null);
    setAviso(publicar ? `“${painel.name}” foi publicado em #${canal.get(painel.publishedChannelId ?? "") ?? "canal"}.` : atual?.state === "published" ? `“${painel.name}” foi salvo e a mensagem no Discord foi atualizada.` : `Rascunho “${painel.name}” salvo.`);
    await carregar();
    return null;
  };

  const acao = async (p: Painel, tipo: "publicar" | "tirar" | "excluir") => {
    setOcupado(p.id);
    setErro(null);
    const r =
      tipo === "publicar"
        ? await chamar(`${base}/${p.id}/publish`, { method: "POST", body: JSON.stringify({ expectedRevision: p.revision }) })
        : tipo === "tirar"
          ? await chamar(`${base}/${p.id}/publish?revision=${p.revision}`, { method: "DELETE" })
          : await chamar(`${base}/${p.id}?revision=${p.revision}`, { method: "DELETE" });
    if (!r.ok) setErro(r.erro);
    else {
      setAviso(tipo === "publicar" ? `“${p.name}” foi publicado no Discord.` : tipo === "tirar" ? `“${p.name}” saiu do Discord e voltou a ser rascunho.` : `“${p.name}” foi excluído.`);
      await carregar();
    }
    setConfirmar(null);
    setOcupado(null);
  };

  if (editando)
    return (
      <div>
        <h2 className="mb-6 text-lg font-semibold text-mist">{editando === "novo" ? KINDS[kind].novo : `Editar “${editando.name}”`}</h2>
        <Editor kind={kind} key={editando === "novo" ? "novo" : `${editando.id}-${editando.revision}`} inicial={editando === "novo" ? novo(kind) : dadosDe(editando)} erroInicial={erroEditor} publicado={editando !== "novo" && editando.state === "published"} rec={rec} onCancel={() => setEditando(null)} onSave={salvar} />
      </div>
    );

  return (
    <div className="space-y-6">
      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded border border-lime/40 bg-lime/10 px-4 py-3 text-sm text-mist">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden />
          <span className="flex-1">{aviso}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="text-fog hover:text-mist">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </p>
      )}
      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
          <span className="flex-1">{erro}</span>
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" disabled={!lista} onClick={() => { setAviso(null); setEditando("novo"); }} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Novo painel
        </button>
      </div>

      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando painéis…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((p) => {
            const pub = p.state === "published";
            const link = pub && p.publishedChannelId && p.publishedMessageId ? `https://discord.com/channels/${guildId}/${p.publishedChannelId}/${p.publishedMessageId}` : null;
            return (
              <li key={p.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-mist">
                    {p.name}
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider", pub ? "bg-lime/15 text-lime" : "bg-tide text-fog")}>{pub ? "No Discord" : "Rascunho"}</span>
                  </p>
                  <p className="mt-1 text-xs text-dim">
                    {pub ? `em #${canal.get(p.publishedChannelId ?? "") ?? "canal"}` : p.publishChannelId ? `vai para #${canal.get(p.publishChannelId) ?? "canal"}` : "sem canal"}
                    {kind === "cargos"
                      ? ` · ${p.selectionMode === "single" ? "um cargo só" : "vários cargos"}${p.allowRemoval ? " · clicar de novo tira" : ""}`
                      : ` · categoria ${p.ticketCategoryId ? (categoria.get(p.ticketCategoryId) ?? "removida") : "não escolhida"} · equipe ${p.staffRoleId ? `@${cargo.get(p.staffRoleId) ?? "cargo removido"}` : "não escolhida"}`}
                  </p>
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {p.options.map((o, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded border border-tide/60 px-2 py-0.5 text-xs text-fog">
                        <Emoji e={o.emoji} /> {o.label}
                        {kind === "cargos" && ` → @${cargo.get(o.roleId) ?? (o.roleId ? "cargo removido" : "sem cargo")}`}
                      </span>
                    ))}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {confirmar?.id === p.id ? (
                    <>
                      <span className="mr-1 text-xs text-danger">{confirmar.acao === "excluir" ? (pub ? "Excluir e apagar a mensagem?" : "Excluir de vez?") : "Apagar a mensagem do Discord?"}</span>
                      <button type="button" disabled={ocupado === p.id} onClick={() => void acao(p, confirmar.acao)} className="min-h-9 rounded bg-danger/90 px-3 text-sm font-medium text-white hover:bg-danger disabled:opacity-50">
                        {ocupado === p.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Confirmar"}
                      </button>
                      <button type="button" onClick={() => setConfirmar(null)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night">
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
                          <ExternalLink className="h-4 w-4" aria-hidden /> Ver
                        </a>
                      )}
                      {!pub && (
                        <button type="button" disabled={ocupado === p.id} onClick={() => void acao(p, "publicar")} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-lime hover:bg-night disabled:opacity-50">
                          {ocupado === p.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Publicar
                        </button>
                      )}
                      {pub && (
                        <button type="button" onClick={() => setConfirmar({ id: p.id, acao: "tirar" })} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
                          <Undo2 className="h-4 w-4" aria-hidden /> Tirar do Discord
                        </button>
                      )}
                      <button type="button" aria-label={`Editar ${p.name}`} onClick={() => { setAviso(null); setEditando(p); }} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Excluir ${p.name}`} onClick={() => setConfirmar({ id: p.id, acao: "excluir" })} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">{KINDS[kind].vazio}</p>
      )}
      <p className="max-w-2xl text-xs leading-relaxed text-dim">{KINDS[kind].nota}</p>
    </div>
  );
}
