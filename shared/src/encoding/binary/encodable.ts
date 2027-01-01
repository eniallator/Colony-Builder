import {
  isArrayOf,
  isBoolean,
  isExact,
  isExactObjectOf,
  isInteger,
  isNumber,
  isOneOf,
  isOptional,
  isRecordOf,
  isString,
  isTupleOf,
  isUndefined,
  type Guard,
} from "deep-guards";
import {
  attempt,
  type NonEmptyArray,
  type ReadonlyNonEmptyArray,
  type Tagged,
  type Untag,
} from "niall-utils/core";
import { mapObject } from "niall-utils/data";

import type { Encodable } from "../format.ts";
import {
  codArrayOf,
  codBoolean,
  codExact,
  codFixedArrayOf,
  codMapOf,
  codNumber,
  codObjectOf,
  codOneOf,
  codOptional,
  codRecordOf,
  codSetOf,
  codStringOf,
  codTransform,
  codTupleOf,
  codUnionOf,
  codUuid,
  uIntChoose,
  type BinaryCodec,
  type CodecValue,
  type NumberCodec,
  type Precision,
} from "./codec.ts";

// oxlint-disable-next-line typescript/no-explicit-any
export type BinaryEncodable<T extends CodecValue = any> = Encodable<
  T,
  BinaryCodec<T>,
  Uint8Array<ArrayBuffer>,
  Uint8Array
>;

export type EncodableType<E extends BinaryEncodable> =
  E extends BinaryEncodable<infer T> ? T : never;

type Primitive = string | number | bigint | boolean | symbol | null | undefined;

// `T` as a single object type, which an intersection is not.
type Flat<T> = { [K in keyof T]: T[K] };

// Tagged primitives are `primitive & object`, so they must be kept whole
// before the object branch maps them.
type DeepWritable<T> = T extends Primitive
  ? T
  : T extends (...args: never[]) => unknown
    ? T
    : T extends Map<infer K, infer V>
      ? Map<DeepWritable<K>, DeepWritable<V>>
      : T extends Set<infer U>
        ? Set<DeepWritable<U>>
        : T extends readonly unknown[]
          ? // A tuple stays readonly, as a position does, and an array stays as it is.
            { [K in keyof T]: DeepWritable<T[K]> }
          : T extends object
            ? { -readonly [K in keyof T]: DeepWritable<T[K]> }
            : T;

export type EncodableWritableType<E extends BinaryEncodable> = DeepWritable<
  EncodableType<E>
>;

// `T` with every value, however deeply it is held, free to be left out.
export type DeepPartial<T> = T extends Primitive
  ? T
  : T extends (...args: never[]) => unknown
    ? T
    : T extends Map<infer K, infer V>
      ? Map<K, DeepPartial<V>>
      : T extends Set<infer U>
        ? Set<DeepPartial<U>>
        : T extends object
          ? { [K in keyof T]?: DeepPartial<T[K]> }
          : T;

export const binaryEncodable = <const T extends CodecValue>(
  guard: Guard<T>,
  codec: BinaryCodec<T>
): BinaryEncodable<T> => ({
  guard,
  codec,
  encode: value => {
    const buffer = new ArrayBuffer(codec.size(value));
    codec.write({ view: new DataView(buffer), pos: 0 }, value);
    return new Uint8Array(buffer);
  },
  decode: enc => {
    const cursor = {
      view: new DataView(enc.buffer, enc.byteOffset, enc.byteLength),
      pos: 0,
    };
    const decoded = attempt((): unknown => codec.read(cursor));
    return cursor.pos === enc.byteLength && guard(decoded)
      ? decoded
      : undefined;
  },
});

export const encBoolean = binaryEncodable(isBoolean, codBoolean);

export const isIntegerIn =
  (min: number, max: number): Guard<number> =>
  (value): value is number =>
    isInteger(value) && value >= min && value <= max;
const isSignedInt = (bits: number) =>
  isIntegerIn(-(2 ** (bits - 1)), 2 ** (bits - 1) - 1);
const isUnsignedInt = (bits: number) => isIntegerIn(0, 2 ** bits - 1);
const isFiniteNumber: Guard<number> = (value): value is number =>
  isNumber(value) && Number.isFinite(value);

