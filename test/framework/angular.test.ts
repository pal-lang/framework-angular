import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import spec from "../../src/framework/index.js";
import { read } from "../scan.js";

const angular = spec.nativeComponents![0]!;

test("Angular follows inline template expressions and preserves Angular's local scopes", async () => {
  const text = `import { Component as C } from "@angular/core";
@C({template: \`
  <button (click)="save($event)" [title]="title">{{ title }}</button>
  @for (title of rows; track trackRow(title)) { {{ title.name }} {{ this.title }} }
  @if (rows[0]; as title) { {{ title.name }} }
  @let local = title;
  <input #control [value]="control.value" />
  <p>{{ local }} {{ title }}</p>
\`})
export class App {
  title = "ready";
  rows = [];
  control = {};
  local = "shadowed";
  save(event: unknown) {}
  trackRow(row: { id: number }) { return row.id; }
}
`;
  const { refs } = await read("app.ts", text);
  assert.deepEqual(refs.map(({ binding, target }) => [
    binding.name, binding.kind, binding.position.line, "symbol" in target ? target.symbol : target.imported.name,
  ]), [
    ["save", "event", 3, "App.save"], ["title", "binding", 3, "App.title"], ["title", "binding", 3, "App.title"],
    ["rows", "binding", 4, "App.rows"], ["trackRow", "binding", 4, "App.trackRow"], ["title", "binding", 4, "App.title"],
    ["rows", "binding", 5, "App.rows"], ["title", "binding", 6, "App.title"], ["title", "binding", 8, "App.title"],
  ]);
});

test("Angular projects whitespace and escaped inline template locations back to the TypeScript literal", async () => {
  const text = String.raw`import { Component } from "@angular/core";
@Component({template: '<p>   {{\n label() }}</p>'})
export class App {
  label() { return "Ready"; }
}`;
  const { refs } = await read("App.ts", text);
  assert.deepEqual(refs.map(({ binding }) => [binding.name, binding.position]), [
    ["label", { line: 2, col: text.split("\n")[1]!.indexOf("label") + 1 }],
  ]);
});

test("a templateUrl beside the component is read, its sites in the HTML file; one not found, absolute or not .html is not", async () => {
  const component = (url: string) => `import { Component } from "@angular/core";
@Component({ selector: "app-card", templateUrl: "${url}" })
export class CardComponent {
  open() { return "open"; }
}
`;
  const html = '<section>\n  <button (click)="open()">Open</button>\n</section>\n';
  const { refs } = await read("card.component.ts", component("./card.component.html"), { "card.component.html": html });
  assert.deepEqual(refs.map(({ file, binding, target }) => [file, binding.label, binding.kind, binding.position, target]), [
    ["src/card.component.html", "(click)", "event", { line: 2, col: 20 }, { symbol: "CardComponent.open" }],
  ]);
  for (const url of ["./missing.html", "/abs/card.component.html", "./card.component.txt"]) {
    const other = await read("card.component.ts", component(url), { "card.component.html": html, "card.component.txt": html });
    assert.deepEqual(other.refs, [], url);
  }
});

test("a class whose @Component is not Angular's, or whose metadata has both template and templateUrl, is not read", async () => {
  const local = `import { Component } from "./mine";
import "@angular/core";
@Component({ template: '<b (click)="go()"></b>' })
export class A { go() {} }
`;
  assert.deepEqual((await read("a.ts", local)).refs, []);
  const both = `import { Component } from "@angular/core";
@Component({ template: '<b (click)="go()"></b>', templateUrl: "./a.html" })
export class A { go() {} }
`;
  assert.deepEqual((await read("a.ts", both, { "a.html": '<b (click)="go()"></b>' })).refs, []);
});

test("the spec reads components only: no entries, its order after React's, a topic", () => {
  assert.equal(spec.queries, undefined);
  assert.deepEqual([spec.nativeComponents?.length, spec.components, spec.componentOrder], [1, undefined, 30]);
  assert.match(spec.topic!, /^# framework\/angular: /);
  for (const line of spec.topic!.split("\n")) assert.ok(line.length <= 100, line);
  // The reader's guide follows the TypeScript plugin's topic, as it did when that plugin held the reader; it names this
  // plugin, which reads the components now.
  assert.equal(angular.guide, "Angular: `refs` can locate class-member references in literal `@Component` templates and\nsame-source `templateUrl` HTML.\nRead by the Angular framework plugin, preinstalled. More: pal-cli docs framework/angular");
});

test("each plugin imports only its own files, Node's modules and the package's dependencies: neither the other's files", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> };
  for (const folder of ["framework", "tpl-engine"]) {
    const dir = new URL(`../../src/${folder}/`, import.meta.url);
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".js"))) {
      const text = readFileSync(new URL(file, dir), "utf8");
      for (const [, name] of text.matchAll(/(?:from\s+|require\()["']([^"']+)["']/g)) {
        assert.ok(name!.startsWith("./") || name!.startsWith("node:") || Object.hasOwn(manifest.dependencies, name!), `${folder}/${file} imports ${name}`);
      }
    }
  }
});
