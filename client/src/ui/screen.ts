import type { ServerError } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";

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

// What the error screen says for each error.
const ERROR_TEXT: Record<
  ServerError["type"] | "disconnected" | "saveFailed",
  string
> = {
  disconnected: "Connection lost.",
  alreadyConnected: "Already playing in another tab. Close it first.",
  saveFailed: "The world could not be saved.",
};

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
export const showError = (error: keyof typeof ERROR_TEXT): void => {
  getElement('section[data-screen="error"] output').textContent =
    ERROR_TEXT[error];
  showScreen("error");
};
