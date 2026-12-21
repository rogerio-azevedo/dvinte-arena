import { MonsterCatalog } from "@/components/MonsterCatalog";
import { listMonsterCatalog } from "@/lib/data/srd/catalog";

export default function MonstersPage() {
  return <MonsterCatalog entries={listMonsterCatalog()} />;
}
