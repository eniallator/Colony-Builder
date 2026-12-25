import { serveGame } from "./serve.ts";
import { indexedDbStorage } from "./storage.ts";

serveGame(self, indexedDbStorage());
