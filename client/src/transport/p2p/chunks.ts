// A message is sent as pieces, each led by whether it is the last of them.
const MORE = 0;
const LAST = 1;

export const splitMessage = (
  bytes: Uint8Array,
  chunkBytes: number
): Uint8Array<ArrayBuffer>[] => {
  const size = chunkBytes - 1;
  const count = Math.max(1, Math.ceil(bytes.length / size));

  return Array.from({ length: count }, (_, i) => {
    const part = bytes.subarray(i * size, (i + 1) * size);
    const chunk = new Uint8Array(part.length + 1);
    chunk[0] = i === count - 1 ? LAST : MORE;
    chunk.set(part, 1);
    return chunk;
  });
};

// Takes one piece, giving the message it completes.
export type MessageAssembler = (
  chunk: Uint8Array
) => Uint8Array<ArrayBuffer> | "tooBig" | undefined;

/**
 * Puts the pieces of each message back together, giving nothing until one is
 * whole. A message of more than `maxBytes` is given up on.
 */
export const messageAssembler = (maxBytes: number): MessageAssembler => {
  let parts: Uint8Array[] = [];
  let length = 0;
  const reset = () => {
    parts = [];
    length = 0;
  };

  return chunk => {
    const part = chunk.subarray(1);
    length += part.length;
    if (length > maxBytes) {
      reset();
      return "tooBig";
    }
    parts.push(part);
    if (chunk[0] !== LAST) return undefined;

    const message = new Uint8Array(length);
    let at = 0;
    for (const held of parts) {
      message.set(held, at);
      at += held.length;
    }
    reset();
    return message;
  };
};
