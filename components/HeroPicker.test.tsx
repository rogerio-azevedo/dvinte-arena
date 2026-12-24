/** @vitest-environment jsdom */
import { test, expect, vi } from "vitest";
import { render, fireEvent, screen, within } from "@testing-library/react";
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

test("selects both presentations of each new visual role", () => {
  const onChange = vi.fn();
  const { container } = render(
    <HeroPicker value="knight" onChange={onChange} />,
  );
  for (const [id, female, male] of [
    ["druid", "Druida", "Druida"],
    ["monk", "Monja", "Monge"],
    ["bard", "Barda", "Bardo"],
  ]) {
    fireEvent.change(within(container).getByLabelText("Classe visual"), { target: { value: id } });
    const buttons = container.querySelectorAll("[aria-pressed]");
    expect(buttons).toHaveLength(2);
    for (const [index, variant] of ["f", "m"].entries()) {
      expect(buttons[index].textContent).toContain(index === 0 ? female : male);
      fireEvent.click(buttons[index]);
      expect(onChange).toHaveBeenLastCalledWith(`solar-${id}-${variant}`);
    }
  }
});

test("selects Elandor heroes without replacing the current token automatically", () => {
  const onChange = vi.fn();
  const { container } = render(<HeroPicker value="knight" onChange={onChange} />);
  expect(onChange).not.toHaveBeenCalled();
  for (const name of ["Valandil", "Malakir", "Tharion", "Caelum"]) {
    fireEvent.click(within(container).getByRole("button", {name:new RegExp(name + ".*Elandor")}));
    expect(onChange).toHaveBeenLastCalledWith("elandor-" + name.toLowerCase());
  }
});
