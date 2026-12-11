"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  EyeOff,
  HelpCircle,
  Loader2,
  Pencil,
  Plus,
  Star,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { ClassCrest } from "@/components/aion2/ClassCrest";
import { classes } from "@/content/classes";
import {
  MAX_CHARACTERS_PER_MEMBER,
  factionLabel,
  factions,
  gameRegions,
  regionLabel,
  type CharacterInput,
  type OwnedCharacter,
} from "@/content/legion";
import { cn } from "@/lib/cn";

const nf = new Intl.NumberFormat("pt-BR");
const blank: CharacterInput = {
  name: "",
  region: "SA",
  server: "",
  faction: "elyos",
  classSlug: "gladiator",
  level: 1,
  combatPower: 0,
  isMain: false,
  isPublic: true,
};
const classOf = (slug: string) =>
  classes.find((c) => c.slug === slug) ?? classes[0];

function Sparkline({ c }: { c: OwnedCharacter }) {
  const pts = [...c.history].reverse();
  if (pts.length < 2)
    return (
      <p className="text-xs text-dim">
        O gráfico aparece depois da primeira atualização de CP.
      </p>
    );
  const vals = pts.map((p) => p.combatPower);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const d = vals
    .map(
      (v, i) =>
        `${i === 0 ? "M" : "L"}${((i / (vals.length - 1)) * 100).toFixed(2)},${(28 - ((v - min) / span) * 24).toFixed(2)}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      className="h-10 w-full"
      role="img"
      aria-label={`Evolução de CP: de ${nf.format(vals[0])} para ${nf.format(vals[vals.length - 1])}`}
    >
      <path
        d={d}
        fill="none"
        stroke={classOf(c.classSlug).accent}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="block text-sm text-fog">
      {label}
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-dim">{hint}</span>}
    </label>
  );
}

function CharacterForm({
  initial,
  onCancel,
  onSaved,
  editingId,
}: {
  initial: CharacterInput;
  editingId?: string;
  onCancel: () => void;
  onSaved: (c: OwnedCharacter) => void;
}) {
  const [v, setV] = useState(initial);
  const [state, setState] = useState<{ saving: boolean; error?: string }>({
    saving: false,
  });
  const set = <K extends keyof CharacterInput>(k: K, val: CharacterInput[K]) =>
    setV((p) => ({ ...p, [k]: val }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ saving: true });
    try {
      const res = await fetch(
        editingId ? `/api/me/characters/${editingId}` : "/api/me/characters",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(v),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Não foi possível salvar");
      onSaved(data.character);
    } catch (err) {
      setState({
        saving: false,
        error: err instanceof Error ? err.message : "Erro ao salvar",
      });
    }
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-5 border border-tide/60 bg-night/40 p-5 md:p-6"
    >
      <h2 className="text-base font-semibold text-mist">
        {editingId ? "Editar personagem" : "Novo personagem"}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Nome do personagem">
          <input
            className="input"
            required
            minLength={2}
            maxLength={24}
            value={v.name}
            onChange={(e) => set("name", e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="Classe">
          <select
            className="input"
            value={v.classSlug}
            onChange={(e) => set("classSlug", e.target.value)}
          >
            {classes.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Facção">
          <div className="flex gap-2" role="radiogroup" aria-label="Facção">
            {factions.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={v.faction === f.id}
                onClick={() => set("faction", f.id)}
                className={cn(
                  "min-h-11 flex-1 border text-sm transition-colors",
                  v.faction === f.id
                    ? "border-lime/70 text-mist"
                    : "border-tide text-dim hover:text-fog",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Região">
          <select
            className="input"
            value={v.region}
            onChange={(e) =>
              set("region", e.target.value as CharacterInput["region"])
            }
          >
            {gameRegions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Servidor" hint="Exatamente como aparece no jogo.">
          <input
            className="input"
            required
            minLength={2}
            maxLength={32}
            value={v.server}
            onChange={(e) => set("server", e.target.value)}
          />
        </Field>
        <Field label="Nível" hint="Se a MABEL achar o personagem no jogo, nível, classe e combat power se atualizam sozinhos.">
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            required
            value={v.level}
            onChange={(e) => set("level", Number(e.target.value))}
          />
        </Field>
        <Field
          label="Combat power"
          hint="O valor mostrado na janela do personagem."
        >
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            max={10_000_000}
            required
            value={v.combatPower}
            onChange={(e) => set("combatPower", Number(e.target.value))}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-6 text-sm text-fog">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[var(--color-lime)]"
            checked={v.isMain}
            onChange={(e) => set("isMain", e.target.checked)}
          />{" "}
          Personagem principal
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[var(--color-lime)]"
            checked={v.isPublic}
            onChange={(e) => set("isPublic", e.target.checked)}
          />{" "}
          Mostrar no ranking da legião
        </label>
      </div>
      {state.error && (
        <p role="alert" className="flex items-center gap-2 text-sm text-danger">
          <AlertCircle className="h-4 w-4" aria-hidden /> {state.error}
        </p>
      )}
      <div className="flex gap-3">
        <button className="btn btn-primary" disabled={state.saving}>
          {state.saving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          )}{" "}
          Salvar
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function CharactersManager() {
  const [list, setList] = useState<OwnedCharacter[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);

  useEffect(() => {
    fetch("/api/me/characters")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Falha ao carregar");
        setList(d.characters);
      })
      .catch((e) => setError(e.message));
  }, []);

  const saved = (c: OwnedCharacter) => {
    setList((prev) => {
      const rest = (prev ?? [])
        .filter((x) => x.id !== c.id)
        .map((x) => (c.isMain ? { ...x, isMain: false } : x));
      return [c, ...rest].sort(
        (a, b) =>
          Number(b.isMain) - Number(a.isMain) || b.combatPower - a.combatPower,
      );
    });
    setEditing(null);
  };

  const remove = async (c: OwnedCharacter) => {
    if (
      !confirm(
        `Remover ${c.name}? O histórico de combat power dele também será apagado.`,
      )
    )
      return;
    const res = await fetch(`/api/me/characters/${c.id}`, { method: "DELETE" });
    if (res.ok) setList((prev) => (prev ?? []).filter((x) => x.id !== c.id));
    else
      setError(
        (await res.json().catch(() => ({}))).error ??
          "Não foi possível remover",
      );
  };

  if (error && !list)
    return (
      <p
        role="alert"
        className="rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist"
      >
        {error}
      </p>
    );
  if (!list)
    return (
      <p className="flex items-center gap-2 text-sm text-fog">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…
      </p>
    );

  const full = list.length >= MAX_CHARACTERS_PER_MEMBER;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fog">
          {list.length} de {MAX_CHARACTERS_PER_MEMBER} personagens
        </p>
        {editing !== "new" && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={full}
            onClick={() => setEditing("new")}
          >
            <Plus className="h-4 w-4" aria-hidden /> Adicionar personagem
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {editing === "new" && (
        <CharacterForm
          initial={{ ...blank, isMain: list.length === 0 }}
          onCancel={() => setEditing(null)}
          onSaved={saved}
        />
      )}

      {list.length === 0 && editing !== "new" && (
        <div className="border border-dashed border-tide p-8 text-center">
          <p className="text-mist">Nenhum personagem cadastrado ainda.</p>
          <p className="mt-1 text-sm text-fog">
            Cadastre seu main para aparecer no ranking da legião e acompanhar
            sua evolução de combat power.
          </p>
        </div>
      )}

      <ul className="grid gap-4 xl:grid-cols-2">
        {list.map((c) =>
          editing === c.id ? (
            <li key={c.id} className="xl:col-span-2">
              <CharacterForm
                editingId={c.id}
                initial={{
                  name: c.name,
                  region: c.region,
                  server: c.server,
                  faction: c.faction,
                  classSlug: c.classSlug,
                  level: c.level,
                  combatPower: c.combatPower,
                  isMain: c.isMain,
                  isPublic: c.isPublic,
                }}
                onCancel={() => setEditing(null)}
                onSaved={saved}
              />
            </li>
          ) : (
            <li key={c.id} className="flex flex-col border border-tide/60 p-5">
              <div className="flex items-start gap-4">
                <ClassCrest
                  c={classOf(c.classSlug)}
                  className="w-14 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-lg font-semibold text-mist">
                      {c.name}
                    </span>
                    {c.isMain && (
                      <span className="inline-flex items-center gap-1 rounded bg-gold/15 px-1.5 py-0.5 text-[11px] text-gold">
                        <Star className="h-3 w-3" aria-hidden /> Principal
                      </span>
                    )}
                    {c.syncStatus === "ok" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-lime/15 px-1.5 py-0.5 text-[11px] text-lime">
                        <BadgeCheck className="h-3 w-3" aria-hidden /> Conferido no jogo
                      </span>
                    ) : c.syncStatus === "missing" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-danger/15 px-1.5 py-0.5 text-[11px] text-danger" title="Confira se o nome e o servidor estão exatamente como no jogo.">
                        <HelpCircle className="h-3 w-3" aria-hidden /> Não achado no jogo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-tide px-1.5 py-0.5 text-[11px] text-fog">
                        Ainda não conferido
                      </span>
                    )}
                    {!c.isPublic && (
                      <span className="inline-flex items-center gap-1 rounded bg-tide px-1.5 py-0.5 text-[11px] text-fog">
                        <EyeOff className="h-3 w-3" aria-hidden /> Fora do
                        ranking
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-fog">
                    {classOf(c.classSlug).name} · Nv. {c.level} ·{" "}
                    {factionLabel(c.faction)}
                  </p>
                  <p className="text-xs text-dim">
                    {c.server} · {regionLabel(c.region)}
                    {c.legion && ` · ${c.legion}`}
                  </p>
                  {c.syncStatus === "missing" && (
                    <p className="mt-1 text-xs text-fog">
                      Confira se o nome e o servidor estão exatamente como no jogo. Até lá, valem os números que você informou.
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg tabular-nums text-antenna">
                    {nf.format(c.combatPower)}
                  </p>
                  <p className="text-[11px] uppercase tracking-wider text-dim">
                    combat power
                  </p>
                  {c.itemLevel !== null && (
                    <p className="mt-1 font-mono text-sm tabular-nums text-fog">
                      {nf.format(c.itemLevel)}{" "}
                      <span className="text-[11px] uppercase tracking-wider text-dim">nível de item</span>
                    </p>
                  )}
                  {c.cpDelta7d !== null && c.cpDelta7d !== 0 && (
                    <p
                      className={cn(
                        "mt-0.5 inline-flex items-center gap-1 text-xs",
                        c.cpDelta7d > 0 ? "text-lime" : "text-danger",
                      )}
                    >
                      <TrendingUp className="h-3 w-3" aria-hidden />{" "}
                      {c.cpDelta7d > 0 ? "+" : ""}
                      {nf.format(c.cpDelta7d)} em 7 dias
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-4 flex-1">
                <Sparkline c={c} />
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-tide/60 pt-3">
                <p className="text-xs text-dim">
                  {c.verifiedAt ? "Conferido em " : "Atualizado em "}
                  {new Date(c.verifiedAt ?? c.updatedAt).toLocaleDateString("pt-BR")}
                  {c.sheetPath && (
                    <>
                      {" · "}
                      <Link href={c.sheetPath} className="text-fog underline-offset-4 hover:text-mist hover:underline">Ver ficha</Link>
                    </>
                  )}
                </p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(c.id)}
                    className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist"
                  >
                    <Pencil className="h-4 w-4" aria-hidden /> Atualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden /> Remover
                  </button>
                </div>
              </div>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
