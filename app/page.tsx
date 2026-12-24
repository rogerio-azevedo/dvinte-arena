import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-16">
      <section className="space-y-4">
        <p className="text-sm uppercase tracking-[0.3em] text-[#c45c26]">
          Dungeons & Dragons 3.5
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-[#f3e6d0] md:text-5xl">
          Seis aventureiros. Um tabuleiro. A arena decide o resto.
        </h1>
        <p className="max-w-2xl text-lg leading-8 text-[#b9a48a]">
          Gere um herói na partida rápida ou monte a ficha no wizard, entre na
          arena e enfrente encontros montados pelas regras de Nível de Encontro.
          Os monstros agem sozinhos, seguindo o motor de combate 3.5.
        </p>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/campaign"
          className="rounded-2xl border border-[#c45c26]/70 bg-gradient-to-br from-[#2a1b13] to-[#221812] p-6 hover:border-[#d4a054] md:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-[#d4a054]">Modo História</h2>
            <span className="rounded-full bg-[#c45c26]/20 px-3 py-0.5 text-xs font-medium text-[#f09b6c]">
              Piloto Local · O Último Sino de Valdória
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#e6d7be]">
            Viva a campanha original de Valdória: assista ao prólogo do 13º toque, monte seu grupo
            e jogue o Capítulo 1 — A caravana perdida — em hotseat local isolado.
          </p>
        </Link>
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
          <h2 className="text-xl text-[#d4a054]">Forja de Heróis</h2>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Arquétipos, compra de pontos ou 4d6, características físicas, galeria de retratos e
            miniatura 3D ao vivo.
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
            Até seis jogadores, cada um dono do próprio token, com estado no servidor.
          </p>
        </Link>
        <Link
          href="/mesa"
          className="rounded-2xl border border-[#d4a054]/70 bg-gradient-to-br from-[#2a1f15] to-[#1d1510] p-6 hover:border-[#f0c36a] md:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-[#f0c36a]">Campanha com Mestre</h2>
            <span className="rounded-full bg-[#d4a054]/20 px-3 py-0.5 text-xs font-medium text-[#f0c36a]">
              Online · PC e Celular · IA Híbrida
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#e6d7be]">
            Prepare suas mesas, crie vilões de classe e monstros customizados, convide jogadores e conduza cenas 3D com som, percepção e combate tático 3.5.
          </p>
        </Link>
        <Link
          href="/mesa/acampamento"
          className="rounded-2xl border border-[#d4a054]/50 bg-gradient-to-br from-[#1b1a22] to-[#221812] p-6 hover:border-[#d4a054]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl text-[#d4a054]">Mesa 3D · Acampamento</h2>
            <span className="rounded-full bg-[#d4a054]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a]">
              Prévia · Modo Mestre
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
            Formação na fogueira, vigia, estalo de galho e vulto de baixa opacidade ao vivo na mesa.
          </p>
        </Link>
      </section>
    </main>
  );
}
