import { statSync } from "node:fs";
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

// The folders this run is narrowed to, if any.
const folders = parseCLI(["vitest", ...process.argv.slice(2)])
  .filter.filter(
    path => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
  )
  .map(path => path.replaceAll("\\", "/").replace(/\/$/, ""));

// Coverage is held to the source of those folders, or else of every workspace.
const coverageInclude = (folders.length > 0 ? folders : ["*"]).map(folder =>
  /\/(src|worker)(\/|$)/.test(folder)
    ? `${folder}/**/*.ts`
    : `${folder}/{src,worker}/**/*.ts`
);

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
      ...isomorphicProjects("server-core"),
      ...isomorphicProjects("shared"),
    ],
    coverage: {
      enabled: true,
      reporter: ["text-summary"],
      include: coverageInclude,
      exclude: ["**/*.test.ts", "**/*.d.ts"],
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
