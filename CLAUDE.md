# Colony-Builder

Colony builder. TypeScript, webpack, pnpm.

## Commands

`pnpm findissues` (typecheck + oxlint + prettier check), `pnpm test` (vitest), `pnpm build`, `pnpm watch`, `pnpm start`, `pnpm lib-docs` (see below), `pnpm atlas` / `pnpm atlas:check` (textures, see below). Don't start the watcher, `pnpm start` or any server; ask the user to run it.

## Code style

- Never couple code or tests to an ordering unless that ordering is explicit and intentional. Reordering anything else must not change behaviour or break a test.
- Prettier: double quotes, `arrowParens: avoid`, `trailingComma: es5`, sorted imports. Run `pnpm format` rather than hand-formatting.
- Relative imports include the `.ts` extension.
- Oxlint is type-aware and strict: no `any`, no non-null `!`, `consistent-type-imports` (use `import type`), no unnecessary conditions. Prefix intentionally unused args with `_`.
- Prefer expressions and small pure helpers over classes. Go for elegance/perfectionism.
- Always value the existing code's functionality over implementing something again. Before writing a helper, search the codebase (graph tools) for one that already does the job, and reuse or extend it instead of adding a near-duplicate.

## Comments

- Keep a comment general and short. Say what the code is for, nothing more. Never put an example in one, except in a JSDoc or Scaladoc comment, where an example specific to the function, method or class it documents is fine.
- Scope a comment to the block it sits on. It describes that block only, never the history of the code or what lies elsewhere.

## Libraries - prefer these over hand-rolled code

### Where the API lives

This file deliberately does not list what each library exports, because that goes stale. Read it from the generated reference instead:

- `.claude/lib-docs/<package>.md` - one file per library: version, import paths, and every type declaration (signatures and doc comments). Generated from the installed `node_modules` by `scripts/lib-docs.ts` on `pnpm install` (`postinstall`), or on demand with `pnpm lib-docs`. Gitignored. Packages with scoped names use `__` in place of `/`.
- The allowlist is the `claudeLibDocs` array in `package.json`. Add a dependency's name there to get it documented.
- `node_modules/<package>/README.md` has usage prose and examples. READMEs can be wrong or stale; the declarations are the source of truth.
- If `.claude/lib-docs/` is missing or looks out of date, run `pnpm lib-docs` first.

**Before writing any utility, maths or guard by hand, search the relevant `lib-docs` file for an existing one.** Some of these files are large (niall-utils is the biggest), so search them by name and read the matching section instead of loading the whole file. `node_modules` is not in the codebase graph, so use Read/Grep on these files.

### vectyped (functional API)

Use for all 2D/3D maths: positions, directions, bounds, colours-as-tuples. Import `vector` from `vectyped/functional`; never use the `Vector` class (`vectyped/classes`).

- Vectors are plain readonly tuples, never objects. Positions are `Pos` (`shared/src/geometry/pos.ts`); `RegionPos`, `TilePos` and `SubTilePos` are tagged variants, made only by the `unsafe*` casters and the converters in `shared/src/world/space`.
- Every operation returns a new tuple and never mutates. Operands may be a number or another tuple.
- Each operation works data-first (`vector.add(a, b)`) or data-last (`vector.add(b)(a)`), so chain them with niall-utils `pipe`: `pipe(pos, vector.sub(origin), vector.floor)`. `vector.inBounds(pos, size, origin)` needs the explicit origin (`0` for none) in data-first form; the lower bound is inclusive and the upper exclusive.
- Prefer the built-in operations (distance, dot product, angle, bounds checks, equality, clamp, round) over manual maths. `vector.rotate` takes radians, so it is not for exact quarter turns.
- Do not take a tuple apart to use its components one at a time when a `vector.*` operation or the tuple itself will do. Destructure only when the axes mean different things.
- Spread a tuple into calls that take separate numbers (`ctx.translate(...pos)`).
- Index to position and back: `idxToPos(idx, width)` and `posToIdx(pos, width)` (row-major), both usable data-first or data-last.

### niall-utils

Use for DOM, functional and data helpers: element lookup and typed listeners instead of raw `querySelector` plus null checks, `raise` for throwing in expression position, `attempt` instead of try/catch blocks, `pipe` / `Option` / typed object helpers instead of ad-hoc chains, plus maths, colour, animation-sequence and timing helpers. Always import from the specific subpath (`niall-utils/core`, `/data`, `/ui`, `/math`, `/functional`, ...), never from the bare `niall-utils` root; the `Import paths` line and per-file headings in its lib-docs file show which subpath holds each export.

