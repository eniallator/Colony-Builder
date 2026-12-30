import { unsafeRoomCode } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setupRoom, showRoom, type RoomView } from "./room.ts";
import { standInModal } from "#test/modal";

vi.mock("../screen.ts", () => ({ ERROR_TEXT: { failed: "It failed." } }));

const code = unsafeRoomCode("CODE");
const open = vi.fn();
const close = vi.fn();
const writeText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = `
    <button id="room-btn"></button>
    <button id="hosting-link"></button>
    <form id="open-room"></form>
    <button id="close-room"></button>
    <output id="room-message"></output>
    <dialog id="game-menu"></dialog>
    <dialog id="room">
      <div id="room-details">
        <output id="room-code"></output>
        <button id="room-copy"></button>
      </div>
      <output id="room-failure"></output>
    </dialog>`;
  standInModal(getElement<HTMLDialogElement>("#room"));
  standInModal(getElement<HTMLDialogElement>("#game-menu"));
  setupRoom({ open, close });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const isShown = (selector: string) => !getElement(selector).hidden;
const text = (selector: string) => getElement(selector).textContent;

// The parts which come and go.
const PARTS = [
  "#hosting-link",
  "#open-room",
  "#close-room",
  "#room-btn",
  "#room-details",
];

describe("showRoom", () => {
  it.each<[RoomView, string[]]>([
    [{ type: "unavailable" }, ["#open-room"]],
    [{ type: "closed" }, ["#hosting-link", "#open-room"]],
    [{ type: "opening" }, ["#hosting-link", "#open-room"]],
    [
      { type: "open", code },
      ["#hosting-link", "#close-room", "#room-btn", "#room-details"],
    ],
    [
      { type: "failed", error: "failed" },
      ["#hosting-link", "#open-room", "#room-btn"],
    ],
  ])("shows what goes with %o", (view, shown) => {
    showRoom(view);

    expect(PARTS.filter(isShown).toSorted()).toEqual(shown.toSorted());
  });

  it.each<[RoomView, boolean]>([
    [{ type: "open", code }, false],
    [{ type: "opening" }, true],
    [{ type: "failed", error: "failed" }, true],
  ])("leaves the game menu as %o should", (view, isOpen) => {
    const menu = getElement<HTMLDialogElement>("#game-menu");
    menu.showModal();

    showRoom(view);

    expect(menu.open).toBe(isOpen);
  });

  it("can't be asked to open twice at once", () => {
    const button = () => getElement<HTMLButtonElement>("#open-button");

    showRoom({ type: "opening" });
    expect(button().disabled).toBe(true);
    expect(text("#room-message")).not.toBe("");

    showRoom({ type: "closed" });
    expect(button().disabled).toBe(false);
    expect(text("#room-message")).toBe("");
  });

  it("throws on a view it does not know", () => {
    expect(() => {
      // @ts-expect-error the view type is not one there is
      showRoom({ type: "unknown" });
    }).toThrow("Value not exhausted");
  });

  it("says why it failed, in both places", () => {
    showRoom({ type: "failed", error: "failed" });

    expect(text("#room-message")).toBe("It failed.");
    expect(text("#room-failure")).toBe("It failed.");
  });

  it("gives the code of an open room", () => {
    showRoom({ type: "open", code });

    expect(text("#room-code")).toBe(code);
    expect(text("#room-failure")).toBe("");
  });
});

describe("setupRoom", () => {
  const password = () => getElement<HTMLInputElement>("#open-password");

  it("opens with the password typed, then forgets it", () => {
    password().value = "p";
    password().dispatchEvent(new Event("change"));

    getElement("#open-room").dispatchEvent(new SubmitEvent("submit"));

    expect(open).toHaveBeenCalledExactlyOnceWith("p");
    expect(password().value).toBe("");
  });

  it("closes on asking", () => {
    getElement("#close-room").click();

    expect(close).toHaveBeenCalledOnce();
  });

  it("opens the dialog from the corner button", () => {
    getElement("#room-btn").click();

    expect(getElement<HTMLDialogElement>("#room").open).toBe(true);
  });

  it("copies the code, where there is a clipboard", () => {
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    showRoom({ type: "open", code });

    getElement("#room-copy").click();

    expect(writeText).toHaveBeenCalledExactlyOnceWith(code);
  });

  it("leaves the code to be typed where there is none", () => {
    vi.stubGlobal("navigator", {});

    expect(() => {
      getElement("#room-copy").click();
    }).not.toThrow();
    expect(writeText).not.toHaveBeenCalled();
  });
});
