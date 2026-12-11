/** Estrelas determinísticas (PRNG com semente) — sem divergência de hidratação. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(2042);
const stars = Array.from({ length: 70 }, () => ({
  x: +(rand() * 100).toFixed(2),
  y: +(rand() * 58).toFixed(2),
  r: +(rand() * 1.1 + 0.3).toFixed(2),
  d: +(rand() * 5 + 2).toFixed(2),
  o: +(rand() * 4).toFixed(2),
}));

export function Starfield() {
  return (
    <svg className="h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {stars.map((s, i) => (
        <circle
          key={i}
          cx={s.x}
          cy={s.y}
          r={s.r * 0.12}
          fill={i % 9 === 0 ? "#ffd27a" : "#e9f6f3"}
          style={{ animation: `twinkle ${s.d}s ease-in-out ${s.o}s infinite` }}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
