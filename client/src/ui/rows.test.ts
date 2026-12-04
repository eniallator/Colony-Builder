import { toElement } from "niall-utils/ui";
import { describe, expect, it } from "vitest";

import { reconcileRows, setText } from "./rows.ts";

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
