import type { ServerError } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";

// The sections of `main` in index.html, each a screen of its own.
export type Screen = "loading" | "game" | "error";

// What the error screen says for each error.
const ERROR_TEXT: Record<ServerError["type"] | "disconnected", string> = {
  disconnected: "Connection lost. Reload to rejoin.",
  alreadyConnected: "Already playing in another tab. Close it, then reload.",
};

// Shows one screen, which hides the rest.
export const showScreen = (screen: Screen): void => {
  getElement("main").dataset["screen"] = screen;
};

// Shows the error screen, saying what went wrong.
export const showError = (error: keyof typeof ERROR_TEXT): void => {
  getElement('section[data-screen="error"] output').textContent =
    ERROR_TEXT[error];
  showScreen("error");
};
