import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import type { CharacterBuild } from "../lib/rules/types";

config();

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Uso: npx tsx scripts/import-store.ts seu@email.com");
    process.exit(1);
  }
  const { db } = await import("../lib/db/client");
  const { user } = await import("../lib/db/schema");
  const { upsertCharacter } = await import("../lib/server/characters");
  const [owner] = await db.select().from(user).where(eq(user.email, email));
  if (!owner) {
    console.error(`Nenhuma conta com o e-mail ${email}. Crie a conta e rode de novo.`);
    process.exit(1);
  }
  const raw = await readFile(path.join(process.cwd(), ".data/store.json"), "utf8");
  const store = JSON.parse(raw) as { characters?: CharacterBuild[] };
  let imported = 0;
  for (const build of store.characters ?? []) {
    const result = await upsertCharacter(owner.id, build, { legacy: true });
    if (result.ok) imported += 1;
  }
  console.log(`Importados ${imported} personagens para ${email}.`);
}

void main();
