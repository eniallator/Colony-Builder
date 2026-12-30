// Everything about the page which is set by how it is built and served.
import { DEFAULT_DISPATCH_PORT } from "@colony-builder/shared";

const scheme = location.protocol === "https:" ? "wss" : "ws";

export const env = {
  // As built with, or else beside the page.
  dispatchUrl:
    import.meta.env.VITE_DISPATCH_URL ??
    `${scheme}://${location.hostname}:${DEFAULT_DISPATCH_PORT}`,
} as const;
