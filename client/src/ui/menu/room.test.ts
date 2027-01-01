import { unsafeRoomCode } from "@little-foundry/shared";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupCopyPanel } from "../widgets/copy-panel.ts";
import { setupPages } from "../widgets/pages.ts";
import { setupRoom, showRoom, type RoomView } from "./room.ts";
import { standInModal } from "#test/modal";
import { loadPage } from "#test/page";

vi.mock("../screen.ts", () => ({ ERROR_TEXT: { failed: "It failed." } }));
vi.mock(import("../widgets/copy-panel.ts"), () => ({
  setupCopyPanel: vi.fn(),
}));
vi.mock(import("../widgets/pages.ts"), () => ({ setupPages: vi.fn() }));

const code = unsafeRoomCode("CODE");
const open = vi.fn();
const close = vi.fn();
const setLocked = vi.fn();
const setPassword = vi.fn();
const newInvite = vi.fn();
const showRoot = vi.fn();
const openRoom: RoomView = {
  type: "open",
  code,
  link: "http://page/#join=token",
  isLocked: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(setupPages).mockReturnValue(showRoot);
  loadPage();
  standInModal(getElement<HTMLDialogElement>("#room"));
  standInModal(getElement<HTMLDialogElement>("#game-menu"));
  setupRoom({ open, close, setLocked, setPassword, newInvite });
});

const press = (selector: string) => {
  getElement(selector).click();
};
const type = (selector: string, value: string) => {
  const input = getElement<HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new Event("change"));
};
const submit = (selector: string) => {
  getElement(selector).dispatchEvent(new SubmitEvent("submit"));
};

// What the player can get at, by the control which does it. The pages of the
// menu are moved between by the player, so don't count.
const CONTROLS = {
  host: "#hosting-link",
  open: "#open-button",
  close: "#close-room",
  see: "#room-btn",
  share: "#room-share",
  manage: "#room-lock",
};
const offered = () =>
  Object.entries(CONTROLS)
    .filter(
      ([, selector]) =>
        getElement(selector).closest("[hidden]:not([data-page])") == null
    )
    .map(([name]) => name)
    .toSorted();

describe("showRoom", () => {
  it.each<[RoomView, string[]]>([
    [{ type: "unavailable" }, ["open", "see"]],
    [{ type: "closed" }, ["host", "open"]],
    [{ type: "opening" }, ["host", "open"]],
    [openRoom, ["host", "close", "see", "share", "manage"]],
    [{ type: "failed", error: "failed" }, ["host", "open", "see"]],
  ])("offers what can be done with %o", (view, names) => {
    showRoom(view);

    expect(offered()).toEqual(names.toSorted());
  });

  it.each<[RoomView, boolean]>([
    [openRoom, false],
    [{ type: "opening" }, true],
    [{ type: "failed", error: "failed" }, true],
  ])("leaves the game menu as %o should", (view, isOpen) => {
    const menu = getElement<HTMLDialogElement>("#game-menu");
    menu.showModal();

    showRoom(view);

    expect(menu.open).toBe(isOpen);
  });

  it("can't be asked to open twice at once", () => {
    showRoom({ type: "opening" });
    press("#open-button");
    expect(open).not.toHaveBeenCalled();

    showRoom({ type: "closed" });
    press("#open-button");
    expect(open).toHaveBeenCalledOnce();
  });

  it("throws on a view it does not know", () => {
    expect(() => {
      // @ts-expect-error the view type is not one there is
      showRoom({ type: "unknown" });
    }).toThrow("Value not exhausted");
  });

  it("says why it failed", () => {
    showRoom({ type: "failed", error: "failed" });

    expect(document.body.textContent).toContain("It failed.");
  });

  it.each<[boolean, string]>([
    [false, "Lock room"],
    [true, "Unlock room"],
  ])("names the lock of %o by what pressing it does", (isLocked, label) => {
    showRoom({ ...openRoom, isLocked });

    expect(getElement("#room-lock").getAttribute("aria-label")).toBe(label);
  });

  it.each([true, false])("offers to change a lock of %o", isLocked => {
    showRoom({ ...openRoom, isLocked });

    press("#room-lock");

    expect(setLocked).toHaveBeenCalledExactlyOnceWith(!isLocked);
  });
});

describe("setupRoom", () => {
  it("opens with the password typed, then forgets it", () => {
    type("#open-password", "p");

    submit("#open-room");

    expect(open).toHaveBeenCalledExactlyOnceWith("p");
    expect(getElement<HTMLInputElement>("#open-password").value).toBe("");
  });

  it("closes on asking", () => {
    press("#close-room");

    expect(close).toHaveBeenCalledOnce();
  });

  it("opens the dialog from the corner button, on its root page", () => {
    const dialog = getElement<HTMLDialogElement>("#room");
    expect(setupPages).toHaveBeenCalledExactlyOnceWith(dialog);

    press("#room-btn");

    expect(dialog.open).toBe(true);
    expect(showRoot).toHaveBeenCalledOnce();
  });

  it.each<[string, string]>([
    ["#room-code-panel", code],
    ["#room-link-panel", openRoom.link],
  ])("lets what %s says be copied", (selector, said) => {
    const panel = getElement(selector);
    showRoom(openRoom);

    expect(setupCopyPanel).toHaveBeenCalledWith(panel, expect.any(String));
    expect(getElement("output", panel).textContent).toBe(said);
  });

  it("asks for a new invite", () => {
    press("#room-new-invite");

    expect(newInvite).toHaveBeenCalledOnce();
  });

  it("changes the password to what is typed, then forgets it", () => {
    type("#changed-password", "p");

    submit("#room-password");

    expect(setPassword).toHaveBeenCalledExactlyOnceWith("p");
    expect(getElement<HTMLInputElement>("#changed-password").value).toBe("");
  });
});
