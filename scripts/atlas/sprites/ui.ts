// Interface boxes. Each is a 16x16 outlined box meant to be 9-sliced by CSS
// `border-image` (3px corners, stretched edges and centre), so one tile makes a
// panel or button of any size. The client cuts them out of the atlas at runtime
// (client/src/ui/ui-textures.ts) and exposes them as `--ui-<name>` variables.

import type { Pos } from "../../../shared/src/geometry/pos.ts";
import { blank, fromAscii, put, roundBox } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { still } from "./define.ts";

const CORNERS: Pos[] = [
  [0, 0],
  [15, 0],
  [0, 15],
  [15, 15],
];

const box = ({ fill, hi, lo }: { fill: string; hi: string; lo: string }) => {
  const s = blank();
  roundBox(s, [0, 0], [16, 16], {
    fillC: fill,
    hi,
    lo,
    outline: PALETTE.outline,
  });
  // `roundBox` leaves the corner pixels out. Drawn at 2x each is a visible 2x2
  // notch, so UI boxes fill them with the outline instead.
  for (const corner of CORNERS) put(s, corner, PALETTE.outline);
  return s;
};

const {
  panel,
  button,
  buttonHover,
  buttonDisabled,
  buttonDanger,
  buttonDangerHover,
} = PALETTE.ui;

const BLANK_ROW = ".".repeat(16);

// Icons: button glyphs. They sit in the middle 12px of the tile (the CSS crops
// to it), so `icon` pads the rows to 16. O outline, t light, m shade.
const blankRows = (count: number) =>
  Array.from({ length: count }, () => BLANK_ROW);
const icon = (name: string, rows: readonly string[]) => {
  const top = Math.floor((16 - rows.length) / 2);
  return still(
    `ui_icon_${name}`,
    fromAscii(
      [...blankRows(top), ...rows, ...blankRows(16 - top - rows.length)],
      {
        O: PALETTE.outline,
        t: PALETTE.ui.text,
        m: panel.hi,
      }
    )
  );
};

