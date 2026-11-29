import type {
  ClientMessage,
  EntityId,
  Time,
  World,
} from "@colony-builder/shared";

import type { Camera } from "./ui/camera.ts";
import type { PointerDetails } from "./ui/clickable.ts";
import type { Dialog } from "./ui/dialog.ts";
import type { Picking } from "./ui/picking.ts";
import type { Stateful } from "./ui/types.ts";

export interface State {
  camera: Camera;
  world: World;
  playerId?: EntityId;
  serverTime?: Time;
  dialog: Stateful<Dialog | null>;
  picking: Stateful<Picking | null>;
  pointerDetails: Stateful<PointerDetails>;
  send: (message: ClientMessage) => void;
}
