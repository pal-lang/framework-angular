/**
 * The Angular framework plugin (framework contract 2): it reads Angular components, and states no entries. Its reader is
 * on for every TypeScript and JavaScript source, with no `frameworks` line. A component's template, inline or in its
 * `templateUrl` file, is read by the template engine it needs, `tpl-engine/angular` (this package's other plugin),
 * through `pal-cli`'s region reader.
 */
import { readFileSync } from "node:fs";
import type { FrameworkSpec } from "@pal-lang/sdk/framework";
import { angular } from "./angular.js";

const spec: FrameworkSpec = {
  nativeComponents: [angular],
  // After Vue's format (10) and React's reader (20): the order the language's topic lists their guides in, and the
  // readers run in.
  componentOrder: 30,
  topic: readFileSync(new URL("../../../docs/angular.md", import.meta.url), "utf8"),
};

export default spec;
