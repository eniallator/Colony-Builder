import { toElement } from "niall-utils/ui";

/**
 * Puts a dialog shaped like the page's in the body. jsdom cannot show or close
 * one, so those are stand-ins which only track whether it is open.
 */
export const addTestDialog = (): HTMLDialogElement => {
  const dialog = toElement(
    `<dialog id="dialog">
      <div class="tabs">
        <button type="button" role="tab" data-tab="tasks"></button>
        <button type="button" role="tab" data-tab="inventory"></button>
      </div>
      <section data-tab="inventory">
        <input class="search" />
        <ul></ul>
      </section>
      <section data-tab="tasks">
        <button type="button" data-mode="rest"></button>
        <button type="button" data-mode="once"></button>
        <button type="button" data-mode="loop"></button>
        <p class="mode-detail"></p>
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
