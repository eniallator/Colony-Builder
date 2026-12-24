import { raise, tuple, type Tagged, type Untag } from "niall-utils/core";
import { typedFromEntries, typedToEntries } from "niall-utils/data";

import type { Codec } from "../format.ts";

export interface Cursor {
  view: DataView;
  pos: number;
}

export type CodecValue = NonNullable<unknown> | undefined;

// Fixed-layout binary codec. All multi-byte values are little-endian.
export interface BinaryCodec<T extends CodecValue> extends Codec<
  T,
  Cursor,
  [cursor: Cursor],
  void
> {
  // The number of bytes `write` takes for `value`.
  size(value: T): number;
}

// oxlint-disable-next-line typescript/no-explicit-any
export type CodecType<C extends BinaryCodec<any>> =
  C extends BinaryCodec<infer T> ? T : never;

export const codTransform = <
  const B extends CodecValue,
  const A extends CodecValue,
>(
  codec: BinaryCodec<B>,
  decode: (value: B) => A,
  encode: (value: A) => B
): BinaryCodec<A> => ({
  size: value => codec.size(encode(value)),
  write: (cursor, value) => {
    codec.write(cursor, encode(value));
  },
  read: cursor => decode(codec.read(cursor)),
});

export const codTagged = <T extends Tagged<CodecValue, string>>(
  codec: BinaryCodec<Untag<T>>
): BinaryCodec<T> => codec as unknown as BinaryCodec<T>;

const LITTLE_ENDIAN = true;

type DataViewNumber = keyof {
  [
    K in keyof DataView as K extends `get${infer Num}`
      ? ReturnType<DataView[K]> extends number
        ? Num
        : never
      : never
  ]: unknown;
};

const dataViewCodec = (
  bytes: number,
  num: DataViewNumber
): BinaryCodec<number> => ({
  size: () => bytes,
  write: (cursor, value) => {
    cursor.view[`set${num}`](cursor.pos, value, LITTLE_ENDIAN);
    cursor.pos += bytes;
  },
  read: cursor => {
    const value = cursor.view[`get${num}`](cursor.pos, LITTLE_ENDIAN);
    cursor.pos += bytes;
    return value;
  },
});

export const codNumber = {
  i8: dataViewCodec(1, "Int8"),
  i16: dataViewCodec(2, "Int16"),
  i32: dataViewCodec(4, "Int32"),
  u8: dataViewCodec(1, "Uint8"),
  u16: dataViewCodec(2, "Uint16"),
  u32: dataViewCodec(4, "Uint32"),
  f16: dataViewCodec(2, "Float16"),
  f32: dataViewCodec(4, "Float32"),
  f64: dataViewCodec(8, "Float64"),
};
export type NumberCodec = keyof typeof codNumber;

const PRECISIONS = tuple("u8", "u16", "u32") satisfies NumberCodec[];
export type Precision = (typeof PRECISIONS)[number];

const precisionMax = typedFromEntries<Record<Precision, number>>(
  PRECISIONS.map(precision => [
    precision,
    2 ** (8 * codNumber[precision].size(0)) - 1,
  ])
);

export const uIntChoose = (value: number): BinaryCodec<number> =>
  codNumber[
    value <= precisionMax.u8 ? "u8" : value <= precisionMax.u16 ? "u16" : "u32"
  ];

export const codBoolean = codTransform(codNumber.u8, Boolean, Number);

export const codUInt = (precision: Precision): BinaryCodec<number> => ({
  size: value => codNumber[precision].size(value),
  write: (cursor, value) => {
    if (value > precisionMax[precision]) {
      throw new RangeError(`Value ${value} exceeds ${precision} maximum`);
    }
    codNumber[precision].write(cursor, value);
  },
  read: cursor => codNumber[precision].read(cursor),
});

const sumSizes = <T>(
  items: Iterable<T>,
  size: (item: T) => number,
  acc: number = 0
): number => {
  for (const item of items) acc += size(item);
  return acc;
};

