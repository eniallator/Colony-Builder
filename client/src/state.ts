import type { ClientMessage, EntityId, World } from "@colony-builder/shared";

import type { Hosting } from "./hosting.ts";
import type { Picking, PointerDetails } from "./input/index.ts";
import type { Camera } from "./render/camera.ts";
import type { ClientTransport } from "./transport/types.ts";
import type { Dialog } from "./ui/dialog/dialog.ts";
import type { Stateful } from "./ui/types.ts";

export interface State {
  camera: Camera;
  world: World;
  // Tells the world of one game from that of another.
  worldId?: string;
  // The connection of the game being played, if there is one.
  transport?: ClientTransport;
  // There while the game is one which others can be let into.
  hosting?: Hosting;
  playerId?: EntityId;
  // How far the server's clock is ahead of this one's, in seconds.
  serverOffset?: number;
  dialog: Stateful<Dialog | null>;
  picking: Stateful<Picking | null>;
  pointerDetails: Stateful<PointerDetails>;
  send: (message: ClientMessage) => void;
}
