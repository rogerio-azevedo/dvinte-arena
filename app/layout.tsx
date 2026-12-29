import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { AuthStatus } from "@/components/AuthStatus";
import { DynamicMusicProvider } from "@/components/audio/DynamicMusicProvider";
import { CharacterImportBanner } from "@/components/CharacterImportBanner";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import {
  DiceCustomizerButton,
  DiceCustomizerProvider,
} from "@/components/dice/DiceCustomizerContext";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DVinte Arena",
  description: "Arena cooperativa de D&D 3.5 com mestre artificial.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <CompendiumProvider>
          <DiceCustomizerProvider>
          <DynamicMusicProvider>
          <header className="border-b border-[#3a2a1c] bg-[#1a120e]/90 px-4 py-3 sm:px-6 sm:py-3.5">
            <nav
              aria-label="Navegação principal"
              className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-x-6 gap-y-2 md:flex-nowrap"
            >
              <Link
                href="/"
                className="shrink-0 text-lg font-semibold tracking-wide text-[#d4a054]"
              >
                DVinte Arena
              </Link>
              <div className="order-3 flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#2a1f16] pt-2 text-sm font-medium text-[#b9a48a] md:order-none md:w-auto md:flex-1 md:border-t-0 md:pt-0 md:gap-x-5">
                {[
                  ["/lobby", "Arena"],
                  ["/campaign", "Modo História"],
                  ["/mesa", "Campanhas"],
                  ["/characters", "Personagens"],
                  ["/compendio", "Compêndio"],
                ].map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className="whitespace-nowrap rounded-sm py-0.5 transition-colors hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                  >
                    {label}
                  </Link>
                ))}
              </div>
              <div className="flex min-w-0 max-w-full items-center gap-3">
                <DiceCustomizerButton label="Meus Dados" />
                <AuthStatus />
              </div>
            </nav>
          </header>
          <CharacterImportBanner />
          <div className="flex-1">{children}</div>
          </DynamicMusicProvider>
          </DiceCustomizerProvider>
        </CompendiumProvider>
      </body>
    </html>
  );
}
