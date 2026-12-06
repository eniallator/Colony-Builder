import { isOneOf, type TypeFromGuard } from "deep-guards";
import {
  raise,
  tuple,
  type ReadonlyNonEmptyArray,
  type Tagged,
  type Untag,
} from "niall-utils/core";
import { pick, typedToEntries } from "niall-utils/data";

import type { Codec } from "../format.ts";

export interface Cursor {
  view: DataView;
  pos: number;
}

export type CodecValue = NonNullable<unknown> | undefined;

/** Fixed-layout binary codec. All multi-byte values are little-endian. */
export interface BinaryCodec<T extends CodecValue> extends Codec<
  T,
  Cursor,
  [cursor: Cursor],
  void
> {
  /** The number of bytes `write` takes for `value`. */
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

type DataViewNumber = Exclude<
  keyof {
    [K in keyof DataView as K extends `get${infer Num}` ? Num : never]: unknown;
  },
  "BigUint64" | "BigInt64"
>;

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

const U8_MAX = 2 ** 8 - 1;
const U16_MAX = 2 ** 16 - 1;
export const chooseUIntCod = (value: number): BinaryCodec<number> =>
  codNumber[value <= U8_MAX ? "u8" : value <= U16_MAX ? "u16" : "u32"];

export const codBoolean = codTransform(codNumber.u8, v => !!v, Number);

const PRECISIONS = tuple("u8", "u16", "u32");
export const isPrecision = isOneOf(...PRECISIONS);
/** Width of the unsigned integer used for a length prefix or run length. */
export type Precision = TypeFromGuard<typeof isPrecision>;

const PRECISION_CODECS: Record<Precision, BinaryCodec<number>> = pick(
  codNumber,
  ["u8", "u16", "u32"]
);

const precisionMax = (precision: Precision): number =>
  2 ** (8 * PRECISION_CODECS[precision].size(0)) - 1;

export const codUInt = (precision: Precision): BinaryCodec<number> => {
  const codec = PRECISION_CODECS[precision];
  const max = precisionMax(precision);

  return {
    size: value => codec.size(value),
    write: (cursor, value) => {
      if (value > max) {
        throw new RangeError(`Value ${value} exceeds ${precision} maximum`);
      }
      codec.write(cursor, value);
    },
    read: cursor => codec.read(cursor),
  };
};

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

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

/** A length prefix of the given precision followed by the UTF-8 bytes. */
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
  const T extends ReadonlyNonEmptyArray<string | number | boolean>,
>(
  values: T,
  precision?: Precision
): BinaryCodec<T[number]> => {
  const cod =
    precision != null ? codUInt(precision) : chooseUIntCod(values.length);

  return {
    size: () => cod.size(0),
    write: (cursor, value) => {
      cod.write(cursor, values.indexOf(value));
    },
    read: cursor =>
      values[cod.read(cursor)] ?? raise(new RangeError("Unknown enum index")),
  };
};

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

/**
 * One of `codecs`, written as its index followed by the value. `variantOf`
 * gives the index of the codec that writes a value.
 */
export const codUnionOf = <const T extends CodecValue>(
  codecs: readonly BinaryCodec<T>[],
  variantOf: (value: T) => number
): BinaryCodec<T> => {
  const tag = chooseUIntCod(codecs.length - 1);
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

export const codSetOf = <const T extends CodecValue>(
  codec: BinaryCodec<T>,
  lengthPrecision: Precision = "u8"
): BinaryCodec<Set<T>> => {
  const codLength = codUInt(lengthPrecision);

  return {
    size: values =>
      sumSizes(values, value => codec.size(value), codLength.size(0)),
    write: (cursor, values) => {
      codLength.write(cursor, values.size);
      for (const value of values) codec.write(cursor, value);
    },
    read: cursor => {
      const length = codLength.read(cursor);
      assertFits(cursor, length, "Set");
      const set = new Set<T>();
      for (let i = 0; i < length; i++) set.add(codec.read(cursor));
      return set;
    },
  };
};

const codArrayMode = codOneOf(["dynamic", "rle", "fixed", "fixedRle"]);

export interface ArrayOptions {
  fixedLength?: number;
  lengthPrecision?: Precision;
  runPrecision?: Precision;
}

export const codArrayOf = <const T extends CodecValue>(
  codec: BinaryCodec<T>,
  opts: ArrayOptions = {}
): BinaryCodec<T[]> => {
  const { fixedLength, lengthPrecision = "u32", runPrecision = "u8" } = opts;
  const codLength = codUInt(lengthPrecision);
  const codRun = codUInt(runPrecision);
  const maxRun = precisionMax(runPrecision);
  const isFixed = fixedLength != null;

  const modeOf = (rle: boolean): CodecType<typeof codArrayMode> =>
    isFixed ? (rle ? "fixedRle" : "fixed") : rle ? "rle" : "dynamic";

  const layout = (values: T[], rle: boolean) => {
    const units: [T, number][] = rle
      ? values.reduce<[T, number][]>((runs, value) => {
          const last = runs.at(-1);
          if (last?.[0] === value && last[1] < maxRun) last[1]++;
          else runs.push([value, 1]);
          return runs;
        }, [])
      : values.map(value => [value, 1]);

    const size =
      (isFixed ? 0 : codLength.size(0)) +
      sumSizes(
        units,
        ([value]) => (rle ? codRun.size(0) : 0) + codec.size(value)
      );

    return { rle, units, size };
  };

  const smallest = (values: T[]) => {
    const plain = layout(values, false);
    const runs = layout(values, true);

    return runs.size < plain.size ? runs : plain;
  };

  return {
    size: values => codArrayMode.size("dynamic") + smallest(values).size,
    write: (cursor, values) => {
      if (isFixed && values.length !== fixedLength) {
        throw new Error(`Expected length ${fixedLength}, got ${values.length}`);
      }

      const { rle, units } = smallest(values);
      codArrayMode.write(cursor, modeOf(rle));
      if (!isFixed) codLength.write(cursor, units.length);
      for (const [value, runLength] of units) {
        if (rle) codRun.write(cursor, runLength);
        codec.write(cursor, value);
      }
    },
    read: cursor => {
      const mode = codArrayMode.read(cursor);
      const rle = mode === "rle" || mode === "fixedRle";
      if (mode !== modeOf(rle)) {
        throw new RangeError(`Array mode ${mode} is not allowed here`);
      }

      const unitCount = fixedLength ?? codLength.read(cursor);
      if (!(isFixed && rle)) assertFits(cursor, unitCount, "Array");

      const values: T[] = [];
      for (
        let units = 0;
        isFixed ? values.length < unitCount : units < unitCount;
        units++
      ) {
        const runLength = rle ? codRun.read(cursor) : 1;
        if (isFixed && runLength > unitCount - values.length) {
          throw new RangeError("Run length exceeds remaining array length");
        }

        const value = codec.read(cursor);
        for (let i = 0; i < runLength; i++) values.push(value);
      }
      return values;
    },
  };
};

export const codEntries = <
  const K extends CodecValue,
  const V extends CodecValue,
>(
  codKey: BinaryCodec<K>,
  codVal: BinaryCodec<V>,
  lengthPrecision: Precision = "u32"
): BinaryCodec<[K, V][]> => {
  const codLength = codUInt(lengthPrecision);

  return {
    size: value =>
      sumSizes(
        value,
        ([key, val]) => codKey.size(key) + codVal.size(val),
        codLength.size(0)
      ),
    write: (cursor, value) => {
      codLength.write(cursor, value.length);
      value.forEach(([key, val]) => {
        codKey.write(cursor, key);
        codVal.write(cursor, val);
      });
    },
    read: cursor => {
      const entries: [K, V][] = [];
      const length = codLength.read(cursor);
      assertFits(cursor, length, "Entries");
      for (let i = 0; i < length; i++) {
        entries.push([codKey.read(cursor), codVal.read(cursor)]);
      }
      return entries;
    },
  };
};

export const codRecordOf = <
  const K extends string | number,
  const V extends CodecValue,
>(
  codKey: BinaryCodec<K>,
  codVal: BinaryCodec<V>,
  lengthPrecision: Precision = "u32"
): BinaryCodec<Record<K, V>> => {
  const codLength = codUInt(lengthPrecision);

  return {
    size: value =>
      sumSizes(
        typedToEntries(value),
        ([key, val]) => codKey.size(key) + codVal.size(val),
        codLength.size(0)
      ),
    write: (cursor, value) => {
      const entries = typedToEntries(value);
      codLength.write(cursor, entries.length);
      entries.forEach(([key, val]) => {
        codKey.write(cursor, key);
        codVal.write(cursor, val);
      });
    },
    read: cursor => {
      const rec: Partial<Record<K, V>> = {};
      const length = codLength.read(cursor);
      assertFits(cursor, length, "Record");
      for (let i = 0; i < length; i++) {
        rec[codKey.read(cursor)] = codVal.read(cursor);
      }
      return rec as Record<K, V>;
    },
  };
};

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
): BinaryCodec<Map<K, V>> => {
  const codLength = codUInt(lengthPrecision);

  return {
    size: value =>
      sumSizes(
        value,
        ([key, val]) => codKey.size(key) + codVal.size(val),
        codLength.size(0)
      ),
    write: (cursor, value) => {
      codLength.write(cursor, value.size);
      value.forEach((val, key) => {
        codKey.write(cursor, key);
        codVal.write(cursor, val);
      });
    },
    read: cursor => {
      const map = new Map<K, V>();
      const length = codLength.read(cursor);
      assertFits(cursor, length, "Map");
      for (let i = 0; i < length; i++) {
        map.set(codKey.read(cursor), codVal.read(cursor));
      }
      return map;
    },
  };
};
