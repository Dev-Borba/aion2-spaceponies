"use client";

import dynamic from "next/dynamic";

/** Carregamento dinâmico do mapa (componente pesado, só no cliente). */
export const MapLoader = dynamic(() => import("./InteractiveMap"), {
  ssr: false,
  loading: () => <div className="aspect-[4/3] w-full animate-pulse border border-tide bg-night/50" aria-label="Carregando mapa" />,
});
