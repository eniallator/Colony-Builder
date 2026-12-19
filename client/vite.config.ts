import browserSync from "browser-sync";
import { defineConfig } from "vite";

import pkg from "../package.json" with { type: "json" };

// Vite takes the targets as `chrome100`, where browserslist writes `chrome 100`.
const target = pkg.browserslist.map(query => query.replace(" ", ""));

// The page is `public/index.html`, which loads the bundle built beside it. So
// the build goes into `public`, and `vite preview` serves that.
let serving = false;

export default defineConfig(({ mode }) => ({
  plugins: [
    {
      // Serves the build once, reloading pages as it changes, for as long as it
      // is being watched.
      name: "serve-while-watching",
      apply: "build",
      buildStart() {
        if (!this.meta.watchMode || serving) return;
        serving = true;
        browserSync.create().init({
          server: "public",
          port: 3000,
          files: [
            "public/index.html",
            "public/styles.css",
            "public/*.js",
            "public/textures/**",
          ],
          notify: false,
          open: false,
          // Each browser is a player of its own, so nothing is mirrored.
          ghostMode: false,
        });
      },
    },
  ],
  // Relative URLs, so the build works from wherever it is hosted.
  base: "./",
  // Nothing is copied: `public` is where the build goes.
  publicDir: false,
  build: {
    target,
    outDir: "public",
    // `public` holds the page, its styles and the generated textures too.
    emptyOutDir: false,
    minify: mode !== "development",
    sourcemap: mode === "development" ? "inline" : false,
    rolldownOptions: {
      input: { bundle: "src/init.ts" },
      // A module, as the page loads it: the game worker's URL is found from the
      // bundle's own.
      output: { format: "es", entryFileNames: "[name].js" },
    },
  },
  // The game worker is built beside the bundle, as its own file.
  worker: {
    rolldownOptions: { output: { entryFileNames: "game-worker.js" } },
  },
  preview: { port: 3000 },
}));
