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

describe("openDialog", () => {
  const visible = () =>
    [...element.querySelectorAll<HTMLElement>("[data-dialog]")]
      .filter(section => !section.hidden)
      .map(section => section.dataset["dialog"]);

  it("remembers what it shows, and opens the dialog", () => {
    const dialog = createStateful<Dialog | null>(null);

    openDialog(dialog, shown);

    expect(dialog.value).toBe(shown);
    expect(element.open).toBe(true);
  });

  it.each([
    ["inventory", "Inventory"],
    ["robot", "Robot"],
  ] as const)("shows only the %s section, with its title", (type, title) => {
    openDialog(createStateful<Dialog | null>(null), { ...shown, type });

    expect(visible()).toEqual([type]);
    expect(getElement("h1", element).textContent).toBe(title);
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

    getElement("h1", element).click();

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
