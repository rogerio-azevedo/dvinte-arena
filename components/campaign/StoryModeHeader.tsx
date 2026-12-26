import Link from "next/link";

export const STORY_SHELL = "mx-auto max-w-6xl space-y-6 px-4 py-6 text-[#f3e6d0] sm:px-8 sm:py-8";
export const STORY_SOLO = "/campaign";
export const STORY_COOP = "/campaign?modo=coop";
export const STORY_COOP_NEW = "/campaign?modo=coop&nova=1";

const modes = [
  { id: "solo", href: STORY_SOLO, title: "História Solo", description: "Local · Você controla o grupo" },
  { id: "coop", href: STORY_COOP, title: "História Cooperativa", description: "Online · 1 a 6 jogadores" },
] as const;

export function StoryModeHeader({ mode }: { mode: "solo" | "coop" }) {
  return <>
    <nav aria-label="Navegação do Modo História" className="text-sm text-[#d4a054]">
      <Link href="/">← Início</Link>
    </nav>
    <header className="border-b border-[#d4a054]/25 pb-5">
      <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#d4a054]">Modo História</p>
      <h1 className="mt-1 text-2xl font-semibold sm:text-4xl">O Último Sino de Valdória</h1>
      <p className="mt-2 text-sm text-[#b9a48a]">Escolha como deseja viver a aventura.</p>
    </header>
    <nav aria-label="Modo de jogo da História" className="grid grid-cols-2 gap-2 rounded-2xl border border-[#d4a054]/25 bg-[#17100d] p-1.5">
      {modes.map(option => <Link
        key={option.id}
        href={option.href}
        aria-current={mode === option.id ? "page" : undefined}
        className={`min-w-0 rounded-xl border px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a054] sm:px-5 ${mode === option.id ? "border-[#d4a054]/55 bg-[#38251a] text-[#fff1d9]" : "border-transparent text-[#b9a48a] hover:bg-[#221812]"}`}
      >
        <span className="block text-sm font-semibold sm:text-base">{option.title}</span>
        <span className="mt-1 block text-xs leading-snug text-[#b9a48a]">{option.description}</span>
      </Link>)}
    </nav>
  </>;
}
