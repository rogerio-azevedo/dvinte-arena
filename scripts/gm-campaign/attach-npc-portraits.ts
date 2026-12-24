/**
 * Utilitário autorizado e explícito (por IDs exatos da campanha e dos NPCs) para
 * enviar retratos individuais de um acervo privado local ao storage autorizado da campanha
 * e vinculá-los aos respectivos NPCs — sem correspondência por nome global e sem copiar
 * arquivos privados para public/ ou Git.
 *
 * Modo padrão: --dry-run (não altera banco nem storage).
 * Para gravar de fato: passe --apply explicitamente.
 *
 * Exemplo de JSON (--map):
 * {
 *   "campaignId": "uuid-da-campanha",
 *   "gmUserId": "id-do-usuario-mestre",
 *   "items": [
 *     { "npcId": "uuid-do-npc", "filePath": "/caminho/absoluto/44 - Caelum Dravaryn.png" }
 *   ]
 * }
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmNpc } from "@/lib/db/schema";
import { uploadCampaignAsset } from "@/lib/server/gm-campaign/asset-store";
import { validateAssetBinary } from "@/lib/server/gm-campaign/asset-validation";
import { updateCampaignNpc } from "@/lib/server/gm-campaign/organizer-store";

const mappingSchema = z.object({
  campaignId: z.uuid("campaignId deve ser um UUID válido."),
  gmUserId: z.string().trim().min(1, "gmUserId obrigatório."),
  items: z
    .array(
      z.object({
        npcId: z.uuid("npcId deve ser um UUID válido."),
        filePath: z.string().trim().min(1, "filePath obrigatório."),
      }),
    )
    .min(1, "Informe ao menos um item no mapeamento."),
});

async function main() {
  const args = process.argv.slice(2);
  const mapIdx = args.indexOf("--map");
  const apply = args.includes("--apply");

  if (mapIdx < 0 || !args[mapIdx + 1]) {
    console.error(
      "Uso: npx tsx scripts/gm-campaign/attach-npc-portraits.ts --map <arquivo.json> [--apply]",
    );
    process.exit(1);
  }

  const mapPath = path.resolve(args[mapIdx + 1]!);
  const raw = await readFile(mapPath, "utf-8");
  const parsed = mappingSchema.parse(JSON.parse(raw));

  console.log(
    `[attach-npc-portraits] Campanha=${parsed.campaignId} · itens=${parsed.items.length} · modo=${apply ? "APPLY" : "DRY-RUN"}`,
  );

  for (const item of parsed.items) {
    const absFile = path.resolve(item.filePath);
    const bytes = new Uint8Array(await readFile(absFile));
    const filename = path.basename(absFile);
    const validated = validateAssetBinary({
      kind: "npc-portrait",
      filename,
      bytes,
    });

    const [npcRow] = await db
      .select()
      .from(gmNpc)
      .where(and(eq(gmNpc.id, item.npcId), eq(gmNpc.campaignId, parsed.campaignId)));

    if (!npcRow) {
      throw new Error(
        `NPC ${item.npcId} não encontrado na campanha ${parsed.campaignId}. Abortando sem correspondência por nome.`,
      );
    }

    const dims = validated.dimensions
      ? `${validated.dimensions.width}x${validated.dimensions.height}`
      : "desconhecido";

    if (!apply) {
      console.log(
        `  [dry-run] NPC=${npcRow.id} (${npcRow.name}, vis=${npcRow.visibility}, rev=${npcRow.revision}) <- ${filename} (${validated.mimeType}, ${bytes.byteLength} bytes, ${dims})`,
      );
      continue;
    }

    const asset = await uploadCampaignAsset(parsed.gmUserId, parsed.campaignId, {
      kind: "npc-portrait",
      visibility: npcRow.visibility,
      filename,
      bytes,
    });

    const updated = await updateCampaignNpc(
      parsed.gmUserId,
      parsed.campaignId,
      npcRow.id,
      {
        portraitAssetId: asset.id,
        expectedRevision: npcRow.revision,
      },
    );

    console.log(
      `  [ok] NPC=${updated.id} (${updated.name}, rev=${updated.revision}) -> asset=${asset.id} (${dims})`,
    );
  }

  if (!apply) {
    console.log("[attach-npc-portraits] Dry-run concluído. Nenhuma alteração gravada.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[attach-npc-portraits] Erro:", err);
    process.exit(1);
  });
