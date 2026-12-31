// The room a game is hosted in: its code, and opening and closing it.
import type { RawPassword, RoomCode } from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";
import { buttonContent, createParsers } from "seriform";

import { setupForm } from "../form.ts";
import { passwordParser } from "../parsers.ts";
import { ERROR_TEXT, type ErrorName } from "../screen.ts";
import { setupCopyPanel } from "../widgets/copy-panel.ts";
import { setupPages } from "../widgets/pages.ts";

export type RoomView =
  // The game isn't one which can be hosted from here.
  | { type: "unavailable" }
  | { type: "closed" }
  | { type: "opening" }
  | { type: "open"; code: RoomCode; link: string; isLocked: boolean }
  | { type: "failed"; error: ErrorName };

export interface RoomActions {
  open: (password: RawPassword | undefined) => void;
  close: () => void;
  setLocked: (isLocked: boolean) => void;
  setPassword: (password: RawPassword | undefined) => void;
  newInvite: () => void;
}

const messageOf = (view: RoomView): string => {
  switch (view.type) {
    case "opening":
      return "Opening";
    case "failed":
      return ERROR_TEXT[view.error];
    case "unavailable":
    case "closed":
    case "open":
      return "";
    default:
      return checkExhausted(view);
  }
};

export const showRoom = (view: RoomView): void => {
  getElement("#hosting-link").hidden = view.type === "unavailable";
  getElement("#open-room").hidden = view.type === "open";
  getElement<HTMLButtonElement>("#open-button").disabled =
    view.type === "opening";
  getElement("#close-room").hidden = view.type !== "open";
  getElement("#room-message").textContent = messageOf(view);

  // The corner button is there while there are others, or were, to tell of.
  getElement("#room-btn").hidden =
    view.type === "closed" || view.type === "opening";
  getElement("#room-share").hidden = view.type !== "open";
  getElement("#room-code").textContent = view.type === "open" ? view.code : "";
  getElement("#room-link").textContent = view.type === "open" ? view.link : "";
  const lock = getElement("#room-lock");
  const isLocked = view.type === "open" && view.isLocked;
  const lockLabel = isLocked ? "Unlock room" : "Lock room";
  lock.hidden = view.type !== "open";
  lock.dataset["tip"] = lockLabel;
  lock.setAttribute("aria-label", lockLabel);
  lock.setAttribute("aria-pressed", String(isLocked));
  getElement("#room-failure").textContent =
    view.type === "failed" ? ERROR_TEXT[view.error] : "";

  // Back to the game, now that others can join it.
  if (view.type === "open") {
    getElement<HTMLDialogElement>("#game-menu").close();
  }
};

export const setupRoom = ({
  open,
  close,
  setLocked,
  setPassword,
  newInvite,
}: RoomActions): void => {
  const empty = setupForm(
    getElement("#open-room"),
    createParsers({
      "open-password": passwordParser("Password (optional)"),
      "open-button": buttonContent({ text: "Open to others" }),
    }),
    values => {
      empty();
      open(values["open-password"]);
    }
  );
  addListener(getElement("#close-room"), "click", close);

  const dialog = getElement<HTMLDialogElement>("#room");
  const showRoot = setupPages(dialog);
  addListener(getElement("#room-btn"), "click", () => {
    showRoot();
    dialog.showModal();
  });
  setupCopyPanel(getElement("#room-code-panel"), "Copy code");
  setupCopyPanel(getElement("#room-link-panel"), "Copy invite link");
  addListener(getElement("#room-new-invite"), "click", newInvite);

  const lock = getElement("#room-lock");
  addListener(lock, "click", () => {
    setLocked(lock.getAttribute("aria-pressed") !== "true");
  });

  const emptyPassword = setupForm(
    getElement("#room-password"),
    createParsers({
      "changed-password": passwordParser("New password (none if empty)"),
      "change-password": buttonContent({ text: "Change password" }),
    }),
    values => {
      emptyPassword();
      setPassword(values["changed-password"]);
    }
  );
};
