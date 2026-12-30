import { globSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  defineConfig,
  type TestProjectInlineConfiguration,
} from "vitest/config";
import { parseCLI, type VitestEnvironment } from "vitest/node";

type ProjectOptions = Omit<
  NonNullable<TestProjectInlineConfiguration["test"]>,
  "setupFiles"
> & {
  name: string;
  setupFiles?: string[];
};

// Every project is inline so it inherits this file's options (notably
// `watch: false`). A project loaded from its own config file doesn't, and falls
// back to vitest's default of watching whenever the terminal is interactive.
const SETUP_FILE = fileURLToPath(new URL("vitest.setup.ts", import.meta.url));

const project = ({
  name,
  root = name,
  setupFiles = [],
  ...options
}: ProjectOptions): TestProjectInlineConfiguration => ({
  test: { name, root, setupFiles: [SETUP_FILE, ...setupFiles], ...options },
});

const ISOMORPHIC_ENVIRONMENTS: VitestEnvironment[] = ["node", "jsdom"];

// `shared` and `server-core` run on both sides (Node server, browser worker),
// so their tests run in both environments.
const isomorphicProjects = (name: string) =>
  ISOMORPHIC_ENVIRONMENTS.map(environment =>
    project({ name: `${name}:${environment}`, root: name, environment })
  );

const slashed = (path: string) => path.replaceAll("\\", "/");

// What this run is narrowed to, if anything.
const filters = parseCLI(["vitest", ...process.argv.slice(2)]).filter.map(
  filter => slashed(filter).replace(/:\d+$/, "").replace(/\/$/, "")
);

const sourcesIn = (folder: string) =>
  /\/(src|worker)(\/|$)/.test(folder)
    ? `${folder}/**/*.ts`
    : `${folder}/{src,worker}/**/*.ts`;

// The source a filter's tests cover: all of a folder's, or else what sits beside
// each test file it matches.
const coveredBy = (filter: string): string[] =>
  statSync(filter, { throwIfNoEntry: false })?.isDirectory() === true
    ? [sourcesIn(filter)]
    : globSync("*/{src,worker}/**/*.test.ts")
        .map(slashed)
        .filter(test => test.includes(filter))
        .map(test => test.replace(/\.test\.ts$/, ".ts"));

// Coverage is held to what the run is narrowed to, or else to every workspace.
const coverageInclude =
  filters.length > 0 ? filters.flatMap(coveredBy) : [sourcesIn("*")];

export default defineConfig({
  test: {
    watch: false,
    isolate: true,
    passWithNoTests: true,
    projects: [
      project({
        name: "client",
        environment: "jsdom",
        setupFiles: ["vitest-canvas-mock"],
      }),
      project({ name: "server-node", environment: "node" }),
      project({ name: "server-dispatch", environment: "node" }),
      ...isomorphicProjects("server-core"),
      ...isomorphicProjects("shared"),
    ],
    coverage: {
      enabled: true,
      reporter: ["text-summary"],
      include: coverageInclude,
      // What is only set from outside is as good as constants.
      exclude: ["**/*.test.ts", "**/*.d.ts", "**/src/env.ts"],
      thresholds: {
        statements: 100,
        functions: 100,
        branches: 100,
        lines: 100,
        perFile: true,
        autoUpdate: true,
      },
    },
  },
});