const assertFits = (cursor: Cursor, length: number, name: string): void => {
  if (length > cursor.view.byteLength - cursor.pos) {
    throw new RangeError(`${name} length exceeds remaining bytes`);
  }
};

const UUID_WORDS = [0, 1, 2, 3] as const;

// A UUID as its 16 bytes, in the order they are written in its text.
export const codUuid: BinaryCodec<string> = {
  size: () => 16,
  write: (cursor, value) => {
    const hex = value.replaceAll("-", "");
    for (const word of UUID_WORDS) {
      cursor.view.setUint32(
        cursor.pos,
        parseInt(hex.slice(8 * word, 8 * word + 8), 16)
      );
      cursor.pos += 4;
    }
  },
  read: cursor => {
    const hex = UUID_WORDS.map(() => {
      const word = cursor.view.getUint32(cursor.pos);
      cursor.pos += 4;
      return word.toString(16).padStart(8, "0");
    }).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  },
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

// A length prefix of the given precision followed by the UTF-8 bytes.
export const codStringOf = (
  lengthPrecision: Precision = "u32"
): BinaryCodec<string> => {
  const codLength = codUInt(lengthPrecision);

  return {
    size: value => codLength.size(0) + textEncoder.encode(value).length,
    write: (cursor, value) => {
      const bytes = textEncoder.encode(value);
      codLength.write(cursor, bytes.length);
      new Uint8Array(
        cursor.view.buffer,
        cursor.view.byteOffset + cursor.pos
      ).set(bytes);
      cursor.pos += bytes.length;
    },
    read: cursor => {
      const length = codLength.read(cursor);
      assertFits(cursor, length, "String");
      const bytes = new Uint8Array(
        cursor.view.buffer,
        cursor.view.byteOffset + cursor.pos,
        length
      );
      cursor.pos += length;
      return textDecoder.decode(bytes);
    },
  };
};

export const codExact = <const T extends string | number | boolean>(
  value: T
): BinaryCodec<T> => ({
  size: () => 0,
  write: () => undefined,
  read: () => value,
});

export const codOptional = <const T extends CodecValue>(
  codec: BinaryCodec<T>
): BinaryCodec<T | undefined> => ({
  size: value => 1 + (value === undefined ? 0 : codec.size(value)),
  write: (cursor, value) => {
    codNumber.u8.write(cursor, value === undefined ? 0 : 1);
    if (value !== undefined) codec.write(cursor, value);
  },
  read: cursor =>
    codNumber.u8.read(cursor) === 0 ? undefined : codec.read(cursor),
});

export const codOneOf = <
  const T extends readonly (string | number | boolean)[],
>(
  values: T,
  precision?: Precision
): BinaryCodec<T[number]> => {
  const cod =
    precision != null ? codUInt(precision) : uIntChoose(values.length);

  return {
    size: () => cod.size(0),
    write: (cursor, value) => {
      cod.write(cursor, values.indexOf(value));
    },
    read: cursor =>
      values[cod.read(cursor)] ?? raise(new RangeError("Unknown enum index")),
  };
};

/**
 * One of `codecs`, written as its index followed by the value. `variantOf`
 * gives the index of the codec that writes a value.
 */
export const codUnionOf = <const T extends CodecValue>(
  codecs: readonly BinaryCodec<T>[],
  variantOf: (value: T) => number
): BinaryCodec<T> => {
  const tag = uIntChoose(codecs.length - 1);
  const variant = (value: T) => {
    const index = variantOf(value);
    const codec =
      codecs[index] ?? raise(new TypeError("Value matches no union variant"));
    return { index, codec };
  };

  return {
    size: value => tag.size(codecs.length) + variant(value).codec.size(value),
    write: (cursor, value) => {
      const { index, codec } = variant(value);
      tag.write(cursor, index);
      codec.write(cursor, value);
    },
    read: cursor =>
      (
        codecs[tag.read(cursor)] ?? raise(new RangeError("Unknown union tag"))
      ).read(cursor),
  };
};

// The items, led by their count unless the length is fixed.
export const codArrayOf = <const T extends CodecValue>(
  codec: BinaryCodec<T>,
  lengthPrecision: Precision = "u32"
): BinaryCodec<T[]> => {
  const codLength = codUInt(lengthPrecision);

  return {
    size: values =>
      sumSizes(values, value => codec.size(value), codLength.size(0)),
    write: (cursor, values) => {
      codLength.write(cursor, values.length);

      for (const value of values) codec.write(cursor, value);
    },
    read: cursor => {
      const length = codLength.read(cursor);
      assertFits(cursor, length, "Array");

      return Array.from({ length }, () => codec.read(cursor));
    },
  };
};

// The items, led by their count unless the length is fixed.
export const codFixedArrayOf = <const T extends CodecValue>(
  codec: BinaryCodec<T>,
  fixedLength: number
): BinaryCodec<T[]> => ({
  size: values => sumSizes(values, value => codec.size(value)),
  write: (cursor, values) => {
    if (values.length !== fixedLength) {
      throw new Error(`Expected length ${fixedLength}, got ${values.length}`);
    }

    for (const value of values) codec.write(cursor, value);
  },
  read: cursor => {
    assertFits(cursor, fixedLength, "Array");

    return Array.from({ length: fixedLength }, () => codec.read(cursor));
  },
});

export const codTupleOf = <const T extends readonly CodecValue[]>(
  ...codecs: { [K in keyof T]: BinaryCodec<T[K]> }
): BinaryCodec<T> => ({
  size: values =>
    codecs.reduce((acc, codec, i) => acc + codec.size(values[i]), 0),
  write: (cursor, values) => {
    codecs.forEach((codec, i) => {
      codec.write(cursor, values[i]);
    });
  },
  read: cursor => codecs.map(codec => codec.read(cursor)) as unknown as T,
});

export const codSetOf = <const T extends CodecValue>(
  codec: BinaryCodec<T>,
  lengthPrecision: Precision = "u8"
): BinaryCodec<Set<T>> =>
  codTransform<T[], Set<T>>(
    codArrayOf(codec, lengthPrecision),
    items => new Set(items),
    set => [...set]
  );

export const codRecordOf = <
  const K extends string | number,
  const V extends CodecValue,
>(
  codKey: BinaryCodec<K>,
  codVal: BinaryCodec<V>,
  lengthPrecision: Precision = "u32"
): BinaryCodec<Record<K, V>> =>
  codTransform<[K, V][], Record<K, V>>(
    codArrayOf(codTupleOf<[K, V]>(codKey, codVal), lengthPrecision),
    entries => typedFromEntries<Record<K, V>>(entries),
    record => typedToEntries(record)
  );

export const codObjectOf = <
  const T extends { [K in keyof T]: CodecValue },
>(shape: {
  [K in keyof T]: BinaryCodec<T[K]>;
}): BinaryCodec<T> => {
  const fields = typedToEntries(shape);

  return {
    size: value => sumSizes(fields, ([key, codec]) => codec.size(value[key])),
    write: (cursor, value) => {
      for (const [key, codec] of fields) codec.write(cursor, value[key]);
    },
    read: cursor => {
      const result: Partial<T> = {};
      for (const [key, codec] of fields) {
        const value = codec.read(cursor);
        if (value !== undefined) result[key] = value;
      }
      return result as T;
    },
  };
};

export const codMapOf = <
  const K extends CodecValue,
  const V extends CodecValue,
>(
  codKey: BinaryCodec<K>,
  codVal: BinaryCodec<V>,
  lengthPrecision: Precision = "u32"
): BinaryCodec<Map<K, V>> =>
  codTransform<[K, V][], Map<K, V>>(
    codArrayOf(codTupleOf<[K, V]>(codKey, codVal), lengthPrecision),
    entries => new Map(entries),
    map => [...map]
  );
