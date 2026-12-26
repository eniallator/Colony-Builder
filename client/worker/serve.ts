import { createGame, type SaveStorage } from "@colony-builder/server-core";
import { advanceTime, getWorldConfig, type Time } from "@colony-builder/shared";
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

// Runs one game with the scope's page as its only client.
export const serveGame = (scope: WorkerScope, storage?: SaveStorage): void => {
  const session = createGame(storage).then(game => {
    const connected = game.connect(bytes => {
      scope.postMessage(bytes, [bytes.buffer]);
    });

    const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };
    const tick = () => {
      advanceTime(time, Date.now());
      game.tick(time);
      setTimeout(tick, 1000 / getWorldConfig().time.tps);
    };
    tick();

    return connected;
  });

  // Listening from the start, as messages sent before then would be lost.
  scope.addEventListener("message", ({ data }) => {
    if (!isBytes(data)) return;

    void session.then(({ receive }) => {
      receive(data);
    });
  });
};
