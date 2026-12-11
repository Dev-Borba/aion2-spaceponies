"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Diário de atividades — checklist pessoal (diário/semanal) salvo no navegador.
 * Não depende de dados do jogo: o próprio jogador define as tarefas.
 * Reset automático: diário à meia-noite local, semanal na segunda-feira.
 */
type Task = { id: string; label: string; period: "daily" | "weekly" };
type State = { tasks: Task[]; done: Record<string, string> };
const KEY = "mabel_journal_v1";

function periodKey(period: Task["period"], d = new Date()) {
  if (period === "daily") return d.toISOString().slice(0, 10);
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return "w" + monday.toISOString().slice(0, 10);
}

export function ActivityJournal() {
  const [state, setState] = useState<State>({ tasks: [], done: {} });
  const [label, setLabel] = useState("");
  const [period, setPeriod] = useState<Task["period"]>("daily");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved) setState(saved);
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, loaded]);

  const isDone = (t: Task) => state.done[t.id] === periodKey(t.period);
  const toggle = (t: Task) => setState((s) => ({ ...s, done: { ...s.done, [t.id]: isDone(t) ? "" : periodKey(t.period) } }));
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const v = label.trim().slice(0, 80);
    if (!v) return;
    setState((s) => ({ ...s, tasks: [...s.tasks, { id: crypto.randomUUID(), label: v, period }] }));
    setLabel("");
  };
  const remove = (id: string) => setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));
  const groups = useMemo(() => (["daily", "weekly"] as const).map((p) => ({ p, items: state.tasks.filter((t) => t.period === p) })), [state.tasks]);

  return (
    <div className="space-y-8">
      <form onSubmit={add} className="flex flex-col gap-3 sm:flex-row">
        <label className="flex-1">
          <span className="sr-only">Nova atividade</span>
          <input className="input" placeholder="Ex.: concluir missões diárias da legião" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} />
        </label>
        <select className="input sm:!w-40" value={period} onChange={(e) => setPeriod(e.target.value as Task["period"])} aria-label="Periodicidade">
          <option value="daily">Diária</option>
          <option value="weekly">Semanal</option>
        </select>
        <button className="btn btn-primary justify-center" type="submit">
          <Plus className="h-4 w-4" aria-hidden /> Adicionar
        </button>
      </form>
      <div className="grid gap-10 md:grid-cols-2">
        {groups.map(({ p, items }) => {
          const done = items.filter(isDone).length;
          return (
            <section key={p}>
              <div className="flex items-center justify-between">
                <h3 className="hud-label">{p === "daily" ? "Diárias" : "Semanais"}</h3>
                <span className="font-mono text-xs text-dim">{done}/{items.length}</span>
              </div>
              <div className="mt-2 h-px bg-tide"><div className="h-px bg-lime transition-all" style={{ width: items.length ? `${(done / items.length) * 100}%` : 0 }} /></div>
              <ul className="mt-3 divide-y divide-tide/50">
                {items.length === 0 && <li className="py-4 text-sm text-dim">Nenhuma atividade ainda.</li>}
                {items.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2">
                    <label className="flex min-h-10 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" checked={isDone(t)} onChange={() => toggle(t)} className="h-4 w-4 accent-[#a8dd5c]" />
                      <span className={cn("text-sm", isDone(t) ? "text-dim line-through" : "text-mist")}>{t.label}</span>
                    </label>
                    <button type="button" onClick={() => remove(t.id)} aria-label={`Remover ${t.label}`} className="flex h-9 w-9 items-center justify-center text-dim hover:text-danger">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <button type="button" onClick={() => setState((s) => ({ ...s, done: {} }))} className="inline-flex min-h-10 items-center gap-2 text-xs text-dim hover:text-mist">
        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Desmarcar tudo
      </button>
    </div>
  );
}
