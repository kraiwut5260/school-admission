import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService, type InvoiceView } from '../../../core/finance/finance.service';
import { FINANCE_OFFICER, INVOICE_STATUSES } from '../../../core/finance/master';
import type { InvoiceDisplayStatus } from '../../../core/finance/models';
import { cancelInvoice, chargeLateFee, issueInvoices, POSTING, sendInvoices, splitInstallments, sum } from '../../../core/finance/ops';
import { labelOf } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, FnTermSelectComponent, MoneyCardComponent, toneOf } from './shared';

const CHANNELS = [
  { value: 'LINE', label: 'LINE', icon: 'lucideMessageSquare' },
  { value: 'EMAIL', label: 'Email', icon: 'lucideMail' },
  { value: 'SMS', label: 'SMS', icon: 'lucideSmartphone' },
];

@Component({
  selector: 'app-invoices-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatCardComponent, MoneyCardComponent, FnTermSelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ใบแจ้งหนี้ (STUDENT_INVOICE)" description="ออกใบแจ้งหนี้ ส่งแจ้งผู้ปกครอง ติดตามสถานะการชำระ และพิมพ์ใบแจ้งหนี้พร้อม QR PromptPay">
      <app-fn-term-select />
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <a hlmBtn size="sm" routerLink="/admin/finance/student-fees"><ng-icon name="lucideFilePlus" /> สร้างใบแจ้งหนี้</a>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="ใบแจ้งหนี้ภาคเรียนนี้" [value]="termInvoices().length" icon="lucideReceiptText" [hint]="'ร่าง ' + countOf('DRAFT') + ' · ยกเลิก ' + countOf('CANCEL')" />
      <app-money-card label="ยอดแจ้งหนี้สุทธิ" [value]="totals().billed" icon="lucideCoins" [hint]="'หักทุน/ส่วนลด ฿' + (totals().discount | baht)" />
      <app-money-card label="รับชำระแล้ว" [value]="totals().paid" icon="lucideCircleCheck" iconClass="bg-emerald-100 text-emerald-700" [hint]="'ชำระครบ ' + countOf('PAID') + ' ใบ'" />
      <app-money-card label="ค้างชำระ" [value]="totals().balance" icon="lucideTriangleAlert" iconClass="bg-amber-100 text-amber-700" [hint]="'เกินกำหนด ' + overdueCount() + ' ใบ'" />
    </div>

    <section hlmCard>
      <div hlmCardHeader class="flex flex-row flex-wrap items-center gap-2">
        <div class="flex flex-wrap gap-1">
          <button hlmBtn size="sm" [variant]="status() === '' ? 'default' : 'outline'" (click)="status.set('')">ทั้งหมด</button>
          @for (s of statuses; track s.value) {
            <button hlmBtn size="sm" [variant]="status() === s.value ? 'default' : 'outline'" (click)="status.set(s.value)">{{ s.label }} ({{ countOf(s.value) }})</button>
          }
        </div>
        <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="overdueOnly()" (checkedChange)="overdueOnly.set($event)" /> เกินกำหนด</label>
        <input hlmInput class="ml-auto h-8 w-56" placeholder="ค้นหาเลขที่ / ชื่อ / ห้อง" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      </div>
      <div hlmCardContent>
        @if (selected().size) {
          <div class="bg-muted mb-3 flex flex-wrap items-center gap-2 rounded-md p-2 text-sm">
            <span>เลือก {{ selected().size }} ใบ</span>
            <button hlmBtn size="sm" variant="outline" (click)="issue()"><ng-icon name="lucideSend" /> ออกใบแจ้งหนี้ (ร่าง → รอชำระ)</button>
            @for (c of channels; track c.value) {
              <button hlmBtn size="sm" variant="outline" (click)="send(c.value)"><ng-icon [name]="c.icon" /> ส่งทาง {{ c.label }}</button>
            }
            <button hlmBtn size="sm" variant="ghost" (click)="selectAll(false)">ล้างการเลือก</button>
          </div>
        }
        <div hlmTableContainer class="max-h-[65vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh class="w-8"><hlm-checkbox [checked]="allSelected()" (checkedChange)="selectAll($event)" /></th>
                <th hlmTh>เลขที่</th>
                <th hlmTh>นักเรียน</th>
                <th hlmTh>วันที่ / ครบกำหนด</th>
                <th hlmTh class="text-right">ยอดสุทธิ</th>
                <th hlmTh class="text-right">ชำระแล้ว</th>
                <th hlmTh class="text-right">คงค้าง</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh>ส่งแจ้ง</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (i of visible(); track i.invoice_id) {
                <tr hlmTr>
                  <td hlmTd><hlm-checkbox [checked]="selected().has(i.invoice_id)" (checkedChange)="toggle(i.invoice_id, $event)" /></td>
                  <td hlmTd class="font-mono text-xs">{{ i.invoice_no }}</td>
                  <td hlmTd>
                    <p>{{ i.studentName }}</p>
                    <p class="text-muted-foreground text-xs">{{ i.studentCode }} · {{ i.classCode }}</p>
                  </td>
                  <td hlmTd class="text-xs">
                    {{ i.invoice_date | thaiDate }}<br />
                    <span [class.text-red-600]="i.overdueDays > 0">{{ i.due_date | thaiDate }}{{ i.overdueDays > 0 ? ' (เกิน ' + i.overdueDays + ' วัน)' : '' }}</span>
                  </td>
                  <td hlmTd class="text-right tabular-nums">{{ i.total_amount | baht }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ i.paid_amount | baht }}</td>
                  <td hlmTd class="text-right font-medium tabular-nums">{{ i.status === 'CANCEL' ? '-' : (i.balance | baht) }}</td>
                  <td hlmTd><span hlmBadge variant="outline" [class]="tone(i.displayStatus)">{{ statusLabel(i.displayStatus) }}</span></td>
                  <td hlmTd class="text-xs">{{ i.sent_channel ?? '-' }}</td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    <button hlmBtn variant="ghost" size="sm" (click)="detailId.set(i.invoice_id)"><ng-icon name="lucideEye" /></button>
                    @if (i.status === 'PENDING' || i.status === 'PARTIAL') {
                      <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/payments" [queryParams]="{ invoice: i.invoice_id }"><ng-icon name="lucideHandCoins" /></a>
                    }
                    <a hlmBtn variant="ghost" size="sm" target="_blank" [routerLink]="['/print/finance/invoice', i.invoice_id]"><ng-icon name="lucidePrinter" /></a>
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="10" class="text-muted-foreground py-8 text-center">ไม่พบใบแจ้งหนี้</td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (filtered().length > visible().length) {
          <p class="text-muted-foreground mt-2 text-center text-xs">แสดง {{ visible().length }} จาก {{ filtered().length }} ใบ (ค้นหาเพื่อกรองเพิ่มเติม)</p>
        }
      </div>
    </section>

    <hlm-dialog [state]="detail() ? 'open' : 'closed'" (closed)="detailId.set('')">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        @if (detail(); as d) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle class="flex items-center gap-2">
              ใบแจ้งหนี้ {{ d.invoice_no }}
              <span hlmBadge variant="outline" [class]="tone(d.displayStatus)">{{ statusLabel(d.displayStatus) }}</span>
            </h3>
            <p class="text-muted-foreground text-sm">
              {{ d.studentName }} ({{ d.studentCode }}) · ห้อง {{ d.classCode }} · ภาคเรียน {{ d.termText }} · ครบกำหนด {{ d.due_date | thaiDate }}
            </p>
          </hlm-dialog-header>
          <div class="max-h-[60vh] space-y-4 overflow-y-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr><th hlmTh>รายการ</th><th hlmTh class="text-right">จำนวนเงิน</th></tr>
              </thead>
              <tbody hlmTBody>
                @for (l of detailLines(); track l.detail_id) {
                  <tr hlmTr>
                    <td hlmTd [class.text-emerald-700]="l.amount < 0">{{ l.description }}</td>
                    <td hlmTd class="text-right tabular-nums" [class.text-emerald-700]="l.amount < 0">{{ l.amount | baht }}</td>
                  </tr>
                }
                <tr hlmTr class="font-semibold">
                  <td hlmTd>ยอดสุทธิ</td>
                  <td hlmTd class="text-right tabular-nums">{{ d.total_amount | baht }}</td>
                </tr>
                <tr hlmTr>
                  <td hlmTd>ชำระแล้ว / คงค้าง</td>
                  <td hlmTd class="text-right tabular-nums">{{ d.paid_amount | baht }} / {{ d.balance | baht }}</td>
                </tr>
              </tbody>
            </table>
            <div>
              <p class="mb-1 text-sm font-medium">ประวัติการรับชำระ</p>
              @for (r of detailReceipts(); track r.receipt_id) {
                <div class="flex items-center justify-between border-b py-1 text-sm" [class.line-through]="r.status === 'VOID'" [class.opacity-60]="r.status === 'VOID'">
                  <span>{{ r.receipt_no }} · {{ r.payment_date | thaiDate }} · {{ fs.methodLabel(r.payment_method) }}</span>
                  <span class="tabular-nums">{{ r.receive_amount | baht }}</span>
                </div>
              } @empty {
                <p class="text-muted-foreground text-sm">ยังไม่มีการชำระ</p>
              }
            </div>
            @if (detailInstallments().length) {
              <div>
                <p class="mb-1 text-sm font-medium">งวดชำระ</p>
                @for (g of detailInstallments(); track g.installment_id) {
                  <div class="flex justify-between border-b py-1 text-sm">
                    <span>งวด {{ g.seq }} · {{ g.due_date | thaiDate }}</span>
                    <span class="tabular-nums">{{ g.paid_amount | baht }} / {{ g.amount | baht }}</span>
                  </div>
                }
              </div>
            }
            @if (d.remark) {
              <p class="text-sm text-red-600">หมายเหตุ: {{ d.remark }}</p>
            }
            @if (d.sent_at) {
              <p class="text-muted-foreground text-xs">ส่งแจ้งผู้ปกครองทาง {{ d.sent_channel }} เมื่อ {{ d.sent_at | thaiDate: true }}</p>
            }
          </div>
          <hlm-dialog-footer class="flex-wrap gap-2">
            @if (d.status === 'DRAFT' || d.status === 'PENDING') {
              <button hlmBtn variant="destructive" (click)="cancel(d)"><ng-icon name="lucideBan" /> ยกเลิกใบแจ้งหนี้</button>
            }
            @if (d.journal_id) {
              <a hlmBtn variant="outline" routerLink="/admin/finance/journals" [queryParams]="{ q: d.invoice_no }"><ng-icon name="lucideNotebookTabs" /> รายการบัญชี</a>
            }
            <a hlmBtn variant="outline" target="_blank" [routerLink]="['/print/finance/invoice', d.invoice_id]"><ng-icon name="lucidePrinter" /> พิมพ์</a>
            @if (d.status === 'PENDING' || d.status === 'PARTIAL') {
              @if (d.paid_amount === 0) {
                <button hlmBtn variant="outline" (click)="split(d.invoice_id, d.due_date)">แบ่ง 4 งวด</button>
              }
              @if (d.overdueDays > 0) {
                <button hlmBtn variant="outline" (click)="lateFee(d.invoice_id, d.overdueDays)">คิดค่าปรับ</button>
              }
              <a hlmBtn routerLink="/admin/finance/payments" [queryParams]="{ invoice: d.invoice_id }"><ng-icon name="lucideHandCoins" /> รับชำระ</a>
            }
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class InvoicesPage {
  protected readonly fs = inject(FinanceService);
  readonly invoice = input<string>();
  protected readonly statuses = INVOICE_STATUSES;
  protected readonly channels = CHANNELS;
  protected readonly status = signal<InvoiceDisplayStatus | ''>('');
  protected readonly overdueOnly = signal(false);
  protected readonly q = signal('');
  protected readonly selected = signal(new Set<string>());
  protected readonly detailId = signal('');

  constructor() {
    effect(() => {
      const id = this.invoice();
      if (!id) return;
      untracked(() => {
        this.detailId.set(id);
        const inv = this.fs.db().invoices.find((i) => i.invoice_id === id);
        if (inv) this.fs.termId.set(inv.semester_id);
      });
    });
  }

  protected readonly termInvoices = computed(() => this.fs.invoices().filter((i) => i.semester_id === this.fs.termId()));
  protected readonly totals = computed(() => {
    const live = this.termInvoices().filter((i) => i.status !== 'CANCEL');
    return { billed: sum(live, (i) => i.total_amount), paid: sum(live, (i) => i.paid_amount), balance: sum(live, (i) => (i.status === 'DRAFT' ? 0 : i.balance)), discount: sum(live, (i) => i.discount) };
  });
  protected readonly overdueCount = computed(() => this.termInvoices().filter((i) => i.overdueDays > 0).length);

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.termInvoices().filter(
      (i) =>
        (!this.status() || i.displayStatus === this.status()) &&
        (!this.overdueOnly() || i.overdueDays > 0) &&
        (!q || i.invoice_no.toLowerCase().includes(q) || i.studentName.toLowerCase().includes(q) || i.studentCode.includes(q) || i.classCode.includes(q)),
    );
  });
  protected readonly visible = computed(() => this.filtered().slice(0, 300));
  protected readonly allSelected = computed(() => this.visible().length > 0 && this.visible().every((i) => this.selected().has(i.invoice_id)));

  protected readonly detail = computed(() => this.fs.invoices().find((i) => i.invoice_id === this.detailId()));
  protected readonly detailLines = computed(() => this.fs.db().invoiceDetails.filter((d) => d.invoice_id === this.detailId()).sort((a, b) => b.amount - a.amount));
  protected readonly detailReceipts = computed(() => this.fs.db().receipts.filter((r) => r.invoice_id === this.detailId()).sort((a, b) => a.payment_date.localeCompare(b.payment_date)));
  protected readonly detailInstallments = computed(() => this.fs.db().installments.filter((i) => i.invoice_id === this.detailId()).sort((a, b) => a.seq - b.seq));

  protected countOf(status: InvoiceDisplayStatus): number {
    return this.termInvoices().filter((i) => i.displayStatus === status).length;
  }

  protected tone(status: string): string {
    return toneOf(INVOICE_STATUSES, status);
  }

  protected statusLabel(status: InvoiceDisplayStatus): string {
    return labelOf(INVOICE_STATUSES, status);
  }

  protected toggle(id: string, on: boolean): void {
    const next = new Set(this.selected());
    if (on) next.add(id);
    else next.delete(id);
    this.selected.set(next);
  }

  protected selectAll(on: boolean): void {
    this.selected.set(on ? new Set(this.visible().map((i) => i.invoice_id)) : new Set());
  }

  protected async issue(): Promise<void> {
    const ids = [...this.selected()];
    const res = await this.fs.run(['invoices', ...POSTING], (db) => issueInvoices(db, ids, FINANCE_OFFICER, this.fs.now()));
    if (!res) return;
    this.selected.set(new Set());
    toast.success(res.value ? `ออกใบแจ้งหนี้และบันทึกบัญชีลูกหนี้ ${res.value} ใบ` : 'ไม่มีใบแจ้งหนี้สถานะร่างในรายการที่เลือก');
  }

  protected async send(channel: string): Promise<void> {
    const ids = [...this.selected()];
    const res = await this.fs.run(['invoices', 'notices'], (db) => sendInvoices(db, ids, channel, this.fs.now()));
    if (!res) return;
    this.selected.set(new Set());
    toast.success(res.value ? `ส่งแจ้งผู้ปกครองทาง ${channel} ${res.value} ราย` : 'ส่งได้เฉพาะใบแจ้งหนี้ที่รอชำระ/ชำระบางส่วน');
  }

  protected async split(invoiceId: string, dueDate: string): Promise<void> {
    const res = await this.fs.run(['installments', 'auditLogs'], (db) => splitInstallments(db, invoiceId, 4, dueDate, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`แบ่งเป็น ${res.value} งวดแล้ว`);
  }

  protected async lateFee(invoiceId: string, days: number): Promise<void> {
    const res = await this.fs.run(['invoices', 'invoiceDetails', 'auditLogs', ...POSTING], (db) => chargeLateFee(db, invoiceId, days, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`คิดค่าปรับ ${res.value.toLocaleString()} บาท`);
  }

  protected async cancel(d: InvoiceView): Promise<void> {
    const reason = prompt(`เหตุผลการยกเลิกใบแจ้งหนี้ ${d.invoice_no}`);
    if (!reason?.trim()) return;
    const res = await this.fs.run(['invoices', 'studentFees', ...POSTING], (db) => cancelInvoice(db, d.invoice_id, reason.trim(), FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`ยกเลิก ${d.invoice_no} และกลับรายการบัญชีแล้ว`);
  }

  protected exportCsv(): void {
    downloadCsv(`invoices-${this.fs.termText(this.fs.termId()).replace('/', '-')}.csv`, [
      ['เลขที่', 'รหัสนักเรียน', 'ชื่อ', 'ห้อง', 'วันที่', 'ครบกำหนด', 'ยอดก่อนหัก', 'ส่วนลด', 'ยอดสุทธิ', 'ชำระแล้ว', 'คงค้าง', 'สถานะ', 'เกินกำหนด(วัน)'],
      ...this.filtered().map((i) => [i.invoice_no, i.studentCode, i.studentName, i.classCode, i.invoice_date, i.due_date, i.subtotal, i.discount, i.total_amount, i.paid_amount, i.balance, this.statusLabel(i.status), i.overdueDays]),
    ]);
  }
}
