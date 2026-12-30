import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupHostDialog } from "./host.ts";
import { standInModal } from "#test/modal";

const world = { id: "a", name: "Home", seed: "seed", lastPlayed: 0 };
const play = vi.fn();

const dialog = () => getElement<HTMLDialogElement>("#host-dialog");
const password = () => getElement<HTMLInputElement>("#host-password");
const type = (value: string) => {
  password().value = value;
  password().dispatchEvent(new Event("change"));
};
const submit = () => {
  getElement("#host-world").dispatchEvent(new SubmitEvent("submit"));
};

let ask: ReturnType<typeof setupHostDialog>; // no-named-type: what the setup gives

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = `
    <dialog id="host-dialog">
      <span id="host-name"></span>
      <form id="host-world"></form>
      <button type="button" id="host-cancel"></button>
    </dialog>`;
  standInModal(dialog());
  ask = setupHostDialog(play);
});

describe("setupHostDialog", () => {
  it("asks about the world named", () => {
    ask(world);

    expect(dialog().open).toBe(true);
    expect(getElement("#host-name").textContent).toBe(world.name);
    expect(play).not.toHaveBeenCalled();
  });

  it.each([
    ["p", "p"],
    ["", undefined],
  ])("plays it hosted, with the password %o", (typed, expected) => {
    ask(world);
    type(typed);

    submit();

    expect(dialog().open).toBe(false);
    expect(password().value).toBe("");
    expect(play).toHaveBeenCalledExactlyOnceWith({
      type: "world",
      world,
      host: { password: expected },
    });
  });

  it("forgets what was typed on cancelling", () => {
    ask(world);
    type("p");

    getElement("#host-cancel").click();

    expect(dialog().open).toBe(false);
    expect(password().value).toBe("");
    expect(play).not.toHaveBeenCalled();
  });

  it("does nothing for a form sent with no world asked about", () => {
    submit();

    expect(play).not.toHaveBeenCalled();
  });
});
