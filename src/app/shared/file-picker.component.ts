import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { HlmButton } from '@spartan-ng/helm/button';

@Component({
  selector: 'app-file-picker',
  imports: [NgIcon, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input #file type="file" class="hidden" [accept]="accept()" (change)="onChange(file)" />
    <button hlmBtn type="button" [variant]="variant()" size="sm" (click)="file.click()">
      <ng-icon name="lucideUpload" />
      {{ label() }}
    </button>
  `,
})
export class FilePickerComponent {
  readonly accept = input('image/*,application/pdf');
  readonly label = input('เลือกไฟล์');
  readonly variant = input<'default' | 'outline' | 'secondary'>('outline');
  readonly maxSizeMb = input(5);
  readonly picked = output<File>();
  readonly rejected = output<string>();

  protected onChange(el: HTMLInputElement): void {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    if (file.size > this.maxSizeMb() * 1024 * 1024) {
      this.rejected.emit(`ไฟล์มีขนาดเกิน ${this.maxSizeMb()} MB`);
      return;
    }
    this.picked.emit(file);
  }
}
