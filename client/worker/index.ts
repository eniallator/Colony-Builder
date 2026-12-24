import { serveGame } from "./serve.ts";
import { opfsStorage } from "./storage.ts";

// The private file system is only there in a secure context.
serveGame(self, self.isSecureContext ? opfsStorage() : undefined);
