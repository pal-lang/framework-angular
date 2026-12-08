# tpl-engine/angular: what PAL reads in Angular templates

The Angular template engine reads Angular's template syntax in the regions the Angular framework
plugin hands it: a component's inline template, or the .html file its templateUrl names. It comes
in the Angular package with framework/angular, which needs it; both are preinstalled and on for
every TypeScript and JavaScript source, with no line in pal.toml. It walks no file as a template
of its own (an .html file is read only as a component's template), and no code renders its
templates by name.

RIGHT   (click)="save()" in a template: pal-cli refs src/app.component.ts::AppComponent.save --up
WRONG   templates = ["angular"] on a source to have its templates read: they are read without it

Read, with Angular's own template parser, as uses of a name from outside the template, each at
its line and column:

- under (click) or another (event), a name the handler reads: an event handler
- under [title] or another [property], in {{ title }}, and in @if, @switch, @for and its track,
  a name read: a binding
- a name read through this (this.title), as one read without it

The template's own names, which are no use: #ref, @let, an alias of @for or @if, an arrow
function's parameters, and $event in an event handler.

Which code a name belongs to is the framework's: framework/angular keeps the names of instance
members the component's class declares once (pal-cli docs framework/angular).

Not read:

- a template that does not parse: none of its uses
- a member read of a name: in {{ user.name }}, user is the use and name is not
- pipes, and the inputs and outputs of other components: what Angular wires at run time
