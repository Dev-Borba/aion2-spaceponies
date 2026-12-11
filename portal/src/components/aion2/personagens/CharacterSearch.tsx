"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Search } from "lucide-react";
import { BUSCA_OFICIAL, NOME_MAX, REGIOES } from "@/lib/aion2/character-search";

type Resumo = { id: string; nome: string; nivel: number | null; classe: string; raca: string; servidor: string; serverId: string; imagem: string | null };
type Busca = { total: number; paginas: number; pagina: number; lista: Resumo[] };

const linkOficial = (nome: string, regiao: string) => `${BUSCA_OFICIAL}?${new URLSearchParams({ race: "all", serverId: "", keyword: nome, region: regiao })}`;

export function CharacterSearch({ nomeInicial, regiaoInicial }: { nomeInicial: string; regiaoInicial: string }) {
  const [nome, setNome] = useState(nomeInicial);
  const [regiao, setRegiao] = useState(regiaoInicial);
  const [feita, setFeita] = useState<{ nome: string; regiao: string } | null>(null);
  const [res, setRes] = useState<Busca | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const atual = useRef(0);

  const buscar = useCallback(async (n: string, r: string, pagina = 1) => {
    const termo = n.trim();
    if (!termo) return;
    const pedido = ++atual.current;
    setCarregando(true);
    setErro(null);
    if (pagina === 1) setRes(null);
    setFeita({ nome: termo, regiao: r });
    // Guarda a busca no endereço, para dar para compartilhar e voltar.
    window.history.replaceState(null, "", `?${new URLSearchParams({ nome: termo, regiao: r })}`);
    const resp = await fetch(`/api/aion2/personagens?${new URLSearchParams({ nome: termo, regiao: r, pagina: String(pagina) })}`).catch(() => null);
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
    if (nomeInicial) void buscar(nomeInicial, regiaoInicial);
  }, [buscar, nomeInicial, regiaoInicial]);

  return (
    <div className="space-y-6">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar(nome, regiao);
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
            <select value={regiao} onChange={(e) => setRegiao(e.target.value)} className="input mt-1.5">
              {REGIOES.map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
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
            <a href={linkOficial(feita.nome, feita.regiao)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ember hover:underline">
              Ver na busca oficial <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
        </div>
      )}

      {res && (
        <section aria-live="polite">
          <p className="mb-3 text-sm text-fog">
            {res.total === 0 ? "Nenhum personagem encontrado com esse nome nessa região." : `${res.total} ${res.total === 1 ? "personagem encontrado" : "personagens encontrados"}.`}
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
                      {c.raca ? ` · ${c.raca}` : ""}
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
            <button type="button" disabled={carregando} onClick={() => feita && void buscar(feita.nome, feita.regiao, res.pagina + 1)} className="btn btn-ghost mt-4 min-h-10 px-5 text-sm disabled:opacity-50">
              {carregando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Mostrar mais
            </button>
          )}
        </section>
      )}
    </div>
  );
}
