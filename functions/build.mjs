// Bundles the functions into lib/index.js. @toolbox/shared is inlined (it is
// not published to npm), while runtime deps stay external and are installed by
// Cloud Build from this package.json at deploy time.
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

await build({
  entryPoints: ["src/index.ts"],
  outfile: "lib/index.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: true,
  external: Object.keys(pkg.dependencies),
  alias: { "@toolbox/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)) },
});
