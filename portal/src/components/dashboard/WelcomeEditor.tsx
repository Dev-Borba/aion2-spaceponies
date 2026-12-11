"use client";

/* eslint-disable @next/next/no-img-element -- imagens externas (HTTPS) escolhidas pela administração */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, UserPlus } from "lucide-react";
import { cn } from "@/lib/cn";

type Settings = {
  enabled: boolean;
  channelId: string | null;
  messageContent: string;
  embedEnabled: boolean;
  embedColor: number;
  embedTitle: string;
  embedDescription: string;
  embedFooter: string;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  showMemberAvatar: boolean;
  // Só nas boas-vindas.
  autoroleEnabled?: boolean;
  autoroleId?: string | null;
};
type State = Settings & { revision: number; updatedAt: string | null };
type Recursos = { channels: { id: string; name: string }[]; roles: { id: string; name: string; color: number; assignable: boolean }[] } | null;

const padraoBoasVindas = (): Settings => ({
  enabled: false,
  channelId: null,
  messageContent: "👋 {membro}",
  embedEnabled: true,
  embedColor: 0x006400,
  embedTitle: "Bem-vindo(a) ao {servidor}!",
  embedDescription: "Olá, {membro}! Que bom ter você por aqui. Confira as regras e aproveite a comunidade.",
  embedFooter: "",
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
  autoroleEnabled: false,
  autoroleId: null,
});
const padraoDespedida = (): Settings => ({
  enabled: false,
  channelId: null,
  messageContent: "",
  embedEnabled: true,
  embedColor: 25600,
  embedTitle: "Até a próxima, {nome}!",
  embedDescription: "{nome} saiu do servidor. Agora somos {total_membros} membros.",
  embedFooter: "",
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
});

type Kind = "welcome" | "leave";
/** Textos e padrões de cada tela (as duas usam o mesmo editor). */
const KINDS = {
  welcome: {
    api: "welcome",
    padrao: padraoBoasVindas,
    titulo: "Mensagem de boas-vindas",
    sub: "Enviada no canal escolhido quando alguém entra no servidor.",
    ligada: "Boas-vindas ligadas",
    vars: { membro: "Menciona quem entrou.", nome: "Nome exibido de quem entrou.", total: "Quantidade de membros." },
    carregando: "Carregando boas-vindas…",
    erroCarregar: "Não foi possível carregar as boas-vindas.",
    salvoOn: "Salvo. Vale para a próxima pessoa que entrar no servidor.",
    salvoOff: "Salvo. As boas-vindas estão desligadas.",
    previa: "Como a mensagem aparece quando alguém entra. Nome e números são só exemplo.",
    desligada: "Boas-vindas desligadas: a MABEL não manda mensagem quando alguém entra.",
  },
  leave: {
    api: "leave",
    padrao: padraoDespedida,
    titulo: "Mensagem de despedida",
    sub: "Enviada no canal escolhido quando alguém sai do servidor.",
    ligada: "Despedidas ligadas",
    vars: { membro: "Identifica quem saiu, sem notificar.", nome: "Nome exibido de quem saiu.", total: "Quantidade de membros depois da saída." },
    carregando: "Carregando despedidas…",
    erroCarregar: "Não foi possível carregar as despedidas.",
    salvoOn: "Salvo. Vale para a próxima pessoa que sair do servidor.",
    salvoOff: "Salvo. As despedidas estão desligadas.",
    previa: "Como a mensagem aparece quando alguém sai. Nome e números são só exemplo.",
    desligada: "Despedidas desligadas: a MABEL não manda mensagem quando alguém sai.",
  },
} as const;

/** Só os campos editáveis da tela, na ordem fixa (para comparar o que mudou). */
const settingsDe = (x: Settings, kind: Kind): Settings => Object.fromEntries((Object.keys(KINDS[kind].padrao()) as (keyof Settings)[]).map((k) => [k, x[k]])) as Settings;

const variaveis = (k: Kind) =>
  [
    ["{membro}", KINDS[k].vars.membro],
    ["{nome}", KINDS[k].vars.nome],
    ["{usuario}", "Nome de usuário no Discord."],
    ["{servidor}", "Nome do servidor."],
    ["{total_membros}", KINDS[k].vars.total],
  ] as const;

