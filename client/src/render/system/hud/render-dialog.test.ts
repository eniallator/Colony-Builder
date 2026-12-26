import { unsafeEntityId } from "@colony-builder/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { updateTabs, type Dialog } from "../../../ui/dialog/dialog.ts";
import { createStateful } from "../../../ui/types.ts";
import { renderDialog } from "./render-dialog.ts";
import { createSystemArgs } from "#test/render";

const { shownTabs, otherTab } = vi.hoisted(() => ({
  shownTabs: [vi.fn(), vi.fn()],
  otherTab: vi.fn(),
}));

vi.mock("../../../ui/dialog/dialog.ts", () => ({ updateTabs: vi.fn() }));
vi.mock("../../../ui/dialog/dialogs.ts", () => ({
  dialogs: {
    inventory: { tabs: shownTabs.map(render => ({ render })) },
    robot: { tabs: [{ render: otherTab }] },
  },
}));

const entityId = unsafeEntityId(1);
const shown: Dialog = { type: "inventory", entityId };

// Renders with `dialog` showing.
const run = (dialog: Dialog | null, serverOffset?: number) => {
  const args = createSystemArgs({
    playerId: unsafeEntityId(2),
    dialog: createStateful<Dialog | null>(dialog),
    serverOffset,
  });
  renderDialog(args);
  return args;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("renderDialog", () => {
  it("draws nothing while no dialog is showing", () => {
    run(null);

    expect(updateTabs).not.toHaveBeenCalled();
    for (const render of [...shownTabs, otherTab]) {
      expect(render).not.toHaveBeenCalled();
    }
  });

  it("updates which tabs of the dialog are shown", () => {
    const { world, playerId } = run(shown);

    expect(updateTabs).toHaveBeenCalledExactlyOnceWith(shown, world, playerId);
  });

  it.each([
    ["the client's clock", undefined, 0],
    ["the server's clock", 500, 500],
  ])(
    "keeps every tab of the dialog up to date, by %s",
    (_name, serverOffset, ahead) => {
      const { world, playerId, time } = run(shown, serverOffset);

      for (const render of shownTabs) {
        expect(render).toHaveBeenCalledExactlyOnceWith(
          world,
          entityId,
          playerId,
          time.now + ahead
        );
      }
      expect(otherTab).not.toHaveBeenCalled();
    }
  );
});
