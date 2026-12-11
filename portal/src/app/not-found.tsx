import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center px-5 text-center">
      <p className="hud-label">Erro 404</p>
      <h1 className="mt-4 font-display text-5xl text-mist">Perdido entre as estrelas</h1>
      <p className="mt-4 max-w-md text-fog">A página que você procura não existe ou mudou de lugar.</p>
      <Link href="/" className="btn btn-primary mt-8">Voltar ao início</Link>
    </main>
  );
}
