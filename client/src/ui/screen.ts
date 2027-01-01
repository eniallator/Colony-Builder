import type { ServerError } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";

import type { JoinFailure } from "../transport/p2p/index.ts";

// The sections of `main` in index.html, each a screen of its own.
export type Screen =
  | "loading"
  | "menu"
  | "worlds"
  | "join"
  | "player"
  | "settings"
  | "game"
  | "error";

// What is said of each error.
export const ERROR_TEXT: Record<
  | ServerError["type"]
  | JoinFailure
  | "disconnected"
  | "saveFailed"
  | "roomLost"
  | "reconnecting",
  string
> = {
  disconnected: "Connection lost.",
  reconnecting: "Reconnecting…",
  alreadyConnected: "Already playing in another tab. Close it first.",
  saveFailed: "The world could not be saved.",
  serverFull: "That game is full.",
  hostLeft: "The host closed the room.",
  kicked: "The host removed you from the game.",
  roomLost: "The room was lost, so nobody else can join it.",
  refused: "No room has that code and password.",
  locked: "The host has locked that room.",
  versionMismatch: "That room is running a different version of the game.",
  rateLimited: "Too many attempts. Wait a minute, then try again.",
  unreachable: "The connection could not be made.",
  alreadyInRoom: "The room server refused the request.",
  hostAway: "The host is away. Try again shortly.",
  badMessage: "The room server refused the request.",
  failed: "The room server could not do that.",
};

export type ErrorName = keyof typeof ERROR_TEXT;

// Shows one screen, which hides the rest.
export const showScreen = (screen: Screen): void => {
  getElement("main").dataset["screen"] = screen;
  // A modal left open on a hidden screen would still block the page.
  if (screen !== "game") {
    for (const dialog of document.querySelectorAll("dialog")) {
      if (dialog.open) dialog.close();
    }
  }
};

// Shows the error screen, saying what went wrong.
export const showError = (error: ErrorName): void => {
  getElement('section[data-screen="error"] output').textContent =
    ERROR_TEXT[error];
  showScreen("error");
};
