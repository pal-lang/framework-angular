import { Component } from "@angular/core";

@Component({
  selector: "app-counter",
  template: `<button (click)="bump()">+1</button>`,
})
export class CounterComponent {
  bump(): number {
    return 1;
  }
}
