import { ChangeDetectionStrategy, Component, effect, ElementRef, input, viewChild } from '@angular/core';
import JsBarcode from 'jsbarcode';

@Component({
  selector: 'app-barcode',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg #svg></svg>`,
})
export class BarcodeComponent {
  readonly value = input.required<string>();
  readonly height = input(48);
  private readonly svg = viewChild.required<ElementRef<SVGElement>>('svg');

  constructor() {
    effect(() => {
      JsBarcode(this.svg().nativeElement, this.value(), {
        format: 'CODE128',
        height: this.height(),
        width: 1.6,
        fontSize: 12,
        margin: 0,
      });
    });
  }
}
