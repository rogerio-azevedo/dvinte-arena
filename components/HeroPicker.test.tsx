/** @vitest-environment jsdom */
import { test, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { HeroPicker } from "./HeroPicker";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
test("filters presentation independently of class and preserves previous tokens", () => {
  const onChange = vi.fn();
  const { container } = render(
    <HeroPicker value="knight" onChange={onChange} />,
  );
  const count = () => container.querySelectorAll("[aria-pressed]").length;
  expect(count()).toBe(HERO_TOKENS.length);
  fireEvent.change(screen.getByLabelText("Classe visual"), {
    target: { value: "wizard" },
  });
  fireEvent.change(screen.getByLabelText("Apresentação"), {
    target: { value: "f" },
  });
  expect(count()).toBe(1);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Maga/ }));
  expect(onChange).toHaveBeenCalledWith("solar-wizard-f");
  fireEvent.click(screen.getByText("Limpar filtros"));
  expect(count()).toBe(HERO_TOKENS.length);
});
