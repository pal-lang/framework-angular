import { createRequire } from "node:module";
import type { parse } from "@babel/parser";
import type traverse from "@babel/traverse";

const require = createRequire(import.meta.url);

/** Load lexical analysis only for files selected by a native component handler. */
export function babel() {
  return {
    parse: (require("@babel/parser") as { parse: typeof parse }).parse,
    traverse: (require("@babel/traverse") as { default: typeof traverse.default }).default,
  };
}
