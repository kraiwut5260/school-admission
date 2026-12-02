import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FinanceService } from '../../core/finance/finance.service';
import { SCHOOL_BANK, THAI_MONTHS_FULL } from '../../core/finance/master';
import { outstanding, round2, sum } from '../../core/finance/ops';
import { SCHOOL } from '../../core/master-data';
import { QrCodeComponent } from '../../shared/qr-code.component';
import { UI } from '../../shared/ui';
import { baht, bahtText } from '../admin/finance/shared';

type Kind = 'invoice' | 'receipt' | 'payslip' | 'wht';

function thLong(value: string | null | undefined): string {
  if (!value) return '-';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return `${d} ${THAI_MONTHS_FULL[m - 1]} พ.ศ. ${y + 543}`;
}

@Component({
  selector: 'app-finance-print-page',
  imports: [NgTemplateOutlet, QrCodeComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .doc td,
    .doc th {
      border: 1px solid #9ca3af;
      padding: 4px 8px;
    }
  `,
  template: `
    <div class="no-print bg-muted sticky top-0 z-10 flex justify-center gap-2 border-b p-3">
      <button hlmBtn (click)="print()"><ng-icon name="lucidePrinter" /> พิมพ์ / บันทึกเป็น PDF</button>
    </div>
    @if (!fs.store.ready()) {
      <p class="text-muted-foreground p-10 text-center">กำลังโหลดข้อมูลการเงิน…</p>
    } @else if (doc(); as d) {
      <article class="mx-auto my-6 min-h-[297mm] max-w-[210mm] bg-white p-12 text-[14px] leading-relaxed text-black shadow print:my-0 print:min-h-0 print:p-0 print:shadow-none">
        <header class="flex items-start justify-between border-b-2 border-black pb-3">
          <div class="flex items-center gap-3">
            <div class="flex size-14 items-center justify-center rounded-full border-2 border-black"><ng-icon name="lucideSchool" class="text-2xl" /></div>
            <div>
              <p class="text-base font-bold">{{ school.name_th }}</p>
              <p class="text-xs">{{ school.address_th }}</p>
              <p class="text-xs">โทร. {{ school.phone }} · เลขประจำตัวผู้เสียภาษี {{ taxId }}</p>
            </div>
          </div>
          <div class="text-right">
            <p class="text-lg font-bold">{{ d.title }}</p>
            @if (d.subtitle) {
              <p class="text-xs">{{ d.subtitle }}</p>
            }
          </div>
        </header>

        @switch (d.kind) {
          @case ('invoice') {
            @if (invoice(); as v) {
              <div class="mt-4 grid grid-cols-2 gap-4 text-[13px]">
                <div>
                  <p><span class="text-gray-600">ชื่อนักเรียน:</span> <b>{{ v.inv.studentName }}</b></p>
                  <p><span class="text-gray-600">เลขประจำตัว:</span> {{ v.inv.studentCode }} · <span class="text-gray-600">ห้อง:</span> {{ v.inv.classCode }}</p>
                  <p><span class="text-gray-600">ภาคเรียน:</span> {{ v.inv.termText }}</p>
                </div>
                <div class="text-right">
                  <p><span class="text-gray-600">เลขที่:</span> <b>{{ v.inv.invoice_no }}</b></p>
                  <p><span class="text-gray-600">วันที่:</span> {{ th(v.inv.invoice_date) }}</p>
                  <p><span class="text-gray-600">ครบกำหนดชำระ:</span> <b>{{ th(v.inv.due_date) }}</b></p>
                </div>
              </div>
              <table class="doc mt-4 w-full border-collapse text-[13px]">
                <thead><tr class="bg-gray-100"><th class="w-10">ลำดับ</th><th class="text-left">รายการ</th><th class="w-36 text-right">จำนวนเงิน (บาท)</th></tr></thead>
                <tbody>
                  @for (l of v.lines; track l.detail_id; let i = $index) {
                    <tr><td class="text-center">{{ i + 1 }}</td><td>{{ l.description }}</td><td class="text-right">{{ money(l.amount) }}</td></tr>
                  }
                  <tr><td colspan="2" class="text-right">รวมเป็นเงิน</td><td class="text-right">{{ money(v.inv.subtotal) }}</td></tr>
                  @if (v.inv.discount) {
                    <tr><td colspan="2" class="text-right">หัก ส่วนลด/ทุนการศึกษา</td><td class="text-right">{{ money(-v.inv.discount) }}</td></tr>
                  }
                  <tr class="font-bold"><td colspan="2" class="text-right">ยอดที่ต้องชำระ</td><td class="text-right">{{ money(v.inv.total_amount) }}</td></tr>
                  @if (v.inv.paid_amount) {
                    <tr><td colspan="2" class="text-right">ชำระแล้ว</td><td class="text-right">{{ money(v.inv.paid_amount) }}</td></tr>
                    <tr class="font-bold"><td colspan="2" class="text-right">คงค้างชำระ</td><td class="text-right">{{ money(v.balance) }}</td></tr>
                  }
                </tbody>
              </table>
              <p class="mt-2 text-[13px]">({{ words(v.balance) }})</p>
              <div class="mt-6 flex gap-6 rounded border border-gray-400 p-4 text-[13px]">
                <app-qr-code [value]="v.qr" [size]="120" />
                <div>
                  <p class="font-semibold">ช่องทางการชำระเงิน</p>
                  <p>1. สแกน QR / PromptPay {{ bank.promptpay }} (อ้างอิง {{ v.inv.invoice_no }})</p>
                  <p>2. โอนเข้า{{ bank.bank }} {{ bank.branch }} เลขที่บัญชี {{ bank.account_no }}</p>
                  <p>3. ชำระเงินสด/บัตรเครดิต ที่ห้องการเงินของโรงเรียน (จันทร์–ศุกร์ 08:00–16:00 น.)</p>
                  <p class="mt-1 text-xs text-gray-600">กรุณาชำระภายในวันที่ครบกำหนด หากชำระแล้วโปรดเก็บใบเสร็จไว้เป็นหลักฐาน</p>
                </div>
              </div>
              @if (v.inv.status === 'CANCEL') {
                <p class="mt-4 text-center text-2xl font-bold text-red-600">*** ยกเลิก ***</p>
              }
              <ng-container *ngTemplateOutlet="sign; context: { left: 'เจ้าหน้าที่การเงิน', right: 'ผู้อำนวยการ' }" />
            }
          }

          @case ('receipt') {
            @if (receipt(); as r) {
              <div class="mt-4 grid grid-cols-2 gap-4 text-[13px]">
                <div>
                  <p><span class="text-gray-600">ได้รับเงินจาก:</span> ผู้ปกครองของ <b>{{ r.student }}</b></p>
                  <p><span class="text-gray-600">เลขประจำตัว:</span> {{ r.studentCode }} · <span class="text-gray-600">ห้อง:</span> {{ r.classCode }}</p>
                  <p><span class="text-gray-600">อ้างอิงใบแจ้งหนี้:</span> {{ r.invoiceNo }} (ภาคเรียน {{ r.termText }})</p>
                </div>
                <div class="text-right">
                  <p><span class="text-gray-600">เลขที่:</span> <b>{{ r.rc.receipt_no }}</b></p>
                  <p><span class="text-gray-600">วันที่:</span> {{ th(r.rc.payment_date) }}</p>
                </div>
              </div>
              <table class="doc mt-4 w-full border-collapse text-[13px]">
                <thead><tr class="bg-gray-100"><th class="w-10">ลำดับ</th><th class="text-left">รายการ</th><th class="w-36 text-right">จำนวนเงิน (บาท)</th></tr></thead>
                <tbody>
                  @for (l of r.lines; track l.detail_id; let i = $index) {
                    <tr><td class="text-center">{{ i + 1 }}</td><td>{{ l.description }}</td><td class="text-right">{{ money(l.amount) }}</td></tr>
                  }
                  <tr><td colspan="2" class="text-right">ยอดตามใบแจ้งหนี้</td><td class="text-right">{{ money(r.invoiceTotal) }}</td></tr>
                  <tr class="font-bold"><td colspan="2" class="text-right">รับชำระครั้งนี้</td><td class="text-right">{{ money(r.rc.receive_amount) }}</td></tr>
                  <tr><td colspan="2" class="text-right">คงค้างชำระหลังรับเงิน</td><td class="text-right">{{ money(r.remaining) }}</td></tr>
                </tbody>
              </table>
              <p class="mt-2 text-[13px]">(ตัวอักษร: {{ words(r.rc.receive_amount) }})</p>
              <p class="mt-3 text-[13px]">
                ชำระโดย: <b>{{ fs.methodLabel(r.rc.payment_method) }}</b>
                @if (r.tx; as t) {
                  · {{ t.bank_name }} เลขอ้างอิง {{ t.ref_no }} วันที่ {{ th(t.transaction_date) }}
                }
              </p>
              @if (r.rc.status === 'VOID') {
                <p class="mt-4 text-center text-2xl font-bold text-red-600">*** ยกเลิก: {{ r.rc.void_reason }} ***</p>
              }
              <ng-container *ngTemplateOutlet="sign; context: { left: 'ผู้รับเงิน (' + r.rc.received_by + ')', right: 'ผู้อำนวยการ' }" />
            }
          }

          @case ('payslip') {
            @if (payslip(); as p) {
              <div class="mt-4 grid grid-cols-2 gap-4 text-[13px]">
                <div>
                  <p><span class="text-gray-600">ชื่อ-สกุล:</span> <b>{{ p.emp?.name }}</b></p>
                  <p><span class="text-gray-600">รหัสพนักงาน:</span> {{ p.row.personnel_id }}</p>
                  <p><span class="text-gray-600">ตำแหน่ง:</span> {{ p.emp?.position }} · {{ fs.departmentName(p.emp?.department_id) }}</p>
                </div>
                <div class="text-right">
                  <p><span class="text-gray-600">งวดเดือน:</span> <b>{{ p.period }}</b></p>
                  <p><span class="text-gray-600">วันที่จ่าย:</span> {{ p.row.paid_date ? th(p.row.paid_date) : 'ยังไม่จ่าย' }}</p>
                  <p><span class="text-gray-600">บัญชี:</span> {{ p.emp?.bank_account }}</p>
                </div>
              </div>
              <div class="mt-4 grid grid-cols-2 gap-4 text-[13px]">
                <table class="doc w-full border-collapse">
                  <thead><tr class="bg-gray-100"><th class="text-left">รายได้</th><th class="text-right">บาท</th></tr></thead>
                  <tbody>
                    <tr><td>เงินเดือน</td><td class="text-right">{{ money(p.row.salary) }}</td></tr>
                    <tr><td>ค่าล่วงเวลา</td><td class="text-right">{{ money(p.row.overtime) }}</td></tr>
                    <tr><td>ค่าตอบแทน/เงินประจำตำแหน่ง</td><td class="text-right">{{ money(p.row.allowance) }}</td></tr>
                    <tr class="font-semibold"><td>รวมรายได้</td><td class="text-right">{{ money(p.gross) }}</td></tr>
                  </tbody>
                </table>
                <table class="doc w-full border-collapse">
                  <thead><tr class="bg-gray-100"><th class="text-left">รายการหัก</th><th class="text-right">บาท</th></tr></thead>
                  <tbody>
                    <tr><td>ภาษีหัก ณ ที่จ่าย</td><td class="text-right">{{ money(p.row.tax) }}</td></tr>
                    <tr><td>ประกันสังคม</td><td class="text-right">{{ money(p.row.social_security) }}</td></tr>
                    <tr><td>หักอื่น ๆ</td><td class="text-right">{{ money(p.row.other_deduction) }}</td></tr>
                    <tr class="font-semibold"><td>รวมรายการหัก</td><td class="text-right">{{ money(p.deductions) }}</td></tr>
                  </tbody>
                </table>
              </div>
              <div class="mt-4 flex justify-between rounded border-2 border-black p-3 text-base font-bold">
                <span>เงินได้สุทธิ</span>
                <span>{{ money(p.row.net_pay) }} บาท</span>
              </div>
              <p class="mt-1 text-[13px]">({{ words(p.row.net_pay) }})</p>
              <div class="mt-4 grid grid-cols-3 gap-3 text-[12px]">
                <div class="rounded border p-2"><p class="text-gray-600">เงินได้สะสมปีนี้</p><p class="font-semibold">{{ money(p.ytd.income) }}</p></div>
                <div class="rounded border p-2"><p class="text-gray-600">ภาษีสะสม</p><p class="font-semibold">{{ money(p.ytd.tax) }}</p></div>
                <div class="rounded border p-2"><p class="text-gray-600">ประกันสังคมสะสม</p><p class="font-semibold">{{ money(p.ytd.sso) }}</p></div>
              </div>
              <p class="mt-8 text-center text-xs text-gray-600">เอกสารนี้ออกโดยระบบคอมพิวเตอร์ ใช้เป็นหลักฐานการรับเงินเดือนได้โดยไม่ต้องลงลายมือชื่อ</p>
            }
          }

          @case ('wht') {
            @if (wht(); as w) {
              <p class="mt-3 text-center text-[13px]">ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร · ปีภาษี {{ w.tx.tax_year }}</p>
              <table class="doc mt-4 w-full border-collapse text-[13px]">
                <tbody>
                  <tr><td class="w-1/3 bg-gray-50">ผู้มีหน้าที่หักภาษี ณ ที่จ่าย</td><td>{{ school.name_th }} · เลขประจำตัวผู้เสียภาษี {{ taxId }}<br />{{ school.address_th }}</td></tr>
                  <tr><td class="bg-gray-50">ผู้ถูกหักภาษี ณ ที่จ่าย</td><td>{{ w.emp?.name ?? w.tx.personnel_id }} (รหัส {{ w.tx.personnel_id }})<br />ตำแหน่ง {{ w.emp?.position }}</td></tr>
                  <tr><td class="bg-gray-50">แบบที่ยื่น</td><td>ภ.ง.ด.1ก · ลำดับที่ {{ w.seq }}</td></tr>
                </tbody>
              </table>
              <table class="doc mt-4 w-full border-collapse text-[13px]">
                <thead>
                  <tr class="bg-gray-100"><th class="text-left">ประเภทเงินได้พึงประเมินที่จ่าย</th><th>ปีภาษีที่จ่าย</th><th class="text-right">จำนวนเงินที่จ่าย</th><th class="text-right">ภาษีที่หักและนำส่งไว้</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td>1. เงินเดือน ค่าจ้าง เบี้ยเลี้ยง โบนัส ฯลฯ ตามมาตรา 40 (1)</td>
                    <td class="text-center">{{ w.tx.tax_year }}</td>
                    <td class="text-right">{{ money(w.tx.taxable_income) }}</td>
                    <td class="text-right">{{ money(w.tx.tax_amount) }}</td>
                  </tr>
                  <tr class="font-bold"><td colspan="2" class="text-right">รวมเงินที่จ่ายและภาษีที่หักนำส่ง</td><td class="text-right">{{ money(w.tx.taxable_income) }}</td><td class="text-right">{{ money(w.tx.tax_amount) }}</td></tr>
                </tbody>
              </table>
              <p class="mt-2 text-[13px]">รวมเงินภาษีที่หักนำส่ง (ตัวอักษร): {{ words(w.tx.tax_amount) }}</p>
              <p class="mt-2 text-[13px]">เงินสมทบกองทุนประกันสังคม {{ money(w.tx.social_security) }} บาท · จำนวน {{ w.tx.months }} เดือน</p>
              <p class="mt-2 text-[13px]">ผู้จ่ายเงิน: (✓) หัก ณ ที่จ่าย</p>
              <p class="mt-6 text-[13px]">ขอรับรองว่าข้อความและตัวเลขดังกล่าวข้างต้นถูกต้องตรงกับความจริงทุกประการ</p>
              <ng-container *ngTemplateOutlet="sign; context: { left: '', right: 'ผู้มีหน้าที่หักภาษี ณ ที่จ่าย' }" />
            }
          }
        }
        <p class="mt-10 text-right text-[10px] text-gray-500">พิมพ์เมื่อ {{ th(fs.today) }} · {{ d.ref }}</p>
      </article>
    } @else {
      <p class="text-muted-foreground p-10 text-center">ไม่พบเอกสาร {{ kind() }} {{ id() }}</p>
    }

    <ng-template #sign let-left="left" let-right="right">
      <footer class="mt-14 grid grid-cols-2 gap-8 text-center text-[13px]">
        <div>
          @if (left) {
            <p>.......................................................</p>
            <p>{{ left }}</p>
          }
        </div>
        <div>
          <p>.......................................................</p>
          <p>({{ school.director_th }})</p>
          <p>{{ right }}</p>
        </div>
      </footer>
    </ng-template>
  `,
})
export class FinancePrintPage {
  readonly kind = input.required<Kind>();
  readonly id = input.required<string>();
  protected readonly fs = inject(FinanceService);
  protected readonly school = SCHOOL;
  protected readonly bank = SCHOOL_BANK;
  protected readonly taxId = SCHOOL_BANK.promptpay;

  private lines(invoiceId: string) {
    return this.fs.db().invoiceDetails.filter((d) => d.invoice_id === invoiceId);
  }

  protected readonly invoice = computed(() => {
    if (this.kind() !== 'invoice') return null;
    const inv = this.fs.invoices().find((i) => i.invoice_id === this.id());
    if (!inv) return null;
    const balance = inv.status === 'CANCEL' ? 0 : outstanding(inv);
    return { inv, balance, lines: this.lines(inv.invoice_id).filter((l) => l.amount > 0), qr: `PROMPTPAY|${SCHOOL_BANK.promptpay}|${inv.invoice_no}|${balance.toFixed(2)}` };
  });

  protected readonly receipt = computed(() => {
    if (this.kind() !== 'receipt') return null;
    const db = this.fs.db();
    const rc = db.receipts.find((r) => r.receipt_id === this.id());
    if (!rc) return null;
    const inv = this.fs.invoices().find((i) => i.invoice_id === rc.invoice_id);
    const paidBefore = sum(
      db.receipts.filter((r) => r.invoice_id === rc.invoice_id && r.status === 'ISSUED' && (r.payment_date < rc.payment_date || (r.payment_date === rc.payment_date && r.receipt_no <= rc.receipt_no))),
      (r) => r.receive_amount,
    );
    return {
      rc,
      student: inv?.studentName ?? this.fs.studentName(rc.student_id),
      studentCode: inv?.studentCode ?? '-',
      classCode: inv?.classCode ?? '-',
      invoiceNo: inv?.invoice_no ?? '-',
      termText: inv?.termText ?? '-',
      invoiceTotal: inv?.total_amount ?? 0,
      remaining: round2(Math.max(0, (inv?.total_amount ?? 0) - paidBefore)),
      lines: inv ? this.lines(inv.invoice_id) : [],
      tx: db.transactions.find((t) => t.receipt_id === rc.receipt_id),
    };
  });

  protected readonly payslip = computed(() => {
    if (this.kind() !== 'payslip') return null;
    const db = this.fs.db();
    const row = db.payrolls.find((p) => p.payroll_id === this.id());
    if (!row) return null;
    const ytdRows = db.payrolls.filter((p) => p.personnel_id === row.personnel_id && p.pay_year === row.pay_year && p.pay_month <= row.pay_month && p.status !== 'DRAFT');
    return {
      row,
      emp: this.fs.employeeById().get(row.personnel_id),
      period: `${THAI_MONTHS_FULL[row.pay_month - 1]} ${row.pay_year + 543}`,
      gross: round2(row.salary + row.overtime + row.allowance),
      deductions: round2(row.tax + row.social_security + row.other_deduction),
      ytd: { income: sum(ytdRows, (p) => p.salary + p.overtime + p.allowance), tax: sum(ytdRows, (p) => p.tax), sso: sum(ytdRows, (p) => p.social_security) },
    };
  });

  protected readonly wht = computed(() => {
    if (this.kind() !== 'wht') return null;
    const db = this.fs.db();
    const tx = db.taxTransactions.find((t) => t.tax_id === this.id());
    if (!tx) return null;
    const sameYear = db.taxTransactions.filter((t) => t.tax_year === tx.tax_year).sort((a, b) => a.personnel_id.localeCompare(b.personnel_id));
    return { tx, emp: this.fs.employeeById().get(tx.personnel_id), seq: sameYear.indexOf(tx) + 1 };
  });

  protected readonly doc = computed(() => {
    switch (this.kind()) {
      case 'invoice': {
        const v = this.invoice();
        return v && { kind: 'invoice' as const, title: 'ใบแจ้งหนี้ค่าธรรมเนียมการศึกษา', subtitle: 'INVOICE', ref: `FN_STUDENT_INVOICE ${v.inv.invoice_no}` };
      }
      case 'receipt': {
        const r = this.receipt();
        return r && { kind: 'receipt' as const, title: 'ใบเสร็จรับเงิน', subtitle: 'RECEIPT (ต้นฉบับ)', ref: `FN_PAYMENT_RECEIPT ${r.rc.receipt_no}` };
      }
      case 'payslip': {
        const p = this.payslip();
        return p && { kind: 'payslip' as const, title: 'สลิปเงินเดือน', subtitle: 'PAY SLIP', ref: `FN_PAYROLL ${p.row.payroll_id}` };
      }
      case 'wht': {
        const w = this.wht();
        return w && { kind: 'wht' as const, title: 'หนังสือรับรองการหักภาษี ณ ที่จ่าย', subtitle: '', ref: `FN_TAX_TRANSACTION ${w.tx.tax_id}` };
      }
      default:
        return null;
    }
  });

  protected th(v: string | null | undefined): string {
    return thLong(v);
  }

  protected money(v: number): string {
    return baht(v);
  }

  protected words(v: number): string {
    return bahtText(v);
  }

  protected print(): void {
    window.print();
  }
}
