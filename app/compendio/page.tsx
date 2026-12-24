import type { Metadata } from "next";
import { Suspense } from "react";
import { CompendiumExplorer } from "@/components/compendium/CompendiumExplorer";
import type { CompendiumMetaPayload } from "@/lib/data/compendium/display";
import { OGL_NOTICE_PT } from "@/lib/data/compendium/legal";
import {
  getCompendiumBestiaryMeta,
  getCompendiumManifest,
  searchCompendium,
} from "@/lib/data/compendium/query";

export const metadata: Metadata = {
  title: "Compêndio SRD 3.5 — DVinte Arena",
  description:
    "Livro de regras completo do SRD 3.5 dentro do DVinte: magias 0º–9º, equipamentos, itens mágicos, classes, classes de prestígio, talentos, perícias, condições e bestiário.",
};

export default function CompendiumPage() {
  const manifest = getCompendiumManifest();
  const totalEntries = Object.values(manifest.countsByKind).reduce((sum, n) => sum + n, 0);
  const initial = searchCompendium({ page: 1, pageSize: 24 });

  const meta: CompendiumMetaPayload = {
    rulesVersion: manifest.rulesVersion,
    slice: manifest.slice,
    totalEntries,
    countsByKind: manifest.countsByKind,
    countsBySupport: manifest.countsBySupport,
    countsByTranslation: manifest.countsByTranslation,
    source: manifest.source,
    explicitExclusions: manifest.explicitExclusions,
    bestiary: getCompendiumBestiaryMeta(),
  };

  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-6 py-10 text-sm text-[#b9a48a]">
          Carregando Compêndio SRD 3.5...
        </main>
      }
    >
      <CompendiumExplorer
        meta={meta}
        initialItems={initial.items}
        initialTotal={initial.total}
        oglNoticePt={OGL_NOTICE_PT}
      />
    </Suspense>
  );
}

