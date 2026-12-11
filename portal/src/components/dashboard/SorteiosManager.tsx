"use client";

/* eslint-disable @next/next/no-img-element -- prévia com imagens de links informados pela administração */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ExternalLink, Gift, Loader2, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";

/* ───────── Tipos ───────── */

type Field = { name: string; value: string; inline: boolean };
type Modelo = {
  content: string;
  color: string;
  author: string;
  authorUrl: string;
  authorIcon: string;
  title: string;
  url: string;
  description: string;
  thumbnail: string;
  image: string;
  footer: string;
  footerIcon: string;
  timestamp: boolean;
  fields: Field[];
};
type Etapa = "aberto" | "encerrado";
type Botao = { emoji: string; label: string; style: number };
type Sorteio = { id: string; prize: string; state: string; msg: string | null; channelId: string; ends: string | null; winner: string | null; vencedores: string[] | null; entrants: number | null; error: string | null; created: string };
type Recursos = { channels: { id: string; name: string }[]; roles: { id: string; name: string; color: number }[]; emojis: { id: string; name: string; animated: boolean }[] } | null;

/* ───────── Padrões (os mesmos do painel antigo) ───────── */

const COR_MABEL = "#006400";
const padrao = (etapa: Etapa): Modelo => ({
  content: "",
  color: COR_MABEL,
  author: "Mabel · Sorteios da comunidade",
  authorUrl: "",
  authorIcon: "",
  title: etapa === "aberto" ? "🎁 Sorteio da Mabel" : "🏆 Sorteio encerrado",
  url: "",
  description: etapa === "aberto" ? "Clique no botão abaixo para participar do sorteio." : "A apuração do sorteio terminou.",
  thumbnail: "",
  image: "",
  footer: "Mabel • Sorteio #{numero}",
  footerIcon: "",
  timestamp: false,
  fields:
    etapa === "aberto"
      ? [
          { name: "🎁 Prêmio", value: "{premio}", inline: false },
          { name: "⏳ Apuração prevista", value: "{encerra_em}", inline: false },
        ]
      : [
          { name: "🎁 Prêmio", value: "{premio}", inline: false },
          { name: "🏆 Vencedor", value: "{vencedor}", inline: false },
          { name: "👥 Participantes", value: "{participantes}", inline: false },
        ],
});
const botaoPadrao = (): Botao => ({ emoji: "🎉", label: "Participar do sorteio", style: 1 });

const estados: Record<string, { label: string; tone: string }> = {
  fila: { label: "Na fila", tone: "border-antenna/50 text-antenna" },
  reagir: { label: "Preparando", tone: "border-antenna/50 text-antenna" },
  aberto: { label: "Aberto", tone: "border-lime/60 text-lime" },
  resultado: { label: "Apurando", tone: "border-aurora/50 text-aurora" },
  encerrado: { label: "Encerrado", tone: "border-tide text-fog" },
  indisponível: { label: "Indisponível", tone: "border-danger/50 text-danger" },
};

const estilosBotao = [
  { style: 1, label: "Primário", bg: "#5865F2" },
  { style: 2, label: "Secundário", bg: "#4E5058" },
  { style: 3, label: "Sucesso", bg: "#248046" },
  { style: 4, label: "Perigo", bg: "#DA373C" },
];

const emojiServidor = /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;
const normal = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const urlOk = (u: string) => {
  try {
    return ["https:", "http:"].includes(new URL(u).protocol);
  } catch {
    return false;
  }
};

/* ───────── Componentes pequenos ───────── */