export const ui = [
  // An arrow to the left: go back.
  icon("back", [
    "......tt........",
    ".....ttt........",
    "....tttt........",
    "...ttttttttttt..",
    "..tttttttttttt..",
    "..tttttttttttt..",
    "...ttttttttttt..",
    "....tttt........",
    ".....ttt........",
    "......tt........",
  ]),
  // Sliders: settings.
  icon("settings", [
    "....ttt.........",
    "..tttttttttttt..",
    "..tttttttttttt..",
    "....ttt.........",
    ".........ttt....",
    "..tttttttttttt..",
    "..tttttttttttt..",
    ".........ttt....",
    "....ttt.........",
    "..tttttttttttt..",
    "..tttttttttttt..",
    "....ttt.........",
  ]),
  // One person in front of another: who is in the room.
  icon("players", [
    "................",
    ".........mmm....",
    "........mmmmm...",
    "....ttt.mmmmm...",
    "...ttttt.mmm....",
    "...ttttt........",
    "....ttt.mmmmm...",
    "........mmmmmm..",
    "...tttttt.mmmm..",
    "..tttttttt.mmm..",
    "..tttttttt.mmm..",
    "..tttttttt.mmm..",
  ]),
  // A lidded bin: delete.
  icon("trash", [
    "......tttt......",
    "...tttttttttt...",
    "...tttttttttt...",
    "................",
    "....tttttttt....",
    "....tt.tt.tt....",
    "....tt.tt.tt....",
    "....tt.tt.tt....",
    "....tt.tt.tt....",
    "....tt.tt.tt....",
    "....tttttttt....",
  ]),
  // A tick: confirm.
  icon("tick", [
    "............tt..",
    "...........ttt..",
    "..........ttt...",
    ".........ttt....",
    "..tt....ttt.....",
    "..ttt..ttt......",
    "...tttttt.......",
    "....tttt........",
    ".....tt.........",
  ]),
  // A cross: remove someone.
  icon("cross", [
    "...tt......tt...",
    "...ttt....ttt...",
    "....ttt..ttt....",
    ".....tttttt.....",
    "......tttt......",
    "......tttt......",
    ".....tttttt.....",
    "....ttt..ttt....",
    "...ttt....ttt...",
    "...tt......tt...",
  ]),
  // One sheet in front of another: copy.
  icon("copy", [
    ".....mmmmmmm....",
    ".....m.....m....",
    ".....m.....m....",
    "..ttttttt..m....",
    "..t.....t..m....",
    "..t.....t..m....",
    "..t.....t..m....",
    "..t.....tmmm....",
    "..t.....t.......",
    "..t.....t.......",
    "..ttttttt.......",
  ]),
  // A padlock, shut: locked.
  icon("lock", [
    "......tttt......",
    ".....tt..tt.....",
    ".....tt..tt.....",
    ".....tt..tt.....",
    "...tttttttttt...",
    "...t........t...",
    "...t...tt...t...",
    "...t...tt...t...",
    "...t........t...",
    "...tttttttttt...",
  ]),
  // The same, open: unlocked.
  icon("unlock", [
    "......tttt......",
    ".....tt..tt.....",
    ".....tt..tt.....",
    ".....tt.........",
    "...tttttttttt...",
    "...t........t...",
    "...t...tt...t...",
    "...t...tt...t...",
    "...t........t...",
    "...tttttttttt...",
  ]),
  // A curved arrow onwards: share.
  icon("share", [
    ".........t......",
    ".........tt.....",
    ".....ttttttt....",
    "...tttttttttt...",
    "..tttttttttt....",
    "..ttt....tt.....",
    "..tt.....t......",
    "..tt............",
    "..tt............",
  ]),
  // An arrow down onto the ground: drop an item.
  icon("drop", [
    ".......tt.......",
    ".......tt.......",
    ".......tt.......",
    "...tttttttttt...",
    "....tttttttt....",
    ".....tttttt.....",
    "......tttt......",
    ".......tt.......",
    "................",
    "...tttttttttt...",
  ]),
  // A sight: pick a spot.
  icon("reticle", [
    ".......tt.......",
    ".....tttttt.....",
    "....t..tt..t....",
    "...t........t...",
    "...t........t...",
    "..ttt..tt..ttt..",
    "..ttt..tt..ttt..",
    "...t........t...",
    "...t........t...",
    "....t..tt..t....",
    ".....tttttt.....",
    ".......tt.......",
  ]),
  // A robot's task modes. Rest, a pause:
  icon("rest", [
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
    "....ttt..ttt....",
  ]),
  // Once, on to an end:
  icon("once", [
    "...t.......tt...",
    "...tt......tt...",
    "...ttt.....tt...",
    "...tttt....tt...",
    "...ttttt...tt...",
    "...ttttt...tt...",
    "...tttt....tt...",
    "...ttt.....tt...",
    "...tt......tt...",
    "...t.......tt...",
  ]),
  // Loop, round and round:
  icon("loop", [
    "........t.......",
    "........tt......",
    "....ttttttt.....",
    "...tttttttt.t...",
    "..tt....tt..tt..",
    "..tt....t...tt..",
    "..tt...t....tt..",
    "..tt..tt....tt..",
    "...t.tttttttt...",
    ".....ttttttt....",
    "......tt........",
    ".......t........",
  ]),
  still("ui_panel", box(panel)),
  still("ui_button_disabled", box(buttonDisabled)),
  still("ui_button", box(button)),
  still("ui_button_hover", box(buttonHover)),
  // Pressed: the lighting is flipped so the button looks pushed in.
  still("ui_button_down", box({ ...button, hi: button.lo, lo: button.hi })),
  // The same, for what can't be undone.
  still("ui_button_danger", box(buttonDanger)),
  still("ui_button_danger_hover", box(buttonDangerHover)),
  still(
    "ui_button_danger_down",
    box({ ...buttonDanger, hi: buttonDanger.lo, lo: buttonDanger.hi })
  ),
];
