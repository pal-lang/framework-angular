/**
 * The Angular template engine (tpl-engine contract 1): Angular's template syntax, read in the regions a framework that
 * needs it hands it (`readRegion`), the inline template or the `templateUrl` file of a component from
 * `framework/angular`. It states no extension, so no `.html` file is walked as one of its templates, and no code renders
 * its templates by name: it states no queries.
 */
import { readFileSync } from "node:fs";
import type { TemplateEngineSpec } from "@pal-lang/sdk/tpl-engine";
import { readRegion } from "./template.js";

const spec: TemplateEngineSpec = {
  readRegion,
  topic: readFileSync(new URL("../../../docs/tpl-engine-angular.md", import.meta.url), "utf8"),
};

export default spec;