function Campo({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-mist">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-dim">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

function Grupo({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded border border-tide/60 bg-night/40">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between px-4 text-sm font-medium text-mist marker:content-none">
        {title}
        <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="space-y-4 border-t border-tide/60 px-4 py-4">{children}</div>
    </details>
  );
}

function EmojiBotao({ emoji }: { emoji: string }) {
  const m = emojiServidor.exec(emoji);
  if (m) return <img src={`https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? "gif" : "png"}?size=32`} alt={`:${m[2]}:`} className="h-[18px] w-[18px] object-contain" />;
  return emoji ? <span aria-hidden>{emoji}</span> : null;
}

function BotaoDiscord({ botao, onClick, className }: { botao: Botao; onClick?: () => void; className?: string }) {
  const bg = estilosBotao.find((e) => e.style === botao.style)?.bg ?? estilosBotao[0].bg;
  const Tag = onClick ? "button" : "span";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} style={{ background: bg }} className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-[3px] px-4 text-sm font-medium text-white", onClick && "cursor-pointer hover:brightness-110", className)}>
      <EmojiBotao emoji={botao.emoji} />
      {botao.label || "Sem etiqueta"}
    </Tag>
  );
}

/* ───────── Prévia no estilo do Discord ───────── */

function Previa({ modelo, etapa, botao, vars }: { modelo: Modelo; etapa: Etapa; botao: Botao; vars: Record<string, string> }) {
  const fmt = (t: string) => t.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(vars, k) ? vars[k] : m));
  const vazio = !modelo.author && !modelo.title && !modelo.description && !modelo.fields.length && !urlOk(modelo.image) && !urlOk(modelo.thumbnail) && !modelo.footer;
  const rodape = [fmt(modelo.footer), modelo.timestamp ? vars.encerra_em : ""].filter(Boolean).join(" • ");
  return (
    <div className="rounded bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex gap-3">
        <img src="/media/images/mabel-600.webp" alt="" className="h-10 w-10 shrink-0 rounded-full bg-[#1e1f22] object-cover object-top" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px]">
            <span className="font-medium text-white">MABEL</span>
            <span className="ml-1.5 rounded-[3px] bg-[#5865F2] px-1 text-[10px] font-semibold text-white">APP</span>
            <span className="ml-2 text-xs text-[#949ba4]">hoje</span>
          </p>
          {modelo.content && <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px]">{fmt(modelo.content)}</p>}
          {vazio ? (
            <p className="mt-2 text-sm text-[#949ba4]">A embed está vazia.</p>
          ) : (
            <div className="mt-2 grid max-w-[432px] grid-cols-[1fr_auto] gap-x-4 rounded-[4px] border-l-4 bg-[#2b2d31] py-2 pl-3 pr-4" style={{ borderLeftColor: modelo.color }}>
              <div className="min-w-0 space-y-2">
                {modelo.author && (
                  <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    {urlOk(modelo.authorIcon) && <img src={modelo.authorIcon} alt="" referrerPolicy="no-referrer" className="h-6 w-6 rounded-full" />}
                    {fmt(modelo.author)}
                  </p>
                )}
                {modelo.title && <p className={cn("font-semibold", urlOk(modelo.url) ? "text-[#00a8fc]" : "text-white")}>{fmt(modelo.title)}</p>}
                {modelo.description && <p className="whitespace-pre-wrap break-words text-sm">{fmt(modelo.description)}</p>}
                {modelo.fields.length > 0 && (
                  <div className="grid grid-cols-3 gap-x-4 gap-y-2">
                    {modelo.fields.map((f, i) => (
                      <div key={i} className={f.inline ? "col-span-1" : "col-span-3"}>
                        <p className="text-sm font-semibold text-white">{fmt(f.name) || "Nome do campo"}</p>
                        <p className="whitespace-pre-wrap break-words text-sm">{fmt(f.value) || "Valor"}</p>
                      </div>
                    ))}
                  </div>
                )}
                {urlOk(modelo.image) && <img src={modelo.image} alt="" referrerPolicy="no-referrer" className="max-h-72 rounded" />}
                {rodape && (
                  <p className="flex items-center gap-2 text-xs text-[#b5bac1]">
                    {urlOk(modelo.footerIcon) && <img src={modelo.footerIcon} alt="" referrerPolicy="no-referrer" className="h-5 w-5 rounded-full" />}
                    {rodape}
                  </p>
                )}
              </div>
              {urlOk(modelo.thumbnail) && <img src={modelo.thumbnail} alt="" referrerPolicy="no-referrer" className="h-20 w-20 rounded object-cover" />}
            </div>
          )}
          {etapa === "aberto" && (
            <div className="mt-2 flex flex-wrap gap-2">
              <BotaoDiscord botao={botao} />
              <span className="inline-flex min-h-8 items-center rounded-[3px] bg-[#4E5058] px-4 text-sm font-medium text-white opacity-50">Participantes: 0</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────── Editor da embed ───────── */

function EditorModelo({ modelo, onChange }: { modelo: Modelo; onChange: (m: Modelo) => void }) {
  const set = <K extends keyof Modelo>(k: K, v: Modelo[K]) => onChange({ ...modelo, [k]: v });
  const setField = (i: number, p: Partial<Field>) => set("fields", modelo.fields.map((f, n) => (n === i ? { ...f, ...p } : f)));
  const mover = (i: number, d: number) => {
    const f = [...modelo.fields];
    [f[i], f[i + d]] = [f[i + d], f[i]];
    set("fields", f);
  };
  const texto = (k: keyof Modelo, label: string, max: number, area = false, hint?: string) => (
    <Campo label={label} hint={hint}>
      {area ? (
        <textarea className="input min-h-24 py-2" maxLength={max} value={modelo[k] as string} onChange={(e) => set(k, e.target.value as never)} />
      ) : (
        <input className="input" maxLength={max} value={modelo[k] as string} onChange={(e) => set(k, e.target.value as never)} />
      )}
    </Campo>
  );
  return (
    <div className="space-y-3">
      <Grupo title="Mensagem">{texto("content", "Texto acima da embed", 2000, true, "Opcional. Aparece fora do quadro.")}</Grupo>
      <Grupo title="Embed" open>
        <div className="flex items-center gap-3">
          <input type="color" aria-label="Cor da embed" value={modelo.color} onChange={(e) => set("color", e.target.value.toUpperCase())} className="h-10 w-14 cursor-pointer rounded border border-tide bg-transparent" />
          <div className="text-sm">
            <p className="font-medium text-mist">Cor da embed</p>
            <p className="text-xs text-dim">
              <code>{modelo.color.toUpperCase()}</code>
              {modelo.color.toUpperCase() !== COR_MABEL.toUpperCase() && (
                <button type="button" onClick={() => set("color", COR_MABEL)} className="ml-2 text-lime underline-offset-2 hover:underline">
                  voltar ao verde da MABEL
                </button>
              )}
            </p>
          </div>
        </div>
        {texto("author", "Nome do autor", 256)}
        <div className="grid gap-4 sm:grid-cols-2">
          {texto("authorUrl", "Link do autor", 2048)}
          {texto("authorIcon", "Ícone do autor (link da imagem)", 2048)}
        </div>
        {texto("title", "Título", 256)}
        {texto("url", "Link do título", 2048)}
        {texto("description", "Descrição", 4096, true)}
      </Grupo>
      <Grupo title={`Campos (${modelo.fields.length}/25)`}>
        {modelo.fields.map((f, i) => (
          <div key={i} className="space-y-3 rounded border border-tide/60 p-3">
            <Campo label={`Nome do campo ${i + 1}`}>
              <input className="input" maxLength={256} value={f.name} onChange={(e) => setField(i, { name: e.target.value })} />
            </Campo>
            <Campo label="Valor">
              <textarea className="input min-h-16 py-2" maxLength={1024} value={f.value} onChange={(e) => setField(i, { value: e.target.value })} />
            </Campo>
            <div className="flex flex-wrap items-center gap-2">
              <label className="mr-auto flex items-center gap-2 text-sm text-fog">
                <input type="checkbox" checked={f.inline} onChange={(e) => setField(i, { inline: e.target.checked })} className="accent-lime" /> Lado a lado
              </label>
              <button type="button" aria-label="Subir campo" disabled={i === 0} onClick={() => mover(i, -1)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night disabled:opacity-30">
                <ArrowUp className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" aria-label="Descer campo" disabled={i === modelo.fields.length - 1} onClick={() => mover(i, 1)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night disabled:opacity-30">
                <ArrowDown className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" aria-label="Remover campo" onClick={() => set("fields", modelo.fields.filter((_, n) => n !== i))} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        ))}
        <button type="button" disabled={modelo.fields.length >= 25} onClick={() => set("fields", [...modelo.fields, { name: "", value: "", inline: false }])} className="btn btn-ghost min-h-9 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Adicionar campo
        </button>
      </Grupo>
      <Grupo title="Imagens">
        {texto("thumbnail", "Miniatura (link da imagem)", 2048, false, "Aparece pequena, no canto direito.")}
        {texto("image", "Imagem grande (link da imagem)", 2048)}
      </Grupo>
      <Grupo title="Rodapé">
        {texto("footer", "Texto do rodapé", 2048)}
        {texto("footerIcon", "Ícone do rodapé (link da imagem)", 2048)}
        <label className="flex items-center gap-2 text-sm text-fog">
          <input type="checkbox" checked={modelo.timestamp} onChange={(e) => set("timestamp", e.target.checked)} className="accent-lime" /> Mostrar o horário da apuração no rodapé
        </label>
      </Grupo>
    </div>
  );
}

/* ───────── Tela principal ───────── */

export function SorteiosManager({ guildId }: { guildId: string }) {
  const [sorteios, setSorteios] = useState<Sorteio[] | null>(null);
  const [rec, setRec] = useState<Recursos>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const versao = useRef(0);

  const carregar = useCallback(async () => {
    const v = ++versao.current;
    try {
      const r = await fetch(`/api/dashboard/guilds/${guildId}/sorteios`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (v !== versao.current) return;
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os sorteios.");
      setSorteios(d.sorteios);
      setRec(d.resources);
      setErroLista(null);
    } catch (e) {
      if (v === versao.current) setErroLista(e instanceof Error ? e.message : "Não foi possível carregar os sorteios.");
    }
  }, [guildId]);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => {
      if (!document.hidden && !criando) void carregar();
    }, 15_000);
    return () => clearInterval(t);
  }, [carregar, criando]);

  const canais = useMemo(() => new Map((rec?.channels ?? []).map((c) => [c.id, c.name])), [rec]);
  const filtrados = useMemo(() => {
    const termos = normal(busca).split(/\s+/).filter(Boolean);
    return (sorteios ?? []).filter((s) => {
      const t = normal([s.id, s.prize, canais.get(s.channelId) ?? "", estados[s.state]?.label ?? s.state].join(" "));
      return termos.every((x) => t.includes(x));
    });
  }, [sorteios, busca, canais]);

  if (criando)
    return (
      <NovoSorteio
        guildId={guildId}
        rec={rec}
        onCancel={() => setCriando(false)}
        onDone={(id) => {
          setCriando(false);
          setAviso(`Sorteio #${id} está na fila. A MABEL publica no Discord em até um minuto.`);
          void carregar();
        }}
      />
    );

  return (
    <div className="space-y-6">
      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded border border-lime/40 bg-lime/10 px-4 py-3 text-sm text-mist">
          <Gift className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden />
          <span className="flex-1">{aviso}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="text-fog hover:text-mist">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">Buscar sorteios</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input className="input pl-9" type="search" maxLength={100} placeholder="Buscar por prêmio, canal ou situação…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <button type="button" onClick={() => void carregar()} className="btn btn-ghost min-h-10 px-4 text-sm">
          <RefreshCw className="h-4 w-4" aria-hidden /> Atualizar
        </button>
        <button type="button" disabled={!sorteios} onClick={() => { setAviso(null); setCriando(true); }} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Criar sorteio
        </button>
      </div>

      {erroLista && (
        <p role="alert" className="flex items-center gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
          <AlertCircle className="h-4 w-4 shrink-0 text-danger" aria-hidden /> {erroLista}
        </p>
      )}

      {!sorteios ? (
        !erroLista && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando sorteios…
          </p>
        )
      ) : (
        <>
          <p className="text-xs text-dim" role="status">
            {busca.trim() ? `${filtrados.length} de ${sorteios.length} sorteios` : `${sorteios.length} ${sorteios.length === 1 ? "sorteio" : "sorteios"} recentes`}
          </p>
          {filtrados.length ? (
            <ul className="divide-y divide-tide/60 border-y border-tide/60">
              {filtrados.map((s) => {
                const est = estados[s.state] ?? { label: s.state, tone: "border-tide text-fog" };
                const vencedores = s.vencedores?.length ? s.vencedores.length : s.winner ? 1 : 0;
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-mist">{s.prize}</span>
                        <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", est.tone)}>{est.label}</span>
                      </p>
                      <p className="mt-1 text-xs text-dim">
                        #{s.id} · {canais.has(s.channelId) ? `#${canais.get(s.channelId)}` : "canal indisponível"}
                        {s.ends && ` · apuração ${new Date(s.ends).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`}
                        {s.entrants != null && ` · ${s.entrants} participante(s)`}
                        {s.state === "encerrado" && ` · ${vencedores ? `${vencedores} vencedor(es)` : "sem vencedor"}`}
                      </p>
                      {s.error && <p className="mt-1 text-xs text-danger">{s.error}</p>}
                    </div>
                    {s.msg && (
                      <a href={`https://discord.com/channels/${guildId}/${s.channelId}/${s.msg}`} target="_blank" rel="noopener noreferrer" className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
                        Ver no Discord <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">
              {busca.trim() ? "Nenhum sorteio corresponde à busca." : "Nenhum sorteio ainda. Use “Criar sorteio” para publicar o primeiro."}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ───────── Formulário de novo sorteio ───────── */

function NovoSorteio({ guildId, rec, onCancel, onDone }: { guildId: string; rec: Recursos; onCancel: () => void; onDone: (id: string) => void }) {
  const [prize, setPrize] = useState("");
  const [channelId, setChannelId] = useState("");
  const [termino, setTermino] = useState(() => localInput(new Date(Date.now() + 3_600_000)));
  const [ganhadores, setGanhadores] = useState(1);
  const [etapa, setEtapa] = useState<Etapa>("aberto");
  const [modelos, setModelos] = useState<Record<Etapa, Modelo>>(() => ({ aberto: padrao("aberto"), encerrado: padrao("encerrado") }));
  const [botao, setBotao] = useState<Botao>(botaoPadrao);
  const [obrigatorios, setObrigatorios] = useState<string[]>([]);
  const [bloqueados, setBloqueados] = useState<string[]>([]);
  const [diasConta, setDiasConta] = useState(0);
  const [diasServidor, setDiasServidor] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fuso, setFuso] = useState("");
  const [minimo, setMinimo] = useState("");

  useEffect(() => {
    setFuso(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setMinimo(localInput(new Date(Date.now() + 60_000)));
  }, []);

  const fim = new Date(termino);
  const horario = Number.isNaN(fim.getTime()) ? "Escolha a data" : fim.toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" });
  const n = Math.min(20, Math.max(1, ganhadores || 1));
  const vars = {
    premio: prize.trim() || "Seu prêmio",
    numero: "1",
    emoji: "🎉",
    ganhadores: String(n),
    encerra_em: horario,
    vencedor: etapa === "encerrado" ? Array.from({ length: n }, (_, i) => `@Pessoa ${i + 1}`).join(", ") : "—",
    participantes: etapa === "encerrado" ? "12" : "—",
  };

  const alternar = (lista: string[], set: (v: string[]) => void, outra: string[], setOutra: (v: string[]) => void, id: string) => {
    if (lista.includes(id)) set(lista.filter((x) => x !== id));
    else {
      set([...lista, id]);
      if (outra.includes(id)) setOutra(outra.filter((x) => x !== id));
    }
  };

  const publicar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    if (Number.isNaN(fim.getTime())) return setErro("Escolha a data de término.");
    setEnviando(true);
    try {
      const r = await fetch(`/api/dashboard/guilds/${guildId}/sorteios`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId, prize, termino: fim.toISOString(), ganhadores: n, botao, requisitos: { obrigatorios, bloqueados, diasConta, diasServidor }, modelos }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível publicar o sorteio.");
      onDone(d.id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível publicar o sorteio.");
      setEnviando(false);
    }
  };

  const roles = rec?.roles ?? [];
  return (
    <form onSubmit={publicar} className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_460px]">
      <div className="min-w-0 space-y-8">
        <section aria-labelledby="sg-detalhes" className="space-y-4">
          <h2 id="sg-detalhes" className="text-lg font-semibold text-mist">Detalhes</h2>
          <Campo label="Prêmio" hint="O que a MABEL vai sortear.">
            <input className="input" required maxLength={200} placeholder="Ex.: Discord Nitro (1 mês)" value={prize} onChange={(e) => setPrize(e.target.value)} />
          </Campo>
          <Campo label="Canal" hint="Onde a mensagem será publicada.">
            {rec ? (
              <select className="input" required value={channelId} onChange={(e) => setChannelId(e.target.value)}>
                <option value="">— escolha o canal —</option>
                {rec.channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input className="input font-mono" required inputMode="numeric" placeholder="ID do canal" value={channelId} onChange={(e) => setChannelId(e.target.value.replace(/\D/g, ""))} />
            )}
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Término das inscrições" hint={fuso ? `No seu fuso: ${fuso}. Até 30 dias.` : "Até 30 dias."}>
              <input className="input" type="datetime-local" required min={minimo} value={termino} onChange={(e) => setTermino(e.target.value)} />
            </Campo>
            <Campo label="Ganhadores" hint="Quantas pessoas diferentes serão sorteadas.">
              <input className="input" type="number" min={1} max={20} required value={ganhadores} onChange={(e) => setGanhadores(Math.trunc(Number(e.target.value)) || 1)} />
            </Campo>
          </div>
        </section>

        <section aria-labelledby="sg-mensagens" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="sg-mensagens" className="text-lg font-semibold text-mist">Mensagens</h2>
            <div role="tablist" aria-label="Mensagem em edição" className="flex rounded border border-tide p-0.5">
              {(
                [
                  ["aberto", "🎉 Inscrições abertas"],
                  ["encerrado", "🏆 Resultado"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={etapa === k} onClick={() => setEtapa(k)} className={cn("min-h-9 rounded-[3px] px-3 text-sm", etapa === k ? "bg-tide text-mist" : "text-fog hover:text-mist")}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <EditorModelo key={etapa} modelo={modelos[etapa]} onChange={(m) => setModelos((all) => ({ ...all, [etapa]: m }))} />
          <p className="text-xs leading-relaxed text-dim">
            Variáveis: <code className="text-fog">{"{premio}"}</code>, <code className="text-fog">{"{emoji}"}</code>, <code className="text-fog">{"{numero}"}</code>, <code className="text-fog">{"{ganhadores}"}</code> e <code className="text-fog">{"{encerra_em}"}</code>. No resultado, também <code className="text-fog">{"{vencedor}"}</code> e <code className="text-fog">{"{participantes}"}</code>.
          </p>
        </section>

        <section aria-labelledby="sg-botao" className="space-y-4">
          <h2 id="sg-botao" className="text-lg font-semibold text-mist">Botão de participação</h2>
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <Campo label="Emoji" hint="Um emoji ou vazio.">
              <input className="input text-center text-lg" maxLength={64} value={botao.emoji} onChange={(e) => setBotao({ ...botao, emoji: e.target.value.trim() })} />
            </Campo>
            <Campo label="Etiqueta" hint="Texto do botão, até 80 caracteres.">
              <input className="input" required maxLength={80} value={botao.label} onChange={(e) => setBotao({ ...botao, label: e.target.value })} />
            </Campo>
          </div>
          {rec && rec.emojis.length > 0 && (
            <div>
              <p className="text-sm font-medium text-mist">Emojis do servidor</p>
              <div className="mt-2 flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                {rec.emojis.map((em) => {
                  const valor = `<${em.animated ? "a" : ""}:${em.name}:${em.id}>`;
                  return (
                    <button key={em.id} type="button" title={`:${em.name}:`} aria-label={`Usar o emoji ${em.name}`} aria-pressed={botao.emoji === valor} onClick={() => setBotao({ ...botao, emoji: valor })} className={cn("flex h-9 w-9 items-center justify-center rounded hover:bg-night", botao.emoji === valor && "bg-tide")}>
                      <img src={`https://cdn.discordapp.com/emojis/${em.id}.${em.animated ? "gif" : "png"}?size=32`} alt="" className="h-6 w-6 object-contain" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <fieldset>
            <legend className="text-sm font-medium text-mist">Estilo</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {estilosBotao.map((e) => (
                <button key={e.style} type="button" aria-pressed={botao.style === e.style} onClick={() => setBotao({ ...botao, style: e.style })} style={{ background: e.bg }} className={cn("min-h-9 rounded-[3px] px-4 text-sm font-medium text-white ring-offset-2 ring-offset-abyss", botao.style === e.style ? "ring-2 ring-lime" : "opacity-70 hover:opacity-100")}>
                  {e.label}
                </button>
              ))}
            </div>
          </fieldset>
        </section>

        <section aria-labelledby="sg-req" className="space-y-4">
          <div>
            <h2 id="sg-req" className="text-lg font-semibold text-mist">Quem pode participar</h2>
            <p className="mt-1 text-sm text-fog">Deixe os cargos em branco e os dias em zero para liberar para todo mundo.</p>
          </div>
          {rec ? (
            <div className="grid gap-4 md:grid-cols-2">
              {(
                [
                  ["Cargos obrigatórios", "Basta ter um dos cargos marcados.", obrigatorios, setObrigatorios, bloqueados, setBloqueados],
                  ["Cargos bloqueados", "Qualquer cargo marcado impede a entrada.", bloqueados, setBloqueados, obrigatorios, setObrigatorios],
                ] as const
              ).map(([titulo, dica, lista, set, outra, setOutra]) => (
                <fieldset key={titulo} className="rounded border border-tide/60 p-3">
                  <legend className="px-1 text-sm font-medium text-mist">{titulo}</legend>
                  <p className="text-xs text-dim">{dica}</p>
                  <div className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1">
                    {roles.length ? (
                      roles.map((r) => (
                        <label key={r.id} className="flex min-h-8 items-center gap-2 text-sm text-fog">
                          <input type="checkbox" className="accent-lime" checked={lista.includes(r.id)} onChange={() => alternar(lista, set, outra, setOutra, r.id)} />
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : "#5f8687" }} aria-hidden />
                          {r.name}
                        </label>
                      ))
                    ) : (
                      <p className="text-sm text-dim">Nenhum cargo disponível.</p>
                    )}
                  </div>
                </fieldset>
              ))}
            </div>
          ) : (
            <p className="text-sm text-dim">Não consegui listar os cargos do servidor, então os filtros por cargo ficam desligados.</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Idade mínima da conta (dias)">
              <input className="input" type="number" min={0} max={3650} value={diasConta} onChange={(e) => setDiasConta(Math.max(0, Math.min(3650, Math.trunc(Number(e.target.value)) || 0)))} />
            </Campo>
            <Campo label="Tempo mínimo no servidor (dias)">
              <input className="input" type="number" min={0} max={3650} value={diasServidor} onChange={(e) => setDiasServidor(Math.max(0, Math.min(3650, Math.trunc(Number(e.target.value)) || 0)))} />
            </Campo>
          </div>
        </section>

        {erro && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
          </p>
        )}
        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-6">
          <button type="submit" disabled={enviando || !channelId || !prize.trim()} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Gift className="h-4 w-4" aria-hidden />} Publicar sorteio
          </button>
          <button type="button" disabled={enviando} onClick={onCancel} className="btn btn-ghost min-h-11 px-6">
            Cancelar
          </button>
        </div>
      </div>

      <aside className="xl:sticky xl:top-6 xl:self-start">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Prévia</p>
        <p className="mb-3 text-sm text-fog">{etapa === "aberto" ? "Como a mensagem aparece enquanto as inscrições estão abertas." : "Como a mensagem fica depois da apuração."}</p>
        <Previa modelo={modelos[etapa]} etapa={etapa} botao={botao} vars={vars} />
        <p className="mt-3 text-xs leading-relaxed text-dim">A prévia usa exemplos para o horário, os vencedores e os participantes. O Discord aplica a formatação final.</p>
      </aside>
    </form>
  );
}
