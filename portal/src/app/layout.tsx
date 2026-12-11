import type { Metadata, Viewport } from "next";
import { Cinzel, Cinzel_Decorative, JetBrains_Mono, Manrope } from "next/font/google";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { site } from "@/lib/site";
import "./globals.css";

const cinzel = Cinzel({ subsets: ["latin"], variable: "--font-cinzel", weight: ["400", "600", "700"], display: "swap" });
const cinzelDeco = Cinzel_Decorative({ subsets: ["latin"], variable: "--font-cinzel-deco", weight: ["700", "900"], display: "swap" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", weight: ["400", "500"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: "MABEL — AION 2 & Discord | SpacePonies", template: "%s · MABEL" },
  description: site.description,
  applicationName: "MABEL",
  keywords: ["MABEL", "AION 2", "Discord bot", "SpacePonies", "Event Tracker", "World Boss", "MMORPG"],
  openGraph: {
    type: "website",
    siteName: "MABEL",
    locale: "pt_BR",
    alternateLocale: ["en_US"],
    title: "MABEL — Sua aventura. Sua comunidade. Sua companheira.",
    description: site.description,
    images: [{ url: "/media/og.jpg", width: 1200, height: 630, alt: "MABEL, a companheira da SpacePonies, sob o céu de Atreia" }],
  },
  twitter: { card: "summary_large_image", images: ["/media/og.jpg"] },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#04141a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${cinzel.variable} ${cinzelDeco.variable} ${manrope.variable} ${jetbrains.variable}`}>
      <body>
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
