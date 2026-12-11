import { cn } from "@/lib/cn";

/**
 * Escrita oficial "Mabel" no tema fantasia medieval:
 * Cinzel Decorative com "M" capitular ampliado e as demais letras em versaletes. Preenchimento em
 * degradê lavanda → menta → creme, contorno escuro com fio claro interno, estrela facetada à
 * esquerda e arabesco dourado de iluminura sob o nome.
 * Vetorial/CSS — nítida em qualquer tamanho. Ganchos de animação: [data-char], [data-star], [data-flourish].
 */
const letters = [{ ch: "M", cls: "wordmark-initial" }, { ch: "a" }, { ch: "b" }, { ch: "e" }, { ch: "l" }] as const;

/** Estrela de quatro pontas facetada como uma joia, com um brilho menor ao lado. */
function WordmarkStar() {
  return (
    <svg className="wordmark-star" viewBox="0 0 100 120" data-star>
      <path d="M50 4 C54 40 60 54 84 60 C60 66 54 80 50 116 C46 80 40 66 16 60 C40 54 46 40 50 4 Z" fill="#f4c64a" stroke="#0b1a1d" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M50 6 C46 40 40 54 18 60 L50 60 Z" fill="#fff6cc" />
      <path d="M50 6 C54 40 60 54 82 60 L50 60 Z" fill="#ffe08a" />
      <path d="M50 60 L82 60 C60 66 54 80 50 114 Z" fill="#dc9a2e" />
      <circle cx="50" cy="60" r="3" fill="#fffdf0" />
      <path d="M86 14 C87 22 89 24 96 25 C89 26 87 28 86 36 C85 28 83 26 76 25 C83 24 85 22 86 14 Z" fill="#fff6cc" stroke="#0b1a1d" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ className, label = "MABEL", flourish = true }: { className?: string; label?: string; flourish?: boolean }) {
  return (
    <span className={cn("wordmark", className)}>
      <span className="sr-only">{label}</span>
      <span className="wordmark-visual" aria-hidden="true">
        <WordmarkStar />
        {letters.map(({ ch, ...l }, i) => (
          <span key={i} className={cn("wordmark-slot", "cls" in l && l.cls)}>
            <span className="wordmark-mask">
              <span className="wordmark-glyph" data-char data-text={ch}>
                {ch}
              </span>
            </span>
          </span>
        ))}
        {flourish && (
          <svg className="wordmark-flourish" viewBox="0 0 400 44" data-flourish>
            <defs>
              <linearGradient id="wm-gold" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor="#f2b544" stopOpacity="0" />
                <stop offset="0.12" stopColor="#ffd27a" />
                <stop offset="0.7" stopColor="#f2b544" />
                <stop offset="1" stopColor="#f2b544" stopOpacity="0.1" />
              </linearGradient>
            </defs>
            <path
              d="M8 24 C14 8 38 8 34 24 C31 35 14 33 18 24 C70 34 150 38 230 28 C300 20 352 14 396 22"
              fill="none"
              stroke="url(#wm-gold)"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path d="M60 34 C140 42 230 38 320 26" fill="none" stroke="url(#wm-gold)" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
            <path d="M396 22 l4 -4 l4 4 l-4 4 Z" transform="translate(-6 0)" fill="#ffd27a" />
          </svg>
        )}
      </span>
    </span>
  );
}