const hex = (n: number) => `#${n.toString(16).padStart(6, "0").toUpperCase()}`;
const https = (v: string | null) => Boolean(v && /^https:\/\/[^\s/@]+\.[^\s]+$/i.test(v.trim()));

/* Valores de exemplo, só para a prévia. */
const exemplo = { nome: "Pônei Novo", usuario: "poneinovo", servidor: "SpacePonies", total_membros: "123" };

/** Troca as variáveis como o bot faz e destaca a menção. */
function Texto({ t }: { t: string }) {
  const partes = t.split(/(\{membro\}|\{nome\}|\{usuario\}|\{servidor\}|\{total_membros\})/g);
  return (
    <>
      {partes.map((p, i) =>
        p === "{membro}" ? (
          <span key={i} className="rounded-[3px] bg-[#5865F2]/30 px-0.5 font-medium text-[#c9cdfb]">
            @{exemplo.nome}
          </span>
        ) : /^\{(nome|usuario|servidor|total_membros)\}$/.test(p) ? (
          <Fragment key={i}>{exemplo[p.slice(1, -1) as keyof typeof exemplo]}</Fragment>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function Previa({ s }: { s: Settings }) {
  const thumb = https(s.thumbnailUrl) ? s.thumbnailUrl : s.showMemberAvatar ? "avatar" : null;
  const embed = s.embedEnabled && (s.embedTitle.trim() || s.embedDescription.trim() || s.embedFooter.trim() || https(s.imageUrl) || thumb);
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
          {s.messageContent.trim() && (
            <p className="whitespace-pre-wrap break-words">
              <Texto t={s.messageContent} />
            </p>
          )}
          {embed && (
            <div className="mt-2 grid max-w-[432px] grid-cols-[1fr_auto] gap-x-4 rounded-[4px] border-l-4 bg-[#2b2d31] py-2 pl-3 pr-4" style={{ borderLeftColor: hex(s.embedColor) }}>
              <div className="min-w-0 space-y-1.5">
                {s.embedTitle.trim() && (
                  <p className="break-words font-semibold text-white">
                    <Texto t={s.embedTitle} />
                  </p>
                )}
                {s.embedDescription.trim() && (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    <Texto t={s.embedDescription} />
                  </p>
                )}
              </div>
              {thumb && (thumb === "avatar" ? <span className="mt-1 flex h-16 w-16 items-center justify-center rounded bg-[#5865F2] text-xl font-semibold text-white">P</span> : <img src={thumb} alt="" className="mt-1 h-16 w-16 rounded object-cover" />)}
              {https(s.imageUrl) && <img src={s.imageUrl!} alt="" className="col-span-2 mt-3 max-h-60 w-full rounded object-cover" />}
              {s.embedFooter.trim() && (
                <p className="col-span-2 mt-2 text-xs text-[#b5bac1]">
                  <Texto t={s.embedFooter} />
                </p>
              )}
            </div>
          )}
          {!s.messageContent.trim() && !embed && <p className="text-[#949ba4]">Sem mensagem.</p>}
        </div>
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full p-0 transition-colors", checked ? "bg-lime" : "bg-tide")}>
      <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", checked ? "translate-x-5" : "translate-x-0")} />
    </button>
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

export function LeaveEditor({ guildId }: { guildId: string }) {
  return <WelcomeEditor guildId={guildId} kind="leave" />;
}

export function WelcomeEditor({ guildId, kind = "welcome" }: { guildId: string; kind?: Kind }) {
  const K = KINDS[kind];
  const [salvo, setSalvo] = useState<State | null>(null);
  const [s, setS] = useState<Settings>(K.padrao);
  const [rec, setRec] = useState<Recursos>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "ok" | "erro" | "conflito"; msg?: string }>({ kind: "idle" });
  const [carregando, setCarregando] = useState(true);
  const url = `/api/dashboard/guilds/${guildId}/${K.api}`;

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? K.erroCarregar);
      setSalvo(d.settings);
      setS(settingsDe(d.settings, kind));
      setRec(d.resources);
      setStatus({ kind: "idle" });
    } catch (e) {
      setStatus({ kind: "erro", msg: e instanceof Error ? e.message : K.erroCarregar });
    }
    setCarregando(false);
  }, [url, kind, K.erroCarregar]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setS((x) => ({ ...x, [k]: v }));
    if (status.kind === "ok") setStatus({ kind: "idle" });
  };
  const mudou = useMemo(() => salvo !== null && JSON.stringify(settingsDe(salvo, kind)) !== JSON.stringify(s), [salvo, s]);
  const cargoSel = rec?.roles.find((r) => r.id === s.autoroleId);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salvo) return;
    setStatus({ kind: "saving" });
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedRevision: salvo.revision, settings: s }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.status === 409) return setStatus({ kind: "conflito", msg: d?.error });
    if (!r?.ok) return setStatus({ kind: "erro", msg: d?.error ?? "Não foi possível salvar." });
    setSalvo(d.settings);
    setS(settingsDe(d.settings, kind));
    setStatus({ kind: "ok", msg: d.settings.enabled || d.settings.autoroleEnabled ? K.salvoOn : K.salvoOff });
  };

  if (carregando && !salvo)
    return (
      <p className="flex items-center gap-2 text-sm text-fog">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {K.carregando}
      </p>
    );
  if (!salvo)
    return (
      <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {status.msg}{" "}
        <button type="button" onClick={() => void carregar()} className="text-lime underline-offset-2 hover:underline">
          Tentar de novo
        </button>
      </p>
    );

  return (
    <form onSubmit={salvar} className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_440px]">
      <div className="min-w-0 space-y-10">
        {/* ── Mensagem ── */}
        <section aria-labelledby="bv-msg" className="space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-tide/60 pb-3">
            <div>
              <h2 id="bv-msg" className="text-lg font-semibold text-mist">
                {K.titulo}
              </h2>
              <p className="text-sm text-fog">{K.sub}</p>
            </div>
            <Toggle checked={s.enabled} onChange={(v) => set("enabled", v)} label={K.ligada} />
          </div>
          <Campo label="Canal">
            {rec ? (
              <select className="input" value={s.channelId ?? ""} onChange={(e) => set("channelId", e.target.value || null)}>
                <option value="">Escolha um canal…</option>
                {rec.channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input className="input font-mono" inputMode="numeric" placeholder="ID do canal" value={s.channelId ?? ""} onChange={(e) => set("channelId", e.target.value.replace(/\D/g, "") || null)} />
            )}
          </Campo>
          <Campo label="Texto acima do embed" hint={`Opcional. ${s.messageContent.length}/2000`}>
            <textarea className="input min-h-20 py-2" maxLength={2000} value={s.messageContent} onChange={(e) => set("messageContent", e.target.value)} />
          </Campo>

          <div className="space-y-5 rounded border border-tide/60 p-4">
            <label className="flex items-center gap-3">
              <Toggle checked={s.embedEnabled} onChange={(v) => set("embedEnabled", v)} label="Usar embed" />
              <span className="text-sm text-mist">Usar embed (o cartão com cor e título)</span>
            </label>
            {s.embedEnabled && (
              <>
                <div className="flex flex-wrap items-end gap-4">
                  <Campo label="Cor">
                    <span className="flex items-center gap-2">
                      <input type="color" aria-label="Cor do embed" value={hex(s.embedColor)} onChange={(e) => set("embedColor", parseInt(e.target.value.slice(1), 16))} className="h-10 w-14 cursor-pointer rounded border border-tide bg-transparent" />
                      <code className="text-sm text-fog">{hex(s.embedColor)}</code>
                    </span>
                  </Campo>
                </div>
                <Campo label="Título" hint={`${s.embedTitle.length}/256`}>
                  <input className="input" maxLength={256} value={s.embedTitle} onChange={(e) => set("embedTitle", e.target.value)} />
                </Campo>
                <Campo label="Descrição" hint={`${s.embedDescription.length}/4096`}>
                  <textarea className="input min-h-28 py-2" maxLength={4096} value={s.embedDescription} onChange={(e) => set("embedDescription", e.target.value)} />
                </Campo>
                <Campo label="Rodapé" hint="Opcional.">
                  <input className="input" maxLength={2048} value={s.embedFooter} onChange={(e) => set("embedFooter", e.target.value)} />
                </Campo>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo label="Imagem grande" hint="Opcional. Link HTTPS.">
                    <input className="input" type="url" placeholder="https://…" value={s.imageUrl ?? ""} onChange={(e) => set("imageUrl", e.target.value || null)} />
                  </Campo>
                  <Campo label="Miniatura" hint="Opcional. Link HTTPS; tem prioridade sobre o avatar.">
                    <input className="input" type="url" placeholder="https://…" value={s.thumbnailUrl ?? ""} onChange={(e) => set("thumbnailUrl", e.target.value || null)} />
                  </Campo>
                </div>
                <label className="flex items-center gap-2 text-sm text-fog">
                  <input type="checkbox" className="accent-lime" checked={s.showMemberAvatar} onChange={(e) => set("showMemberAvatar", e.target.checked)} /> Mostrar a foto de quem entrou como miniatura
                </label>
              </>
            )}
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Variáveis</p>
            <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {variaveis(kind).map(([k, d]) => (
                <li key={k} className="flex gap-2">
                  <code className="text-lime">{k}</code>
                  <span className="text-fog">{d}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Cargo automático (só nas boas-vindas) ── */}
        {kind === "welcome" && (
        <section aria-labelledby="bv-cargo" className="space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-tide/60 pb-3">
            <div>
              <h2 id="bv-cargo" className="text-lg font-semibold text-mist">
                Cargo automático
              </h2>
              <p className="text-sm text-fog">A MABEL dá este cargo para quem entrar. Se o servidor pede para aceitar as regras, o cargo vem depois de aceitar.</p>
            </div>
            <Toggle checked={Boolean(s.autoroleEnabled)} onChange={(v) => set("autoroleEnabled", v)} label="Cargo automático ligado" />
          </div>
          <Campo label="Cargo">
            {rec ? (
              <select className="input" value={s.autoroleId ?? ""} onChange={(e) => set("autoroleId", e.target.value || null)}>
                <option value="">Escolha um cargo…</option>
                {rec.roles.map((r) => (
                  <option key={r.id} value={r.id} disabled={!r.assignable && r.id !== s.autoroleId}>
                    @{r.name}
                    {r.assignable ? "" : " (acima do cargo da MABEL)"}
                  </option>
                ))}
              </select>
            ) : (
              <input className="input font-mono" inputMode="numeric" placeholder="ID do cargo" value={s.autoroleId ?? ""} onChange={(e) => set("autoroleId", e.target.value.replace(/\D/g, "") || null)} />
            )}
          </Campo>
          {cargoSel && !cargoSel.assignable && (
            <p className="flex items-start gap-2 rounded border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-mist">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden /> A MABEL não consegue dar este cargo porque ele está acima do cargo dela. Suba o cargo da MABEL nas configurações do servidor.
            </p>
          )}
        </section>
        )}

        {(status.kind === "erro" || status.kind === "conflito") && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
            <span>
              {status.msg}{" "}
              {status.kind === "conflito" && (
                <button type="button" onClick={() => void carregar()} className="text-lime underline-offset-2 hover:underline">
                  Recarregar
                </button>
              )}
            </span>
          </p>
        )}
        {status.kind === "ok" && (
          <p role="status" className="flex items-start gap-2 rounded border border-lime/40 bg-lime/10 px-3 py-2 text-sm text-mist">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden /> {status.msg}
          </p>
        )}
        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          <button type="submit" disabled={status.kind === "saving" || !mudou} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {status.kind === "saving" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar
          </button>
          <button type="button" disabled={!mudou || status.kind === "saving"} onClick={() => { setS(settingsDe(salvo, kind)); setStatus({ kind: "idle" }); }} className="btn btn-ghost min-h-11 px-6 disabled:opacity-40">
            <RotateCcw className="h-4 w-4" aria-hidden /> Desfazer mudanças
          </button>
        </div>
      </div>

      <aside className="xl:sticky xl:top-6 xl:self-start">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-dim">
          <UserPlus className="h-3.5 w-3.5" aria-hidden /> Prévia
        </p>
        <p className="mb-3 text-sm text-fog">{K.previa}</p>
        {s.enabled ? <Previa s={s} /> : <div className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">{K.desligada}</div>}
        {s.enabled && !s.embedEnabled && !s.messageContent.trim() && <p className="mt-2 text-xs text-danger">Escreva o texto ou use o embed.</p>}
      </aside>
    </form>
  );
}
