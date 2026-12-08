import assert from "node:assert/strict";
import { test } from "node:test";
import type { NeededPlugins } from "@pal-lang/sdk";
import type { RegionUse, TemplateRegion } from "@pal-lang/sdk/tpl-engine";
import spec from "../../src/framework/index.js";
import { read } from "../scan.js";

// The framework's own part, with a stand-in for the engine it needs: which region it hands over for each component, and
// what it keeps of the uses it gets back. The engine's reading of a template is tested with the engine.
const angular = spec.nativeComponents![0]!;

function stand(uses: (region: TemplateRegion) => RegionUse[]): { needed: NeededPlugins; regions: TemplateRegion[] } {
  const regions: TemplateRegion[] = [];
  return {
    regions,
    needed: { has: (plugin) => plugin === "tpl-engine/angular", regionReader: (plugin) => (plugin === "tpl-engine/angular" ? { read: (region) => { regions.push(region); return uses(region); } } : null) },
  };
}

const COMPONENT = (metadata: string) => `import { Component } from "@angular/core";
@Component({ ${metadata} })
export class App {
  title = "t";
  save() {}
  static make() {}
}
`;

test("an inline template is handed over as the literal's value, placed in the file at the literal; escapes get their written offsets", async () => {
  const plain = COMPONENT('template: `<b (click)="save()">{{ title }}</b>`');
  const { scan } = await read("app.ts", plain);
  const { needed, regions } = stand(() => []);
  angular.references("src/app.ts", plain, scan, () => null, needed);
  const start = plain.indexOf("`") + 1;
  assert.deepEqual(regions, [{ text: '<b (click)="save()">{{ title }}</b>', path: "src/app.ts", file: plain, start }]);

  const escaped = COMPONENT(String.raw`template: '<b>\n{{ title }}</b>'`);
  const other = stand(() => []);
  angular.references("src/app.ts", escaped, (await read("app.ts", escaped)).scan, () => null, other.needed);
  const quote = escaped.indexOf("'") + 1;
  assert.deepEqual(other.regions.map(({ text, start, written }) => [text, start, written]), [
    ["<b>\n{{ title }}</b>", quote, [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]],
  ]);
});

test("a templateUrl is read beside the component and handed over as its own file; the uses found there name that file", async () => {
  const text = COMPONENT('templateUrl: "./app.html"');
  const html = '<b (click)="save()"></b>';
  const { scan } = await read("app.ts", text);
  const asked: string[] = [];
  const at = { line: 1, col: 13 };
  const { needed, regions } = stand(() => [{ name: "save", kind: "event", label: "(click)", position: at }]);
  const refs = angular.references("src/app.ts", text, scan, (path) => { asked.push(path); return path === "src/app.html" ? html : null; }, needed);
  assert.deepEqual(asked, ["src/app.html"]);
  assert.deepEqual(regions, [{ text: html, path: "src/app.html" }]);
  assert.deepEqual(refs, [{ file: "src/app.html", binding: { name: "save", position: at, label: "(click)", kind: "event" }, target: { symbol: "App.save" } }]);
});

test("of the engine's uses it keeps those naming an instance member the class declares once, each once, in the order of their places", async () => {
  const text = COMPONENT('template: "<b></b>"');
  const { scan } = await read("app.ts", text);
  const { needed } = stand(() => [
    { name: "title", kind: "binding", label: "Angular template", position: { line: 2, col: 40 } },
    { name: "save", kind: "event", label: "(click)", position: { line: 2, col: 30 } },
    { name: "missing", kind: "event", label: "(click)", position: { line: 2, col: 20 } },
    { name: "make", kind: "event", label: "(click)", position: { line: 2, col: 25 } },
    { name: "save", kind: "event", label: "(click)", position: { line: 2, col: 30 } },
  ]);
  assert.deepEqual(angular.references("src/app.ts", text, scan, () => null, needed).map(({ binding, target }) => [binding.name, binding.position.col, target]), [
    ["save", 30, { symbol: "App.save" }], ["title", 40, { symbol: "App.title" }],
  ]);
});

test("without its engine no template is read, and no file beside the component either", async () => {
  const text = COMPONENT('templateUrl: "./app.html"');
  const { scan } = await read("app.ts", text);
  const asked: string[] = [];
  const reader = (path: string) => { asked.push(path); return "<b (click)=\"save()\"></b>"; };
  assert.deepEqual(angular.references("src/app.ts", text, scan, reader), []);
  assert.deepEqual(angular.references("src/app.ts", text, scan, reader, { has: () => false, regionReader: () => null }), []);
  assert.deepEqual(asked, []);
});
