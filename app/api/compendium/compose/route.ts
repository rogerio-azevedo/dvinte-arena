import {
  getArmorShard,
  getEquipmentAbilityShard,
  getShieldShard,
  getSpecialMaterialShard,
  getWeaponShard,
} from "@/lib/data/compendium/shards";
import {
  ComposePreviewInputSchema,
  previewComposedPurchase,
} from "@/lib/server/economy";

export async function GET() {
  const weapons = getWeaponShard()
    .filter((w) => w.price.kind === "priced" && !w.properties.ammunition)
    .map((w) => ({
      id: w.id,
      kind: "weapon" as const,
      namePt: w.namePt,
      nameEn: w.nameEn,
      priceCp: w.price.kind === "priced" ? w.price.amountCp : 0,
      attackKind: w.attackKind,
      damageTypes: w.damageTypes,
      proficiency: w.proficiency,
    }));
  const armors = getArmorShard()
    .filter((a) => a.price.kind === "priced" && a.armorCategory !== "extra")
    .map((a) => ({
      id: a.id,
      kind: "armor" as const,
      namePt: a.namePt,
      nameEn: a.nameEn,
      priceCp: a.price.kind === "priced" ? a.price.amountCp : 0,
      armorCategory: a.armorCategory,
    }));
  const shields = getShieldShard()
    .filter((s) => s.price.kind === "priced" && s.shieldCategory !== "extra")
    .map((s) => ({
      id: s.id,
      kind: "shield" as const,
      namePt: s.namePt,
      nameEn: s.nameEn,
      priceCp: s.price.kind === "priced" ? s.price.amountCp : 0,
      shieldCategory: s.shieldCategory,
    }));
  const materials = getSpecialMaterialShard().map((m) => ({
    id: m.materialId,
    namePt: m.namePt,
    appliesTo: m.appliesTo,
    includesMasterwork: m.includesMasterwork,
  }));
  const abilities = getEquipmentAbilityShard().map((a) => ({
    id: a.id,
    namePt: a.namePt,
    appliesTo: a.appliesTo,
    pricing: a.pricing,
  }));

  return Response.json(
    { weapons, armors, shields, materials, abilities },
    {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    },
  );
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = ComposePreviewInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Parâmetros de composição inválidos." },
      { status: 400 },
    );
  }

  const preview = previewComposedPurchase(parsed.data);
  if (!preview.ok) {
    return Response.json({ error: preview.error }, { status: 400 });
  }
  return Response.json({ preview: preview.result });
}
