import { toElement } from "niall-utils/ui";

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
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  document.body.append(dialog);
  buildDialog();
  return dialog;
};
