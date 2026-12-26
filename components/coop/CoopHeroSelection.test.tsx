/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetCharactersCache } from "@/lib/client/characters";
import { generateCharacter } from "@/lib/game/generate-character";
import { validateBuild } from "@/lib/game/build-character";
import type { CharacterBuild } from "@/lib/rules/types";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => (
    <div data-testid="mock-token-preview">{tokenId}</div>
  ),
}));

import { CampaignDirectory } from "./Directory";
import { Table } from "./Table";

describe("Coop campaign hero selection and inline wizard", () => {
  beforeEach(() => {
    pushMock.mockReset();
    resetCharactersCache();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    resetCharactersCache();
  });

  test("Story coop lists only online adventures and invites, separates create form, validates pasted links", async () => {
    const id="11111111-1111-4111-8111-111111111111";
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      return new Response(JSON.stringify(url === "/api/characters"
        ? { characters: [], authenticated: true }
        : [{ id, title: "Guardiões", revision: 3, sessionId: null, inviteId: "convite" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const { rerender } = render(<CampaignDirectory />);
    expect(screen.getByRole("link", { name: /História Cooperativa/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Nova aventura cooperativa/ }).getAttribute("href")).toBe("/campaign?modo=coop&nova=1");
    expect(await screen.findByRole("link", { name: "Aceitar convite para Guardiões" })).toBeTruthy();
    expect(screen.queryByLabelText("Nome da aventura")).toBeNull();
    const input=screen.getByLabelText("Link de convite");
    const enter=screen.getByRole("button",{name:"Entrar na aventura"});
    fireEvent.change(input,{target:{value:"https://attacker.invalid/lobby/campanhas/"+id}});
    fireEvent.click(enter);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(pushMock).not.toHaveBeenCalled();
    fireEvent.change(input,{target:{value:window.location.origin+"/lobby/campanhas/"+id}});
    fireEvent.click(enter);
    expect(pushMock).toHaveBeenCalledWith("/lobby/campanhas/"+id);
    rerender(<CampaignDirectory startWithNew />);
    expect(screen.getByRole("heading", { name: "Nova aventura cooperativa" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Minhas aventuras cooperativas" })).toBeNull();
    expect(screen.getByLabelText("Nome da aventura")).toBeTruthy();
  });

  test("CampaignDirectory lets host choose a saved character or create one in the wizard without losing form fields", async () => {
    const saved: CharacterBuild[] = [
      {
        ...generateCharacter({ level: 4, classId: "cleric", seed: 311 }),
        id: "pc_serena",
        name: "Serena da Luz",
      },
    ];
    let createdBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/characters" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({ characters: saved, authenticated: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/characters" && init?.method === "POST") {
        const created = JSON.parse(String(init.body)) as CharacterBuild;
        saved.push(created);
        return new Response(JSON.stringify({ character: created }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/coop" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/coop" && init?.method === "POST") {
        createdBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ id: "camp-new-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<CampaignDirectory startWithNew />);
    expect(await screen.findByText(/Serena da Luz/i)).toBeTruthy();

    // Starting level syncs to selected saved character (Nv 4).
    expect((screen.getByLabelText("Nível inicial") as HTMLInputElement).value).toBe("4");

    fireEvent.change(screen.getByLabelText("Nome da aventura"), {
      target: { value: "Guarda de Valdória" },
    });
    fireEvent.change(screen.getByLabelText("Meu apelido"), {
      target: { value: "Rogério" },
    });

    // Open inline wizard, create a new character, and verify form fields survive.
    fireEvent.click(screen.getByRole("button", { name: "+ Criar herói no wizard" }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Thorin Escudo" },
    });
    fireEvent.change(screen.getByLabelText("Nível"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: /^Esquiva/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar e usar na aventura" }));

    expect(await screen.findByText(/Thorin Escudo/i)).toBeTruthy();
    expect((screen.getByLabelText("Nome da aventura") as HTMLInputElement).value).toBe(
      "Guarda de Valdória",
    );
    expect((screen.getByLabelText("Meu apelido") as HTMLInputElement).value).toBe("Rogério");

    fireEvent.click(screen.getByRole("button", { name: "Criar aventura" }));
    await waitFor(() => expect(createdBody).not.toBeNull());
    expect(createdBody!.characterId).toBe(saved[1]!.id);
    expect(createdBody!.classId).toBeUndefined();
    expect(pushMock).toHaveBeenCalledWith("/lobby/campanhas/camp-new-1");
  });

  test("Table invite acceptance sends selected saved characterId", async () => {
    const hero: CharacterBuild = {
      ...generateCharacter({ level: 4, classId: "cleric", seed: 311 }),
      id: "pc_ramza_fixture",
      name: "Ramza de teste",
      alignment: "NB",
      classes: [{ classId: "cleric", level: 3 }, { classId: "church-inquisitor", level: 1 }],
    };
    expect(validateBuild(hero)).toEqual(["Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro."]);
    const inviteId = "11111111-1111-4111-8111-111111111111";
    let acceptedPayload: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/characters") {
        return new Response(
          JSON.stringify({ characters: [hero], authenticated: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/coop" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify([
            {
              id: "camp-9",
              title: "Mesa dos Amigos",
              joined: false,
              revision: 2,
              sessionId: null,
              inviteId,
              expiresAt: "2099-01-01T00:00:00.000Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/coop/camp-9" && init?.method === "POST") {
        acceptedPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ sessionId: null, revision: 3 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<Table id="camp-9" />);
    expect(await screen.findByText(/Ramza de teste/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Aceitar convite" }));
    await waitFor(() => expect(acceptedPayload).not.toBeNull());
    expect(acceptedPayload!.command).toEqual({
      type: "accept",
      inviteId,
      characterId: "pc_ramza_fixture",
    });
  });
});
