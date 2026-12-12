import type { ClientMessage, EntityId, World } from "@colony-builder/shared";

import type { Picking, PointerDetails } from "./input/index.ts";
import type { Camera } from "./render/camera.ts";
import type { Dialog } from "./ui/dialog/dialog.ts";
import type { Stateful } from "./ui/types.ts";

export interface State {
  camera: Camera;
  world: World;
  playerId?: EntityId;
  /** How far the server's clock is ahead of this one's, in seconds. */
  serverOffset?: number;
  dialog: Stateful<Dialog | null>;
  picking: Stateful<Picking | null>;
  pointerDetails: Stateful<PointerDetails>;
  send: (message: ClientMessage) => void;
}
