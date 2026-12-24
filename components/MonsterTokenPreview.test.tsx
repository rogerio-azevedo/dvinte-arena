/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { MonsterTokenPreview } from "./MonsterTokenPreview";

afterEach(() => {
  cleanup();
});

describe("MonsterTokenPreview — fallbacks seguros", () => {
  test("exibe placeholder acessível sem modelo quando tokenStatus é missing", () => {
    render(
      <MonsterTokenPreview
        monsterId="gnoll"
        name="Criatura sem modelo"
        size="large"
        tokenStatus="missing"
      />,
    );

    expect(screen.getByRole("status").textContent).toMatch(/Sem modelo 3D cadastrado/i);
    expect(screen.getByText(/Grande · 3 m \(2×2\)/i)).toBeTruthy();
  });

  test("degrada com segurança quando WebGL não está disponível no ambiente", async () => {
    render(
      <MonsterTokenPreview
        monsterId="vrock"
        name="Vrock"
        size="large"
        tokenStatus="unique"
        tokenLabel="Vrock"
      />,
    );

    // Em jsdom não há contexto WebGL; o componente captura o erro e mostra o fallback sem quebrar
    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(/Visualização 3D indisponível/i);
    expect(screen.getByText(/Grande · 3 m \(2×2\)/i)).toBeTruthy();
  });
});
