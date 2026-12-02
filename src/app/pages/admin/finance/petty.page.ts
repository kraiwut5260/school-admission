import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { EXPENSE_TYPES, FIN_DEPARTMENTS, FINANCE_OFFICER } from '../../../core/finance/master';
import { POSTING, openPetty, pettyBalance, replenishPetty, spendPetty } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, MoneyCardComponent } from './shared';

@Component({
  selector: 'app-petty-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="เงินสดย่อย" description="วงเงินสำหรับค่าใช้จ่ายเล็กน้อย เบิกแล้วคงเหลือลดลง และเติมเงินกลับได้ไม่เกินวงเงิน">
      @if (fs.can('account') && !opened()) {
        <button hlmBtn size="sm" (click)="openFund()">เปิดวงเงิน</button>
      }
    </app-page-header>

    @if (fund(); as f) {
      <div class="mb-6 grid gap-4 sm:grid-cols-3">
        <app-money-card label="วงเงิน" [value]="f.limit_amount" icon="lucideWallet" [hint]="f.custodian" />
        <app-money-card label="คงเหลือ" [value]="balance()" icon="lucideBanknote" iconClass="bg-emerald-100 text-emerald-700" />
        <app-money-card label="เบิกไปแล้ว" [value]="spent()" icon="lucideArrowUpRight" iconClass="bg-red-100 text-red-700" />
      </div>

      @if (fs.can('account')) {
        <section hlmCard class="mb-4">
          <div hlmCardHeader><h3 hlmCardTitle>{{ mode() === 'SPEND' ? 'เบิกเงินสดย่อย' : 'เติมวงเงิน' }}</h3></div>
          <div hlmCardContent class="grid gap-3 sm:grid-cols-4">
            <app-field label="วันที่"><input hlmInput type="date" [(ngModel)]="form.date" /></app-field>
            @if (mode() === 'SPEND') {
              <app-field label="รายการ" class="sm:col-span-2"><input hlmInput [(ngModel)]="form.description" placeholder="ซื้อปากกา / ค่าส่งเอกสาร" /></app-field>
              <app-field label="จำนวนเงิน"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
              <app-field label="ประเภท">
                <hlm-native-select [(ngModel)]="form.expense_type">
                  @for (t of types; track t.value) {
                    <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
                  }
                </hlm-native-select>
              </app-field>
              <app-field label="ฝ่าย">
                <hlm-native-select [(ngModel)]="form.department_id">
                  @for (d of departments; track d.value) {
                    <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
                  }
                </hlm-native-select>
              </app-field>
            } @else {
              <app-field label="จำนวนเงินที่เติม"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
            }
            <div class="flex items-end gap-2">
              <button hlmBtn variant="outline" (click)="mode.set(mode() === 'SPEND' ? 'REPLENISH' : 'SPEND')">{{ mode() === 'SPEND' ? 'สลับเป็นเติมเงิน' : 'สลับเป็นเบิก' }}</button>
              <button hlmBtn (click)="save()">บันทึก</button>
            </div>
          </div>
        </section>
      }

      <section hlmCard>
        <div hlmCardContent>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr><th hlmTh>เลขที่</th><th hlmTh>วันที่</th><th hlmTh>รายการ</th><th hlmTh class="text-right">จำนวนเงิน</th></tr>
            </thead>
            <tbody hlmTBody>
              @for (t of txns(); track t.txn_id) {
                <tr hlmTr>
                  <td hlmTd class="font-mono text-xs">{{ t.txn_no }}</td>
                  <td hlmTd>{{ t.txn_date | thaiDate }}</td>
                  <td hlmTd>{{ kindLabel(t.kind) }} · {{ t.description }}</td>
                  <td hlmTd class="text-right tabular-nums" [class.text-red-600]="t.kind === 'SPEND'">{{ t.kind === 'SPEND' ? '-' : '' }}{{ t.amount | baht }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class PettyPage {
  protected readonly fs = inject(FinanceService);
  protected readonly types = EXPENSE_TYPES;
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly mode = signal<'SPEND' | 'REPLENISH'>('SPEND');
  protected form = { date: this.fs.today, description: '', amount: 0, expense_type: 'OFFICE', department_id: 'D-ADMIN' };

  protected readonly fund = computed(() => this.fs.db().pettyFunds.find((f) => f.status === 'ACTIVE'));
  protected readonly txns = computed(() => this.fs.db().pettyTxns.filter((t) => t.fund_id === this.fund()?.fund_id).sort((a, b) => b.txn_date.localeCompare(a.txn_date)));
  protected readonly balance = computed(() => pettyBalance(this.fs.db(), this.fund()?.fund_id ?? ''));
  protected readonly spent = computed(() => this.txns().filter((t) => t.kind === 'SPEND').reduce((s, t) => s + t.amount, 0));
  protected readonly opened = computed(() => this.txns().some((t) => t.kind === 'OPEN'));

  protected kindLabel(kind: string): string {
    return kind === 'OPEN' ? 'เปิดวงเงิน' : kind === 'REPLENISH' ? 'เติมเงิน' : 'เบิก';
  }

  protected async openFund(): Promise<void> {
    const fund = this.fund();
    if (!fund) return;
    const res = await this.fs.run(['pettyTxns', 'meta', 'auditLogs', ...POSTING], (db) => openPetty(db, fund.fund_id, fund.limit_amount, this.fs.today, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`เปิดวงเงิน ${fund.limit_amount.toLocaleString()} บาทแล้ว`);
  }

  protected async save(): Promise<void> {
    const fund = this.fund();
    const f = this.form;
    if (!fund || !(Number(f.amount) > 0)) {
      toast.error('ระบุจำนวนเงิน');
      return;
    }
    const tables = ['pettyTxns', 'meta', 'auditLogs', 'budgetTransactions', ...POSTING] as const;
    const res = await this.fs.run([...tables], (db) => {
      if (this.mode() === 'REPLENISH') replenishPetty(db, fund.fund_id, Number(f.amount), f.date, FINANCE_OFFICER, this.fs.now());
      else spendPetty(db, { fund_id: fund.fund_id, date: f.date, description: f.description, amount: Number(f.amount), expense_type: f.expense_type, department_id: f.department_id, by: FINANCE_OFFICER, now: this.fs.now() });
    });
    if (!res) return;
    this.form = { ...this.form, description: '', amount: 0 };
    toast.success(this.mode() === 'SPEND' ? 'บันทึกการเบิกแล้ว' : 'เติมวงเงินแล้ว');
  }
}
