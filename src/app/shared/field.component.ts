import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import type { AbstractControl } from '@angular/forms';
import { HlmLabel } from '@spartan-ng/helm/label';

const MESSAGES: Record<string, string> = {
  required: 'กรุณากรอกข้อมูล',
  email: 'รูปแบบอีเมลไม่ถูกต้อง',
  pattern: 'รูปแบบไม่ถูกต้อง',
  min: 'ค่าน้อยกว่าที่กำหนด',
  max: 'ค่ามากกว่าที่กำหนด',
  citizenId: 'เลขประจำตัวประชาชนไม่ถูกต้อง',
};

@Component({
  selector: 'app-field',
  imports: [HlmLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-1.5' },
  template: `
    <label hlmLabel class="text-muted-foreground text-xs font-medium">
      {{ label() }}
      @if (required()) {
        <span class="text-destructive">*</span>
      }
    </label>
    <ng-content />
    @if (error()) {
      <p class="text-destructive text-xs">{{ error() }}</p>
    } @else if (hint()) {
      <p class="text-muted-foreground text-xs">{{ hint() }}</p>
    }
  `,
})
export class FieldComponent {
  readonly label = input.required<string>();
  readonly required = input(false);
  readonly hint = input('');
  readonly control = input<AbstractControl | null>(null);

  private readonly tick = signal(0);
  protected readonly error = computed(() => {
    this.tick();
    const c = this.control();
    if (!c || !c.invalid || !c.touched || !c.errors) return '';
    const key = Object.keys(c.errors)[0];
    return MESSAGES[key] ?? 'ข้อมูลไม่ถูกต้อง';
  });

  constructor() {
    effect((onCleanup) => {
      const c = this.control();
      if (!c) return;
      const sub = c.events.subscribe(() => this.tick.update((v) => v + 1));
      onCleanup(() => sub.unsubscribe());
    });
  }
}
