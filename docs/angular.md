# framework/angular: what PAL reads of Angular components

The Angular plugin reads the templates of Angular components, so the class members a template
names count as uses in refs, context and survey. It is preinstalled and on for every TypeScript and
JavaScript source, with no frameworks line: it states no entries, and a source that names it gains
none. Its templates are read by the Angular template engine, which comes with it and which it
needs (pal-cli docs tpl-engine/angular).

RIGHT   (click)="save()" in a template: pal-cli refs src/app.component.ts::AppComponent.save --up
WRONG   frameworks = ["angular"] on a source to have its templates read: they are read without it

Read, in a .ts or .js file that imports @angular/core:

- a class decorated @Component({...}), Component imported by name from @angular/core or through
  its namespace import, whose metadata has one template or one templateUrl
- template: a string, or a template literal with no ${...}; a use's position is in the literal
- templateUrl: a relative path to an .html file, read when refs asks; survey does not read it, so
  a member used only there is listed as unreferenced
- in the template, through tpl-engine/angular, a name of an instance member the class declares
  once (a field or a method): under (click) or another (event) it is an event handler; under
  [title], in {{ title }}, @if, @for and its track, a binding
- the template's own names shadow a member: #ref, @let, an alias of @for or @if, an arrow
  function's parameters, and $event, which the engine leaves out

Not read:

- a template built at run time, a computed or spread metadata key, and metadata with interpolation
- a templateUrl that is absolute, not .html, or not found; a template that does not parse
- static members, members a base class declares, and two members of one name
- inputs, outputs, injected services and pipes: what Angular wires at run time
- any template, when tpl-engine/angular is a local plugin that is not trusted or cannot be
  loaded: the classes still are code, and status names the missing engine (W004)
