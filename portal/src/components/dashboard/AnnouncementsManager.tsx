"use client";

/* eslint-disable @next/next/no-img-element -- imagens externas (HTTPS) */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarClock, CalendarX, CheckCircle2, Copy, ExternalLink, Loader2, Pencil, Plus, Send, Trash2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Dados = {
  name: string;
  publishChannelId: string | null;
  mentionRoleId: string | null;
  messageContent: string;
  embedEnabled: boolean;
  embedTitle: string;
  embedDescription: string;
  embedColor: number;
  embedImageUrl: string | null;
  embedThumbnailUrl: string | null;
  embedFooterText: string | null;
  embedFooterIconUrl: string | null;
};
type Anuncio = Dados & {
  id: string;
  state: "draft" | "published" | "archived";
  publishedChannelId: string | null;
  publishedMessageId: string | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  lastError: string | null;
  revision: number;
};
type Recursos = { channels: { id: string; name: string }[]; roles: { id: string; name: string; color: number }[] } | null;
type Quando = "agora" | "agendar" | "rascunho";

const novo = (): Dados => ({
  name: "",
  publishChannelId: null,
  mentionRoleId: null,
  messageContent: "",
  embedEnabled: true,
  embedTitle: "",
  embedDescription: "",
  embedColor: 0x006400,
  embedImageUrl: null,
  embedThumbnailUrl: null,
  embedFooterText: null,
  embedFooterIconUrl: null,
});
const dadosDe = (a: Dados): Dados => ({
  name: a.name,
  publishChannelId: a.publishChannelId,
  mentionRoleId: a.mentionRoleId,
  messageContent: a.messageContent,
  embedEnabled: a.embedEnabled,
  embedTitle: a.embedTitle,
  embedDescription: a.embedDescription,
  embedColor: a.embedColor,
  embedImageUrl: a.embedImageUrl,
  embedThumbnailUrl: a.embedThumbnailUrl,
  embedFooterText: a.embedFooterText,
  embedFooterIconUrl: a.embedFooterIconUrl,
});

const hex = (n: number) => `#${n.toString(16).padStart(6, "0").toUpperCase()}`;
const https = (v: string | null) => Boolean(v && /^https:\/\/[^\s/@]+\.[^\s]+$/i.test(v.trim()));
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
/** ISO → valor do campo datetime-local (horário do computador). */
function paraCampo(iso: string | null) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 60 * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const MAX_TEXTO = 1970;

