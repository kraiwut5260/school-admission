import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { BANKS, FINANCE_OFFICER } from '../../../core/finance/master';
import type { FnSlip } from '../../../core/finance/models';
import { POSTING, reviewSlip, submitSlip } from '../../../core/finance/ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe } from './shared';

const TONE: Record<FnSlip['status'], string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-700',
};

@Component({
  selector: 'app-slips-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ตรวจสอบสลิป" description="ผู้ปกครองอัปโหลดสลิป → รอตรวจ → อนุมัติแล้วระบบสร้างการรับชำระและใบเสร็จ หรือปฏิเสธโดยไม่ลบหลักฐาน">
      @if (fs.can('collect')) {
        <button hlmBtn size="sm" (click)="open.set(true)"><ng-icon name="lucideUpload" /> บันทึกสลิป</button>
      }
    </app-page-header>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer class="max-h-[70vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>วันที่โอน</th>
                <th hlmTh>นักเรียน / ใบแจ้งหนี้</th>
                <th hlmTh>ธนาคาร</th>
                <th hlmTh>อ้างอิง</th>
                <th hlmTh class="text-right">จำนวนเงิน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (s of rows(); track s.slip_id) {
                <tr hlmTr>
                  <td hlmTd class="text-xs">{{ s.transfer_date | thaiDate }} {{ s.transfer_time }}</td>
                  <td hlmTd>
                    <p>{{ fs.studentName(s.student_id) }}</p>
                    <p class="text-muted-foreground font-mono text-xs">{{ invoiceNo(s.invoice_id) }}</p>
                  </td>
                  <td hlmTd class="text-xs">{{ s.bank_name }}<br />{{ s.account_no }}</td>
                  <td hlmTd class="text-xs">{{ s.ref_no }}<br /><span class="text-muted-foreground">{{ s.slip_file }}</span></td>
                  <td hlmTd class="text-right tabular-nums">{{ s.amount | baht }}</td>
                  <td hlmTd>
                    <span hlmBadge variant="outline" [class]="tone[s.status]">{{ label(s.status) }}</span>
                    @if (s.verify_by) {
                      <p class="text-muted-foreground text-xs">{{ s.verify_by }} {{ s.verify_date | thaiDate }}</p>
                    }
                    @if (s.reject_reason) {
                      <p class="text-xs text-red-600">{{ s.reject_reason }}</p>
                    }
                  </td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    @if (s.status === 'PENDING' && fs.can('collect')) {
                      <button hlmBtn size="sm" (click)="review(s, true)">อนุมัติ</button>
                      <button hlmBtn variant="ghost" size="sm" (click)="review(s, false)">ปฏิเสธ</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ยังไม่มีสลิปรอตรวจ</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="open() ? 'open' : 'closed'" (closed)="open.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>บันทึกสลิปจากผู้ปกครอง</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ใบแจ้งหนี้" class="sm:col-span-2" [required]="true">
            <hlm-native-select [(ngModel)]="form.invoice_id">
              <option hlmNativeSelectOption value="">เลือก</option>
              @for (i of openInvoices(); track i.invoice_id) {
                <option hlmNativeSelectOption [value]="i.invoice_id">{{ i.invoice_no }} · {{ i.studentName }} · ค้าง {{ i.balance | baht }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ธนาคาร">
            <hlm-native-select [(ngModel)]="form.bank_name">
              @for (b of banks; track b) {
                <option hlmNativeSelectOption [value]="b">{{ b }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="เลขบัญชี"><input hlmInput [(ngModel)]="form.account_no" /></app-field>
          <app-field label="วันที่โอน"><input hlmInput type="date" [(ngModel)]="form.transfer_date" /></app-field>
          <app-field label="เวลา"><input hlmInput type="time" [(ngModel)]="form.transfer_time" /></app-field>
          <app-field label="จำนวนเงิน"><input hlmInput type="number" min="0" [(ngModel)]="form.amount" /></app-field>
          <app-field label="เลขอ้างอิง"><input hlmInput [(ngModel)]="form.ref_no" /></app-field>
          <app-field label="ชื่อไฟล์สลิป" class="sm:col-span-2"><input hlmInput [(ngModel)]="form.slip_file" placeholder="slip.jpg" /></app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="open.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก รอตรวจ</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SlipsPage {
  protected readonly fs = inject(FinanceService);
  protected readonly banks = BANKS;
  protected readonly tone = TONE;
  protected readonly open = signal(false);
  protected form = this.blank();

  protected readonly rows = computed(() => [...this.fs.db().slips].sort((a, b) => b.transfer_date.localeCompare(a.transfer_date)));
  protected readonly openInvoices = computed(() => this.fs.openInvoices().slice(0, 200));

  protected label(status: FnSlip['status']): string {
    return status === 'PENDING' ? 'รอตรวจ' : status === 'APPROVED' ? 'อนุมัติแล้ว' : 'ปฏิเสธ';
  }

  protected invoiceNo(id: string): string {
    return this.fs.db().invoices.find((i) => i.invoice_id === id)?.invoice_no ?? id;
  }

  private blank() {
    return { invoice_id: '', bank_name: BANKS[0], account_no: '', transfer_date: this.fs.today, transfer_time: '09:00', amount: 0, ref_no: '', slip_file: '' };
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const inv = this.fs.db().invoices.find((i) => i.invoice_id === f.invoice_id);
    if (!inv || !(Number(f.amount) > 0) || !f.ref_no.trim()) {
      toast.error('เลือกใบแจ้งหนี้ จำนวนเงิน และเลขอ้างอิง');
      return;
    }
    const res = await this.fs.run(['slips', 'auditLogs'], (db) =>
      submitSlip(db, { invoice_id: inv.invoice_id, student_id: inv.student_id, bank_name: f.bank_name, account_no: f.account_no.trim(), transfer_date: f.transfer_date, transfer_time: f.transfer_time, amount: Number(f.amount), ref_no: f.ref_no.trim(), slip_file: f.slip_file.trim() || 'slip.jpg' }),
    );
    if (!res) return;
    this.open.set(false);
    this.form = this.blank();
    toast.success('บันทึกสลิปแล้ว รอเจ้าหน้าที่ตรวจสอบ');
  }

  protected async review(s: FnSlip, approve: boolean): Promise<void> {
    const reason = approve ? '' : prompt('เหตุผลที่ปฏิเสธ') ?? '';
    if (!approve && !reason.trim()) return;
    const res = await this.fs.run(['slips', 'invoices', 'receipts', 'transactions', 'studentCredits', 'installments', 'notices', 'auditLogs', ...POSTING], (db) =>
      reviewSlip(db, s.slip_id, approve, reason, FINANCE_OFFICER, this.fs.now()),
    );
    if (!res) return;
    toast.success(approve ? `อนุมัติแล้ว ออกใบเสร็จ ${res.value}` : 'ปฏิเสธสลิปแล้ว');
  }
}
