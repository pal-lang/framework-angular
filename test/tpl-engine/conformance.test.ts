import { templateConformance } from "@pal-lang/sdk/testing";
import spec from "../../src/tpl-engine/index.js";

// It reads regions only: the region cases run on Angular templates in `conformance/tpl-engine/`, the template-file cases
// skip, and so do the region cases for what Angular's syntax does not give (a member read of a name, a declaration the
// engine resolves, another spelling of a name).
templateConformance(spec, { sources: new URL("../../../conformance/tpl-engine/", import.meta.url), extension: ".html", hosts: {} });