function Previa({ d, guildId, rec }: { d: Dados; guildId: string; rec: Recursos }) {
  const mencao = d.mentionRoleId ? (d.mentionRoleId === guildId ? "@everyone" : `@${rec?.roles.find((r) => r.id === d.mentionRoleId)?.name ?? "cargo"}`) : null;
  const temEmbed = d.embedEnabled && (d.embedTitle.trim() || d.embedDescription.trim() || https(d.embedImageUrl) || https(d.embedThumbnailUrl));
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
          {(mencao || d.messageContent.trim()) && (
            <p className="whitespace-pre-wrap break-words">
              {mencao && <span className="rounded-[3px] bg-[#5865F2]/30 px-0.5 font-medium text-[#c9cdfb]">{mencao}</span>}
              {mencao && d.messageContent.trim() && "\n"}
              {d.messageContent.trim()}
            </p>
          )}
          {temEmbed ? (
            <div className="mt-1 grid max-w-[432px] grid-cols-[1fr_auto] gap-x-4 rounded-[4px] border-l-4 bg-[#2b2d31] py-2 pl-3 pr-4" style={{ borderLeftColor: hex(d.embedColor) }}>
              <div className="min-w-0 space-y-1.5">
                {d.embedTitle.trim() && <p className="break-words font-semibold text-white">{d.embedTitle}</p>}
                {d.embedDescription.trim() && <p className="whitespace-pre-wrap break-words text-sm">{d.embedDescription}</p>}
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
          ) : (
            !mencao && !d.messageContent.trim() && <p className="text-sm italic text-[#949ba4]">Escreva o texto ou preencha o quadro.</p>
          )}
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

type Salvar = (d: Dados, quando: Quando, at: string | null, horario: string) => Promise<string | null>;

function Editor({ guildId, inicial, atual, erroInicial, escolha, rec, onCancel, onSave }: { guildId: string; inicial: Dados; atual: Anuncio | null; erroInicial: string | null; escolha?: { quando: Quando; horario: string }; rec: Recursos; onCancel: () => void; onSave: Salvar }) {
  const [d, setD] = useState(inicial);
  const publicado = atual?.state === "published";
  // Depois de uma falha, mantém o que a pessoa tinha escolhido (nunca volta sozinho para "Agora").
  const [quando, setQuando] = useState<Quando>(escolha?.quando ?? (atual?.scheduledAt ? "agendar" : atual ? "rascunho" : "agora"));
  const [horario, setHorario] = useState(escolha?.horario ?? paraCampo(atual?.scheduledAt ?? null));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(erroInicial);
  const set = <K extends keyof Dados>(k: K, v: Dados[K]) => setD((x) => ({ ...x, [k]: v }));

  const enviar = async () => {
    let at: string | null = null;
    if (!publicado && quando === "agendar") {
      const t = new Date(horario);
      if (!horario || Number.isNaN(t.getTime())) return setErro("Escolha o dia e a hora do anúncio.");
      at = t.toISOString();
    }
    setSalvando(true);
    setErro(await onSave(d, publicado ? "rascunho" : quando, at, horario));
    setSalvando(false);
  };

  const botao = publicado ? "Salvar e atualizar no Discord" : quando === "agora" ? "Salvar e publicar agora" : quando === "agendar" ? "Salvar e agendar" : "Salvar rascunho";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enviar();
      }}
      className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_440px]"
    >
      <div className="min-w-0 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Nome" hint="Só para a administração se achar na lista.">
            <input className="input" required maxLength={100} placeholder="Ex.: Aviso do fim de semana" value={d.name} onChange={(e) => set("name", e.target.value)} />
          </Campo>
          <Campo label="Canal" hint={publicado ? "Trocar o canal apaga a mensagem antiga e posta de novo no canal novo." : "Onde o anúncio vai ser postado."}>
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

        <Campo label="Mencionar" hint="Quem recebe notificação quando o anúncio sai. Editar depois não menciona de novo.">
          {rec ? (
            <select className="input" value={d.mentionRoleId ?? ""} onChange={(e) => set("mentionRoleId", e.target.value || null)}>
              <option value="">Ninguém</option>
              <option value={guildId}>@everyone (todo mundo)</option>
              {rec.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  @{r.name}
                </option>
              ))}
            </select>
          ) : (
            <input className="input font-mono" inputMode="numeric" placeholder="ID do cargo (vazio = ninguém)" value={d.mentionRoleId ?? ""} onChange={(e) => set("mentionRoleId", e.target.value.replace(/\D/g, "") || null)} />
          )}
        </Campo>

        <Campo label="Texto da mensagem" hint={`Opcional se você usar o quadro. ${d.messageContent.length}/${MAX_TEXTO}`}>
          <textarea className="input min-h-24 py-2" maxLength={MAX_TEXTO} value={d.messageContent} onChange={(e) => set("messageContent", e.target.value)} />
        </Campo>

        <fieldset className="space-y-4 rounded border border-tide/60 p-4">
          <legend className="px-1 text-sm font-medium text-mist">Quadro (embed)</legend>
          <label className="flex items-center gap-2 text-sm text-fog">
            <input type="checkbox" className="accent-lime" checked={d.embedEnabled} onChange={(e) => set("embedEnabled", e.target.checked)} /> Usar o quadro colorido
          </label>
          {d.embedEnabled && (
            <>
              <Campo label="Cor">
                <span className="flex items-center gap-2">
                  <input type="color" aria-label="Cor do quadro" value={hex(d.embedColor)} onChange={(e) => set("embedColor", parseInt(e.target.value.slice(1), 16))} className="h-10 w-14 cursor-pointer rounded border border-tide bg-transparent" />
                  <code className="text-sm text-fog">{hex(d.embedColor)}</code>
                </span>
              </Campo>
              <Campo label="Título" hint={`${d.embedTitle.length}/256`}>
                <input className="input" maxLength={256} value={d.embedTitle} onChange={(e) => set("embedTitle", e.target.value)} />
              </Campo>
              <Campo label="Descrição" hint={`${d.embedDescription.length}/4096`}>
                <textarea className="input min-h-32 py-2" maxLength={4096} value={d.embedDescription} onChange={(e) => set("embedDescription", e.target.value)} />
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
            </>
          )}
        </fieldset>

        {!publicado && (
          <fieldset>
            <legend className="text-sm font-medium text-mist">Quando enviar</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["agora", "Agora", "A MABEL posta assim que você salvar."],
                  ["agendar", "Agendar", "A MABEL posta sozinha no dia e hora escolhidos."],
                  ["rascunho", "Depois", "Só guarda o rascunho, sem enviar."],
                ] as const
              ).map(([v, t, h]) => (
                <label key={v} className={cn("flex cursor-pointer items-start gap-3 rounded border p-3", quando === v ? "border-lime/70 bg-lime/5" : "border-tide/60 hover:border-tide")}>
                  <input type="radio" name="quando" className="mt-1 accent-lime" checked={quando === v} onChange={() => setQuando(v)} />
                  <span>
                    <span className="block text-sm text-mist">{t}</span>
                    <span className="block text-xs text-dim">{h}</span>
                  </span>
                </label>
              ))}
            </div>
            {quando === "agendar" && (
              <div className="mt-3 max-w-xs">
                <Campo label="Dia e hora" hint="No horário do seu computador. Até 60 dias para a frente.">
                  <input className="input" type="datetime-local" required value={horario} onChange={(e) => setHorario(e.target.value)} />
                </Campo>
              </div>
            )}
          </fieldset>
        )}

        {erro && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
          </p>
        )}
        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          <button type="submit" disabled={salvando} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : quando === "agendar" && !publicado ? <CalendarClock className="h-4 w-4" aria-hidden /> : quando === "rascunho" && !publicado ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} {botao}
          </button>
          <button type="button" disabled={salvando} onClick={onCancel} className="btn btn-ghost min-h-11 px-6">
            Cancelar
          </button>
        </div>
      </div>
      <aside className="xl:sticky xl:top-6 xl:self-start">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Prévia</p>
        <p className="mb-3 text-sm text-fog">Como o anúncio aparece no canal.</p>
        <Previa d={d} guildId={guildId} rec={rec} />
      </aside>
    </form>
  );
}

