import { raise } from "niall-utils/core";
import { describe, expect, it } from "vitest";

import {
  messageAssembler,
  splitMessage,
  type MessageAssembler,
} from "./chunks.ts";

const bytes = Uint8Array.of(1, 2, 3, 4, 5);

describe("splitMessage", () => {
  it("keeps each piece within the size", () => {
    const chunks = splitMessage(bytes, 3);

    expect(chunks).toHaveLength(3);
    expect(chunks.every(chunk => chunk.length <= 3)).toBe(true);
  });

  it("sends an empty message as one piece", () => {
    expect(splitMessage(new Uint8Array(), 3)).toHaveLength(1);
  });
});

describe("messageAssembler", () => {
  const assembled = (assemble: MessageAssembler) =>
    splitMessage(bytes, 3).map(assemble);

  it("gives the message once its last piece arrives", () => {
    const results = assembled(messageAssembler(bytes.length));

    expect(results).toEqual([undefined, undefined, bytes]);
  });

  it("starts afresh for each message", () => {
    const assemble = messageAssembler(bytes.length);
    assembled(assemble);

    expect(assembled(assemble).at(-1)).toEqual(bytes);
  });

  it("gives up on a message which is too big", () => {
    const assemble = messageAssembler(bytes.length - 1);

    expect(assembled(assemble).at(-1)).toBe("tooBig");
    const [small = raise(new Error("No piece"))] = splitMessage(
      Uint8Array.of(9),
      3
    );
    expect(assemble(small)).toEqual(Uint8Array.of(9));
  });
});
