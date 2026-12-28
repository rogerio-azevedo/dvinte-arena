// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { HideWardOwnerPanel } from "./HideWardOwnerPanel";
test("owner-only UI exact preparation, no observer/Will results and no group selection",async()=>{
  const onSend=vi.fn(async()=>true);
  render(<HideWardOwnerPanel view={{entries:[{actorId:"pc",preparedEntryId:"normal-1-a"},{actorId:"pc",preparedEntryId:"normal-1-b"}]}} busy={false} onSend={onSend}/>);
  expect(screen.getByText(/Somente em si/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/preparação 2/}));
  await waitFor(()=>expect(onSend).toHaveBeenCalledWith({type:"hide_from_undead_cast_self",actorId:"pc",preparedEntryId:"normal-1-b"}));
  expect(screen.queryByText(/Vontade/)).toBeNull();
});
