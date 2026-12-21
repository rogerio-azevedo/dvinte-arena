import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-16">
      <section className="space-y-4">
        <p className="text-sm uppercase tracking-[0.3em] text-[#c45c26]">
          Dungeons & Dragons 3.5
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-[#f3e6d0] md:text-5xl">
          Três aventureiros. Um tabuleiro. A arena decide o resto.
        </h1>
        <p className="max-w-2xl text-lg leading-8 text-[#b9a48a]">
          Gere um herói na partida rápida ou monte a ficha no wizard, entre na
          arena e enfrente encontros montados pelas regras de Nível de Encontro.
          Os monstros agem sozinhos, seguindo o motor de combate 3.5.
        </p>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/characters/quick"
          className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6 hover:border-[#c45c26]"
        >
          <h2 className="text-xl text-[#d4a054]">Partida rápida</h2>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Escolha classe e nível, ou só o nível, e gere o resto da ficha.
          </p>
        </Link>
        <Link
          href="/characters/new"
          className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6 hover:border-[#c45c26]"
        >
          <h2 className="text-xl text-[#d4a054]">Wizard de personagem</h2>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Raça, classe, compra de 25 pontos, talentos e equipamento inicial.
          </p>
        </Link>
        <Link
          href="/monsters"
          className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6 hover:border-[#c45c26]"
        >
          <h2 className="text-xl text-[#d4a054]">Monstros</h2>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Veja o catálogo do SRD 3.5 e quais criaturas já têm token animado.
          </p>
        </Link>
        <Link
          href="/arena/local"
          className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6 hover:border-[#c45c26]"
        >
          <h2 className="text-xl text-[#d4a054]">Arena local</h2>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Hotseat no mesmo navegador para testar o combate e a IA dos monstros.
          </p>
        </Link>
        <Link
          href="/lobby"
          className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6 hover:border-[#c45c26]"
        >
          <h2 className="text-xl text-[#d4a054]">Lobby cooperativo</h2>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Até três jogadores, cada um dono do próprio token, com estado no servidor.
          </p>
        </Link>
      </section>
    </main>
  );
}
