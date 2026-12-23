import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { AuthStatus } from "@/components/AuthStatus";
import { CharacterImportBanner } from "@/components/CharacterImportBanner";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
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
          <header className="border-b border-[#3a2a1c] bg-[#1a120e]/90 px-6 py-4">
            <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4">
              <Link href="/" className="text-lg font-semibold tracking-wide text-[#d4a054]">
                DVinte Arena
              </Link>
              <div className="flex flex-wrap items-center gap-4 text-sm text-[#b9a48a]">
                <Link href="/campaign" className="font-medium text-[#d4a054] hover:text-[#f3e6d0]">
                  Modo História
                </Link>
                <Link href="/mesa" className="font-medium text-[#f0c36a] hover:text-[#f3e6d0]">
                  Campanha
                </Link>
                <Link href="/mesa/acampamento" className="hover:text-[#f3e6d0]">
                  Mesa 3D
                </Link>
                <Link href="/compendio" className="font-medium text-[#d4a054] hover:text-[#f3e6d0]">
                  Compêndio
                </Link>
                <Link href="/characters">Personagens</Link>
                <Link href="/monsters">Monstros</Link>
                <Link href="/characters/new">Novo herói</Link>
                <Link href="/characters/quick">Partida rápida</Link>
                <Link href="/arena/local">Arena local</Link>
                <Link href="/lobby">Lobby</Link>
                <AuthStatus />
              </div>
            </nav>
          </header>
          <CharacterImportBanner />
          <div className="flex-1">{children}</div>
        </CompendiumProvider>
      </body>
    </html>
  );
}