const numberGuards: Record<NumberCodec, Guard<number>> = {
  i8: isSignedInt(8),
  i16: isSignedInt(16),
  i32: isSignedInt(32),
  u8: isUnsignedInt(8),
  u16: isUnsignedInt(16),
  u32: isUnsignedInt(32),
  f16: isFiniteNumber,
  f32: isFiniteNumber,
  f64: isFiniteNumber,
};

export const encNumber: {
  (type: NumberCodec): BinaryEncodable<number>;
  (type: "uChoose", value: number): BinaryEncodable<number>;
} = (type: NumberCodec | "uChoose", value?: number): BinaryEncodable<number> =>
  type === "uChoose"
    ? binaryEncodable(
        isIntegerIn(0, value as number),
        uIntChoose(value as number)
      )
    : binaryEncodable(numberGuards[type], codNumber[type]);

export const encFloat = encNumber("f64");

export const encCount = encNumber("u32");

export const encU32AtLeast = (min: number): BinaryEncodable<number> =>
  binaryEncodable(isIntegerIn(min, 2 ** 32 - 1), codNumber.u32);

// UTF-8 text, led by its length in bytes.
export const encString = (
  lengthPrecision?: Precision
): BinaryEncodable<string> =>
  binaryEncodable(isString, codStringOf(lengthPrecision));

// Text which `pattern` finds a match in.
export const encMatch = (
  pattern: RegExp,
  lengthPrecision?: Precision
): BinaryEncodable<string> =>
  binaryEncodable(
    (value): value is string => isString(value) && pattern.test(value),
    codStringOf(lengthPrecision)
  );

// What something is called.
export const encName = encString("u8");

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;

// A UUID in lower case.
export const encUuid = binaryEncodable(
  (value): value is string => isString(value) && UUID.test(value),
  codUuid
);

export const encTransform = <
  const B extends CodecValue,
  const A extends CodecValue,
>(
  enc: BinaryEncodable<B>,
  guard: Guard<A>,
  decode: (stored: B) => A,
  encode: (value: A) => B
): BinaryEncodable<A> =>
  binaryEncodable(guard, codTransform(enc.codec, decode, encode));

export const encTagged = <T extends Tagged<CodecValue, string>>(
  enc: BinaryEncodable<Untag<T>>
): BinaryEncodable<T> => enc as unknown as BinaryEncodable<T>;

export const encExact = <const T extends string | number | boolean>(
  value: T
): BinaryEncodable<T> => binaryEncodable(isExact(value), codExact(value));

type IsOptional = { readonly optional: true };

export type OptionalEncodable<T extends CodecValue = CodecValue> =
  BinaryEncodable<T | undefined> & IsOptional;

export const encOptional = <const T extends CodecValue>(
  inner: BinaryEncodable<T>
): OptionalEncodable<T> => ({
  ...binaryEncodable(isOptional(inner.guard), codOptional(inner.codec)),
  optional: true,
});

export const encUndefined: OptionalEncodable<undefined> = {
  ...encTransform(
    encExact(true),
    isOptional(isUndefined),
    () => undefined,
    () => true
  ),
  optional: true,
};

export const encOneOf = <
  const T extends readonly (string | number | boolean)[],
>(
  values: T,
  precision?: Precision
): BinaryEncodable<T[number]> =>
  binaryEncodable(isOneOf(...values), codOneOf(values, precision));

// What the encodings in `E` encode, with the optional ones at the end optional.
type EncodedTuple<E extends readonly BinaryEncodable[]> = E extends readonly [
  ...infer Head extends readonly BinaryEncodable[],
  infer Last extends BinaryEncodable,
]
  ? Last extends IsOptional
    ? [...EncodedTuple<Head>, EncodableType<Last>?]
    : { [K in keyof E]: EncodableType<E[K]> }
  : [];

export const encTupleOf = <
  const E extends ReadonlyNonEmptyArray<BinaryEncodable>,
>(
  ...inners: E
): BinaryEncodable<EncodedTuple<E>> =>
  binaryEncodable(
    isTupleOf(
      ...(inners.map(enc => enc.guard) as NonEmptyArray<Guard<unknown>>)
    ) as unknown as Guard<EncodedTuple<E>>,
    codTupleOf<NonEmptyArray<CodecValue>>(
      ...(inners.map(({ codec }) => codec) as NonEmptyArray<
        BinaryCodec<CodecValue>
      >)
    ) as unknown as BinaryCodec<EncodedTuple<E>>
  );

