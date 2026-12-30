// The room a game is hosted in: its code, and opening and closing it.
import type { RawPassword, RoomCode } from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";
import { buttonContent, createParsers } from "seriform";

import { setupForm } from "../form.ts";
import { passwordParser } from "../parsers.ts";
import { ERROR_TEXT, type ErrorName } from "../screen.ts";

export type RoomView =
  // The game isn't one which can be hosted from here.
  | { type: "unavailable" }
  | { type: "closed" }
  | { type: "opening" }
  | { type: "open"; code: RoomCode }
  | { type: "failed"; error: ErrorName };

export interface RoomActions {
  open: (password: RawPassword | undefined) => void;
  close: () => void;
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

  // The corner button is there while there is a room to tell of.
  getElement("#room-btn").hidden =
    view.type !== "open" && view.type !== "failed";
  getElement("#room-details").hidden = view.type !== "open";
  getElement("#room-code").textContent = view.type === "open" ? view.code : "";
  getElement("#room-failure").textContent =
    view.type === "failed" ? ERROR_TEXT[view.error] : "";

  // Back to the game, now that others can join it.
  if (view.type === "open") {
    getElement<HTMLDialogElement>("#game-menu").close();
  }
};

export const setupRoom = ({ open, close }: RoomActions): void => {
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

  addListener(getElement("#room-btn"), "click", () => {
    getElement<HTMLDialogElement>("#room").showModal();
  });
  addListener(getElement("#room-copy"), "click", () => {
    // Without a secure context there is no clipboard, and the code is typed.
    if (!("clipboard" in navigator)) return;
    void navigator.clipboard.writeText(getElement("#room-code").textContent);
  });
};
