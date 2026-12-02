import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { FINANCE_APPROVER, FINANCE_OFFICER } from '../../../core/finance/master';
import type { FnRefund } from '../../../core/finance/models';
import { POSTING, approveRefund, payRefund, rejectRefund, requestRefund, round2 } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe } from './shared';

const TONE: Record<FnRefund['status'], string> = {
  REQUESTED: 'bg-slate-100 text-slate-700',
  APPROVED: 'bg-amber-100 text-amber-800',
  PAID: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-700',
};

@Component({
  selector: 'app-refunds-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="คืนเงิน" description="ขอคืนจากใบเสร็จเดิม → ผู้มีอำนาจอนุมัติ → จ่ายคืนและลงบัญชี โดยไม่ลบรายการเดิม">
      @if (fs.can('collect')) {
        <button hlmBtn size="sm" (click)="open.set(true)"><ng-icon name="lucideUndo2" /> ขอคืนเงิน</button>
      }
    </app-page-header>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer class="max-h-[70vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่</th>
                <th hlmTh>นักเรียน</th>
                <th hlmTh>เหตุผล</th>
                <th hlmTh class="text-right">จำนวนเงิน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of rows(); track r.refund_id) {
                <tr hlmTr>
                  <td hlmTd class="font-mono text-xs">{{ r.refund_no }}<br /><span class="text-muted-foreground">{{ receiptNo(r.receipt_id) }}</span></td>
                  <td hlmTd class="text-xs">{{ fs.studentName(r.student_id) }}<br /><span class="text-muted-foreground">{{ r.bank_account }}</span></td>
                  <td hlmTd class="max-w-xs text-xs">{{ r.reason }}{{ r.close_debt ? ' · ปิดหนี้' : '' }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.amount | baht }}</td>
                  <td hlmTd>
                    <span hlmBadge variant="outline" [class]="tone[r.status]">{{ label(r.status) }}</span>
                    @if (r.approved_by) {
                      <p class="text-muted-foreground text-xs">{{ r.approved_by }}</p>
                    }
                  </td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    @if (r.status === 'REQUESTED' && fs.can('approve')) {
                      <button hlmBtn size="sm" (click)="approve(r)">อนุมัติ</button>
                      <button hlmBtn variant="ghost" size="sm" (click)="reject(r)">ปฏิเสธ</button>
                    }
                    @if (r.status === 'APPROVED' && fs.can('collect')) {
                      <button hlmBtn size="sm" (click)="pay(r)"><ng-icon name="lucideBanknote" /> จ่ายคืน</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ยังไม่มีคำขอคืนเงิน</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="open() ? 'open' : 'closed'" (closed)="open.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>ขอคืนเงิน</h3></hlm-dialog-header>
        <div class="grid gap-3">
          <app-field label="ค้นหาใบเสร็จ">
            <input hlmInput placeholder="เลขที่ใบเสร็จ หรือชื่อนักเรียน" [ngModel]="q()" (ngModelChange)="q.set($event)" />
          </app-field>
          <app-field label="ใบเสร็จ" [required]="true">
            <hlm-native-select [(ngModel)]="form.receipt_id">
              <option hlmNativeSelectOption value="">เลือก</option>
              @for (r of receipts(); track r.receipt_id) {
                <option hlmNativeSelectOption [value]="r.receipt_id">{{ r.receipt_no }} · {{ fs.studentName(r.student_id) }} · คืนได้ {{ r.room | baht }}</option>
              }
            </hlm-native-select>
          </app-field>
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="จำนวนเงิน"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
            <app-field label="บัญชีรับเงินคืน"><input hlmInput [(ngModel)]="form.bank_account" /></app-field>
          </div>
          <app-field label="เหตุผล"><input hlmInput [(ngModel)]="form.reason" /></app-field>
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="form.close_debt" (checkedChange)="form.close_debt = $event" /> ปิดหนี้ทั้งใบเมื่อคืนครบ (ย้ายโรงเรียน / ถอน)</label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="open.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">ส่งคำขอ</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class RefundsPage {
  protected readonly fs = inject(FinanceService);
  protected readonly tone = TONE;
  protected readonly open = signal(false);
  protected readonly q = signal('');
  protected form = { receipt_id: '', amount: 0, reason: '', bank_account: '', close_debt: false };

  protected readonly rows = computed(() => [...this.fs.db().refunds].sort((a, b) => b.refund_no.localeCompare(a.refund_no)));
  protected readonly receipts = computed(() => {
    const q = this.q().trim().toLowerCase();
    const held = new Map<string, number>();
    for (const f of this.fs.db().refunds) if (f.status !== 'REJECTED') held.set(f.receipt_id, (held.get(f.receipt_id) ?? 0) + f.amount);
    return this.fs
      .db()
      .receipts.filter((r) => r.status === 'ISSUED')
      .map((r) => ({ ...r, room: round2(r.applied_amount - (held.get(r.receipt_id) ?? 0)) }))
      .filter((r) => r.room > 0 && (!q || r.receipt_no.toLowerCase().includes(q) || this.fs.studentName(r.student_id).toLowerCase().includes(q)))
      .slice(0, 40);
  });

  protected label(status: FnRefund['status']): string {
    return { REQUESTED: 'รออนุมัติ', APPROVED: 'อนุมัติแล้ว', PAID: 'จ่ายแล้ว', REJECTED: 'ปฏิเสธ' }[status];
  }

  protected receiptNo(id: string): string {
    return this.fs.db().receipts.find((r) => r.receipt_id === id)?.receipt_no ?? id;
  }

  protected async save(): Promise<void> {
    const f = this.form;
    if (!f.receipt_id || !(Number(f.amount) > 0) || !f.reason.trim()) {
      toast.error('เลือกใบเสร็จ จำนวนเงิน และเหตุผล');
      return;
    }
    const res = await this.fs.run(['refunds', 'meta', 'auditLogs'], (db) =>
      requestRefund(db, { receipt_id: f.receipt_id, amount: Number(f.amount), reason: f.reason, bank_account: f.bank_account, close_debt: f.close_debt, by: FINANCE_OFFICER, now: this.fs.now() }),
    );
    if (!res) return;
    this.open.set(false);
    toast.success(`บันทึกคำขอ ${res.value.refund_no}`);
  }

  protected async approve(r: FnRefund): Promise<void> {
    const res = await this.fs.run(['refunds', 'auditLogs'], (db) => approveRefund(db, r.refund_id, FINANCE_APPROVER, this.fs.now()));
    if (res) toast.success(`อนุมัติ ${r.refund_no} แล้ว`);
  }

  protected async reject(r: FnRefund): Promise<void> {
    const res = await this.fs.run(['refunds', 'auditLogs'], (db) => rejectRefund(db, r.refund_id, FINANCE_APPROVER, this.fs.now()));
    if (res) toast.success('ปฏิเสธคำขอแล้ว');
  }

  protected async pay(r: FnRefund): Promise<void> {
    const res = await this.fs.run(['refunds', 'invoices', 'installments', 'notices', 'auditLogs', ...POSTING], (db) => payRefund(db, r.refund_id, this.fs.today, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`จ่ายคืน ${r.refund_no} และลงบัญชีแล้ว`);
  }
}
