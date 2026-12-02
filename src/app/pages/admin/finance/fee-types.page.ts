import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { FEE_CATEGORIES, FEE_FREQUENCIES } from '../../../core/finance/master';
import type { FeeCategory, FeeFrequency, FnFeeType } from '../../../core/finance/models';
import { GRADE_LEVELS, labelOf, PROGRAMS } from '../../../core/master-data';
import type { GradeLevel, ProgramCode } from '../../../core/models';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe } from './shared';

const SURCHARGE_PROGRAMS = PROGRAMS.filter((p) => p.value !== 'REGULAR');

@Component({
  selector: 'app-fee-types-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, StatCardComponent, BahtPipe, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ประเภทค่าธรรมเนียม (FEE_TYPE)" description="โครงสร้างค่าธรรมเนียมต่อภาคเรียน แยกตามระดับชั้นและโครงการพิเศษ พร้อมผังบัญชีรายได้ที่ใช้บันทึกอัตโนมัติ">
      <button hlmBtn size="sm" (click)="open(null)"><ng-icon name="lucidePlus" /> เพิ่มประเภท</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="ประเภทค่าธรรมเนียม" [value]="fs.db().feeTypes.length" icon="lucideCoins" [hint]="'ใช้งาน ' + activeCount() + ' ประเภท'" />
      @for (s of tuition(); track s.stage) {
        @if ($index < 3) {
          <app-stat-card [label]="'ค่าเล่าเรียน ' + s.label + ' (บาท/ภาค)'" [value]="s.amount" icon="lucideGraduationCap" iconClass="bg-sky-100 text-sky-700" [hint]="'EP +' + s.ep.toLocaleString() + ' บาท'" />
        }
      }
    </div>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>รหัส</th>
                <th hlmTh>ชื่อค่าธรรมเนียม</th>
                <th hlmTh>หมวด</th>
                <th hlmTh>เรียกเก็บ</th>
                @for (g of grades; track g.value) {
                  <th hlmTh class="text-right">{{ g.label }}</th>
                }
                <th hlmTh>บวกเพิ่มโครงการ</th>
                <th hlmTh>บัญชีรายได้</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (f of fs.db().feeTypes; track f.fee_type_id) {
                <tr hlmTr [class.opacity-50]="f.status !== 'ACTIVE'">
                  <td hlmTd class="font-mono">{{ f.fee_code }}</td>
                  <td hlmTd>
                    {{ f.fee_name }}
                    @if (f.optional) {
                      <span hlmBadge variant="outline" class="ml-1">เลือกได้</span>
                    }
                    @if (f.status !== 'ACTIVE') {
                      <span hlmBadge variant="outline" class="ml-1">ปิดใช้งาน</span>
                    }
                  </td>
                  <td hlmTd class="text-xs">{{ categoryLabel(f.category) }}</td>
                  <td hlmTd class="text-xs">{{ frequencyLabel(f.frequency) }}</td>
                  @for (g of grades; track g.value) {
                    <td hlmTd class="text-right tabular-nums">{{ f.levels.includes(g.value) ? (f.level_amounts[g.value] ?? f.amount | baht) : '-' }}</td>
                  }
                  <td hlmTd class="text-xs">{{ surchargeText(f) }}</td>
                  <td hlmTd class="text-xs">{{ fs.accountLabel(f.account_code) }}</td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    <button hlmBtn variant="ghost" size="sm" (click)="open(f)"><ng-icon name="lucidePencilLine" /></button>
                    <button hlmBtn variant="ghost" size="sm" (click)="remove(f)"><ng-icon name="lucideTrash2" /></button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <p class="text-muted-foreground mt-3 text-xs">
          จำนวนเงินเป็นอัตราต่อครั้งที่เรียกเก็บ · "ทุกภาคเรียน" เรียกเก็บทั้งภาค 1 และ 2 · "ปีละครั้ง" เรียกเก็บในภาคเรียนที่ 1 · "แรกเข้า" เรียกเก็บเฉพาะนักเรียนใหม่
        </p>
      </div>
    </section>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ editingId ? 'แก้ไขประเภทค่าธรรมเนียม' : 'เพิ่มประเภทค่าธรรมเนียม' }}</h3>
        </hlm-dialog-header>
        <div class="grid max-h-[70vh] gap-3 overflow-y-auto sm:grid-cols-3">
          <app-field label="รหัส" [required]="true">
            <input hlmInput [(ngModel)]="form.fee_code" />
          </app-field>
          <app-field label="ชื่อค่าธรรมเนียม" [required]="true" class="sm:col-span-2">
            <input hlmInput [(ngModel)]="form.fee_name" />
          </app-field>
          <app-field label="หมวด">
            <hlm-native-select [(ngModel)]="form.category" (ngModelChange)="pickCategory($event)">
              @for (c of categories; track c.value) {
                <option hlmNativeSelectOption [value]="c.value">{{ c.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="การเรียกเก็บ">
            <hlm-native-select [(ngModel)]="form.frequency">
              @for (c of frequencies; track c.value) {
                <option hlmNativeSelectOption [value]="c.value">{{ c.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ค่าปรับต่อวัน (บาท)">
            <input hlmInput type="number" min="0" [(ngModel)]="form.late_fee_per_day" />
          </app-field>
          <app-field label="บัญชีรายได้">
            <hlm-native-select [(ngModel)]="form.account_code">
              @for (a of revenueAccounts(); track a.account_id) {
                <option hlmNativeSelectOption [value]="a.account_code">{{ a.account_code }} {{ a.account_name }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="อัตราพื้นฐาน (บาท)">
            <input hlmInput type="number" min="0" [(ngModel)]="form.amount" />
          </app-field>
          <label class="flex items-center gap-2 pt-6 text-sm">
            <hlm-checkbox [checked]="form.optional" (checkedChange)="form.optional = $event" /> เลือกได้ (เช่น รถรับส่ง)
          </label>
          <label class="flex items-center gap-2 pt-6 text-sm">
            <hlm-checkbox [checked]="form.status === 'ACTIVE'" (checkedChange)="form.status = $event ? 'ACTIVE' : 'INACTIVE'" /> เปิดใช้งาน
          </label>

          <p class="text-sm font-medium sm:col-span-3">อัตราตามระดับชั้น (เว้นว่าง = ใช้อัตราพื้นฐาน)</p>
          @for (g of grades; track g.value) {
            <div class="flex items-center gap-2 sm:col-span-3 lg:col-span-1">
              <hlm-checkbox [checked]="form.levels[g.value]" (checkedChange)="form.levels[g.value] = $event" />
              <span class="w-24 text-sm">{{ g.label }}</span>
              <input hlmInput type="number" min="0" class="flex-1" [disabled]="!form.levels[g.value]" [(ngModel)]="form.level_amounts[g.value]" placeholder="อัตราพื้นฐาน" />
            </div>
          }
          <p class="text-sm font-medium sm:col-span-3">บวกเพิ่มตามโครงการพิเศษ (บาท)</p>
          @for (p of programs; track p.value) {
            <app-field [label]="p.label">
              <input hlmInput type="number" min="0" [(ngModel)]="form.program_surcharge[p.value]" placeholder="0" />
            </app-field>
          }
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="formOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class FeeTypesPage {
  protected readonly fs = inject(FinanceService);
  protected readonly grades = GRADE_LEVELS;
  protected readonly programs = SURCHARGE_PROGRAMS;
  protected readonly categories = FEE_CATEGORIES;
  protected readonly frequencies = FEE_FREQUENCIES;
  protected readonly formOpen = signal(false);
  protected editingId = '';
  protected form = this.blank();

  protected readonly activeCount = computed(() => this.fs.db().feeTypes.filter((f) => f.status === 'ACTIVE').length);
  protected readonly revenueAccounts = computed(() => this.fs.db().accounts.filter((a) => a.account_type === 'REVENUE'));
  protected readonly tuition = computed(() => {
    const fee = this.fs.db().feeTypes.find((f) => f.category === 'TUITION' && f.status === 'ACTIVE');
    return GRADE_LEVELS.filter((g) => g.value !== 'KINDERGARTEN').map((g) => ({
      stage: g.value,
      label: g.label,
      amount: fee ? (fee.level_amounts[g.value] ?? fee.amount) : 0,
      ep: fee?.program_surcharge.EP ?? 0,
    }));
  });

  protected categoryLabel(value: FeeCategory): string {
    return labelOf(FEE_CATEGORIES, value);
  }

  protected frequencyLabel(value: FeeFrequency): string {
    return labelOf(FEE_FREQUENCIES, value);
  }

  protected surchargeText(f: FnFeeType): string {
    const parts = Object.entries(f.program_surcharge)
      .filter(([, v]) => v)
      .map(([k, v]) => `${labelOf(PROGRAMS, k as ProgramCode)} +${Number(v).toLocaleString()}`);
    return parts.join(', ') || '-';
  }

  private blank() {
    return {
      fee_code: '',
      fee_name: '',
      category: 'OTHER' as FeeCategory,
      frequency: 'TERM' as FeeFrequency,
      amount: 0,
      late_fee_per_day: 0,
      account_code: '4107',
      optional: false,
      status: 'ACTIVE' as FnFeeType['status'],
      levels: { KINDERGARTEN: true, PRIMARY: true, LOWER_SECONDARY: true, UPPER_SECONDARY: true } as Record<GradeLevel, boolean>,
      level_amounts: {} as Partial<Record<GradeLevel, number | null>>,
      program_surcharge: {} as Partial<Record<ProgramCode, number | null>>,
    };
  }

  protected pickCategory(category: FeeCategory): void {
    this.form.account_code = FEE_CATEGORIES.find((c) => c.value === category)?.account ?? this.form.account_code;
  }

  protected open(f: FnFeeType | null): void {
    this.editingId = f?.fee_type_id ?? '';
    const base = this.blank();
    this.form = f
      ? {
          ...base,
          fee_code: f.fee_code,
          fee_name: f.fee_name,
          category: f.category,
          frequency: f.frequency,
          amount: f.amount,
          late_fee_per_day: f.late_fee_per_day,
          account_code: f.account_code,
          optional: f.optional,
          status: f.status,
          levels: Object.fromEntries(GRADE_LEVELS.map((g) => [g.value, f.levels.includes(g.value)])) as Record<GradeLevel, boolean>,
          level_amounts: { ...f.level_amounts },
          program_surcharge: { ...f.program_surcharge },
        }
      : base;
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const code = f.fee_code.trim().toUpperCase();
    if (!code || !f.fee_name.trim()) {
      toast.error('กรุณากรอกรหัสและชื่อค่าธรรมเนียม');
      return;
    }
    const levels = GRADE_LEVELS.map((g) => g.value).filter((g) => f.levels[g]);
    if (!levels.length) {
      toast.error('เลือกระดับชั้นที่เรียกเก็บอย่างน้อย 1 ระดับ');
      return;
    }
    if (this.fs.db().feeTypes.some((x) => x.fee_code === code && x.fee_type_id !== this.editingId)) {
      toast.error(`มีรหัส ${code} อยู่แล้ว`);
      return;
    }
    const clean = <K extends string>(rec: Partial<Record<K, number | null>>, keep: (k: K) => boolean) =>
      Object.fromEntries(Object.entries(rec).filter(([k, v]) => v !== null && v !== undefined && String(v) !== '' && keep(k as K)).map(([k, v]) => [k, Number(v)])) as Partial<Record<K, number>>;
    const values = {
      fee_code: code,
      fee_name: f.fee_name.trim(),
      category: f.category,
      frequency: f.frequency,
      amount: Number(f.amount) || 0,
      late_fee_per_day: Number(f.late_fee_per_day) || 0,
      account_code: f.account_code,
      optional: f.optional,
      status: f.status,
      levels,
      level_amounts: clean(f.level_amounts, (k: GradeLevel) => levels.includes(k)),
      program_surcharge: clean(f.program_surcharge, () => true),
    };
    await this.fs.store.mutate(['feeTypes'], (db) => {
      const row = db.feeTypes.find((x) => x.fee_type_id === this.editingId);
      if (row) Object.assign(row, values);
      else db.feeTypes.push({ fee_type_id: `F-${code}`, ...values });
    });
    this.formOpen.set(false);
    toast.success(`บันทึก ${values.fee_name} แล้ว`);
  }

  protected async remove(f: FnFeeType): Promise<void> {
    if (this.fs.db().studentFees.some((x) => x.fee_type_id === f.fee_type_id)) {
      toast.error('ลบไม่ได้ มีการกำหนดค่าธรรมเนียมนี้ให้นักเรียนแล้ว (ปิดใช้งานแทน)');
      return;
    }
    if (!confirm(`ลบ ${f.fee_name}?`)) return;
    await this.fs.store.mutate(['feeTypes'], (db) => {
      db.feeTypes = db.feeTypes.filter((x) => x.fee_type_id !== f.fee_type_id);
    });
    toast.success('ลบแล้ว');
  }
}
