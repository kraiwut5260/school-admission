import { ChangeDetectionStrategy, Component, inject, input, Pipe, type PipeTransform } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FinanceService } from '../../../core/finance/finance.service';
import { FISCAL_STATUSES } from '../../../core/finance/master';
import { UI } from '../../../shared/ui';

export { CHART_COLORS } from '../academic/shared';

@Component({
  selector: 'app-fy-select',
  imports: [FormsModule, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hlm-native-select size="sm" [ngModel]="fs.fyId()" (ngModelChange)="fs.fyId.set($event)">
      @for (f of fs.fiscalYears(); track f.fiscal_year_id) {
        <option hlmNativeSelectOption [value]="f.fiscal_year_id">{{ f.year_name }} · {{ status(f.status) }}</option>
      }
    </hlm-native-select>
  `,
})
export class FySelectComponent {
  protected readonly fs = inject(FinanceService);

  protected status(value: string): string {
    return FISCAL_STATUSES.find((s) => s.value === value)?.label ?? value;
  }
}

@Component({
  selector: 'app-fn-term-select',
  imports: [FormsModule, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hlm-native-select size="sm" [ngModel]="fs.termId()" (ngModelChange)="fs.termId.set($event)">
      @for (t of fs.terms(); track t.academic_year_id) {
        <option hlmNativeSelectOption [value]="t.academic_year_id">
          ภาคเรียนที่ {{ t.semester }}/{{ t.academic_year }}{{ t.is_current ? ' (ปัจจุบัน)' : '' }}
        </option>
      }
    </hlm-native-select>
  `,
})
export class FnTermSelectComponent {
  protected readonly fs = inject(FinanceService);
}

/** Stat card for baht amounts (two decimals, optional sign colouring). */
@Component({
  selector: 'app-money-card',
  imports: [...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div hlmCard size="sm">
      <div hlmCardContent class="flex items-center gap-4">
        <div class="flex size-11 shrink-0 items-center justify-center rounded-lg" [class]="iconClass()">
          <ng-icon [name]="icon()" class="text-xl" />
        </div>
        <div class="min-w-0">
          <p class="text-muted-foreground truncate text-xs">{{ label() }}</p>
          <p class="truncate text-xl font-semibold tabular-nums" [class.text-red-600]="signed() && value() < 0" [class.text-emerald-700]="signed() && value() > 0">
            {{ text() }}
          </p>
          @if (hint()) {
            <p class="text-muted-foreground truncate text-xs">{{ hint() }}</p>
          }
        </div>
      </div>
    </div>
  `,
})
export class MoneyCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly icon = input.required<string>();
  readonly hint = input<string>('');
  readonly iconClass = input('bg-primary/10 text-primary');
  readonly signed = input(false);

  protected text(): string {
    return `฿${baht(this.value())}`;
  }
}

/** Baht amount with two decimals, e.g. 12,500.00. */
export function baht(value: number | null | undefined): string {
  if (value === null || value === undefined) return '-';
  return value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

@Pipe({ name: 'baht' })
export class BahtPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return baht(value);
  }
}

export function toneOf(list: readonly { value: string; tone: string }[], value: string | null | undefined): string {
  return list.find((s) => s.value === value)?.tone ?? 'bg-muted text-muted-foreground';
}

export function pct(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 1000) / 10 : 0;
}

const DIGITS = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

function readGroup(n: number): string {
  const s = String(n);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i]);
    const place = s.length - i - 1;
    if (d === 0) continue;
    if (place === 1 && d === 1) out += 'สิบ';
    else if (place === 1 && d === 2) out += 'ยี่สิบ';
    else if (place === 0 && d === 1 && s.length > 1) out += 'เอ็ด';
    else out += DIGITS[d] + PLACES[place];
  }
  return out;
}

function readInteger(n: number): string {
  if (n === 0) return 'ศูนย์';
  const millions = Math.floor(n / 1_000_000);
  const rest = n % 1_000_000;
  return (millions ? readInteger(millions) + 'ล้าน' : '') + (rest ? readGroup(rest) : '');
}

/** Thai amount in words for receipts, e.g. 1,250.50 → หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์. */
export function bahtText(amount: number): string {
  const satang = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(satang / 100);
  const cents = satang % 100;
  return `${readInteger(whole)}บาท${cents ? readInteger(cents) + 'สตางค์' : 'ถ้วน'}`;
}
