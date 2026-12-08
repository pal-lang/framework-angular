import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildMapping, loadWorkspace } from "@pal-lang/cli";

// The framework and the template engine it needs, through pal-cli's public path: with the engine there, the template's
// event reaches the class's method; without it, pal-cli says what the framework lacks (W004) and the class is still
// code. The engine named on a source by itself walks no file: the `.html` beside the component stays unread as a file.
const APP = 'import { Component } from "@angular/core";\n@Component({ templateUrl: "./app.html" })\nexport class App {\n  save() {}\n}\n';
const HTML = '<button (click)="save()">Save</button>\n';

function project(t: TestContext, options: { templates?: string; engineFolder?: "untrusted" | "empty" } = {}): string {
  const root = mkdtempSync(join(tmpdir(), "pal-angular-needs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["pal/web", "src"]) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, "pal.toml"), ["[[sources]]", 'alias = "web"', 'pal = "pal/web"', 'path = "src"', 'languages = ["typescript"]', ...(options.templates ? [options.templates] : []), ""].join("\n"));
  writeFileSync(join(root, "src/app.ts"), APP);
  writeFileSync(join(root, "src/app.html"), HTML);
  const engine = join(root, ".pal/plugins/tpl-engine/angular");
  if (options.engineFolder) mkdirSync(engine, { recursive: true });
  if (options.engineFolder === "untrusted") {
    // A local engine of the same id, which this project has not trusted: it is used in place of the preinstalled one.
    writeFileSync(join(engine, "package.json"), JSON.stringify({ name: "my-angular-engine", version: "1.0.0", type: "module", main: "index.js",
      pal: { plugin: 1, kind: "tpl-engine", id: "angular", contract: 1, for: ["typescript", "javascript"] } }));
    writeFileSync(join(engine, "index.js"), "export default { readRegion: () => ({ bindings: [] }) };\n");
  }
  return root;
}

async function read(root: string) {
  const workspace = await loadWorkspace(root, { home: root });
  const mapping = buildMapping(workspace);
  const scan = mapping.catalog.get("src/app.ts")!.scan;
  const adapter = mapping.index.adapterFor("src/app.ts")!;
  const uses = adapter.componentReferences?.("src/app.ts", scan, (path) => (path === "src/app.ts" ? APP : path === "src/app.html" ? HTML : null)) ?? [];
  return {
    warnings: workspace.diagnostics.map(({ code, message, file, line }) => [code, file, line, message]),
    files: [...mapping.catalog.keys()],
    symbols: scan.symbols.map(({ id }) => id),
    uses: uses.map(({ file, binding, target }) => [file, binding.name, binding.kind, binding.label, binding.position.line, binding.position.col, "symbol" in target ? target.symbol : null]),
  };
}

const SAVE = [["src/app.html", "save", "event", "(click)", 1, 18, "App.save"]];

test("with the engine it needs, the template's event reaches the class's method; nothing is said", async (t) => {
  assert.deepEqual(await read(project(t)), { warnings: [], files: ["src/app.ts"], symbols: ["App", "App.save"], uses: SAVE });
});

test("without its engine the framework says what it lacks (W004) and reads the class still; no template use, nothing crashes", async (t) => {
  for (const [folder, why] of [
    ["untrusted", "is not trusted in this project; it works without it. Review it, then run pal-cli plugin trust tpl-engine angular."],
    ["empty", "cannot be loaded; it works without it. See pal-cli plugin show tpl-engine angular."],
  ] as const) {
    await t.test(folder, async (t) => {
      assert.deepEqual(await read(project(t, { engineFolder: folder })), {
        warnings: [["W004", "pal.toml", 5, `A plugin the source uses needs a plugin that is not there. \`@pal-lang/framework-angular@0.1.1\` (framework/angular) needs tpl-engine/angular, which ${why}`]],
        files: ["src/app.ts"],
        symbols: ["App", "App.save"],
        uses: [],
      });
    });
  }
});

test("the engine named on a source by itself: it walks no file, and the framework reads the template through it as before", async (t) => {
  assert.deepEqual(await read(project(t, { templates: 'templates = ["angular"]' })), { warnings: [], files: ["src/app.ts"], symbols: ["App", "App.save"], uses: SAVE });
});
