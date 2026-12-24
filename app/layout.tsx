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
            <nav aria-label="Navegação principal" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-3">
              <Link href="/" className="shrink-0 text-lg font-semibold tracking-wide text-[#d4a054]">
                DVinte Arena
              </Link>
              <div className="order-3 flex w-full flex-1 flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-[#b9a48a] md:order-none md:w-auto">
                {[
                  ["/lobby", "Arena"],
                  ["/campaign", "Modo História"],
                  ["/mesa", "Campanhas"],
                  ["/characters", "Personagens"],
                  ["/monsters", "Monstros"],
                  ["/compendio", "Compêndio"],
                ].map(([href, label]) => (
                  <Link key={href} href={href} className="whitespace-nowrap rounded-sm py-1 transition-colors hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]">
                    {label}
                  </Link>
                ))}
              </div>
              <div className="ml-auto shrink-0"><AuthStatus /></div>
            </nav>
          </header>
          <CharacterImportBanner />
          <div className="flex-1">{children}</div>
        </CompendiumProvider>
      </body>
    </html>
  );
}
