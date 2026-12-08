import assert from "node:assert/strict";
import { test } from "node:test";
import spec from "../../src/tpl-engine/index.js";

// The engine alone: a template's text in, its uses out at offsets of that text. No class is read and no file's lines are
// counted; which code a name belongs to is the framework's.
const read = (text: string) => spec.readRegion!(text, "src/app.component.html").bindings;
const at = (text: string) => read(text).map(({ name, kind, label, offset }) =>
  [name, kind, label, text.slice(offset, offset + name.length) === name ? "at name" : text.slice(offset, offset + 12)]);

test("the engine reads only regions: no extension, no scan, no queries, and a topic", () => {
  assert.equal(typeof spec.readRegion, "function");
  assert.deepEqual([spec.extensions, spec.scan, spec.queries], [undefined, undefined, undefined]);
  assert.match(spec.topic ?? "", /^# tpl-engine\/angular: /);
  for (const line of spec.topic!.split("\n")) assert.ok(line.length <= 100, line);
});

test("each use at the offset of its name, with the label of where it stands: events, bindings, interpolations, blocks", () => {
  const text = '<button (click)="save($event)" [title]="title" (window:resize)="fit()">{{ title }}</button>\n' +
    "@if (ready) { <p>{{ count }}</p> } @else { <p>none</p> }\n@switch (mode) { @case (\"a\") { {{ a }} } }\n";
  assert.deepEqual(at(text), [
    ["save", "event", "(click)", "at name"],
    ["title", "binding", "[title]", "at name"],
    ["fit", "event", "(window:resize)", "at name"],
    ["title", "binding", "Angular template", "at name"],
    ["ready", "binding", "Angular template", "at name"],
    ["count", "binding", "Angular template", "at name"],
    ["mode", "binding", "Angular template", "at name"],
    ["a", "binding", "Angular template", "at name"],
  ]);
  assert.equal(read(text)[0]!.offset, text.indexOf("save"));
});

test("the template's own names are no use: #ref, @let, @for and @if aliases, arrow parameters, $event", () => {
  const text = [
    '<input #box [value]="box.value" (input)="update($event, box.value)">',
    "@let total = count + 1;",
    "{{ total }}",
    "@for (row of rows; track row.id; let i = $index) { {{ row.name }} {{ i }} }",
    "@if (user; as who) { {{ who.name }} }",
    "{{ rows.map(item => item.id + offset) }}",
  ].join("\n");
  assert.deepEqual(at(text).map(([name, kind]) => [name, kind]), [
    ["update", "event"], ["count", "binding"], ["rows", "binding"], ["user", "binding"], ["rows", "binding"], ["offset", "binding"],
  ]);
});

test("a name read through this is a use; a member read of a name is not, nor a name read off another value", () => {
  assert.deepEqual(at("{{ this.title }} {{ row.title }} {{ pick()?.label }} {{ maybe?.x }}").map(([name]) => name), ["title", "row", "pick", "maybe"]);
});

test("the trackBy of a @for, walked twice, is one use; an inline template's escapes are the framework's (it hands the text as read)", () => {
  const text = "@for (task of tasks; track trackTask(task)) { {{ task.title }} }";
  assert.deepEqual(at(text), [["tasks", "binding", "Angular template", "at name"], ["trackTask", "binding", "Angular template", "at name"]]);
});

test("a template that does not parse gives no use; an empty one none", () => {
  assert.deepEqual(read("<p>{{ title </p>"), []);
  assert.deepEqual(read("<div (click)=\"a(\"></div>"), []);
  assert.deepEqual(read(""), []);
});
