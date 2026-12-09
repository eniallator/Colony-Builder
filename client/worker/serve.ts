import { createGame } from "@colony-builder/server-core";
import { advanceTime, getDataConfig, type Time } from "@colony-builder/shared";
import { isInstance } from "deep-guards";

const isBytes = isInstance(Uint8Array);

export interface WorkerScope {
  postMessage: (
    message: Uint8Array<ArrayBuffer>,
    transfer: ArrayBuffer[]
  ) => void;
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent) => void
  ) => void;
}

/** Runs one game with the scope's page as its only client. */
export const serveGame = (scope: WorkerScope): void => {
  const game = createGame();
  const session = game.connect({
    send: bytes => {
      scope.postMessage(bytes, [bytes.buffer]);
    },
  });

  scope.addEventListener("message", ({ data }) => {
    if (isBytes(data)) session.receive(data);
  });

  const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };
  const tick = () => {
    advanceTime(time, Date.now());
    game.tick(time);
    setTimeout(tick, 1000 / getDataConfig().time.tps);
  };
  tick();
};