/* ───────── Tela principal ───────── */

type Editando = { anuncio: Anuncio | null; dados: Dados; erro: string | null; escolha?: { quando: Quando; horario: string } };

export function AnnouncementsManager({ guildId }: { guildId: string }) {
  const [lista, setLista] = useState<Anuncio[] | null>(null);
  const [rec, setRec] = useState<Recursos>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Editando | null>(null);
  const [confirmar, setConfirmar] = useState<{ id: string; acao: "excluir" | "tirar" } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const base = `/api/dashboard/guilds/${guildId}/announcements`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os anúncios.");
      setLista(d.announcements);
      setRec(d.resources);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os anúncios.");
    }
  }, [base]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const canal = useMemo(() => new Map((rec?.channels ?? []).map((c) => [c.id, c.name])), [rec]);
  const nomeMencao = (id: string | null) => (!id ? null : id === guildId ? "@everyone" : `@${rec?.roles.find((r) => r.id === id)?.name ?? "cargo removido"}`);

  const chamar = async (url: string, init: RequestInit) => {
    const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init.headers } }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.status === 409) void carregar();
    return r?.ok ? { ok: true as const, d } : { ok: false as const, erro: d?.error ?? "Não foi possível concluir." };
  };

  const salvar: Salvar = async (dados, quando, at, horario) => {
    const atual = editando?.anuncio ?? null;
    const r = atual ? await chamar(`${base}/${atual.id}`, { method: "PUT", body: JSON.stringify({ expectedRevision: atual.revision, announcement: dados }) }) : await chamar(base, { method: "POST", body: JSON.stringify(dados) });
    if (!r.ok) return r.erro;
    let a: Anuncio = r.d.announcement;
    const passo =
      a.state === "published"
        ? null
        : quando === "agora"
          ? chamar(`${base}/${a.id}/publish`, { method: "POST", body: JSON.stringify({ expectedRevision: a.revision }) })
          : quando === "agendar"
            ? chamar(`${base}/${a.id}/schedule`, { method: "POST", body: JSON.stringify({ expectedRevision: a.revision, at }) })
            : a.scheduledAt
              ? chamar(`${base}/${a.id}/schedule?revision=${a.revision}`, { method: "DELETE" })
              : null;
    if (passo) {
      const p = await passo;
      if (!p.ok) {
        // O rascunho ficou salvo; continua no editor com a versão nova para tentar de novo.
        const msg = `Rascunho salvo, mas ${quando === "agora" ? "não publiquei" : quando === "agendar" ? "não agendei" : "não cancelei o agendamento"}: ${p.erro}`;
        setEditando({ anuncio: a, dados: dadosDe(a), erro: msg, escolha: { quando, horario } });
        return msg;
      }
      a = p.d.announcement;
    }
    setEditando(null);
    setAviso(
      atual?.state === "published"
        ? `“${a.name}” foi salvo e a mensagem no Discord foi atualizada.`
        : a.state === "published"
          ? `“${a.name}” foi publicado em #${canal.get(a.publishedChannelId ?? "") ?? "canal"}.`
          : a.scheduledAt
            ? `“${a.name}” foi agendado para ${dataHora(a.scheduledAt)}.`
            : `Rascunho “${a.name}” salvo.`,
    );
    await carregar();
    return null;
  };

  const acao = async (a: Anuncio, tipo: "publicar" | "desagendar" | "tirar" | "excluir") => {
    setOcupado(a.id);
    setErro(null);
    const r =
      tipo === "publicar"
        ? await chamar(`${base}/${a.id}/publish`, { method: "POST", body: JSON.stringify({ expectedRevision: a.revision }) })
        : tipo === "desagendar"
          ? await chamar(`${base}/${a.id}/schedule?revision=${a.revision}`, { method: "DELETE" })
          : tipo === "tirar"
            ? await chamar(`${base}/${a.id}/publish?revision=${a.revision}`, { method: "DELETE" })
            : await chamar(`${base}/${a.id}?revision=${a.revision}`, { method: "DELETE" });
    if (!r.ok) setErro(r.erro);
    else {
      setAviso(
        tipo === "publicar" ? `“${a.name}” foi publicado no Discord.` : tipo === "desagendar" ? `O agendamento de “${a.name}” foi cancelado. Ele continua como rascunho.` : tipo === "tirar" ? `“${a.name}” saiu do Discord e voltou a ser rascunho.` : `“${a.name}” foi excluído.`,
      );
      await carregar();
    }
    setConfirmar(null);
    setOcupado(null);
  };

  const abrir = (e: Editando) => {
    setAviso(null);
    setEditando(e);
  };

  if (editando)
    return (
      <div>
        <h2 className="mb-6 text-lg font-semibold text-mist">{editando.anuncio ? `Editar “${editando.anuncio.name}”` : "Novo anúncio"}</h2>
        <Editor
          guildId={guildId}
          key={editando.anuncio ? `${editando.anuncio.id}-${editando.anuncio.revision}` : `novo-${editando.dados.name}`}
          inicial={editando.dados}
          atual={editando.anuncio}
          erroInicial={editando.erro}
          escolha={editando.escolha}
          rec={rec}
          onCancel={() => {
            setEditando(null);
            // Um rascunho pode ter sido salvo mesmo com o envio recusado.
            void carregar();
          }}
          onSave={salvar}
        />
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
        <button type="button" disabled={!lista} onClick={() => abrir({ anuncio: null, dados: novo(), erro: null })} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Novo anúncio
        </button>
      </div>

      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando anúncios…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((a) => {
            const pub = a.state === "published";
            const agendado = !pub && Boolean(a.scheduledAt);
            const falhou = !pub && !agendado && Boolean(a.lastError);
            const link = pub && a.publishedChannelId && a.publishedMessageId ? `https://discord.com/channels/${guildId}/${a.publishedChannelId}/${a.publishedMessageId}` : null;
            const selo = pub ? ["No Discord", "bg-lime/15 text-lime"] : agendado ? ["Agendado", "bg-antenna/15 text-antenna"] : falhou ? ["Não enviado", "bg-danger/15 text-danger"] : ["Rascunho", "bg-tide text-fog"];
            const mencao = nomeMencao(a.mentionRoleId);
            return (
              <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-mist">
                    {a.name}
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider", selo[1])}>{selo[0]}</span>
                  </p>
                  <p className="mt-1 text-xs text-dim">
                    {pub
                      ? `em #${canal.get(a.publishedChannelId ?? "") ?? "canal"}${a.publishedAt ? ` desde ${dataHora(a.publishedAt)}` : ""}`
                      : agendado
                        ? `sai em ${dataHora(a.scheduledAt!)} em #${canal.get(a.publishChannelId ?? "") ?? "canal"}`
                        : a.publishChannelId
                          ? `vai para #${canal.get(a.publishChannelId) ?? "canal"}`
                          : "sem canal"}
                    {mencao && ` · menciona ${mencao}`}
                  </p>
                  {falhou && <p className="mt-1 text-xs text-danger">{a.lastError}</p>}
                  {(a.embedTitle.trim() || a.messageContent.trim()) && <p className="mt-1 line-clamp-1 text-sm text-fog">{a.embedTitle.trim() || a.messageContent.trim()}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {confirmar?.id === a.id ? (
                    <>
                      <span className="mr-1 text-xs text-danger">{confirmar.acao === "excluir" ? (pub ? "Excluir e apagar a mensagem?" : "Excluir de vez?") : "Apagar a mensagem do Discord?"}</span>
                      <button type="button" disabled={ocupado === a.id} onClick={() => void acao(a, confirmar.acao)} className="min-h-9 rounded bg-danger/90 px-3 text-sm font-medium text-white hover:bg-danger disabled:opacity-50">
                        {ocupado === a.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Confirmar"}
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
                        <button type="button" disabled={ocupado === a.id} onClick={() => void acao(a, "publicar")} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-lime hover:bg-night disabled:opacity-50">
                          {ocupado === a.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Publicar agora
                        </button>
                      )}
                      {agendado && (
                        <button type="button" disabled={ocupado === a.id} onClick={() => void acao(a, "desagendar")} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist disabled:opacity-50">
                          <CalendarX className="h-4 w-4" aria-hidden /> Cancelar agendamento
                        </button>
                      )}
                      {pub && (
                        <button type="button" onClick={() => setConfirmar({ id: a.id, acao: "tirar" })} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
                          <Undo2 className="h-4 w-4" aria-hidden /> Tirar do Discord
                        </button>
                      )}
                      <button type="button" aria-label={`Editar ${a.name}`} title="Editar" onClick={() => abrir({ anuncio: a, dados: dadosDe(a), erro: null })} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Duplicar ${a.name}`} title="Duplicar" onClick={() => abrir({ anuncio: null, dados: { ...dadosDe(a), name: `Cópia de ${a.name}`.slice(0, 100) }, erro: null, escolha: { quando: "rascunho", horario: paraCampo(null) } })} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                        <Copy className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Excluir ${a.name}`} title="Excluir" onClick={() => setConfirmar({ id: a.id, acao: "excluir" })} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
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
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">Nenhum anúncio ainda. Use “Novo anúncio” para criar o primeiro.</p>
      )}
      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        A MABEL precisa de Ver canal, Enviar mensagens e Inserir links no canal escolhido, e de Mencionar @everyone para avisar todo mundo ou um cargo que não é mencionável. Se um agendado não puder sair, ela avisa no canal de Avisos. Toda mudança fica registrada no histórico, com quem fez.
      </p>
    </div>
  );
}
