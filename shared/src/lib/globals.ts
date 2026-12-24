// `shared` is built with neither DOM nor Node types, but both runtimes provide these.
// Only the part of the API that is used is declared, except that each `var` has
// to match the type the `dom` typings give it, so that the two merge.

declare global {
  function structuredClone<T>(value: T): T;

  interface Console {
    error(...data: unknown[]): void;
  }
  var console: Console;

  interface Crypto {
    getRandomValues<T extends ArrayBufferView>(array: T): T;
  }
  var crypto: Crypto;

  interface TextEncoder {
    encode(input?: string): Uint8Array<ArrayBuffer>;
  }
  var TextEncoder: { prototype: TextEncoder; new (): TextEncoder };

  interface TextDecoder {
    decode(input?: Uint8Array): string;
  }
  var TextDecoder: {
    prototype: TextDecoder;
    new (
      label?: string,
      options?: { fatal?: boolean; ignoreBOM?: boolean }
    ): TextDecoder;
  };
}

export {};
