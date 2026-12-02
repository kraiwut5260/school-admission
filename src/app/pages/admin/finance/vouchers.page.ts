import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { EXPENSE_TYPES, FIN_DEPARTMENTS, FINANCE_APPROVER, FINANCE_OFFICER } from '../../../core/finance/master';
import type { FnVoucher, PaymentMethod } from '../../../core/finance/models';
import { POSTING, approveVoucher, cancelVoucher, newVoucher, payVoucher, round2, voucherNet } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe } from './shared';

@Component({
  selector: 'app-vouchers-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ใบสำคัญจ่าย" description="บันทึกยอดก่อนภาษี ส่วนลด VAT และหัก ณ ที่จ่าย แล้วจ่ายยอดสุทธิ">
      @if (fs.can('account')) {
        <button hlmBtn size="sm" (click)="open.set(true)"><ng-icon name="lucidePlus" /> ออกใบสำคัญจ่าย</button>
      }
    </app-page-header>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer class="max-h-[70vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่</th>
                <th hlmTh>จ่ายให้</th>
                <th hlmTh class="text-right">ฐาน</th>
                <th hlmTh class="text-right">VAT</th>
                <th hlmTh class="text-right">หัก ณ ที่จ่าย</th>
                <th hlmTh class="text-right">สุทธิ</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (v of rows(); track v.voucher_id) {
                <tr hlmTr [class.opacity-50]="v.status === 'CANCEL'">
                  <td hlmTd class="font-mono text-xs">{{ v.voucher_no }}<br /><span class="text-muted-foreground">{{ v.voucher_date | thaiDate }}</span></td>
                  <td hlmTd class="text-xs">{{ v.payee }}<br />{{ v.description }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ v.base_amount | baht }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ v.vat_amount | baht }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ v.wht_amount | baht }}</td>
                  <td hlmTd class="text-right font-medium tabular-nums">{{ v.net_amount | baht }}</td>
                  <td hlmTd class="text-xs">{{ label(v.status) }}</td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    @if (v.status === 'DRAFT' && fs.can('approve')) {
                      <button hlmBtn size="sm" (click)="approve(v)">อนุมัติ</button>
                      <button hlmBtn variant="ghost" size="sm" (click)="cancel(v)">ยกเลิก</button>
                    }
                    @if (v.status === 'APPROVED' && fs.can('account')) {
                      <button hlmBtn size="sm" (click)="pay(v)">จ่ายเงิน</button>
                    }
                    @if (v.status === 'PAID') {
                      <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/journals" [queryParams]="{ q: v.voucher_no }"><ng-icon name="lucideNotebookTabs" /></a>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground py-8 text-center">ยังไม่มีใบสำคัญจ่าย</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="open() ? 'open' : 'closed'" (closed)="open.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>ใบสำคัญจ่าย</h3>
          <p class="text-muted-foreground text-sm">ยอดสุทธิ {{ net() | baht }} บาท</p>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="วันที่"><input hlmInput type="date" [(ngModel)]="form.voucher_date" /></app-field>
          <app-field label="จ่ายให้"><input hlmInput [(ngModel)]="form.payee" /></app-field>
          <app-field label="รายการ" class="sm:col-span-2"><input hlmInput [(ngModel)]="form.description" /></app-field>
          <app-field label="จำนวนเงิน"><input hlmInput type="number" min="0" [(ngModel)]="form.base_amount" /></app-field>
          <app-field label="ส่วนลด"><input hlmInput type="number" min="0" [(ngModel)]="form.discount_amount" /></app-field>
          <app-field label="VAT"><input hlmInput type="number" min="0" [(ngModel)]="form.vat_amount" /></app-field>
          <app-field label="หัก ณ ที่จ่าย"><input hlmInput type="number" min="0" [(ngModel)]="form.wht_amount" /></app-field>
          <app-field label="ฝ่าย">
            <hlm-native-select [(ngModel)]="form.department_id">
              @for (d of departments; track d.value) {
                <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ประเภทค่าใช้จ่าย">
            <hlm-native-select [(ngModel)]="form.expense_type">
              @for (t of types; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="open.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึกร่าง</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class VouchersPage {
  protected readonly fs = inject(FinanceService);
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly types = EXPENSE_TYPES;
  protected readonly open = signal(false);
  protected form = this.blank();

  protected readonly rows = computed(() => [...this.fs.db().vouchers].sort((a, b) => b.voucher_date.localeCompare(a.voucher_date)));
  protected readonly net = computed(() => voucherNet(Number(this.form.base_amount) || 0, Number(this.form.discount_amount) || 0, Number(this.form.vat_amount) || 0, Number(this.form.wht_amount) || 0));

  protected label(status: FnVoucher['status']): string {
    return { DRAFT: 'ร่าง', APPROVED: 'อนุมัติแล้ว', PAID: 'จ่ายแล้ว', CANCEL: 'ยกเลิก' }[status];
  }

  private blank() {
    return { voucher_date: this.fs.today, payee: '', description: '', department_id: 'D-ADMIN', expense_type: 'OFFICE', base_amount: 0, discount_amount: 0, vat_amount: 0, wht_amount: 0, payment_method: 'TRANSFER' as PaymentMethod };
  }

  protected async save(): Promise<void> {
    const f = this.form;
    if (!f.payee.trim() || !f.description.trim()) {
      toast.error('ระบุผู้รับเงินและรายการ');
      return;
    }
    const res = await this.fs.run(['vouchers', 'meta'], (db) =>
      newVoucher(db, { ...f, payee: f.payee.trim(), description: f.description.trim(), base_amount: Number(f.base_amount), discount_amount: Number(f.discount_amount), vat_amount: Number(f.vat_amount), wht_amount: Number(f.wht_amount) }).voucher_no,
    );
    if (!res) return;
    this.open.set(false);
    this.form = this.blank();
    toast.success(`บันทึก ${res.value}`);
  }

  protected async approve(v: FnVoucher): Promise<void> {
    const res = await this.fs.run(['vouchers', 'auditLogs'], (db) => approveVoucher(db, v.voucher_id, FINANCE_APPROVER, this.fs.now()));
    if (res) toast.success(`อนุมัติ ${v.voucher_no}`);
  }

  protected async pay(v: FnVoucher): Promise<void> {
    const res = await this.fs.run(['vouchers', 'budgetTransactions', 'auditLogs', ...POSTING], (db) => payVoucher(db, v.voucher_id, this.fs.today, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`จ่าย ${v.voucher_no} สุทธิ ${round2(v.net_amount).toLocaleString()} บาท`);
  }

  protected async cancel(v: FnVoucher): Promise<void> {
    const res = await this.fs.run(['vouchers', 'auditLogs'], (db) => cancelVoucher(db, v.voucher_id, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success('ยกเลิกใบสำคัญจ่ายแล้ว');
  }
}
