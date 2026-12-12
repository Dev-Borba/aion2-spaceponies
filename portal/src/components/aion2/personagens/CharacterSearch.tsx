"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Search } from "lucide-react";
import { BUSCA_OFICIAL, NOME_MAX, REGIOES } from "@/lib/aion2/character-search";

type Resumo = { id: string; nome: string; nivel: number | null; classe: string; raca: string; servidor: string; serverId: string; imagem: string | null };
type Busca = { total: number; paginas: number; pagina: number; lista: Resumo[] };
type Servidor = { id: string; nome: string; raca: 1 | 2 };
type Pedido = { nome: string; regiao: string; raca: string; servidor: string };

const RACA_LABEL: Record<string, string> = { "1": "Elyos", "2": "Asmodianos" };
const linkOficial = (p: Pedido) =>
  `${BUSCA_OFICIAL}?${new URLSearchParams({ race: p.raca || "all", serverId: p.servidor, keyword: p.nome, region: p.regiao })}`;

export function CharacterSearch({
  nomeInicial,
  regiaoInicial,
  racaInicial = "",
  servidorInicial = "",
}: {
  nomeInicial: string;
  regiaoInicial: string;
  racaInicial?: string;
  servidorInicial?: string;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [regiao, setRegiao] = useState(regiaoInicial);
  const [raca, setRaca] = useState(racaInicial);
  const [servidor, setServidor] = useState(servidorInicial);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [feita, setFeita] = useState<Pedido | null>(null);
  const [res, setRes] = useState<Busca | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const atual = useRef(0);

  // Servidores da região escolhida (Elyos e Asmodianos), para o filtro.
  useEffect(() => {
    let vivo = true;
    setServidores([]);
    fetch(`/api/aion2/servidores?${new URLSearchParams({ regiao })}`)
      .then((r) => (r.ok ? r.json() : { servidores: [] }))
      .then((d) => vivo && setServidores(Array.isArray(d.servidores) ? d.servidores : []))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [regiao]);

  const buscar = useCallback(async (p: Pedido, pagina = 1) => {
    const termo = p.nome.trim();
    if (!termo) return;
    const pedido = ++atual.current;
    const alvo = { ...p, nome: termo };
    setCarregando(true);
    setErro(null);
    if (pagina === 1) setRes(null);
    setFeita(alvo);
    // Guarda a busca no endereço, para dar para compartilhar e voltar. Filtro vazio não entra.
    const params = new URLSearchParams({ nome: termo, regiao: alvo.regiao });
    if (alvo.raca) params.set("raca", alvo.raca);
    if (alvo.servidor) params.set("servidor", alvo.servidor);
    window.history.replaceState(null, "", `?${params}`);
    params.set("pagina", String(pagina));
    const resp = await fetch(`/api/aion2/personagens?${params}`).catch(() => null);
    const d = await resp?.json().catch(() => null);
    if (pedido !== atual.current) return;
    setCarregando(false);
    if (!resp?.ok) {
      setErro(d?.error ?? "Não foi possível pesquisar agora.");
      return;
    }
    setRes((antes) => (pagina > 1 && antes ? { ...d, lista: [...antes.lista, ...d.lista] } : d));
  }, []);

  useEffect(() => {
    if (nomeInicial) void buscar({ nome: nomeInicial, regiao: regiaoInicial, raca: racaInicial, servidor: servidorInicial });
  }, [buscar, nomeInicial, regiaoInicial, racaInicial, servidorInicial]);

  const visiveis = servidores.filter((s) => !raca || String(s.raca) === raca);
  const nomeServidor = (id: string) => servidores.find((s) => s.id === id)?.nome ?? "";

  return (
    <div className="space-y-6">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar({ nome, regiao, raca, servidor });
        }}
        className="space-y-4 border border-tide/60 bg-night/40 p-5 md:p-7"
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
          <label className="block">
            <span className="text-sm font-medium text-mist">Nome do personagem</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={NOME_MAX} autoComplete="off" placeholder="Nome ou parte do nome" className="input mt-1.5" />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-mist">Região</span>
            <select
              value={regiao}
              onChange={(e) => {
                setRegiao(e.target.value);
                setServidor("");
              }}
              className="input mt-1.5"
            >
              {REGIOES.map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-mist">Raça</span>
            <select
              value={raca}
              onChange={(e) => {
                const r = e.target.value;
                setRaca(r);
                // O servidor escolhido é do outro lado: volta para "todos".
                if (r && servidor && servidores.some((s) => s.id === servidor && String(s.raca) !== r)) setServidor("");
              }}
              className="input mt-1.5"
            >
              <option value="">Elyos e Asmodianos</option>
              <option value="1">Só Elyos</option>
              <option value="2">Só Asmodianos</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-mist">Servidor</span>
            <select value={servidor} onChange={(e) => setServidor(e.target.value)} className="input mt-1.5">
              <option value="">Todos os servidores</option>
              {(["1", "2"] as const)
                .filter((r) => !raca || raca === r)
                .map((r) => {
                  const lado = visiveis.filter((s) => String(s.raca) === r);
                  return lado.length ? (
                    <optgroup key={r} label={RACA_LABEL[r]}>
                      {lado.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              {servidor && !servidores.some((s) => s.id === servidor) && <option value={servidor}>Servidor {servidor}</option>}
            </select>
          </label>
        </div>
        <button type="submit" disabled={carregando} className="btn btn-primary min-h-11 px-6 disabled:opacity-50">
          {carregando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} Pesquisar
        </button>
      </form>

      {erro && (
        <div role="alert" className="space-y-2 border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
          <p>{erro}</p>
          {feita && (
            <a href={linkOficial(feita)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ember hover:underline">
              Ver na busca oficial <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
        </div>
      )}

      {res && (
        <section aria-live="polite">
          <p className="mb-3 text-sm text-fog">
            {res.total === 0 ? "Nenhum personagem encontrado com esse nome." : `${res.total} ${res.total === 1 ? "personagem encontrado" : "personagens encontrados"}`}
            {feita && (
              <span className="text-dim">
                {" · "}
                {feita.raca ? RACA_LABEL[feita.raca] : "Elyos e Asmodianos"}
                {" · "}
                {feita.servidor ? nomeServidor(feita.servidor) || `servidor ${feita.servidor}` : "todos os servidores"}
              </span>
            )}
          </p>
          <ul className="grid gap-px bg-tide/50 sm:grid-cols-2 lg:grid-cols-3">
            {res.lista.map((c) => (
              <li key={`${c.serverId}-${c.id}`} className="bg-abyss">
                <Link href={`/aion2/personagens/${feita?.regiao ?? regiao}/${c.serverId}/${encodeURIComponent(c.id)}`} className="flex items-center gap-4 p-4 transition-colors hover:bg-night">
                  {c.imagem ? (
                    // Imagem do perfil oficial do personagem.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.imagem} alt="" width={56} height={56} loading="lazy" referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-full border border-tide/60 bg-night object-cover" />
                  ) : (
                    <span className="h-14 w-14 shrink-0 rounded-full border border-tide/60 bg-night" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-mist">{c.nome}</span>
                    <span className="block text-xs text-fog">
                      {c.servidor}
                      {c.raca && (
                        <>
                          {" · "}
                          <span style={{ color: c.raca.startsWith("Ely") ? "#d4a94a" : "#a68be0" }}>{c.raca}</span>
                        </>
                      )}
                    </span>
                    <span className="block text-xs text-dim">
                      {c.nivel !== null ? `Nv. ${c.nivel}` : ""}
                      {c.classe ? ` · ${c.classe}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {res.pagina < res.paginas && (
            <button type="button" disabled={carregando} onClick={() => feita && void buscar(feita, res.pagina + 1)} className="btn btn-ghost mt-4 min-h-10 px-5 text-sm disabled:opacity-50">
              {carregando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Mostrar mais
            </button>
          )}
        </section>
      )}
    </div>
  );
}
