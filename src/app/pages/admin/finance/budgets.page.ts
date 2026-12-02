import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import type { ChartConfiguration } from 'chart.js';
import { FinanceService } from '../../../core/finance/finance.service';
import { FIN_DEPARTMENTS } from '../../../core/finance/master';
import { round2, sum } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent, MoneyCardComponent, pct } from './shared';
import { ChartComponent } from '../../../shared/chart.component';

@Component({
  selector: 'app-budgets-page',
  imports: [FormsModule, ChartComponent, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="งบประมาณ (BUDGET)" description="งบคงเหลือ = งบประมาณ − ยอดจอง − ใช้จริง ระบบตัดใช้จริงเมื่อจ่ายรายจ่าย ใบสำคัญจ่าย หรือเงินสดย่อย">
      <app-fy-select />
      <button hlmBtn size="sm" (click)="open(null)"><ng-icon name="lucidePlus" /> ตั้งงบประมาณ</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <app-money-card label="งบประมาณรวม" [value]="totals().budget" icon="lucidePiggyBank" [hint]="rows().length + ' ฝ่าย'" />
      <app-money-card label="ยอดจอง" [value]="totals().reserved" icon="lucideClock" iconClass="bg-amber-100 text-amber-700" />
      <app-money-card label="ใช้จริง" [value]="totals().used" icon="lucideArrowUpRight" iconClass="bg-red-100 text-red-700" [hint]="totals().rate + '% ของงบ'" />
      <app-money-card label="คงเหลือ" [value]="totals().left" icon="lucideWallet" iconClass="bg-emerald-100 text-emerald-700" [signed]="true" />
      <app-stat-card label="ฝ่ายที่ใช้เกินงบ" [value]="overCount()" icon="lucideTriangleAlert" iconClass="bg-amber-100 text-amber-700" />
    </div>

    <div class="grid gap-4 xl:grid-cols-5">
      <section hlmCard class="xl:col-span-3">
        <div hlmCardHeader><h3 hlmCardTitle>งบประมาณรายฝ่าย · {{ fs.fy()?.year_name }}</h3></div>
        <div hlmCardContent>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>ฝ่าย</th>
                  <th hlmTh class="text-right">งบประมาณ</th>
                  <th hlmTh class="text-right">จอง</th>
                  <th hlmTh class="text-right">ใช้จริง</th>
                  <th hlmTh class="text-right">คงเหลือ</th>
                  <th hlmTh class="w-40">การใช้งบ</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (b of rows(); track b.budget_id) {
                  <tr hlmTr class="cursor-pointer" [class.bg-muted]="selectedId() === b.budget_id" (click)="selectedId.set(b.budget_id)">
                    <td hlmTd><p>{{ fs.departmentName(b.department_id) }}</p><p class="text-muted-foreground text-xs">{{ b.description }}</p></td>
                    <td hlmTd class="text-right tabular-nums">{{ b.budget_amount | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ b.reserved | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ b.used | baht }}</td>
                    <td hlmTd class="text-right font-medium tabular-nums" [class.text-red-600]="b.left < 0">{{ b.left | baht }}</td>
                    <td hlmTd>
                      <div class="flex items-center gap-2">
                        <hlm-progress class="h-1.5 flex-1" [value]="b.rate > 100 ? 100 : b.rate"><hlm-progress-indicator [class.bg-red-500]="b.rate > 100" [class.bg-amber-500]="b.rate > 85 && b.rate <= 100" /></hlm-progress>
                        <span class="w-12 text-right text-xs tabular-nums">{{ b.rate }}%</span>
                      </div>
                    </td>
                    <td hlmTd class="text-right"><button hlmBtn variant="ghost" size="sm" (click)="open(b); $event.stopPropagation()"><ng-icon name="lucidePencilLine" /></button></td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ยังไม่ได้ตั้งงบประมาณสำหรับปีนี้</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader><h3 hlmCardTitle>งบประมาณเทียบการใช้จริง</h3></div>
        <div hlmCardContent><app-chart class="h-80" [config]="chart()" /></div>
      </section>
    </div>

    @if (selected(); as b) {
      <section hlmCard class="mt-4">
        <div hlmCardHeader>
          <h3 hlmCardTitle>รายการใช้งบ · {{ fs.departmentName(b.department_id) }}</h3>
          <p hlmCardDescription>{{ transactions().length }} รายการ รวม {{ b.used | baht }} บาท</p>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer class="max-h-96 overflow-y-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr><th hlmTh>วันที่</th><th hlmTh>ที่มา</th><th hlmTh>รายละเอียด</th><th hlmTh>ชนิด</th><th hlmTh class="text-right">จำนวนเงิน</th></tr>
              </thead>
              <tbody hlmTBody>
                @for (t of transactions(); track t.budget_trans_id) {
                  <tr hlmTr>
                    <td hlmTd>{{ t.transaction_date | thaiDate }}</td>
                    <td hlmTd class="text-xs">{{ refLabel(t.ref_type) }}</td>
                    <td hlmTd>{{ t.description }}</td>
                    <td hlmTd class="text-xs">{{ t.kind === 'COMMIT' ? 'จองงบ' : 'ใช้จริง' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ t.amount_used | baht }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    }

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header><h3 hlmDialogTitle>{{ editingId ? 'แก้ไขงบประมาณ' : 'ตั้งงบประมาณ' }} · {{ fs.fy()?.year_name }}</h3></hlm-dialog-header>
        <div class="grid gap-3">
          <app-field label="ฝ่าย" [required]="true">
            <hlm-native-select [(ngModel)]="form.department_id" [disabled]="!!editingId">
              @for (d of departments; track d.value) {
                <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="วงเงินงบประมาณ (บาท)" [required]="true"><input hlmInput type="number" min="0" [(ngModel)]="form.budget_amount" /></app-field>
          <app-field label="รายละเอียด"><input hlmInput [(ngModel)]="form.description" /></app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="formOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class BudgetsPage {
  protected readonly fs = inject(FinanceService);
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly selectedId = signal('');
  protected readonly formOpen = signal(false);
  protected editingId = '';
  protected form = { department_id: 'D-ADMIN', budget_amount: 0, description: '' };

  protected readonly rows = computed(() => {
    const used = this.fs.budgetUsed();
    const reserved = this.fs.budgetCommit();
    const order = FIN_DEPARTMENTS.map((d) => d.value);
    return this.fs
      .db()
      .budgets.filter((b) => b.fiscal_year_id === this.fs.fyId())
      .map((b) => {
        const u = round2(used.get(b.budget_id) ?? 0);
        const r = round2(reserved.get(b.budget_id) ?? 0);
        return { ...b, used: u, reserved: r, left: round2(b.budget_amount - r - u), rate: pct(u + r, b.budget_amount) };
      })
      .sort((a, b) => order.indexOf(a.department_id) - order.indexOf(b.department_id));
  });
  protected readonly totals = computed(() => {
    const budget = sum(this.rows(), (b) => b.budget_amount);
    const used = sum(this.rows(), (b) => b.used);
    const reserved = sum(this.rows(), (b) => b.reserved);
    return { budget, used, reserved, left: round2(budget - reserved - used), rate: pct(used + reserved, budget) };
  });
  protected readonly overCount = computed(() => this.rows().filter((b) => b.left < 0).length);
  protected readonly selected = computed(() => this.rows().find((b) => b.budget_id === this.selectedId()));
  protected readonly transactions = computed(() =>
    this.fs
      .db()
      .budgetTransactions.filter((t) => t.budget_id === this.selectedId())
      .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)),
  );

  protected readonly chart = computed<ChartConfiguration>(() => {
    const rows = this.rows();
    return {
      type: 'bar',
      data: {
        labels: rows.map((b) => this.fs.departmentName(b.department_id).replace('ฝ่าย', '')),
        datasets: [
          { label: 'งบประมาณ', data: rows.map((b) => b.budget_amount), backgroundColor: '#cbd5e1' },
          { label: 'จอง', data: rows.map((b) => b.reserved), backgroundColor: '#f59e0b' },
          { label: 'ใช้จริง', data: rows.map((b) => b.used), backgroundColor: rows.map((b) => (b.left < 0 ? '#dc2626' : '#2563eb')) },
        ],
      },
      options: { indexAxis: 'y', plugins: { legend: { position: 'bottom' } } },
    } as ChartConfiguration;
  });

  protected refLabel(type: string): string {
    return { EXPENSE: 'รายจ่าย', AP_INVOICE: 'ตั้งหนี้เจ้าหนี้', REQUEST: 'ขอใช้งบ', VOUCHER: 'ใบสำคัญจ่าย', PETTY: 'เงินสดย่อย', MANUAL: 'ปรับปรุง' }[type] ?? type;
  }

  protected open(b: { budget_id: string; department_id: string; budget_amount: number; description: string } | null): void {
    this.editingId = b?.budget_id ?? '';
    const taken = new Set(this.rows().map((r) => r.department_id));
    this.form = b
      ? { department_id: b.department_id, budget_amount: b.budget_amount, description: b.description }
      : { department_id: FIN_DEPARTMENTS.find((d) => !taken.has(d.value))?.value ?? 'D-ADMIN', budget_amount: 0, description: '' };
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const fyId = this.fs.fyId();
    const amount = Number(f.budget_amount);
    if (!(amount > 0)) {
      toast.error('วงเงินต้องมากกว่า 0');
      return;
    }
    const id = this.editingId || `BG-${fyId.replace('FY-', '')}-${f.department_id}`;
    if (!this.editingId && this.fs.db().budgets.some((b) => b.budget_id === id || (b.fiscal_year_id === fyId && b.department_id === f.department_id))) {
      toast.error('ฝ่ายนี้มีงบประมาณในปีนี้แล้ว (แก้ไขแทน)');
      return;
    }
    await this.fs.store.mutate(['budgets'], (db) => {
      const row = db.budgets.find((b) => b.budget_id === id);
      if (row) Object.assign(row, { budget_amount: amount, description: f.description.trim() });
      else db.budgets.push({ budget_id: id, fiscal_year_id: fyId, department_id: f.department_id, project: '', category: '', budget_amount: amount, description: f.description.trim() });
    });
    this.formOpen.set(false);
    toast.success('บันทึกงบประมาณแล้ว');
  }
}