export const encSetOf = <const T extends CodecValue>(
  inner: BinaryEncodable<T>,
  lengthPrecision?: Precision
): BinaryEncodable<Set<T>> =>
  binaryEncodable(
    (value): value is Set<T> =>
      value instanceof Set && value.values().every(item => inner.guard(item)),
    codSetOf(inner.codec, lengthPrecision)
  );

export const encFixedArrayOf = <const T extends CodecValue>(
  inner: BinaryEncodable<T>,
  fixedLength: number
): BinaryEncodable<T[]> => {
  const isItems = isArrayOf(inner.guard);

  return binaryEncodable(
    (value): value is T[] => isItems(value) && value.length === fixedLength,
    codFixedArrayOf(inner.codec, fixedLength)
  );
};

export const encArrayOf = <const T extends CodecValue>(
  inner: BinaryEncodable<T>,
  lengthPrecision?: Precision
): BinaryEncodable<T[]> =>
  binaryEncodable(
    isArrayOf(inner.guard),
    codArrayOf(inner.codec, lengthPrecision)
  );

export const encNonEmptyArray = <const T extends CodecValue>(
  inner: BinaryEncodable<T>,
  lengthPrecision?: Precision
): BinaryEncodable<NonEmptyArray<T>> => {
  const isItems = isArrayOf(inner.guard);

  return encTransform(
    encArrayOf(inner, lengthPrecision),
    (value): value is NonEmptyArray<T> => isItems(value) && value.length > 0,
    a => a as NonEmptyArray<T>,
    v => v
  );
};

export const encRecordOf = <
  const K extends string | number,
  const V extends CodecValue,
>(
  encKey: BinaryEncodable<K>,
  encVal: BinaryEncodable<V>
): BinaryEncodable<Record<K, V>> =>
  binaryEncodable(
    isRecordOf(encKey.guard, encVal.guard),
    codRecordOf(encKey.codec, encVal.codec)
  );

/** A record which need not name every key. */
export const encPartialRecordOf = <
  const K extends string | number,
  const V extends CodecValue,
>(
  encKey: BinaryEncodable<K>,
  encVal: BinaryEncodable<V>
): BinaryEncodable<Partial<Record<K, V>>> =>
  binaryEncodable(
    isRecordOf(encKey.guard, encVal.guard),
    codRecordOf(encKey.codec, encVal.codec) as BinaryCodec<
      Partial<Record<K, V>>
    >
  );

// What the encodings in `S` encode, with the optional ones optional fields.
type EncodedObject<S extends Record<string, BinaryEncodable>> = Flat<
  {
    -readonly [
      K in keyof S as S[K] extends IsOptional ? never : K
    ]: EncodableType<S[K]>;
  } & {
    -readonly [
      K in keyof S as S[K] extends IsOptional ? K : never
    ]?: EncodableType<S[K]>;
  }
>;

export const encObjectOf = <const S extends Record<string, BinaryEncodable>>(
  shape: S
): BinaryEncodable<EncodedObject<S>> =>
  binaryEncodable(
    isExactObjectOf(
      mapObject<S, Record<string, Guard<unknown>>>(
        shape,
        ([key, { guard }]) => [String(key), guard]
      )
    ) as Guard<EncodedObject<S>>,
    codObjectOf(
      mapObject<S, Record<string, BinaryCodec<CodecValue>>>(
        shape,
        ([key, { codec }]) => [String(key), codec]
      )
    ) as unknown as BinaryCodec<EncodedObject<S>>
  );

export const encMapOf = <
  const K extends CodecValue,
  const V extends CodecValue,
>(
  encKey: BinaryEncodable<K>,
  encVal: BinaryEncodable<V>
): BinaryEncodable<Map<K, V>> =>
  binaryEncodable(
    (value): value is Map<K, V> =>
      value instanceof Map &&
      value
        .entries()
        .every(([key, val]) => encKey.guard(key) && encVal.guard(val)),
    codMapOf(encKey.codec, encVal.codec)
  );

export const encUnionOf = <const T extends readonly CodecValue[]>(
  ...encs: { [K in keyof T]: BinaryEncodable<T[K]> }
): BinaryEncodable<T[number]> =>
  binaryEncodable(
    (value): value is T[number] => encs.some(({ guard }) => guard(value)),
    codUnionOf(
      encs.map(({ codec }) => codec),
      value => encs.findIndex(({ guard }) => guard(value))
    )
  );
