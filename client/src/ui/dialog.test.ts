import { unsafeEntityId } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it } from "vitest";

import { addTestDialog } from "./dialog-test-utils.ts";
import {
  openDialog,
  reconcileRows,
  setText,
  setupDialog,
  type Dialog,
} from "./dialog.ts";
import { createStateful } from "./types.ts";

const shown: Dialog = { type: "robot", entityId: unsafeEntityId(1) };

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren();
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

describe("openDialog", () => {
  it("remembers what it shows, and opens the dialog", () => {
    const dialog = createStateful<Dialog | null>(null);

    openDialog(dialog, shown);

    expect(dialog.value).toBe(shown);
    expect(element.open).toBe(true);
  });

  it.each([
    ["inventory", ["inventory"]],
    ["robot", ["tasks", "inventory"]],
  ] as const)(
    "offers the %s dialog's tabs, on the first of them",
    (type, tabs) => {
      openDialog(createStateful<Dialog | null>(null), { ...shown, type });

      expect(offered()).toEqual(tabs);
      expect(selected()).toEqual([tabs[0]]);
      expect(visible()).toEqual([tabs[0]]);
    }
  );

  it("goes back to the first tab when opened again", () => {
    const dialog = createStateful<Dialog | null>(null);
    setupDialog(dialog);
    openDialog(dialog, shown);
    tabButton("inventory").click();

    openDialog(dialog, shown);

    expect(visible()).toEqual(["tasks"]);
  });

  it("clears the search", () => {
    const search = getElement<HTMLInputElement>(".search", element);
    search.value = "stale";

    openDialog(createStateful<Dialog | null>(null), shown);

    expect(search.value).toBe("");
  });
});

describe("setupDialog", () => {
  const setup = () => {
    const dialog = createStateful<Dialog | null>(shown);
    setupDialog(dialog);
    return dialog;
  };

  it("forgets what it showed once closed", () => {
    const dialog = setup();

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
    openDialog(setup(), shown);

    tabButton("inventory").click();

    expect(selected()).toEqual(["inventory"]);
    expect(visible()).toEqual(["inventory"]);
    expect(element.open).toBe(true);
  });
});

describe("setText", () => {
  it("replaces different text", () => {
    const span = toElement("<span>old</span>");

    setText(span, "new");

    expect(span.textContent).toBe("new");
  });

  it("leaves the DOM alone when the text is the same", () => {
    const span = toElement("<span>same</span>");
    const node = span.firstChild;

    setText(span, "same");

    expect(span.firstChild).toBe(node);
  });
});

describe("reconcileRows", () => {
  const render = (list: HTMLElement, ...keys: string[]) => {
    reconcileRows(
      list,
      keys.map(key => [key, key.toUpperCase()]),
      "Nothing",
      () => toElement("<li></li>"),
      (row, _key, value) => {
        setText(row, value);
      }
    );
  };
  const texts = (list: HTMLElement) =>
    [...list.children].map(row => row.textContent);

  it("makes a row for each entry, in order", () => {
    const list = toElement("<ul></ul>");

    render(list, "a", "b");

    expect(texts(list)).toEqual(["A", "B"]);
  });

  it("moves the rows which stay, and removes the rest", () => {
    const list = toElement("<ul></ul>");
    render(list, "a", "b", "c");
    const [first, , third] = list.children;

    render(list, "c", "a");

    expect([...list.children]).toEqual([third, first]);
  });

  it("says when there are no entries, in a single row", () => {
    const list = toElement("<ul></ul>");

    render(list);
    render(list);

    expect(texts(list)).toEqual(["Nothing"]);
  });

  it("drops that row once there are entries", () => {
    const list = toElement("<ul></ul>");
    render(list);

    render(list, "a");

    expect(texts(list)).toEqual(["A"]);
  });
});
