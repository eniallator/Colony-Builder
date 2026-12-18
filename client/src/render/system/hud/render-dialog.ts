import type { ClientSystem } from "../../../system.ts";
import { updateTabs } from "../../../ui/dialog/dialog.ts";
import { dialogs } from "../../../ui/dialog/dialogs.ts";

/** Keeps the open dialog in sync with what it is showing. */
export const renderDialog: ClientSystem = ({
  dialog,
  world,
  playerId,
  time,
  serverOffset = 0,
}) => {
  if (dialog.value == null) return;

  const { type, entityId } = dialog.value;
  updateTabs(dialog.value, world, playerId);
  // Every tab, so each is up to date as soon as it is shown.
  for (const { render } of dialogs[type].tabs) {
    render(world, entityId, playerId, time.now + serverOffset);
  }
};
