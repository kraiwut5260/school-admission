import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import type { ChartConfiguration } from 'chart.js';
import { FinanceService } from '../../../core/finance/finance.service';
import { FINANCE_OFFICER, INCOME_TYPES, PAYMENT_METHODS } from '../../../core/finance/master';
import type { PaymentMethod } from '../../../core/finance/models';
import { POSTING, recordOtherIncome, sum } from '../../../core/finance/ops';
import { downloadCsv } from '../../../core/utils';
import { ChartComponent } from '../../../shared/chart.component';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, CHART_COLORS, FySelectComponent, MoneyCardComponent } from './shared';

@Component({
  selector: 'app-other-income-page',
  imports: [FormsModule, RouterLink, ChartComponent, FieldComponent, PageHeaderComponent, MoneyCardComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="รายรับอื่น (OTHER_INCOME)" description="เงินอุดหนุนจากรัฐ ค่าเช่าสถานที่ เงินบริจาค รายได้กิจกรรม อบรม และดอกเบี้ย · บันทึก Dr เงินสด/ธนาคาร Cr รายได้อัตโนมัติ">
      <app-fy-select />
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <button hlmBtn size="sm" (click)="open()"><ng-icon name="lucidePlus" /> บันทึกรายรับ</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="รายรับอื่นทั้งปี" [value]="total()" icon="lucideArrowDownLeft" iconClass="bg-emerald-100 text-emerald-700" [hint]="rows().length + ' รายการ'" />
      @for (t of topTypes(); track t.value) {
        <app-money-card [label]="t.label" [value]="t.amount" icon="lucideCoins" [hint]="t.count + ' รายการ'" />
      }
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>สัดส่วนตามประเภท</h3></div>
        <div hlmCardContent><app-chart class="h-72" [config]="chart()" /></div>
      </section>
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader class="flex flex-row flex-wrap items-center gap-2">
          <div class="flex flex-wrap gap-1">
            <button hlmBtn size="sm" [variant]="type() === '' ? 'default' : 'outline'" (click)="type.set('')">ทั้งหมด</button>
            @for (t of types; track t.value) {
              <button hlmBtn size="sm" [variant]="type() === t.value ? 'default' : 'outline'" (click)="type.set(t.value)">{{ t.label }}</button>
            }
          </div>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>เลขที่ / วันที่</th>
                  <th hlmTh>ประเภท</th>
                  <th hlmTh>รายละเอียด</th>
                  <th hlmTh>ผู้จ่าย / ช่องทาง</th>
                  <th hlmTh class="text-right">จำนวนเงิน</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (r of filtered(); track r.income_id) {
                  <tr hlmTr>
                    <td hlmTd><p class="font-mono text-xs">{{ r.income_no }}</p><p class="text-muted-foreground text-xs">{{ r.income_date | thaiDate }}</p></td>
                    <td hlmTd><span hlmBadge variant="outline">{{ fs.incomeTypeLabel(r.income_type) }}</span></td>
                    <td hlmTd class="max-w-xs">{{ r.description }}</td>
                    <td hlmTd class="text-xs">{{ r.payer }}<br /><span class="text-muted-foreground">{{ fs.methodLabel(r.payment_method) }}</span></td>
                    <td hlmTd class="text-right font-medium tabular-nums">{{ r.amount | baht }}</td>
                    <td hlmTd class="text-right">
                      <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/journals" [queryParams]="{ q: r.income_no }" title="รายการบัญชี"><ng-icon name="lucideNotebookTabs" /></a>
                    </td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ไม่มีรายการ</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>บันทึกรายรับอื่น</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="วันที่" [required]="true"><input hlmInput type="date" [(ngModel)]="form.income_date" /></app-field>
          <app-field label="ประเภท" [required]="true">
            <hlm-native-select [(ngModel)]="form.income_type">
              @for (t of types; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="รายละเอียด" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="form.description" /></app-field>
          <app-field label="ผู้จ่ายเงิน"><input hlmInput [(ngModel)]="form.payer" /></app-field>
          <app-field label="จำนวนเงิน (บาท)" [required]="true"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
          <app-field label="ช่องทางรับเงิน" class="sm:col-span-2">
            <hlm-native-select [(ngModel)]="form.payment_method">
              @for (m of methods; track m.value) {
                <option hlmNativeSelectOption [value]="m.value">{{ m.label }}</option>
              }
            </hlm-native-select>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="formOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class OtherIncomePage {
  protected readonly fs = inject(FinanceService);
  protected readonly types = INCOME_TYPES;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly type = signal('');
  protected readonly formOpen = signal(false);
  protected form = this.blank();

  protected readonly rows = computed(() => {
    const { from, to } = this.fs.range();
    return this.fs
      .db()
      .otherIncomes.filter((i) => i.income_date >= from && i.income_date <= to)
      .sort((a, b) => b.income_date.localeCompare(a.income_date) || b.income_no.localeCompare(a.income_no));
  });
  protected readonly filtered = computed(() => this.rows().filter((r) => !this.type() || r.income_type === this.type()));
  protected readonly total = computed(() => sum(this.rows(), (r) => r.amount));
  protected readonly byType = computed(() =>
    INCOME_TYPES.map((t) => {
      const list = this.rows().filter((r) => r.income_type === t.value);
      return { ...t, count: list.length, amount: sum(list, (r) => r.amount) };
    }).sort((a, b) => b.amount - a.amount),
  );
  protected readonly topTypes = computed(() => this.byType().slice(0, 3));

  protected readonly chart = computed<ChartConfiguration>(() => {
    const data = this.byType().filter((t) => t.amount);
    return {
      type: 'doughnut',
      data: { labels: data.map((t) => t.label), datasets: [{ data: data.map((t) => t.amount), backgroundColor: CHART_COLORS }] },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' } as ChartConfiguration['options'],
    };
  });

  private blank() {
    return { income_date: this.fs.today, income_type: 'DONATION', description: '', payer: '', amount: 0, payment_method: 'TRANSFER' as PaymentMethod };
  }

  protected open(): void {
    this.form = this.blank();
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    if (!f.income_date || !f.description.trim()) {
      toast.error('กรุณากรอกวันที่และรายละเอียด');
      return;
    }
    const res = await this.fs.run(['otherIncomes', ...POSTING], (db) =>
      recordOtherIncome(db, { income_date: f.income_date, income_type: f.income_type, description: f.description.trim(), payer: f.payer.trim() || '-', amount: Number(f.amount), payment_method: f.payment_method }, FINANCE_OFFICER, this.fs.now()),
    );
    if (!res) return;
    this.formOpen.set(false);
    toast.success(`บันทึกรายรับ ${res.value.income_no} และลงบัญชีแล้ว`);
  }

  protected exportCsv(): void {
    downloadCsv('other-income.csv', [
      ['เลขที่', 'วันที่', 'ประเภท', 'รายละเอียด', 'ผู้จ่าย', 'ช่องทาง', 'จำนวนเงิน'],
      ...this.filtered().map((r) => [r.income_no, r.income_date, this.fs.incomeTypeLabel(r.income_type), r.description, r.payer, this.fs.methodLabel(r.payment_method), r.amount]),
    ]);
  }
}
