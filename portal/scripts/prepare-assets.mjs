#!/usr/bin/env node
/**
 * MABEL — pipeline de otimização de assets.
 *
 * Os arquivos ORIGINAIS ficam intactos em /assets-source. Este script gera
 * derivados otimizados em /public/media.
 *
 * Diagnóstico do vídeo original (ffprobe):
 *   H.264 High · 1280x720 · 24 fps · 4,0 s · 96 frames · 2,1 MB
 *   GOP: UM ÚNICO keyframe (frame 0). Cada seek para trás obriga o decoder a
 *   voltar ao início e decodificar até o frame pedido → scrub "engasgado",
 *   principalmente no Safari e em rolagem reversa.
 *
 * Solução aplicada:
 *   1. intro-scrub.mp4  → re-encode all-intra (-g 1, sem B-frames, sem áudio,
 *      +faststart). Qualquer currentTime é um keyframe: seek O(1).
 *   2. frames/*.webp    → sequência de imagens (desktop 1280w q90, mobile 960w q86)
 *      desenhada em <canvas>. É o modo principal: sem latência de decoder.
 *   3. poster / last-frame → para carregamento progressivo e transição.
 *
 * Também gera o recorte (fundo transparente) da MABEL por flood-fill a partir
 * das bordas — apenas o fundo cinza claro é removido; a personagem não é
 * alterada, redimensionada de forma desproporcional ou retocada.
 *
 * Uso:  FFMPEG_PATH=/caminho/ffmpeg npm run assets
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const SRC = path.join(ROOT, "assets-source");
const OUT = path.join(ROOT, "public", "media");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";

const video = path.join(SRC, "mabel-intro.mp4");
const mabel = path.join(SRC, "mabel-original.jpg");
const bg = path.join(SRC, "background-original.jpg");

function ff(args) {
  execFileSync(FFMPEG, ["-v", "error", "-y", ...args], { stdio: "inherit" });
}
function ensure(dir) {
  mkdirSync(dir, { recursive: true });
}
function clean(dir) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  ensure(dir);
}

async function processVideo() {
  const intro = path.join(OUT, "intro");
  ensure(intro);

  // 1) MP4 all-intra para sincronização via currentTime
  ff([
    "-i", video, "-an",
    "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", "16",
    "-g", "1", "-keyint_min", "1", "-bf", "0", "-sc_threshold", "0",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    path.join(intro, "intro-scrub.mp4"),
  ]);
  ff([
    "-i", video, "-an",
    "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", "19",
    "-g", "1", "-keyint_min", "1", "-bf", "0", "-sc_threshold", "0",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    path.join(intro, "intro-scrub-mobile.mp4"),
  ]);

  // 2) Sequência de frames (PNG temporário → WebP via sharp)
  const tmp = path.join(ROOT, ".tmp-frames");
  clean(tmp);
  ff(["-i", video, "-vsync", "0", path.join(tmp, "f_%03d.png")]);
  const files = readdirSync(tmp).filter((f) => f.endsWith(".png")).sort();
  const desktop = path.join(intro, "frames", "desktop");
  const mobile = path.join(intro, "frames", "mobile");
  clean(desktop);
  clean(mobile);
  for (const f of files) {
    const base = f.replace(".png", ".webp");
    await sharp(path.join(tmp, f)).webp({ quality: 90, effort: 6, smartSubsample: true }).toFile(path.join(desktop, base));
    await sharp(path.join(tmp, f)).resize({ width: 960, kernel: "lanczos3" }).webp({ quality: 86, effort: 6, smartSubsample: true }).toFile(path.join(mobile, base));
  }
  // 3) Poster (primeiro frame) e último frame
  await sharp(path.join(tmp, files[0])).webp({ quality: 90, smartSubsample: true }).toFile(path.join(intro, "poster.webp"));
  await sharp(path.join(tmp, files[0])).jpeg({ quality: 90, mozjpeg: true }).toFile(path.join(intro, "poster.jpg"));
  await sharp(path.join(tmp, files.at(-1))).webp({ quality: 90, smartSubsample: true }).toFile(path.join(intro, "last-frame.webp"));
  rmSync(tmp, { recursive: true, force: true });
  console.log(`✓ vídeo: ${files.length} frames, MP4 all-intra (desktop + mobile)`);
}

/** Remove apenas o fundo claro conectado às bordas (flood-fill), com borda suavizada. */
async function processMabel() {
  const { data, info } = await sharp(mabel).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = (x, y) => (y * w + x) * 4;

  // Cor de fundo: mediana dos cantos
  const corners = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(([x, y]) => {
    const i = px(x, y);
    return [data[i], data[i + 1], data[i + 2]];
  });
  const bgc = [0, 1, 2].map((c) => corners.map((v) => v[c]).sort((a, b) => a - b)[1]);
  const dist = (i) => Math.hypot(data[i] - bgc[0], data[i + 1] - bgc[1], data[i + 2] - bgc[2]);

  const HARD = 22; // abaixo: fundo
  const SOFT = 70; // até aqui: borda anti-aliased
  const removed = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const p = stack.pop();
    if (removed[p]) continue;
    if (dist(p * 4) > HARD) continue;
    removed[p] = 1;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - w);
    if (y < h - 1) stack.push(p + w);
  }
  // Bolsões de fundo fechados (entre pernas e crina). Restrito à metade inferior,
  // onde não há brilhos especulares (olhos/antenas ficam no topo).
  const seen = new Uint8Array(w * h);
  for (let start = Math.floor(h * 0.45) * w; start < w * h; start++) {
    if (removed[start] || seen[start] || dist(start * 4) > 12) continue;
    const region = [];
    const st = [start];
    while (st.length) {
      const p = st.pop();
      if (seen[p] || removed[p] || dist(p * 4) > HARD) continue;
      seen[p] = 1;
      region.push(p);
      const x = p % w, y = (p / w) | 0;
      if (x > 0) st.push(p - 1);
      if (x < w - 1) st.push(p + 1);
      if (y > 0) st.push(p - w);
      if (y < h - 1) st.push(p + w);
    }
    if (region.length > 60) for (const p of region) removed[p] = 1;
  }

  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (removed[p]) { data[i + 3] = 0; continue; }
    const x = p % w, y = (p / w) | 0;
    const nearBg = (x > 0 && removed[p - 1]) || (x < w - 1 && removed[p + 1]) || (y > 0 && removed[p - w]) || (y < h - 1 && removed[p + w]);
    if (!nearBg) continue;
    const d = dist(i);
    if (d >= SOFT) continue;
    const a = Math.max(0.05, (d - HARD) / (SOFT - HARD));
    // descontamina a cor do fundo na borda
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round((data[i + c] - bgc[c] * (1 - a)) / a)));
    data[i + 3] = Math.round(a * 255);
  }
  const img = () => sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim({ threshold: 1 });
  const dir = path.join(OUT, "images");
  ensure(dir);
  await img().png({ compressionLevel: 9 }).toFile(path.join(dir, "mabel.png"));
  const trimmed = await img().png().toBuffer();
  await sharp(trimmed).webp({ quality: 88, alphaQuality: 95 }).toFile(path.join(dir, "mabel.webp"));
  await sharp(trimmed).avif({ quality: 62 }).toFile(path.join(dir, "mabel.avif"));
  await sharp(trimmed).resize({ width: 600 }).webp({ quality: 85 }).toFile(path.join(dir, "mabel-600.webp"));
  // Original intacto (com fundo) para a seção "Identidade visual"
  await sharp(mabel).webp({ quality: 88 }).toFile(path.join(dir, "mabel-original.webp"));
  // Open Graph
  await sharp(bg).resize(1200, 630, { fit: "cover" })
    .composite([{ input: await sharp(trimmed).resize({ height: 560 }).png().toBuffer(), gravity: "east" }])
    .jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(OUT, "og.jpg"));
  console.log(`✓ MABEL: recorte gerado (fundo ${bgc.join(",")} removido por flood-fill)`);
}

async function processBackground() {
  const dir = path.join(OUT, "images");
  ensure(dir);
  await sharp(bg).webp({ quality: 82 }).toFile(path.join(dir, "aion-bg.webp"));
  await sharp(bg).avif({ quality: 55 }).toFile(path.join(dir, "aion-bg.avif"));
  await sharp(bg).resize({ width: 960 }).webp({ quality: 78 }).toFile(path.join(dir, "aion-bg-960.webp"));
  // camada de céu (sem montanhas) e camada de montanhas para parallax
  await sharp(bg).extract({ left: 0, top: 0, width: 1600, height: 560 }).webp({ quality: 80 }).toFile(path.join(dir, "aion-bg-sky.webp"));
  await sharp(bg).extract({ left: 0, top: 520, width: 1600, height: 380 }).webp({ quality: 80 }).toFile(path.join(dir, "aion-bg-ridge.webp"));
  console.log("✓ background: WebP/AVIF + camadas de parallax");
}

await processVideo();
await processMabel();
await processBackground();
