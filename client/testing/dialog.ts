import { toElement } from "niall-utils/ui";

import { standInModal } from "./modal.ts";
import { buildDialog } from "#src/ui/dialog/dialog";

/**
 * Puts a dialog shaped like the page's in the body, built from the real
 * dialogs. jsdom cannot show or close one, so those are stand-ins which only
 * track whether it is open.
 */
export const addTestDialog = (): HTMLDialogElement => {
  const dialog = toElement(
    `<dialog id="dialog">
      <form>
        <div class="tabs" role="tablist"></div>
        <div class="dialog-actions"></div>
      </form>
    </dialog>`
  );
  standInModal(dialog);
  document.body.append(dialog);
  buildDialog();
  return dialog;
};
