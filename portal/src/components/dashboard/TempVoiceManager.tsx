"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, EyeOff, LayoutPanelTop, Loader2, Lock, Pencil, Plus, Trash2, Volume2, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Modo = "padrao" | "clonar" | "dinamico";
type Dados = { mode: Modo; hubChannelId: string | null; categoryId: string | null; nameTemplate: string; userLimit: number; enabled: boolean; roomPanel: boolean };
type Config = Dados & { id: string; revision: number; panelChannelId: string | null; panelMessageId: string | null };
type Voz = { id: string; name: string; parentId: string | null };
type Item = { id: string; name: string };
type Sala = { channelId: string; ownerId: string | null; configId: string | null; createdAt: string; locked?: boolean; hidden?: boolean };

const novo = (): Dados => ({ mode: "padrao", hubChannelId: "", categoryId: null, nameTemplate: "Sala de {nome}", userLimit: 0, enabled: true, roomPanel: true });
/** Mesmas variáveis do bot (temp-voice-runtime.js, nomeDaSala). */
const exemplo = (t: string) =>
  t
    .replace(/\{(nome|username|user)\}/gi, "Ana")
    .replace(/\{(jogo|game)\}/gi, "Geral")
    .replace(/\{(seq|numero|número)\}/gi, "1")
    .replace(/\{(animal|animais|animals)\}/gi, "Lobo")
    .replace(/\{(cor|cores|colors?)\}/gi, "Azul")
    .trim()
    .slice(0, 100) || "Sala de Ana";
const TIPOS: { v: Modo; t: string; h: string }[] = [
  { v: "padrao", t: "Padrão", h: "Quem entra no canal de criar ganha uma sala, com as permissões da categoria." },
  { v: "clonar", t: "Clonar o canal", h: "A sala copia as permissões, o áudio e o limite do canal de criar." },
  { v: "dinamico", t: "Dinâmico", h: "Sem canal de criar: sempre fica uma sala vazia na categoria; quem entra vira dono." },
];
const MODELOS = [
  ["Nome da pessoa", "Sala de {nome}"],
  ["Numeradas", "Sala {seq}"],
  ["Animais", "🐾 Sala {animal}"],
  ["Cores", "🎨 Sala {cor}"],
] as const;

const Aviso = ({ tipo, children, onClose }: { tipo: "ok" | "erro"; children: React.ReactNode; onClose?: () => void }) => (
  <p role={tipo === "ok" ? "status" : "alert"} className={cn("flex items-start gap-2 rounded border px-4 py-3 text-sm text-mist", tipo === "ok" ? "border-lime/40 bg-lime/10" : "border-danger/40 bg-danger/10")}>
    {tipo === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />}
    <span className="flex-1">{children}</span>
    {onClose && (
      <button type="button" aria-label="Fechar aviso" onClick={onClose} className="text-fog hover:text-mist">
        <X className="h-4 w-4" aria-hidden />
      </button>
    )}
  </p>
);

