"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Incrementar ao regerar os assets: /media é servido com cache imutável. */
const V = "?v=2";

export const INTRO_MEDIA = {
  frameCount: 96,
  fps: 24,
  frames: {
    desktop: (i: number) => `/media/intro/frames/desktop/f_${String(i + 1).padStart(3, "0")}.webp${V}`,
    mobile: (i: number) => `/media/intro/frames/mobile/f_${String(i + 1).padStart(3, "0")}.webp${V}`,
  },
  video: { desktop: `/media/intro/intro-scrub.mp4${V}`, mobile: `/media/intro/intro-scrub-mobile.mp4${V}` },
  poster: `/media/intro/poster.webp${V}`,
  lastFrame: `/media/intro/last-frame.webp${V}`,
};

export type ScrubStrategy = "frames" | "video";

/**
 * Controla a mídia do vídeo de introdução a partir de um índice de frame (0..N-1).
 *
 * - "frames": sequência WebP desenhada em <canvas>. Carregamento progressivo em passes
 *   (1 a cada 16 → 8 → 4 → 2 → 1). Enquanto um frame não chegou, desenha o mais próximo
 *   já carregado — o usuário nunca fica bloqueado esperando o vídeo.
 * - "video":  <video> MP4 all-intra (todo frame é keyframe), sincronizado via currentTime,
 *   com fila de seek (só um seek por vez, sempre o mais recente).
 */
/**
 * `strategy` começa como null até o cliente decidir o modo: os efeitos só rodam
 * depois que o <canvas>/<video> correspondente foi montado.
 */
export function useScrubMedia(strategy: ScrubStrategy | null, variant: "desktop" | "mobile") {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const images = useRef<(HTMLImageElement | null)[]>([]);
  const current = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(0);

  const draw = useCallback((index: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const list = images.current;
    let img = list[index];
    if (!img) {
      for (let d = 1; d < INTRO_MEDIA.frameCount; d++) {
        img = list[index - d] || list[index + d];
        if (img) break;
      }
    }
    if (!img) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const { width: cw, height: ch } = canvas;
    const scale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
  }, []);

  // Dimensiona o canvas (DPR limitado a 2 por performance)
  useEffect(() => {
    if (strategy !== "frames") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      draw(current.current);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [strategy, draw]);

  // Carregamento progressivo dos frames
  useEffect(() => {
    if (strategy !== "frames") return;
    let cancelled = false;
    const n = INTRO_MEDIA.frameCount;
    const src = INTRO_MEDIA.frames[variant];
    images.current = new Array(n).fill(null);
    const order: number[] = [];
    const seen = new Set<number>();
    for (const step of [16, 8, 4, 2, 1]) {
      for (let i = 0; i < n; i += step) if (!seen.has(i)) (seen.add(i), order.push(i));
    }
    if (!seen.has(n - 1)) order.push(n - 1);

    let count = 0;
    const loadOne = (i: number) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.src = src(i);
        const done = () => {
          if (cancelled) return resolve();
          images.current[i] = img;
          count++;
          if (count % 8 === 0 || count === n) setLoaded(count);
          if (i === 0) {
            setReady(true);
            draw(current.current);
          } else if (Math.abs(i - current.current) < 3) draw(current.current);
          resolve();
        };
        img.onload = () => (img.decode ? img.decode().then(done, done) : done());
        img.onerror = () => resolve();
      });

    (async () => {
      const CONCURRENCY = 6;
      let cursor = 0;
      const worker = async () => {
        while (!cancelled && cursor < order.length) await loadOne(order[cursor++]);
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    })();
    return () => {
      cancelled = true;
    };
  }, [strategy, variant, draw]);

  // Modo vídeo: marca pronto quando há dados suficientes
  useEffect(() => {
    if (strategy !== "video") return;
    const v = videoRef.current;
    if (!v) return;
    const onReady = () => setReady(true);
    const onSeeked = () => {
      if (pendingSeek.current !== null) {
        const t = pendingSeek.current;
        pendingSeek.current = null;
        v.currentTime = t;
      }
    };
    v.addEventListener("loadeddata", onReady);
    v.addEventListener("seeked", onSeeked);
    if (v.readyState >= 2) setReady(true);
    return () => {
      v.removeEventListener("loadeddata", onReady);
      v.removeEventListener("seeked", onSeeked);
    };
  }, [strategy]);

  const render = useCallback(
    (frame: number) => {
      const f = Math.max(0, Math.min(INTRO_MEDIA.frameCount - 1, Math.round(frame)));
      if (f === current.current && strategy === "frames") return;
      current.current = f;
      if (strategy === "frames") {
        draw(f);
      } else {
        const v = videoRef.current;
        if (!v) return;
        const t = Math.min(f / INTRO_MEDIA.fps, (v.duration || 4) - 0.001);
        if (v.seeking) pendingSeek.current = t;
        else v.currentTime = t;
      }
    },
    [strategy, draw],
  );

  return { canvasRef, videoRef, render, ready, progress: loaded / INTRO_MEDIA.frameCount };
}
