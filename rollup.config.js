import svelte from "rollup-plugin-svelte";
import resolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import typescript from "@rollup/plugin-typescript";
import autoPreprocess from "svelte-preprocess";
import { env } from "process";
import { readFileSync } from "fs";

const { id } = JSON.parse(readFileSync("manifest.json", "utf8"));

export default {
  input: "src/main.ts",
  output: {
    format: "cjs",
    file: "main.js",
    exports: "default",
  },
  external: ["obsidian", "fs", "os", "path"],
  plugins: [
    {
      name: "calendar-fork-identifiers",
      transform(code, path) {
        // The pinned libraries hardcode the original plugin's weekly
        // settings owner and calendar element. Isolate only this bundle.
        if (path.endsWith("/obsidian-daily-notes-interface/dist/main.js")) {
          return code.split('getPlugin("calendar")').join(`getPlugin("${id}")`);
        }
        if (/\/obsidian-calendar-ui\/dist\/index\.m?js$/.test(path)) {
          return code.replace('"calendar-container"', `"${id}-container"`);
        }
      },
    },
    svelte({
      emitCss: false,
      preprocess: autoPreprocess(),
    }),
    typescript({ sourceMap: env.env === "DEV" }),
    resolve({
      browser: true,
      dedupe: ["svelte"],
    }),
    commonjs({
      include: "node_modules/**",
    }),
  ],
};
