import type { ClientMessage, EntityId, World } from "@colony-builder/shared";

import type { Camera } from "./ui/camera.ts";
import type { PointerDetails } from "./ui/clickable.ts";
import type { Dialog } from "./ui/dialog.ts";
import type { Picking } from "./ui/picking.ts";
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
