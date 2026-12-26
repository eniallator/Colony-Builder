// Whether the connection is being made, is up, or has been lost.
export type ConnectionStatus = "connecting" | "open" | "closed";

export interface ClientTransport {
  send: (bytes: Uint8Array<ArrayBuffer>) => void;
  onMessage: (listener: (bytes: Uint8Array) => void) => void;
  // Calls `listener` with the status as it is, and again each time it changes.
  onStatusChange: (listener: (status: ConnectionStatus) => void) => void;
  // Ends the connection, failing and staying up if the game can't be saved.
  close: () => Promise<void>;
}
