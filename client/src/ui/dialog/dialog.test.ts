import { unsafeEntityId } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStateful } from "../types.ts";
import {
  openDialog,
  setupDialog,
  type Dialog,
  type DialogConfig,
} from "./dialog.ts";
import { dialogs } from "./dialogs.ts";
import { inventoryTab } from "./panels/inventory.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

const entityId = unsafeEntityId(1);
const shown: Dialog = { type: "robot", entityId };
const configs = Object.entries<DialogConfig>(dialogs);
const tabIds = ({ tabs }: DialogConfig) => tabs.map(({ id }) => id);

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren(
    toElement('<button id="inventory-btn"></button>')
  );
  element = addTestDialog();
});

/** The tabs of the elements matching `selector` which `include` accepts. */
const tabsWhere = (selector: string, include: (part: HTMLElement) => boolean) =>
  [...element.querySelectorAll<HTMLElement>(selector)]
    .filter(include)
    .map(part => part.dataset["tab"]);
const offered = () => tabsWhere('[role="tab"]', button => !button.hidden);
const selected = () =>
  tabsWhere(
    '[role="tab"]',
    button => button.getAttribute("aria-selected") === "true"
  );
const visible = () => tabsWhere("section", section => !section.hidden);
const tabButton = (tab: string) =>
  getElement(`[role="tab"][data-tab="${tab}"]`, element);

describe("buildDialog", () => {
  const everyTab = [
    ...new Set(configs.flatMap(([, config]) => tabIds(config))),
  ];

  it("makes a button and a section for each tab, once, however many dialogs have it", () => {
    expect(tabsWhere('[role="tab"]', () => true)).toEqual(everyTab);
    expect(tabsWhere("section", () => true)).toEqual(everyTab);
  });

  it("puts the sections before the actions", () => {
    const actions = getElement(".dialog-actions", element);

    expect(actions.previousElementSibling?.tagName).toBe("SECTION");
    expect(element.querySelector("section:last-of-type")).toBe(
      actions.previousElementSibling
    );
  });

  it("fills each section with the tab's markup", () => {
    for (const [, { tabs }] of configs) {
      for (const { id, html } of tabs) {
        const section = getElement(`section[data-tab="${id}"]`, element);

        expect(section.innerHTML.replaceAll(/\s+/g, "")).toBe(
          toElement(`<div>${html}</div>`).innerHTML.replaceAll(/\s+/g, "")
        );
      }
    }
  });
});

describe("openDialog", () => {
  it("remembers what it shows, and opens the dialog", () => {
    const dialog = createStateful<Dialog | null>(null);

    openDialog(dialog, shown);

    expect(dialog.value).toBe(shown);
    expect(element.open).toBe(true);
  });

  it.each(configs)(
    "offers the %s dialog's tabs, on the first of them",
    (type, config) => {
      openDialog(createStateful<Dialog | null>(null), {
        entityId,
        type: type as Dialog["type"],
      });

      expect(offered()).toEqual(tabIds(config));
      expect(selected()).toEqual([tabIds(config)[0]]);
      expect(visible()).toEqual([tabIds(config)[0]]);
    }
  );

  it("goes back to the first tab when opened again", () => {
    const state = createSystemArgs();
    setupDialog(state);
    openDialog(state.dialog, shown);
    const [first, second] = tabIds(dialogs[shown.type]);
    tabButton(second ?? "").click();

    openDialog(state.dialog, shown);

    expect(visible()).toEqual([first]);
  });

  it("clears every search", () => {
    const searches = [...element.querySelectorAll<HTMLInputElement>(".search")];
    for (const search of searches) search.value = "stale";

    openDialog(createStateful<Dialog | null>(null), shown);

    expect(searches.length).toBeGreaterThan(0);
    expect(searches.map(({ value }) => value)).toEqual(searches.map(() => ""));
  });
});

describe("setupDialog", () => {
  const setup = () => {
    const state = createSystemArgs({
      dialog: createStateful<Dialog | null>(shown),
    });
    setupDialog(state);
    return state;
  };

  it("forgets what it showed once closed", () => {
    const { dialog } = setup();

    element.dispatchEvent(new Event("close"));

    expect(dialog.value).toBeNull();
  });

  it("closes when the backdrop is clicked", () => {
    setup();
    element.open = true;

    element.click();

    expect(element.open).toBe(false);
  });

  it("stays open when the content is clicked", () => {
    setup();
    element.open = true;

    getElement("section", element).click();

    expect(element.open).toBe(true);
  });

  it("switches to the tab whose button is clicked", () => {
    const { dialog } = setup();
    openDialog(dialog, shown);
    const [, second = ""] = tabIds(dialogs[shown.type]);

    tabButton(second).click();

    expect(selected()).toEqual([second]);
    expect(visible()).toEqual([second]);
    expect(element.open).toBe(true);
  });

  it("sets up each tab once, however many dialogs have it", () => {
    const setupTab = vi.spyOn(inventoryTab, "setup");

    const state = setup();

    expect(setupTab).toHaveBeenCalledExactlyOnceWith(state);
  });

  it("sets up each dialog", () => {
    const setupDialogConfig = vi.spyOn(dialogs.inventory, "setup");

    const state = setup();

    expect(setupDialogConfig).toHaveBeenCalledExactlyOnceWith(
      state,
      expect.any(Function)
    );
  });
});
