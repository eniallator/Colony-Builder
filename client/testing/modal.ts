/**
 * jsdom cannot show or close a dialog, so gives `dialog` stand-ins which only
 * track whether it is open.
 */
export const standInModal = (dialog: HTMLDialogElement): HTMLDialogElement => {
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  return dialog;
};
