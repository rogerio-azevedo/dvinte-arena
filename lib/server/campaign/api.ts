import { z } from "zod";
import { lobbyApi } from "../lobby-api";
import { LobbyError, lobbyBody } from "../lobby-input";
import { CampaignError } from "./rules";

export type Context = { params: Promise<{ id: string }> };
export function coopApi(
  request: Request,
  handle: (userId: string, sessionId: string) => Promise<unknown>,
) {
  return lobbyApi(request, async ({ userId, sessionId }) => {
    try {
      return await handle(userId, sessionId);
    } catch (e) {
      if (e instanceof CampaignError) {
        switch (e.code) {
          case "denied":
            throw new LobbyError("Acesso indisponível.", 404);
          case "conflict":
            throw new LobbyError(
              "A mesa mudou ou ainda não está pronta. Confira a formação e o turno.",
              409,
            );
          case "incompatible":
            throw new LobbyError(
              "Versão de campanha incompatível. O progresso foi preservado.",
              422,
            );
          default:
            throw new LobbyError("Ação inválida nesta etapa.");
        }
      }
      throw e;
    }
  });
}
export async function campaignId(ctx: Context) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success)
    throw new LobbyError("Campanha indisponível.", 404);
  return id;
}
export async function parse<T>(request: Request, schema: z.ZodType<T>) {
  const input = schema.safeParse(await lobbyBody(request));
  if (!input.success) {
    if (
      input.error.issues.some(
        (i) => i.path[0] === "title" || i.path[0] === "alias",
      )
    )
      throw new LobbyError(
        "Use de 2 a 30 caracteres no nome e no apelido, com letras, números, espaços, pontos, hífens ou apóstrofos.",
      );
    throw new LobbyError("Confira os dados da campanha.");
  }
  return input.data;
}
