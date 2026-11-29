import { toElement } from "niall-utils/ui";

/**
 * Puts a dialog shaped like the page's in the body. jsdom cannot show or close
 * one, so those are stand-ins which only track whether it is open.
 */
export const addTestDialog = (): HTMLDialogElement => {
  const dialog = toElement(
    `<dialog id="dialog">
      <h1></h1>
      <section data-dialog="inventory">
        <input class="search" />
        <ul></ul>
      </section>
      <section data-dialog="robot">
        <label class="enabled"><input type="checkbox" /></label>
        <label class="repeat"><input type="checkbox" /></label>
        <ol></ol>
        <div class="task-menu"></div>
      </section>
    </dialog>`
  );
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  document.body.append(dialog);
  return dialog;
};
