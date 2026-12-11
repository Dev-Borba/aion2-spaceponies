/**
 * Marca da MABEL: a estrela de quatro pontas da sua cutie mark.
 * Amarelo das antenas, contorno escuro e brilho interno — mesma linguagem da escrita.
 */
export function MabelMark({ className = "h-7 w-7", ...rest }: { className?: string } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" {...rest}>
      <path
        d="M50 3 C53.5 33 67 46.5 97 50 C67 53.5 53.5 67 50 97 C46.5 67 33 53.5 3 50 C33 46.5 46.5 33 50 3 Z"
        fill="#f6d42a"
        stroke="#0b1a1d"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M50 22 C51.6 38 58 46 72 50 C58 51.2 51.6 47 50 40 Z" fill="#fff6c2" opacity="0.75" />
    </svg>
  );
}
