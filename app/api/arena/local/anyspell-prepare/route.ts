import { z } from "zod";
import type { CharacterBuild } from "@/lib/rules/types";
import { clearAnyspellOnBuild, prepareAnyspellOnBuild } from "@/lib/server/anyspell";
import { getSessionUser } from "@/lib/server/session";

const localAnyspellRequestSchema = z.object({
  build: z.record(z.string(), z.unknown()),
  command: z.discriminatedUnion("action", [
    z.object({
      action: z.literal("prepare-anyspell"),
      domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
      spellId: z.string().min(1).max(120),
      entryId: z.string().min(1).max(180).optional(),
      progressionId: z.string().min(1).max(60).optional(),
      arcaneListId: z.string().min(1).max(40).optional(),
      sourceKind: z.enum(["scroll", "spellbook", "gm-granted"]),
      sourceInstanceId: z.string().min(1).max(120).optional(),
      gmAuditNote: z.string().trim().max(240).optional(),
      idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
    }),
    z.object({
      action: z.literal("clear-anyspell"),
      domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
      entryId: z.string().min(1).max(180).optional(),
      progressionId: z.string().min(1).max(60).optional(),
    }),
  ]),
});

/**
 * Endpoint isolado (sem escrita em banco) para setup pré-combate de Anyspell / Anyspell Maior
 * na Arena Local / Sandbox. Aplica exatamente a mesma validação autoritativa de regras D&D 3.5
 * (sem conceder acesso GM gratuito nem alterar a ficha global/campanha).
 */
export async function POST(request: Request) {
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = localAnyspellRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Pedido de preparo Anyspell inválido." },
      { status: 400 },
    );
  }

  const build = parsed.data.build as unknown as CharacterBuild;
  if (!build || typeof build.id !== "string" || typeof build.classId !== "string") {
    return Response.json({ error: "Ficha de personagem inválida." }, { status: 400 });
  }

  if (parsed.data.command.action === "clear-anyspell") {
    const res = clearAnyspellOnBuild(build, parsed.data.command);
    if (!res.ok) {
      return Response.json({ error: res.error }, { status: res.status });
    }
    return Response.json(
      { build: res.build, isolated: true as const },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  // Na Arena Local/Sandbox, jogador precisa possuir fonte escrita verificada na ficha (allowGmGrantedSource: false)
  const res = prepareAnyspellOnBuild(build, parsed.data.command, {
    allowGmGrantedSource: false,
    inCombat: false,
  });
  if (!res.ok) {
    return Response.json({ error: res.error, code: res.code }, { status: res.status });
  }

  return Response.json(
    {
      build: res.build,
      preparation: res.preparation,
      executable: res.executable,
      expectedDc: res.expectedDc,
      isolated: true as const,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
