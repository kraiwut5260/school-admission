import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { BANKS, FINANCE_OFFICER, PAYMENT_METHODS, SCHOOL_BANK } from '../../../core/finance/master';
import type { FnReceipt, PaymentMethod } from '../../../core/finance/models';
import { POSTING, receivePayment, round2, sum, voidReceipt } from '../../../core/finance/ops';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { QrCodeComponent } from '../../../shared/qr-code.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, MoneyCardComponent } from './shared';

type Period = 'today' | 'month' | 'fy';

@Component({
  selector: 'app-finance-payments-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, MoneyCardComponent, QrCodeComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="การรับชำระเงิน (PAYMENT_RECEIPT)" description="รับชำระค่าธรรมเนียม ออกใบเสร็จอัตโนมัติ บันทึกธุรกรรมธนาคาร และลงบัญชี Dr เงินสด/ธนาคาร Cr ลูกหนี้ทันที">
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="รับชำระวันนี้" [value]="todayTotal()" icon="lucideHandCoins" iconClass="bg-emerald-100 text-emerald-700" [hint]="todayCount() + ' ใบเสร็จ'" />
      <app-money-card label="รับชำระเดือนนี้" [value]="monthTotal()" icon="lucideCalendarRange" />
      <app-stat-card label="ใบแจ้งหนี้รอชำระ" [value]="fs.openInvoices().length" icon="lucideReceiptText" iconClass="bg-amber-100 text-amber-700" [hint]="'ยอดรวม ฿' + (fs.studentReceivable() | baht)" />
      <app-stat-card label="ใบเสร็จที่ยกเลิก (ปีงบนี้)" [value]="voidCount()" icon="lucideBan" iconClass="bg-red-100 text-red-700" />
    </div>

    <div class="grid gap-4 xl:grid-cols-5">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>รับชำระเงิน</h3>
          <p hlmCardDescription>ค้นหาใบแจ้งหนี้ที่รอชำระจากชื่อนักเรียน รหัส หรือเลขที่ใบแจ้งหนี้</p>
        </div>
        <div hlmCardContent class="space-y-4">
          @if (current(); as inv) {
            <div class="bg-muted/50 rounded-lg border p-3 text-sm">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="font-medium">{{ inv.studentName }} <span class="text-muted-foreground">({{ inv.studentCode }} · {{ inv.classCode }})</span></p>
                  <p class="text-muted-foreground text-xs">{{ inv.invoice_no }} · ภาคเรียน {{ inv.termText }} · ครบกำหนด {{ inv.due_date | thaiDate }}</p>
                </div>
                <button hlmBtn variant="ghost" size="sm" (click)="pick('')"><ng-icon name="lucideX" /></button>
              </div>
              <div class="mt-2 grid grid-cols-3 gap-2 text-center">
                <div><p class="text-muted-foreground text-xs">ยอดสุทธิ</p><p class="tabular-nums">{{ inv.total_amount | baht }}</p></div>
                <div><p class="text-muted-foreground text-xs">ชำระแล้ว</p><p class="tabular-nums">{{ inv.paid_amount | baht }}</p></div>
                <div><p class="text-muted-foreground text-xs">คงค้าง</p><p class="font-semibold tabular-nums text-amber-700">{{ inv.balance | baht }}</p></div>
              </div>
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <app-field label="จำนวนเงินที่รับ (บาท)" [required]="true" [hint]="form.amount > inv.balance ? 'ส่วนที่เกินยอดค้างจะเก็บเป็นเครดิตสำหรับตัดครั้งถัดไป' : ''">
                <input hlmInput type="number" min="0" step="0.01" [(ngModel)]="form.amount" />
              </app-field>
              <app-field label="วันที่รับชำระ" [required]="true">
                <input hlmInput type="date" [(ngModel)]="form.date" />
              </app-field>
            </div>
            <div>
              <p class="mb-1.5 text-sm font-medium">ช่องทางการชำระ</p>
              <div class="grid grid-cols-3 gap-2">
                @for (m of methods; track m.value) {
                  <button
                    type="button"
                    class="flex flex-col items-center gap-1 rounded-md border p-2 text-xs transition"
                    [class]="form.method === m.value ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'"
                    (click)="form.method = m.value"
                  >
                    <ng-icon [name]="m.icon" class="text-lg" />
                    {{ m.label }}
                  </button>
                }
              </div>
            </div>
            @if (form.method !== 'CASH') {
              <div class="grid gap-3 sm:grid-cols-2">
                <app-field label="ธนาคาร / ผู้ให้บริการ">
                  <hlm-native-select [(ngModel)]="form.bank_name">
                    @for (b of banks; track b) {
                      <option hlmNativeSelectOption [value]="b">{{ b }}</option>
                    }
                  </hlm-native-select>
                </app-field>
                <app-field label="เลขอ้างอิงธุรกรรม">
                  <input hlmInput [(ngModel)]="form.ref_no" placeholder="เช่น เลขที่สลิป / Approval code" />
                </app-field>
              </div>
            }
            @if (form.method === 'QR' || form.method === 'PROMPTPAY') {
              <div class="flex items-center gap-4 rounded-lg border p-3">
                <app-qr-code [value]="qrPayload()" [size]="120" />
                <div class="text-sm">
                  <p class="font-medium">สแกนเพื่อชำระ {{ form.amount | baht }} บาท</p>
                  <p class="text-muted-foreground text-xs">PromptPay {{ schoolBank.promptpay }}</p>
                  <p class="text-muted-foreground text-xs">อ้างอิง {{ inv.invoice_no }}</p>
                </div>
              </div>
            }
            <button hlmBtn class="w-full" [disabled]="saving()" (click)="receive()"><ng-icon name="lucideReceipt" /> รับชำระและออกใบเสร็จ</button>
          } @else {
            <input hlmInput placeholder="พิมพ์ชื่อ รหัสนักเรียน หรือเลขที่ใบแจ้งหนี้…" [ngModel]="search()" (ngModelChange)="search.set($event)" />
            <div class="divide-y rounded-md border">
              @for (i of matches(); track i.invoice_id) {
                <button type="button" class="hover:bg-muted flex w-full items-center justify-between gap-2 p-2 text-left text-sm" (click)="pick(i.invoice_id)">
                  <span class="min-w-0">
                    <span class="block truncate">{{ i.studentName }} <span class="text-muted-foreground text-xs">({{ i.classCode }})</span></span>
                    <span class="text-muted-foreground block text-xs">{{ i.invoice_no }} · {{ i.termText }}{{ i.overdueDays ? ' · เกินกำหนด ' + i.overdueDays + ' วัน' : '' }}</span>
                  </span>
                  <span class="font-medium tabular-nums">{{ i.balance | baht }}</span>
                </button>
              } @empty {
                <p class="text-muted-foreground p-3 text-sm">ไม่พบใบแจ้งหนี้ที่รอชำระ</p>
              }
            </div>
          }
        </div>
      </section>

      <section hlmCard class="xl:col-span-3">
        <div hlmCardHeader class="flex flex-row flex-wrap items-center justify-between gap-2">
          <h3 hlmCardTitle>ใบเสร็จรับเงิน</h3>
          <div class="flex flex-wrap gap-1">
            <button hlmBtn size="sm" [variant]="period() === 'today' ? 'default' : 'outline'" (click)="period.set('today')">วันนี้</button>
            <button hlmBtn size="sm" [variant]="period() === 'month' ? 'default' : 'outline'" (click)="period.set('month')">เดือนนี้</button>
            <button hlmBtn size="sm" [variant]="period() === 'fy' ? 'default' : 'outline'" (click)="period.set('fy')">ทั้งปีงบประมาณ</button>
            <input hlmInput class="h-8 w-44" placeholder="ค้นหา" [ngModel]="q()" (ngModelChange)="q.set($event)" />
          </div>
        </div>
        <div hlmCardContent>
          <div class="mb-3 flex flex-wrap gap-2">
            @for (m of byMethod(); track m.value) {
              <span hlmBadge variant="outline" class="gap-1 font-normal"><ng-icon [name]="m.icon" /> {{ m.label }} {{ m.count }} · ฿{{ m.amount | baht }}</span>
            }
          </div>
          <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>เลขที่ / วันที่</th>
                  <th hlmTh>นักเรียน</th>
                  <th hlmTh>ช่องทาง / อ้างอิง</th>
                  <th hlmTh class="text-right">จำนวนเงิน</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (r of receipts(); track r.receipt_id) {
                  <tr hlmTr [class.opacity-50]="r.status === 'VOID'">
                    <td hlmTd>
                      <p class="font-mono text-xs" [class.line-through]="r.status === 'VOID'">{{ r.receipt_no }}</p>
                      <p class="text-muted-foreground text-xs">{{ r.payment_date | thaiDate }}</p>
                    </td>
                    <td hlmTd>
                      <p>{{ fs.studentName(r.student_id) }}</p>
                      <p class="text-muted-foreground text-xs">{{ invoiceNo(r.invoice_id) }}</p>
                    </td>
                    <td hlmTd class="text-xs">
                      {{ fs.methodLabel(r.payment_method) }}
                      @if (txOf(r.receipt_id); as tx) {
                        <br /><span class="text-muted-foreground">{{ tx.bank_name }} {{ tx.ref_no }}</span>
                      }
                      @if (r.status === 'VOID') {
                        <br /><span class="text-red-600">ยกเลิก: {{ r.void_reason }}</span>
                      }
                    </td>
                    <td hlmTd class="text-right font-medium tabular-nums">{{ r.receive_amount | baht }}</td>
                    <td hlmTd class="text-right whitespace-nowrap">
                      <a hlmBtn variant="ghost" size="sm" target="_blank" [routerLink]="['/print/finance/receipt', r.receipt_id]"><ng-icon name="lucidePrinter" /></a>
                      @if (r.status === 'ISSUED') {
                        <button hlmBtn variant="ghost" size="sm" (click)="cancelReceipt(r)"><ng-icon name="lucideBan" /></button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="5" class="text-muted-foreground py-8 text-center">ไม่มีใบเสร็จในช่วงเวลานี้</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  `,
})
export class FinancePaymentsPage {
  protected readonly fs = inject(FinanceService);
  readonly invoice = input<string>();
  protected readonly methods = PAYMENT_METHODS;
  protected readonly banks = BANKS;
  protected readonly schoolBank = SCHOOL_BANK;
  protected readonly search = signal('');
  protected readonly selectedId = signal('');
  protected readonly period = signal<Period>('today');
  protected readonly q = signal('');
  protected readonly saving = signal(false);
  protected form = this.blank(0);

  constructor() {
    effect(() => {
      const id = this.invoice();
      if (id && this.fs.store.ready()) untracked(() => this.pick(id));
    });
  }

  protected readonly current = computed(() => this.fs.openInvoices().find((i) => i.invoice_id === this.selectedId()));
  protected readonly matches = computed(() => {
    const q = this.search().trim().toLowerCase();
    const list = this.fs.openInvoices();
    const hits = q ? list.filter((i) => i.studentName.toLowerCase().includes(q) || i.studentCode.includes(q) || i.invoice_no.toLowerCase().includes(q) || i.classCode.includes(q)) : [...list].sort((a, b) => b.overdueDays - a.overdueDays);
    return hits.slice(0, 10);
  });

  private readonly issued = computed(() => this.fs.db().receipts.filter((r) => r.status === 'ISSUED'));
  protected readonly todayTotal = computed(() => sum(this.issued().filter((r) => r.payment_date === this.fs.today), (r) => r.receive_amount));
  protected readonly todayCount = computed(() => this.issued().filter((r) => r.payment_date === this.fs.today).length);
  protected readonly monthTotal = computed(() => sum(this.issued().filter((r) => r.payment_date.startsWith(this.fs.today.slice(0, 7))), (r) => r.receive_amount));
  protected readonly voidCount = computed(() => {
    const { from, to } = this.fs.range();
    return this.fs.db().receipts.filter((r) => r.status === 'VOID' && r.payment_date >= from && r.payment_date <= to).length;
  });

  private readonly invoiceNos = computed(() => new Map(this.fs.db().invoices.map((i) => [i.invoice_id, i.invoice_no])));
  private readonly txByReceipt = computed(() => new Map(this.fs.db().transactions.map((t) => [t.receipt_id, t])));

  protected readonly receipts = computed(() => {
    const p = this.period();
    const today = this.fs.today;
    const { from, to } = this.fs.range();
    const q = this.q().trim().toLowerCase();
    return this.fs
      .db()
      .receipts.filter((r) => (p === 'today' ? r.payment_date === today : p === 'month' ? r.payment_date.startsWith(today.slice(0, 7)) : r.payment_date >= from && r.payment_date <= to))
      .filter((r) => !q || r.receipt_no.toLowerCase().includes(q) || this.fs.studentName(r.student_id).toLowerCase().includes(q))
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.receipt_no.localeCompare(a.receipt_no))
      .slice(0, 300);
  });

  protected readonly byMethod = computed(() =>
    PAYMENT_METHODS.map((m) => {
      const list = this.receipts().filter((r) => r.status === 'ISSUED' && r.payment_method === m.value);
      return { ...m, count: list.length, amount: sum(list, (r) => r.receive_amount) };
    }).filter((m) => m.count),
  );

  protected readonly qrPayload = computed(() => `PROMPTPAY|${SCHOOL_BANK.promptpay}|${this.current()?.invoice_no ?? ''}`);

  protected invoiceNo(id: string): string {
    return this.invoiceNos().get(id) ?? '-';
  }

  protected txOf(receiptId: string) {
    return this.txByReceipt().get(receiptId);
  }

  private blank(amount: number) {
    return { amount, method: 'TRANSFER' as PaymentMethod, date: this.fs.today, bank_name: BANKS[0], ref_no: '' };
  }

  protected pick(id: string): void {
    this.selectedId.set(id);
    const inv = this.fs.openInvoices().find((i) => i.invoice_id === id);
    this.form = this.blank(inv?.balance ?? 0);
  }

  protected async receive(): Promise<void> {
    const inv = this.current();
    if (!inv) return;
    const f = this.form;
    const amount = round2(Number(f.amount));
    if (!f.date) {
      toast.error('กรุณาระบุวันที่รับชำระ');
      return;
    }
    if (f.method !== 'CASH' && !f.ref_no.trim()) {
      toast.error('กรุณากรอกเลขอ้างอิงธุรกรรม');
      return;
    }
    this.saving.set(true);
    const res = await this.fs.run(['invoices', 'receipts', 'transactions', 'studentCredits', 'installments', 'notices', 'auditLogs', ...POSTING], (db) =>
      receivePayment(db, { invoice_id: inv.invoice_id, amount, method: f.method, date: f.date, bank_name: f.method === 'CASH' ? '' : f.bank_name, ref_no: f.ref_no.trim(), by: FINANCE_OFFICER }, this.fs.now()),
    );
    this.saving.set(false);
    if (!res) return;
    toast.success(`ออกใบเสร็จ ${res.value.receipt_no} จำนวน ${amount.toLocaleString()} บาท`, {
      action: { label: 'พิมพ์', onClick: () => window.open(`/print/finance/receipt/${res.value.receipt_id}`, '_blank') },
    });
    this.selectedId.set('');
    this.search.set('');
    this.period.set('today');
  }

  protected async cancelReceipt(r: FnReceipt): Promise<void> {
    const reason = prompt(`เหตุผลการยกเลิกใบเสร็จ ${r.receipt_no}`);
    if (!reason?.trim()) return;
    const res = await this.fs.run(['invoices', 'receipts', 'studentCredits', 'installments', 'refunds', 'auditLogs', ...POSTING], (db) => voidReceipt(db, r.receipt_id, reason.trim(), FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`ยกเลิกใบเสร็จ ${r.receipt_no} และกลับรายการบัญชีแล้ว`);
  }

  protected exportCsv(): void {
    downloadCsv('receipts.csv', [
      ['เลขที่ใบเสร็จ', 'วันที่', 'นักเรียน', 'ใบแจ้งหนี้', 'ช่องทาง', 'ธนาคาร', 'อ้างอิง', 'จำนวนเงิน', 'สถานะ'],
      ...this.receipts().map((r) => [r.receipt_no, r.payment_date, this.fs.studentName(r.student_id), this.invoiceNo(r.invoice_id), this.fs.methodLabel(r.payment_method), this.txOf(r.receipt_id)?.bank_name ?? '', this.txOf(r.receipt_id)?.ref_no ?? '', r.receive_amount, r.status === 'VOID' ? 'ยกเลิก' : 'ปกติ']),
    ]);
  }
}
