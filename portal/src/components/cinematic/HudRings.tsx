/** Anéis holográficos (interface de invocação) — SVG puro, sem imagens externas. */
export function HudRings() {
  const ticks = Array.from({ length: 72 }, (_, i) => i);
  return (
    <svg viewBox="0 0 400 400" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="hud-fade" cx="50%" cy="50%" r="50%">
          <stop offset="60%" stopColor="#f2b544" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f2b544" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="196" fill="none" stroke="url(#hud-fade)" strokeWidth="0.6" />
      <g style={{ transformOrigin: "200px 200px", animation: "spin-slow 90s linear infinite" }}>
        {ticks.map((i) => {
          const a = (i / ticks.length) * Math.PI * 2;
          const long = i % 6 === 0;
          const r1 = long ? 176 : 182;
          const r = (n: number) => Math.round(n * 100) / 100;
          return (
            <line
              key={i}
              x1={r(200 + Math.cos(a) * r1)}
              y1={r(200 + Math.sin(a) * r1)}
              x2={r(200 + Math.cos(a) * 188)}
              y2={r(200 + Math.sin(a) * 188)}
              stroke={long ? "#f6d42a" : "#93b8b6"}
              strokeOpacity={long ? 0.7 : 0.3}
              strokeWidth={long ? 1.2 : 0.6}
            />
          );
        })}
      </g>
      <circle cx="200" cy="200" r="150" fill="none" stroke="#34e3c4" strokeOpacity="0.25" strokeWidth="0.8" strokeDasharray="2 10" />
      <circle cx="200" cy="200" r="128" fill="none" stroke="#a8dd5c" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="80 18 6 18" style={{ transformOrigin: "200px 200px", animation: "spin-slow 60s linear infinite reverse" }} />
      <path d="M200 40 L206 52 L200 64 L194 52 Z" fill="#f6d42a" fillOpacity="0.8" />
      <path d="M200 336 L206 348 L200 360 L194 348 Z" fill="#f6d42a" fillOpacity="0.5" />
    </svg>
  );
}
