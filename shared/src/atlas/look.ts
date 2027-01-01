// What is chosen for a composed sprite. The atlas says what there is to choose.
import { unsafeTag, type Tagged } from "niall-utils/core";

import {
  encMatch,
  encObjectOf,
  encPartialRecordOf,
  encString,
  encTagged,
  type EncodableType,
} from "../encoding/index.ts";

export type LookName = Tagged<string, "LookName">;
export type SlotName = Tagged<string, "SlotName">;
export type PartName = Tagged<string, "PartName">;
export type ColourName = Tagged<string, "ColourName">;

export const unsafeLookName = unsafeTag<LookName>();
export const unsafeSlotName = unsafeTag<SlotName>();
export const unsafePartName = unsafeTag<PartName>();
export const unsafeColourName = unsafeTag<ColourName>();

const encIdentifier = encMatch(/^[a-z][a-z\d_]{0,31}$/, "u8");
export const encLookName = encTagged<LookName>(encIdentifier);
export const encSlotName = encTagged<SlotName>(encIdentifier);
export const encPartName = encTagged<PartName>(encIdentifier);
export const encColourName = encTagged<ColourName>(encIdentifier);

export const encLook = encObjectOf({
  // The part in each slot.
  parts: encPartialRecordOf(encSlotName, encPartName),
  // Only those which were set. A bad one is passed over, not refused.
  colours: encPartialRecordOf(encColourName, encString("u8")),
});
export type Look = EncodableType<typeof encLook>;
