import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';
import QRCode from 'qrcode';

@Component({
  selector: 'app-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (src()) {
      <img [src]="src()" [width]="size()" [height]="size()" [alt]="'QR ' + value()" />
    }
  `,
})
export class QrCodeComponent {
  readonly value = input.required<string>();
  readonly size = input(128);
  protected readonly src = signal<string | null>(null);

  constructor() {
    effect(() => {
      const value = this.value();
      const size = this.size();
      QRCode.toDataURL(value, { width: size * 2, margin: 1 }).then((url) => this.src.set(url));
    });
  }
}
