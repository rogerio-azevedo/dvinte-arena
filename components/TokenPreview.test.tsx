/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, test, expect, vi } from "vitest";
import { TokenPreview } from "./TokenPreview";
import type { RangeProps } from "./SolarRange";
vi.mock("./SolarRange", () => ({
  SolarRange: ({ tokenId, weaponId, shield }: RangeProps) => (
    <span>{[tokenId, weaponId, shield].join("/")}</span>
  ),
}));
afterEach(cleanup);
test("previews the bow on a sword fighter and resets the comparison when changing tokens", () => {
  const props = {
    classId: "fighter",
    weaponId: "longsword",
    shield: true,
    tokenId: "solar-ranger-f",
  };
  const { rerender } = render(
    <TokenPreview choosing {...props} suggestedBow="shortbow" />,
  );
  expect(screen.getByText("solar-ranger-f/shortbow/false")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Na ficha/ }));
  expect(screen.getByText("solar-ranger-f/longsword/true")).toBeTruthy();
  rerender(<TokenPreview choosing {...props} tokenId="solar-ranger-m" />);
  expect(screen.getByText("solar-ranger-m/longbow/false")).toBeTruthy();
  rerender(<TokenPreview {...props} />);
  expect(screen.getByText("solar-ranger-f/longsword/true")).toBeTruthy();
});
