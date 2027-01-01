// The page of the game menu which changes the rules of the world being played.
import { getWorldConfig, type WorldConfig } from "@colony-builder/shared";
import { isAnyRecord } from "deep-guards";
import { addListener, getElement, toElement } from "niall-utils/ui";
import { SeriForm } from "seriform";

import { paintItemIcon } from "../widgets/item.ts";
import { worldRuleParsers, worldRulesFrom } from "./world-rules.ts";

// Whether two values hold the same, in whatever order.
const isSame = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => isSame(item, b[i]));
  }
  if (isAnyRecord(a) && isAnyRecord(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every(key => isSame(a[key], b[key]))
    );
  }
  return a === b;
};

// Keeps the fields apart from those of the same name elsewhere on the page.
const prefixIds = (container: HTMLElement): void => {
  for (const element of container.querySelectorAll("[id]")) {
    element.id = `host-${element.id}`;
  }
  for (const label of container.querySelectorAll("label[for]")) {
    label.setAttribute("for", `host-${label.getAttribute("for")}`);
  }
};

/**
 * Sets up the page, filled afresh each time it is opened. Its changes are
 * handed to `configure` only once applied.
 */
export const setupWorldMenu = (
  configure: (config: WorldConfig) => void
): void => {
  const container = getElement("#world-rules");
  const alert = getElement('#game-menu [data-page="world"] .page-alert');
  const message = getElement("span", alert);
  const alertApply = getElement<HTMLButtonElement>("button", alert);
  const apply = getElement<HTMLButtonElement>("#world-apply");

  const showUnsaved = (isUnsaved: boolean): void => {
    apply.disabled = !isUnsaved;
    message.textContent = "Unsaved changes";
    alert.hidden = !isUnsaved;
  };

  addListener(getElement("#world-link"), "click", () => {
    const holder = toElement("<div></div>");
    container.replaceChildren(holder);
    const form = new SeriForm(worldRuleParsers(getWorldConfig()), holder, {
      query: "",
    });
    for (const { type } of form.getValue("starting")) {
      paintItemIcon(getElement(`[data-item="${type}"]`, holder), type);
    }
    prefixIds(holder);

    // What the fields make of the config in force.
    const edited = (): WorldConfig =>
      worldRulesFrom(form.getAllValues(), getWorldConfig());
    form.addListener(() => {
      showUnsaved(!isSame(edited(), getWorldConfig()));
    });
    // Takes the place of what an earlier opening had it do.
    const applyEdited = (): void => {
      configure(edited());
      showUnsaved(false);
    };
    apply.onclick = applyEdited;
    alertApply.onclick = applyEdited;
    showUnsaved(false);
  });
};
