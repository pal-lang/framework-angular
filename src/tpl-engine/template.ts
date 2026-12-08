/**
 * Angular's template syntax, read from a region's text alone with Angular's own compiler (`@angular/compiler`): the
 * names a template uses from outside it, at offsets of the text. `(event)` handlers are events; `[property]` bindings,
 * interpolations and the expressions of control-flow blocks (`@if`, `@for` and its `track`) are bindings. The
 * template's own names (`#ref`, `@let`, an alias of `@for` or `@if`, an arrow function's parameters, `$event`) are no
 * use. Which code a name belongs to is the framework's: this reads no class.
 */
import { createRequire } from "node:module";
import type * as Angular from "@angular/compiler";
import type { RegionBinding, RegionScan } from "@pal-lang/sdk/tpl-engine";

const require = createRequire(import.meta.url);

/** The name an event handler's argument takes: the template's own. */
const EVENT = "$event";

/**
 * Reads a template's text: every use, each once, in the order of the places their names are written. A template that
 * does not parse gives none. `path` names the file to Angular's parser.
 */
export function readRegion(text: string, path: string): RegionScan {
  const compiler = require("@angular/compiler") as typeof Angular;
  const parsed = compiler.parseTemplate(text, path, { preserveWhitespaces: true });
  if (parsed.errors) return { bindings: [] };
  const scope = new compiler.R3TargetBinder(null).bind({ template: parsed.nodes });
  // By the offset of the name: a node the walk reaches twice is one use.
  const uses = new Map<number, RegionBinding>();

  class Visitor extends compiler.CombinedRecursiveAstVisitor {
    label = "Angular template";
    kind: "binding" | "event" = "binding";
    arrowParameters = new Set<string>();

    override visitBoundEvent(event: Angular.TmplAstBoundEvent) {
      this.label = `(${event.target ? event.target + ":" : ""}${event.name})`;
      this.kind = "event";
      super.visitBoundEvent(event);
      this.label = "Angular template";
      this.kind = "binding";
    }

    override visitBoundAttribute(attribute: Angular.TmplAstBoundAttribute) {
      this.label = `[${attribute.name}]`;
      super.visitBoundAttribute(attribute);
      this.label = "Angular template";
    }

    override visitForLoopBlock(block: Angular.TmplAstForLoopBlock) {
      this.visit(block.trackBy);
      super.visitForLoopBlock(block);
    }

    override visitArrowFunction(ast: Angular.ArrowFunction, context: unknown) {
      const outer = this.arrowParameters;
      this.arrowParameters = new Set([...outer, ...ast.parameters.map(({ name }) => name)]);
      super.visitArrowFunction(ast, context);
      this.arrowParameters = outer;
    }

    override visitPropertyRead(ast: Angular.PropertyRead, context: unknown) {
      this.record(ast);
      super.visitPropertyRead(ast, context);
    }

    override visitSafePropertyRead(ast: Angular.SafePropertyRead, context: unknown) {
      this.record(ast);
      super.visitSafePropertyRead(ast, context);
    }

    /** A name read from the component (no receiver, or `this`) that no name of the template's own shadows. */
    record(ast: Angular.PropertyRead | Angular.SafePropertyRead) {
      const { name, nameSpan, receiver } = ast;
      if (name === EVENT || (receiver instanceof compiler.ImplicitReceiver &&
        (scope.getExpressionTarget(ast) || this.arrowParameters.has(name)))) return;
      if (!(receiver instanceof compiler.ImplicitReceiver || receiver instanceof compiler.ThisReceiver) ||
        text.slice(nameSpan.start, nameSpan.end) !== name) return;
      uses.set(nameSpan.start, { name, label: this.label, kind: this.kind, offset: nameSpan.start });
    }
  }

  const visitor = new Visitor();
  for (const node of parsed.nodes) visitor.visit(node);
  return { bindings: [...uses.values()].sort((a, b) => a.offset - b.offset) };
}