### seriform

Defines the config UI and syncs it to the URL query string, so settings are shareable.

- Build the config with `createParsers({ "kebab-id": someParser({...}) })`. The `Config` type is derived from it, so never write it by hand.
- Parser kinds: value parsers, collection parsers (table / list / group), content elements (no value), and conditional parsers (`when` / `unless` / `ifParser`) driven by `equals` / `satisfies` / `derived`. Conditional paths are type-checked.
- Read values through the `SeriForm` instance (`getValue`, `getAllValues`, `addListener`). Don't read the DOM inputs directly.

### deep-guards

Runtime type guards for `unknown` data (parsed JSON, network messages, `localStorage`). Prefer these over `as` casts.

- Derive the static type from a guard instead of declaring it twice.
- Build guards once at module level and reuse them; some precompute their checks.
- Check the object guard's behaviour for empty objects and extra keys in its declarations before relying on it.

### method-monitor

Lightweight profiling of methods and functions. Use it when asked about performance, not by default.

- Its README's quick example imports from `@web-art/profile`; the real package name is `method-monitor`.
- Patching an object mutates its methods in place.

## Art and textures

- All textures are one 16×16 pixel-art atlas generated by `pnpm atlas` (also run on `pnpm install`). The output (`client/public/textures/`, `art/palette.*`) is gitignored; never hand-edit it.
- Colours live in `scripts/atlas/palette.ts`; sprite definitions live in `scripts/atlas/sprites/` (one file per category). Don't hard-code hex values in sprite files.
- The client loads it lazily in `client/src/render/atlas.ts` (`getAtlas()`; the renderer skips drawing until it arrives). Terrain is drawn in one `fill` per distinct tile look using repeating patterns (`client/src/render/system/world/render-tiles.ts`); below 8px per tile (zoom 1–2) sprites draw as their flat `colour` from `atlas.json`.
- Facts about the art (animation timing, where a sprite rests on the ground, ...) live in `atlas.json` as sprite metadata (`frameSec`, `stepPx`, `ground`), set where the sprite is defined. Never hard-code them as constants in `client/src`.
- `pnpm atlas:check` fails if any tile, item or entity type in the game has no sprite, or if two colours which can appear side by side when zoomed out contrast too little (`scripts/atlas/contrast.ts`). Run it after adding game content or changing art.
- Art rules (theme, palette roles, lighting, shape language, naming contract, recipes for adding sprites) are in `art/STYLE_GUIDE.md`. Read it before drawing or changing any sprite.

## Tooling

- Tests: vitest with jsdom. Put `*.test.ts` next to the code.
- Tests hardcode a specific value (a tile, structure type, item id, constant, number) only when that value is what the test is about. Otherwise use the least-coupled value that makes the test work, e.g. an exported constant instead of its number, so changing game content doesn't break unrelated tests. Prefer dummy data and structures built for the test over real game content.
- Where a test needs a value with some property, select it by that property, never by its position, so that any match is valid.
- A test file tests only what its sibling implementation file does, never the specifics of another file, and couples to other modules and external APIs as little as possible, so a change elsewhere rarely forces a fix in an unrelated test file. Mock the sibling modules the file calls (`vi.mock(import("..."), async importOriginal => ({ ...(await importOriginal()), fn: vi.fn() }))` for one function of a module) and assert how they are called, not what they do. Build entities with `world.entities.spawn({ ... })` and only the components the code reads, not with `createPlayer`, `createPile`, `createSite` and the like (client render and input tests may still use the creators as entity fixtures). An assertion about another module's behaviour belongs in that module's own test file. Fixtures shared by several test files go in `shared/testing`, exported from its `index.ts` (`@colony-builder/shared/testing`, or `#test/*` inside `shared`), never beside one consumer. `pnpm test` enforces 100% coverage per file, so moving tests between files must keep every branch of the implementation covered.
- Build: vite (`client/vite.config.ts`) builds `client/src` to `client/public/bundle.js` and the game worker to `game-worker.js`, beside the static `index.html`. The target comes from `browserslist` in the root `package.json`. `pnpm watch` rebuilds on change; `pnpm start` runs `vite preview` over `client/public` and the game server, and `pnpm start --host` opens the page to the network.
- Node >= 25.4 (TypeScript 7, native type stripping for `node src/...ts`).
