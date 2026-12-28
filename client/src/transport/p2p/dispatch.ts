import {
  isDispatchReply,
  type DispatchReply,
  type DispatchRequest,
} from "@colony-builder/shared";
import { attempt } from "niall-utils/core";

export interface Dispatch {
  send: (request: DispatchRequest) => void;
  close: () => void;
}

export interface DispatchListeners {
  reply: (reply: DispatchReply) => void;
  closed: () => void;
}

// A connection to the dispatch server, which asks `request` once it is up.
export const connectDispatch = (
  url: string,
  request: DispatchRequest,
  { reply, closed }: DispatchListeners
): Dispatch => {
  const socket = new WebSocket(url);
  const send = (message: DispatchRequest) => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  };

  socket.addEventListener("open", () => {
    send(request);
  });
  socket.addEventListener("message", ({ data }) => {
    const message = attempt<unknown>(() => JSON.parse(String(data)));
    if (isDispatchReply(message)) reply(message);
  });
  // An error always ends in a close.
  socket.addEventListener("close", closed);

  return {
    send,
    close: () => {
      socket.close();
    },
  };
};
