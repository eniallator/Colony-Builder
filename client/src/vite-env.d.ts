// What the build puts into the page.
interface ImportMetaEnv {
  // Where the dispatch server is, when it isn't beside the page.
  readonly VITE_DISPATCH_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