function Editor({
  inicial,
  vozes,
  categorias,
  usados,
  base,
  onCriado,
  onCancel,
  onSave,
}: {
  inicial: Dados;
  vozes: Voz[] | null;
  categorias: Item[] | null;
  usados: Set<string>;
  base: string;
  onCriado: (v: Voz) => void;
  onCancel: () => void;
  onSave: (d: Dados) => Promise<string | null>;
}) {
  const [d, setD] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState<{ name: string; categoryId: string | null } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const nomeCat = new Map((categorias ?? []).map((c) => [c.id, c.name]));

  const criarCanal = async () => {
    if (!criando) return;
    setOcupado(true);
    const r = await fetch(`${base}/hub`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(criando) }).catch(() => null);
    const res = await r?.json().catch(() => ({}));
    setOcupado(false);
    if (!r?.ok) {
      setErro(res?.error ?? "Não foi possível criar o canal.");
      return;
    }
    onCriado(res.channel);
    setD((x) => ({ ...x, hubChannelId: res.channel.id }));
    setCriando(null);
    setErro(null);
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(await onSave(d));
        setSalvando(false);
      }}
      className="max-w-2xl space-y-7"
    >
      <fieldset>
        <legend className="text-sm font-medium text-mist">Tipo</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {TIPOS.map((x) => (
            <label key={x.v} className={cn("flex cursor-pointer items-start gap-3 rounded border p-3", d.mode === x.v ? "border-lime/70 bg-lime/5" : "border-tide/60 hover:border-tide")}>
              <input
                type="radio"
                name="modo"
                className="mt-1 accent-lime"
                checked={d.mode === x.v}
                onChange={() => setD({ ...d, mode: x.v, nameTemplate: x.v === "dinamico" && d.nameTemplate === "Sala de {nome}" ? "Sala {seq}" : d.nameTemplate })}
              />
              <span>
                <span className="block text-sm text-mist">{x.t}</span>
                <span className="block text-xs text-dim">{x.h}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {d.mode !== "dinamico" && (
      <div>
        <span className="text-sm font-medium text-mist">Canal de criar sala</span>
        <span className="mt-0.5 block text-xs text-dim">Canal de voz onde a pessoa entra para ganhar a própria sala.</span>
        {vozes ? (
          <select aria-label="Canal de criar sala" required className="input mt-1.5" value={d.hubChannelId ?? ""} onChange={(e) => setD({ ...d, hubChannelId: e.target.value })}>
            <option value="">Escolha um canal de voz…</option>
            {vozes
              .filter((v) => v.id === d.hubChannelId || !usados.has(v.id))
              .map((v) => (
                <option key={v.id} value={v.id}>
                  🔊 {v.name}
                  {v.parentId && nomeCat.get(v.parentId) ? ` (${nomeCat.get(v.parentId)})` : ""}
                </option>
              ))}
          </select>
        ) : (
          <input aria-label="Canal de criar sala" required className="input mt-1.5 font-mono" inputMode="numeric" placeholder="ID do canal de voz" value={d.hubChannelId ?? ""} onChange={(e) => setD({ ...d, hubChannelId: e.target.value.replace(/\D/g, "") })} />
        )}
        {criando ? (
          <div className="mt-3 space-y-3 rounded border border-tide/60 p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs text-dim">Nome do canal novo</span>
                <input className="input mt-1" maxLength={100} value={criando.name} onChange={(e) => setCriando({ ...criando, name: e.target.value })} />
              </label>
              <label className="block">
                <span className="text-xs text-dim">Categoria</span>
                <select className="input mt-1" value={criando.categoryId ?? ""} onChange={(e) => setCriando({ ...criando, categoryId: e.target.value || null })}>
                  <option value="">Sem categoria</option>
                  {(categorias ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={ocupado || !criando.name.trim()} onClick={() => void criarCanal()} className="btn btn-primary min-h-9 px-4 text-sm disabled:opacity-40">
                {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Criar no Discord"}
              </button>
              <button type="button" onClick={() => setCriando(null)} className="btn btn-ghost min-h-9 px-4 text-sm">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          vozes && (
            <button type="button" onClick={() => setCriando({ name: "➕ Criar sala", categoryId: d.categoryId })} className="mt-2 text-xs font-medium text-lime hover:underline">
              Ou criar um canal novo para isso
            </button>
          )
        )}
      </div>
      )}

      <label className="block">
        <span className="text-sm font-medium text-mist">Categoria das salas</span>
        <select className="input mt-1.5" required={d.mode === "dinamico"} value={d.categoryId ?? ""} onChange={(e) => setD({ ...d, categoryId: e.target.value || null })}>
          <option value="">{d.mode === "dinamico" ? "Escolha uma categoria…" : "A mesma do canal de criar sala"}</option>
          {(categorias ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-dim">
          {d.mode === "clonar"
            ? "As salas copiam as permissões, o áudio e o limite do canal de criar sala (o limite abaixo, se não for 0, vale mais)."
            : d.mode === "dinamico"
              ? "A MABEL deixa sempre uma sala vazia aqui. Quando alguém entra, outra vazia aparece; as vazias a mais somem."
              : "As salas copiam as permissões da categoria; quem cria pode renomear, mudar o limite e mover pessoas na própria sala."}
        </span>
      </label>

      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <label className="block">
          <span className="text-sm font-medium text-mist">Nome das salas</span>
          <input className="input mt-1.5" required maxLength={90} value={d.nameTemplate} onChange={(e) => setD({ ...d, nameTemplate: e.target.value })} />
          <span className="mt-1 block text-xs text-dim">
            Variáveis: <code className="text-fog">{"{nome}"}</code> quem criou, <code className="text-fog">{"{seq}"}</code> número da sala, <code className="text-fog">{"{animal}"}</code>, <code className="text-fog">{"{cor}"}</code>. Exemplo: <span className="text-fog">🔊 {exemplo(d.nameTemplate)}</span>
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5">
            {MODELOS.map(([rotulo, m]) => (
              <button key={m} type="button" onClick={() => setD({ ...d, nameTemplate: m })} className={cn("rounded border px-2 py-0.5 text-xs", d.nameTemplate === m ? "border-lime/60 text-lime" : "border-tide/60 text-fog hover:text-mist")}>
                {rotulo}
              </button>
            ))}
          </span>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-mist">Limite de pessoas</span>
          <input className="input mt-1.5" type="number" min={0} max={99} required value={d.userLimit} onChange={(e) => setD({ ...d, userLimit: e.target.value === "" ? 0 : Number(e.target.value) })} />
          <span className="mt-1 block text-xs text-dim">0 = sem limite</span>
        </label>
      </div>

      <label className="flex items-start gap-3 text-sm text-mist">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-lime" checked={d.roomPanel} onChange={(e) => setD({ ...d, roomPanel: e.target.checked })} />
        <span>
          Mandar os botões de controle no chat de cada sala
          <span className="mt-0.5 block text-xs text-dim">Trancar, esconder, nome, limite, permitir, bloquear e pegar a sala. O comando /sala funciona de qualquer jeito.</span>
        </span>
      </label>

      <label className="flex items-center gap-3 text-sm text-mist">
        <input type="checkbox" className="h-4 w-4 accent-lime" checked={d.enabled} onChange={(e) => setD({ ...d, enabled: e.target.checked })} /> Ligado
      </label>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
        <button type="submit" disabled={salvando} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar
        </button>
        <button type="button" disabled={salvando} onClick={onCancel} className="btn btn-ghost min-h-11 px-6">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Painel fixo num canal de texto, com o botão "Criar sala" e os controles. */
function PainelBotoes({ c, canais, base, onPronto }: { c: Config; canais: Item[] | null; base: string; onPronto: (erro: string | null, ok?: string) => void }) {
  const [escolhendo, setEscolhendo] = useState(false);
  const [canal, setCanal] = useState(c.panelChannelId ?? "");
  const [ocupado, setOcupado] = useState(false);
  const nomeCanal = (id: string | null) => (id ? (canais ?? []).find((x) => x.id === id)?.name : undefined);

  const enviar = async (metodo: "POST" | "DELETE") => {
    setOcupado(true);
    const r = await fetch(`${base}/${c.id}/panel`, {
      method: metodo,
      headers: metodo === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: metodo === "POST" ? JSON.stringify({ channelId: canal }) : undefined,
    }).catch(() => null);
    const res = await r?.json().catch(() => ({}));
    setOcupado(false);
    if (!r?.ok) return onPronto(res?.error ?? "Não foi possível mexer no painel.");
    setEscolhendo(false);
    onPronto(null, metodo === "POST" ? `Painel publicado em #${nomeCanal(canal) ?? "canal escolhido"}.` : "Painel removido do Discord.");
  };

  if (escolhendo)
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canais ? (
          <select aria-label="Canal do painel" className="input max-w-xs py-1.5 text-sm" value={canal} onChange={(e) => setCanal(e.target.value)}>
            <option value="">Escolha um canal de texto…</option>
            {canais.map((x) => (
              <option key={x.id} value={x.id}>
                #{x.name}
              </option>
            ))}
          </select>
        ) : (
          <input aria-label="Canal do painel" className="input max-w-xs py-1.5 font-mono text-sm" inputMode="numeric" placeholder="ID do canal de texto" value={canal} onChange={(e) => setCanal(e.target.value.replace(/\D/g, ""))} />
        )}
        <button type="button" disabled={!canal || ocupado} onClick={() => void enviar("POST")} className="btn btn-primary min-h-9 px-4 text-sm disabled:opacity-40">
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Publicar"}
        </button>
        <button type="button" disabled={ocupado} onClick={() => setEscolhendo(false)} className="btn btn-ghost min-h-9 px-4 text-sm">
          Cancelar
        </button>
      </div>
    );

  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <LayoutPanelTop className="h-3.5 w-3.5 text-fog" aria-hidden />
      {c.panelChannelId ? (
        <>
          <span className="text-fog">Painel com botões em #{nomeCanal(c.panelChannelId) ?? "canal removido"}</span>
          <button type="button" disabled={ocupado} onClick={() => void enviar("POST")} className="font-medium text-lime hover:underline disabled:opacity-50">
            Atualizar
          </button>
          <button type="button" disabled={ocupado} onClick={() => setEscolhendo(true)} className="font-medium text-lime hover:underline disabled:opacity-50">
            Mudar canal
          </button>
          <button type="button" disabled={ocupado} onClick={() => void enviar("DELETE")} className="font-medium text-danger hover:underline disabled:opacity-50">
            Remover
          </button>
          {ocupado && <Loader2 className="h-3.5 w-3.5 animate-spin text-fog" aria-hidden />}
        </>
      ) : (
        <button type="button" onClick={() => setEscolhendo(true)} className="font-medium text-lime hover:underline">
          Publicar painel com botão “Criar sala”
        </button>
      )}
    </p>
  );
}

/** No tipo dinâmico não existe canal de criar. */
const limpar = (d: Dados): Dados => (d.mode === "dinamico" ? { ...d, hubChannelId: null } : d);

export function TempVoiceManager({ guildId }: { guildId: string }) {
  const base = `/api/dashboard/guilds/${guildId}/temp-voice`;
  const [lista, setLista] = useState<Config[] | null>(null);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [vozes, setVozes] = useState<Voz[] | null>(null);
  const [categorias, setCategorias] = useState<Item[] | null>(null);
  const [canais, setCanais] = useState<Item[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Config | "novo" | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const nomeVoz = useMemo(() => new Map((vozes ?? []).map((v) => [v.id, v.name])), [vozes]);
  const nomeCat = useMemo(() => new Map((categorias ?? []).map((c) => [c.id, c.name])), [categorias]);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar as salas.");
      setLista(d.configs);
      setSalas(d.rooms);
      setNomes(d.names ?? {});
      setVozes(d.voices);
      setCategorias(d.categories);
      setCanais(d.channels ?? null);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as salas.");
    }
  }, [base]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const enviar = async (atual: Config | null, d: Dados) => {
    const r = await fetch(atual ? `${base}/${atual.id}` : base, {
      method: atual ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(atual ? { expectedRevision: atual.revision, settings: limpar(d) } : limpar(d)),
    }).catch(() => null);
    const res = await r?.json().catch(() => ({}));
    return r?.ok ? null : { erro: (res?.error as string) ?? "Não foi possível salvar.", status: r?.status };
  };

  const salvar = async (d: Dados) => {
    const atual = editando && editando !== "novo" ? editando : null;
    const falha = await enviar(atual, d);
    if (falha) {
      if (falha.status === 409) void carregar();
      return falha.erro;
    }
    setEditando(null);
    await carregar();
    setAviso(
      d.mode === "dinamico"
        ? `Salvo. A MABEL deixa uma sala vazia em ${nomeCat.get(d.categoryId ?? "") ?? "categoria escolhida"} (em até 1 minuto).`
        : `Salvo. Quem entrar em 🔊 ${nomeVoz.get(d.hubChannelId ?? "") ?? "canal escolhido"} ganha uma sala (vale em até 30 segundos).`,
    );
    return null;
  };

  const alternar = async (c: Config) => {
    setOcupado(c.id);
    const { id: _id, revision: _rev, ...dados } = c;
    const falha = await enviar(c, { ...dados, enabled: !c.enabled });
    setOcupado(null);
    await carregar();
    if (falha) setErro(falha.erro);
    else setAviso(c.enabled ? "Desligado. As salas que já estão abertas somem quando esvaziarem." : "Ligado.");
  };

  const excluir = async (c: Config) => {
    setOcupado(c.id);
    const r = await fetch(`${base}/${c.id}?revision=${c.revision}`, { method: "DELETE" }).catch(() => null);
    const res = await r?.json().catch(() => ({}));
    setConfirmar(null);
    setOcupado(null);
    await carregar();
    if (!r?.ok) setErro(res?.error ?? "Não foi possível excluir.");
    else setAviso("Configuração excluída. O canal de criar sala continua no Discord; as salas abertas somem quando esvaziarem.");
  };

  if (editando)
    return (
      <div>
        <h2 className="mb-6 text-lg font-semibold text-mist">{editando === "novo" ? "Novas salas de voz" : "Editar salas temporárias"}</h2>
        <Editor
          key={editando === "novo" ? "novo" : `${editando.id}-${editando.revision}`}
          inicial={editando === "novo" ? novo() : editando}
          vozes={vozes}
          categorias={categorias}
          usados={new Set([...(lista ?? []).flatMap((c) => (c.hubChannelId ? [c.hubChannelId] : [])), ...salas.map((s) => s.channelId)])}
          base={base}
          onCriado={(v) => setVozes((x) => [...(x ?? []), v])}
          onCancel={() => setEditando(null)}
          onSave={salvar}
        />
      </div>
    );

  return (
    <div className="space-y-6">
      {aviso && (
        <Aviso tipo="ok" onClose={() => setAviso(null)}>
          {aviso}
        </Aviso>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex justify-end">
        <button type="button" disabled={!lista} onClick={() => { setAviso(null); setEditando("novo"); }} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Novas salas de voz
        </button>
      </div>

      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((c) => {
            const abertas = salas.filter((s) => s.configId === c.id).length;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-mist">
                    {c.mode === "dinamico" ? `🔁 Salas dinâmicas em ${nomeCat.get(c.categoryId ?? "") ?? "categoria removida"}` : `🔊 ${nomeVoz.get(c.hubChannelId ?? "") ?? "canal removido"}`}
                    {c.mode === "clonar" && <span className="rounded-full bg-night px-2 py-0.5 text-[11px] font-medium text-fog">Clona o canal</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", c.enabled ? "bg-lime/15 text-lime" : "bg-night text-dim")}>{c.enabled ? "Ligado" : "Desligado"}</span>
                  </p>
                  <p className="mt-1 text-xs text-fog">
                    Salas “{exemplo(c.nameTemplate)}” {c.mode === "dinamico" ? "· sempre uma vazia" : c.categoryId ? `em ${nomeCat.get(c.categoryId) ?? "categoria removida"}` : "na mesma categoria"} · {c.userLimit ? `até ${c.userLimit} pessoas` : "sem limite de pessoas"}
                  </p>
                  {abertas > 0 && <p className="mt-0.5 text-xs text-dim">{abertas} {abertas === 1 ? "sala aberta" : "salas abertas"} agora</p>}
                  {vozes && c.mode !== "dinamico" && !nomeVoz.has(c.hubChannelId ?? "") && <p className="mt-1 text-xs text-danger">O canal de criar sala foi apagado no Discord. Edite e escolha outro.</p>}
                  <PainelBotoes
                    key={`${c.id}-${c.panelChannelId}`}
                    c={c}
                    canais={canais}
                    base={base}
                    onPronto={async (falha, ok) => {
                      await carregar();
                      if (falha) setErro(falha);
                      else {
                        setErro(null);
                        setAviso(ok ?? null);
                      }
                    }}
                  />
                </div>
                <div className="flex items-center gap-1">
                  {confirmar === c.id ? (
                    <>
                      <span className="mr-1 text-xs text-danger">Excluir?</span>
                      <button type="button" disabled={ocupado === c.id} onClick={() => void excluir(c)} className="min-h-9 rounded bg-danger/90 px-3 text-sm font-medium text-white hover:bg-danger disabled:opacity-50">
                        {ocupado === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Confirmar"}
                      </button>
                      <button type="button" onClick={() => setConfirmar(null)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night">
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={ocupado === c.id} onClick={() => void alternar(c)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist disabled:opacity-50">
                        {ocupado === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : c.enabled ? "Desligar" : "Ligar"}
                      </button>
                      <button type="button" aria-label="Editar" onClick={() => { setAviso(null); setEditando(c); }} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label="Excluir" onClick={() => setConfirmar(c.id)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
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
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">Nenhuma configuração de salas ainda. Use “Novas salas de voz” aqui ou o comando /configurar no Discord.</p>
      )}

      {salas.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-mist">Salas abertas agora</h2>
          <ul className="mt-2 divide-y divide-tide/40 rounded border border-tide/60">
            {salas.map((s) => (
              <li key={s.channelId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <Volume2 className="h-4 w-4 text-fog" aria-hidden />
                <span className="text-mist">{nomeVoz.get(s.channelId) ?? "sala"}</span>
                {s.locked && <Lock className="h-3.5 w-3.5 text-fog" aria-label="Trancada" />}
                {s.hidden && <EyeOff className="h-3.5 w-3.5 text-fog" aria-label="Escondida" />}
                <span className="text-xs text-dim">
                  {s.ownerId ? `de ${nomes[s.ownerId] ?? `usuário ${s.ownerId}`}` : "vazia, esperando alguém"} · desde {new Date(s.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        A administração também pode montar tudo pelo Discord com <strong className="text-fog">/configurar</strong> (padrao, clonar, dinamico, predefinido, sequencia, config, listar e remover). Dá para ganhar uma sala de três jeitos: entrando no canal de criar sala (ou na sala vazia, no tipo dinâmico), clicando em <strong className="text-fog">Criar sala</strong> no painel ou usando <strong className="text-fog">/sala criar</strong>. O dono controla a sala pelos botões ou pelo <strong className="text-fog">/sala</strong>; se ele sair, outra pessoa da sala pode pegá-la. A MABEL precisa de <strong className="text-fog">Gerenciar canais</strong>, <strong className="text-fog">Gerenciar permissões</strong> e <strong className="text-fog">Mover membros</strong> na categoria das salas. Cada sala é apagada quando a última pessoa sai, inclusive se a MABEL estava desligada nessa hora.
      </p>
    </div>
  );
}
