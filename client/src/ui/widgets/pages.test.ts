import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it } from "vitest";

import { setupPages } from "./pages.ts";

let showRoot: () => void;

beforeEach(() => {
  document.body.replaceChildren(
    toElement(`<div id="pages">
      <section data-page="root">
        <h2>Root</h2>
        <button data-to="other"><span></span></button>
      </section>
      <section data-page="other" hidden><button class="back"></button></section>
    </div>`)
  );
  showRoot = setupPages(getElement("#pages"));
});

const shownPages = () =>
  [...document.querySelectorAll<HTMLElement>("[data-page]")]
    .filter(({ hidden }) => !hidden)
    .map(({ dataset }) => dataset["page"]);
const click = (selector: string) => {
  getElement(selector).click();
};

describe("setupPages", () => {
  it("goes to a page and back", () => {
    click("[data-to]");
    expect(shownPages()).toEqual(["other"]);

    click(".back");
    expect(shownPages()).toEqual(["root"]);
  });

  it("goes by a click on what is inside a button", () => {
    click("[data-to] span");

    expect(shownPages()).toEqual(["other"]);
  });

  it("stays put on a click elsewhere", () => {
    click("[data-to]");

    click("h2");
    getElement("#pages").firstChild?.dispatchEvent(
      new Event("click", { bubbles: true })
    );

    expect(shownPages()).toEqual(["other"]);
  });

  it("can be taken back to the root", () => {
    click("[data-to]");

    showRoot();

    expect(shownPages()).toEqual(["root"]);
  });
});
