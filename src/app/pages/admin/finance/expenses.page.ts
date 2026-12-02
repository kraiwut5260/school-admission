import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { EXPENSE_STATUSES, EXPENSE_TYPES, FIN_DEPARTMENTS, FINANCE_APPROVER, FINANCE_OFFICER, PAYMENT_METHODS } from '../../../core/finance/master';
import type { ExpenseStatus, FnExpense, PaymentMethod } from '../../../core/finance/models';
import { advanceExpense, budgetFor, newExpense, payExpense, POSTING, round2, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent, MoneyCardComponent, toneOf } from './shared';

@Component({
  selector: 'app-expenses-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="รายจ่าย (EXPENSE)" description="บันทึกรายจ่าย → ผู้อำนวยการอนุมัติ → จ่ายเงิน · ระบบลงบัญชี Dr ค่าใช้จ่าย Cr เงินสด/ธนาคาร และตัดงบประมาณของฝ่ายอัตโนมัติ">
      <app-fy-select />
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <button hlmBtn size="sm" (click)="open(null)"><ng-icon name="lucidePlus" /> บันทึกรายจ่าย</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="จ่ายแล้วทั้งปี" [value]="amountOf('PAID')" icon="lucideArrowUpRight" iconClass="bg-red-100 text-red-700" [hint]="countOf('PAID') + ' รายการ'" />
      <app-money-card label="รออนุมัติ" [value]="amountOf('DRAFT')" icon="lucideClock" iconClass="bg-slate-100 text-slate-700" [hint]="countOf('DRAFT') + ' รายการ'" />
      <app-money-card label="อนุมัติแล้ว รอจ่าย" [value]="amountOf('APPROVED')" icon="lucideWallet" iconClass="bg-amber-100 text-amber-700" [hint]="countOf('APPROVED') + ' รายการ'" />
      <app-stat-card label="ยกเลิก" [value]="countOf('CANCEL')" icon="lucideBan" iconClass="bg-red-100 text-red-700" />
    </div>

    <section hlmCard>
      <div hlmCardHeader class="flex flex-row flex-wrap items-center gap-2">
        <div class="flex flex-wrap gap-1">
          <button hlmBtn size="sm" [variant]="status() === '' ? 'default' : 'outline'" (click)="status.set('')">ทั้งหมด</button>
          @for (s of statuses; track s.value) {
            <button hlmBtn size="sm" [variant]="status() === s.value ? 'default' : 'outline'" (click)="status.set(s.value)">{{ s.label }} ({{ countOf(s.value) }})</button>
          }
        </div>
        <hlm-native-select size="sm" [ngModel]="type()" (ngModelChange)="type.set($event)">
          <option hlmNativeSelectOption value="">ทุกประเภท</option>
          @for (t of types; track t.value) {
            <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
          }
        </hlm-native-select>
        <hlm-native-select size="sm" [ngModel]="dept()" (ngModelChange)="dept.set($event)">
          <option hlmNativeSelectOption value="">ทุกฝ่าย</option>
          @for (d of departments; track d.value) {
            <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
          }
        </hlm-native-select>
        <input hlmInput class="ml-auto h-8 w-52" placeholder="ค้นหา" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      </div>
      <div hlmCardContent>
        <div hlmTableContainer class="max-h-[65vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่ / วันที่</th>
                <th hlmTh>ประเภท</th>
                <th hlmTh>รายละเอียด</th>
                <th hlmTh>ฝ่าย</th>
                <th hlmTh>ผู้รับเงิน</th>
                <th hlmTh class="text-right">จำนวนเงิน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (e of filtered(); track e.expense_id) {
                <tr hlmTr [class.opacity-50]="e.status === 'CANCEL'">
                  <td hlmTd><p class="font-mono text-xs">{{ e.expense_no }}</p><p class="text-muted-foreground text-xs">{{ e.expense_date | thaiDate }}</p></td>
                  <td hlmTd class="text-xs">{{ fs.expenseTypeLabel(e.expense_type) }}</td>
                  <td hlmTd class="max-w-xs">{{ e.description }}</td>
                  <td hlmTd class="text-xs">{{ fs.departmentName(e.department_id) }}</td>
                  <td hlmTd class="text-xs">{{ e.payee }}<br /><span class="text-muted-foreground">{{ fs.methodLabel(e.payment_method) }}</span></td>
                  <td hlmTd class="text-right font-medium tabular-nums">{{ e.amount | baht }}</td>
                  <td hlmTd>
                    <span hlmBadge variant="outline" [class]="tone(e.status)">{{ statusLabel(e.status) }}</span>
                    @if (e.paid_date) {
                      <p class="text-muted-foreground text-xs">จ่าย {{ e.paid_date | thaiDate }}</p>
                    }
                  </td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    @switch (e.status) {
                      @case ('DRAFT') {
                        <button hlmBtn variant="ghost" size="sm" (click)="advance(e)">ส่งหัวหน้า</button>
                        <button hlmBtn variant="ghost" size="sm" (click)="open(e)"><ng-icon name="lucidePencilLine" /></button>
                        <button hlmBtn variant="ghost" size="sm" (click)="cancel(e)"><ng-icon name="lucideBan" /></button>
                      }
                      @case ('HEAD') {
                        <button hlmBtn variant="ghost" size="sm" (click)="advance(e)">การเงินตรวจ</button>
                        <button hlmBtn variant="ghost" size="sm" (click)="cancel(e)"><ng-icon name="lucideBan" /></button>
                      }
                      @case ('FINANCE') {
                        <button hlmBtn variant="ghost" size="sm" (click)="advance(e)">ผู้บริหารอนุมัติ</button>
                        <button hlmBtn variant="ghost" size="sm" (click)="cancel(e)"><ng-icon name="lucideBan" /></button>
                      }
                      @case ('APPROVED') {
                        <button hlmBtn size="sm" (click)="openPay(e)"><ng-icon name="lucideBanknote" /> จ่ายเงิน</button>
                        <button hlmBtn variant="ghost" size="sm" (click)="cancel(e)"><ng-icon name="lucideBan" /></button>
                      }
                      @case ('PAID') {
                        <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/journals" [queryParams]="{ q: e.expense_no }" title="รายการบัญชี"><ng-icon name="lucideNotebookTabs" /></a>
                      }
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground py-8 text-center">ไม่มีรายการ</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>{{ editingId ? 'แก้ไขรายจ่าย' : 'บันทึกรายจ่าย' }}</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="วันที่" [required]="true"><input hlmInput type="date" [(ngModel)]="form.expense_date" /></app-field>
          <app-field label="ประเภท" [required]="true">
            <hlm-native-select [(ngModel)]="form.expense_type">
              @for (t of types; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="รายละเอียด" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="form.description" /></app-field>
          <app-field label="ฝ่าย (ตัดงบประมาณ)">
            <hlm-native-select [(ngModel)]="form.department_id">
              @for (d of departments; track d.value) {
                <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="จำนวนเงิน (บาท)" [required]="true"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
          <app-field label="ผู้รับเงิน"><input hlmInput [(ngModel)]="form.payee" /></app-field>
          <app-field label="ช่องทางจ่าย">
            <hlm-native-select [(ngModel)]="form.payment_method">
              @for (m of methods; track m.value) {
                <option hlmNativeSelectOption [value]="m.value">{{ m.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <p class="text-muted-foreground text-xs sm:col-span-2">{{ budgetText(form.expense_date, form.department_id, form.amount) }}</p>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="formOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก (รออนุมัติ)</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="paying() ? 'open' : 'closed'" (closed)="paying.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (paying(); as e) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>จ่ายเงิน {{ e.expense_no }}</h3>
            <p class="text-muted-foreground text-sm">{{ e.description }} · {{ e.amount | baht }} บาท</p>
          </hlm-dialog-header>
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="วันที่จ่าย"><input hlmInput type="date" [(ngModel)]="payForm.date" /></app-field>
            <app-field label="ช่องทางจ่าย">
              <hlm-native-select [(ngModel)]="payForm.method">
                @for (m of methods; track m.value) {
                  <option hlmNativeSelectOption [value]="m.value">{{ m.label }}</option>
                }
              </hlm-native-select>
            </app-field>
          </div>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="paying.set(null)">ยกเลิก</button>
            <button hlmBtn (click)="pay(e)">ยืนยันจ่ายเงิน</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ExpensesPage {
  protected readonly fs = inject(FinanceService);
  protected readonly statuses = EXPENSE_STATUSES;
  protected readonly types = EXPENSE_TYPES;
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly methods = PAYMENT_METHODS;
  protected readonly status = signal<ExpenseStatus | ''>('');
  protected readonly type = signal('');
  protected readonly dept = signal('');
  protected readonly q = signal('');
  protected readonly formOpen = signal(false);
  protected readonly paying = signal<FnExpense | null>(null);
  protected editingId = '';
  protected form = this.blank();
  protected payForm = { date: this.fs.today, method: 'TRANSFER' as PaymentMethod };

  protected readonly rows = computed(() => {
    const { from } = this.fs.range();
    const to = this.fs.fy()?.end_date ?? this.fs.today;
    return this.fs
      .db()
      .expenses.filter((e) => e.expense_date >= from && e.expense_date <= to)
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.expense_no.localeCompare(a.expense_no));
  });
  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.rows().filter(
      (e) =>
        (!this.status() || e.status === this.status()) &&
        (!this.type() || e.expense_type === this.type()) &&
        (!this.dept() || e.department_id === this.dept()) &&
        (!q || e.expense_no.toLowerCase().includes(q) || e.description.toLowerCase().includes(q) || e.payee.toLowerCase().includes(q)),
    );
  });

  protected countOf(status: ExpenseStatus): number {
    return this.rows().filter((e) => e.status === status).length;
  }

  protected amountOf(status: ExpenseStatus): number {
    return sum(this.rows().filter((e) => e.status === status), (e) => e.amount);
  }

  protected tone(status: string): string {
    return toneOf(EXPENSE_STATUSES, status);
  }

  protected statusLabel(status: ExpenseStatus): string {
    return labelOf(EXPENSE_STATUSES, status);
  }

  protected budgetText(date: string, dept: string, amount: number): string {
    const b = budgetFor(this.fs.db(), date, dept);
    if (!b) return 'ฝ่ายนี้ยังไม่มีงบประมาณในปีงบประมาณของวันที่เลือก';
    const left = round2(b.budget_amount - (this.fs.budgetUsed().get(b.budget_id) ?? 0));
    const after = round2(left - (Number(amount) || 0));
    return `งบประมาณคงเหลือของฝ่าย ${left.toLocaleString()} บาท${after < 0 ? ` · เกินงบ ${(-after).toLocaleString()} บาท` : ` · หลังรายการนี้เหลือ ${after.toLocaleString()} บาท`}`;
  }

  private blank() {
    return { expense_date: this.fs.today, expense_type: 'OFFICE', description: '', amount: 0, department_id: 'D-ADMIN', payee: '', payment_method: 'TRANSFER' as PaymentMethod };
  }

  protected open(e: FnExpense | null): void {
    this.editingId = e?.expense_id ?? '';
    this.form = e
      ? { expense_date: e.expense_date, expense_type: e.expense_type, description: e.description, amount: e.amount, department_id: e.department_id, payee: e.payee, payment_method: e.payment_method }
      : this.blank();
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    if (!f.expense_date || !f.description.trim()) {
      toast.error('กรุณากรอกวันที่และรายละเอียด');
      return;
    }
    const input = { ...f, description: f.description.trim(), payee: f.payee.trim() || '-', amount: Number(f.amount) };
    const res = await this.fs.run(['expenses', 'meta'], (db) => {
      const row = db.expenses.find((x) => x.expense_id === this.editingId);
      if (!row) return newExpense(db, input).expense_no;
      Object.assign(row, { ...input, amount: round2(input.amount) });
      return row.expense_no;
    });
    if (!res) return;
    this.formOpen.set(false);
    toast.success(`บันทึกรายจ่าย ${res.value} (รออนุมัติ)`);
  }

  protected async advance(e: FnExpense): Promise<void> {
    if (e.status === 'FINANCE') {
      const b = budgetFor(this.fs.db(), e.expense_date, e.department_id);
      const left = b ? b.budget_amount - (this.fs.budgetUsed().get(b.budget_id) ?? 0) - (this.fs.budgetCommit().get(b.budget_id) ?? 0) : Infinity;
      if (e.amount > left && !confirm(`รายการนี้เกินงบคงเหลือของ${this.fs.departmentName(e.department_id)} ยืนยันอนุมัติ?`)) return;
    }
    const res = await this.fs.run(['expenses', 'auditLogs'], (db) => advanceExpense(db, e.expense_id, e.status === 'FINANCE' ? FINANCE_APPROVER : FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`เลื่อนขั้น ${e.expense_no} แล้ว`);
  }

  protected openPay(e: FnExpense): void {
    this.payForm = { date: this.fs.today, method: e.payment_method };
    this.paying.set(e);
  }

  protected async pay(e: FnExpense): Promise<void> {
    const f = this.payForm;
    const res = await this.fs.run(['expenses', 'budgetTransactions', 'auditLogs', ...POSTING], (db) => {
      db.expenses.find((x) => x.expense_id === e.expense_id)!.payment_method = f.method;
      payExpense(db, e.expense_id, f.date, FINANCE_OFFICER, this.fs.now());
    });
    if (!res) return;
    this.paying.set(null);
    toast.success(`จ่ายเงิน ${e.expense_no} และลงบัญชีแล้ว`);
  }

  protected async cancel(e: FnExpense): Promise<void> {
    if (!confirm(`ยกเลิกรายจ่าย ${e.expense_no}?`)) return;
    await this.fs.store.mutate(['expenses'], (db) => {
      db.expenses.find((x) => x.expense_id === e.expense_id)!.status = 'CANCEL';
    });
    toast.success('ยกเลิกรายจ่ายแล้ว');
  }

  protected exportCsv(): void {
    downloadCsv('expenses.csv', [
      ['เลขที่', 'วันที่', 'ประเภท', 'รายละเอียด', 'ฝ่าย', 'ผู้รับเงิน', 'จำนวนเงิน', 'สถานะ', 'วันที่จ่าย'],
      ...this.filtered().map((e) => [e.expense_no, e.expense_date, this.fs.expenseTypeLabel(e.expense_type), e.description, this.fs.departmentName(e.department_id), e.payee, e.amount, this.statusLabel(e.status), e.paid_date ?? '']),
    ]);
  }
}
