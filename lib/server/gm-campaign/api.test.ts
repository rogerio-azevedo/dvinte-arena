import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseGmBody, readGmJsonBody } from "./api";
import { GmCampaignError } from "./errors";

function makeJsonRequest(body: string, contentType = "application/json"): Request {
  return new Request("https://dvinte.local/api/mesa", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

describe("GM Campaign API body parser", () => {
  it("aceita payloads JSON maiores que 2 KB (sem o limite antigo de lobbyBody)", async () => {
    const bigNotes = "A".repeat(12_000);
    const req = makeJsonRequest(JSON.stringify({ title: "As Cinzas", notes: bigNotes }));
    const parsed = await parseGmBody(
      req,
      z.object({ title: z.string(), notes: z.string() }),
    );
    expect(parsed.title).toBe("As Cinzas");
    expect(parsed.notes).toHaveLength(12_000);
  });

  it("retorna 413 explícito quando excede maxBytes sem mascarar como 400", async () => {
    const huge = JSON.stringify({ data: "X".repeat(5_000) });
    const req = makeJsonRequest(huge);
    await expect(readGmJsonBody(req, 1024)).rejects.toMatchObject({
      name: "GmCampaignError",
      status: 413,
    } satisfies Partial<GmCampaignError>);
  });

  it("retorna 415 para content-type não JSON e 400 para JSON malformado", async () => {
    const wrongCt = makeJsonRequest('{"ok":true}', "text/plain");
    await expect(readGmJsonBody(wrongCt)).rejects.toMatchObject({
      status: 415,
    });

    const malformed = makeJsonRequest("{invalido");
    await expect(readGmJsonBody(malformed)).rejects.toMatchObject({
      status: 400,
    });
  });
});
