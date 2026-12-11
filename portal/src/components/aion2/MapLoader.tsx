"use client";

import dynamic from "next/dynamic";

/** Carregamento dinâmico do mapa (componente pesado, só no cliente). */
export const MapLoader = dynamic(() => import("./InteractiveMap"), {
  ssr: false,
  loading: () => <div className="aspect-square w-full animate-pulse border border-tide bg-night/50 lg:ml-[18.5rem] lg:w-[calc(100%-18.5rem)]" aria-label="Carregando mapa" />,
});
