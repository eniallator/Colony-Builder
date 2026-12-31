import { loadColours } from "./colours.ts";
import { databaseOf } from "./protocol.ts";
import { serveGame } from "./serve.ts";
import { indexedDbStorage } from "./storage.ts";

serveGame(self, worldId => indexedDbStorage(databaseOf(worldId)), loadColours);
