import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FinanceService } from '../../../core/finance/finance.service';
import { EXPENSE_TYPES, FIN_DEPARTMENTS, FINANCE_WORKFLOW, FN_TABLE_NAMES, INCOME_TYPES, THAI_MONTHS_SHORT } from '../../../core/finance/master';
import type { FnTableKey } from '../../../core/finance/models';
import { AGING_LABEL, agingBucket, monthLabel, round2, sum, type AgingBucket } from '../../../core/finance/ops';
import { downloadCsv } from '../../../core/utils';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { baht, FnTermSelectComponent, FySelectComponent, pct } from './shared';

type Cell = string | number;

interface Column {
  label: string;
  kind?: 'money' | 'count' | 'pct';
}

interface Report {
  key: string;
  title: string;
  icon: string;
  description: string;
  byTerm?: boolean;
  columns: Column[];
  rows: Cell[][];
  total?: Cell[];
}

const RELATIONS: { from: string; to: string; label: string }[] = [
  { from: 'ST_STUDENT', to: 'FN_STUDENT_FEE', label: 'นักเรียน 1 คน มีค่าธรรมเนียมหลายรายการต่อภาคเรียน' },
  { from: 'FN_FEE_TYPE', to: 'FN_STUDENT_FEE', label: 'ประเภทค่าธรรมเนียมกำหนดอัตราตามระดับชั้น/หลักสูตร' },
  { from: 'FN_STUDENT_FEE', to: 'FN_STUDENT_INVOICE', label: 'รวมค่าธรรมเนียมเป็นใบแจ้งหนี้ 1 ใบต่อภาคเรียน' },
  { from: 'FN_STUDENT_INVOICE', to: 'FN_STUDENT_INVOICE_DETAIL', label: 'รายการในใบแจ้งหนี้ (รวมบรรทัดส่วนลด/ทุน)' },
  { from: 'FN_SCHOLARSHIP', to: 'FN_STUDENT_SCHOLARSHIP', label: 'ทุน/ส่วนลดที่อนุมัติให้นักเรียนรายปี' },
  { from: 'FN_STUDENT_SCHOLARSHIP', to: 'FN_STUDENT_INVOICE_DETAIL', label: 'หักส่วนลดอัตโนมัติเมื่อสร้างใบแจ้งหนี้' },
  { from: 'FN_STUDENT_INVOICE', to: 'FN_PAYMENT_RECEIPT', label: 'ชำระได้หลายครั้ง (ผ่อนชำระ) ออกใบเสร็จทุกครั้ง' },
  { from: 'FN_PAYMENT_RECEIPT', to: 'FN_PAYMENT_TRANSACTION', label: 'หลักฐานการโอน/QR/บัตร' },
  { from: 'FN_VENDOR', to: 'FN_AP_INVOICE', label: 'เจ้าหนี้ 1 ราย มีใบแจ้งหนี้หลายใบ' },
  { from: 'FN_AP_INVOICE', to: 'FN_AP_PAYMENT', label: 'จ่ายชำระเจ้าหนี้บางส่วน/เต็มจำนวน' },
  { from: 'FN_AR_INVOICE', to: 'FN_AR_RECEIPT', label: 'รับชำระลูกหนี้อื่น' },
  { from: 'FN_BUDGET', to: 'FN_BUDGET_TRANSACTION', label: 'รายจ่าย/เจ้าหนี้ตัดงบประมาณของฝ่าย' },
  { from: 'PERSONNEL (FN_EMPLOYEE)', to: 'FN_PAYROLL', label: 'เงินเดือนรายเดือนของบุคลากร' },
  { from: 'FN_PAYROLL', to: 'FN_TAX_TRANSACTION', label: 'สรุปภาษีหัก ณ ที่จ่ายรายปี (50 ทวิ)' },
  { from: 'ทุกเอกสาร', to: 'FN_JOURNAL_HEADER', label: 'ลงบัญชีอัตโนมัติ (ref_id อ้างอิงเอกสารต้นทาง)' },
  { from: 'FN_JOURNAL_HEADER', to: 'FN_JOURNAL_DETAIL', label: 'บรรทัดเดบิต/เครดิต (ต้องสมดุล)' },
  { from: 'FN_CHART_OF_ACCOUNT', to: 'FN_JOURNAL_DETAIL', label: 'ผังบัญชี 5 หมวด' },
  { from: 'FN_FISCAL_YEAR', to: 'FN_JOURNAL_HEADER', label: 'ทุกรายการอยู่ในปีงบประมาณ (ปิดงวดแล้วแก้ไม่ได้)' },
];

@Component({
  selector: 'app-finance-reports-page',
  imports: [RouterLink, PageHeaderComponent, FySelectComponent, FnTermSelectComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="รายงานการเงิน" description="รายงานรายรับ รายจ่าย ค่าเล่าเรียน ทุนการศึกษา ลูกหนี้ เจ้าหนี้ งบประมาณ พร้อมดาวน์โหลด CSV">
      <app-fy-select />
      @if (report().byTerm) {
        <app-fn-term-select />
      }
    </app-page-header>

    <div class="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <nav class="space-y-1">
        @for (r of reports(); track r.key) {
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition"
            [class]="r.key === selected() ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'"
            (click)="selected.set(r.key)"
          >
            <ng-icon [name]="r.icon" />
            {{ r.title }}
          </button>
        }
        <p class="text-muted-foreground px-3 pt-3 text-xs font-medium">งบการเงิน</p>
        @for (s of statements; track s.path) {
          <a class="hover:bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm" [routerLink]="s.path"><ng-icon name="lucideFileSpreadsheet" /> {{ s.label }}</a>
        }
      </nav>

      <section hlmCard>
        <div hlmCardHeader class="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <h3 hlmCardTitle>{{ report().title }}</h3>
            <p hlmCardDescription>{{ report().description }}</p>
          </div>
          <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer class="max-h-[65vh] overflow-auto">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  @for (c of report().columns; track $index) {
                    <th hlmTh [class.text-right]="c.kind">{{ c.label }}</th>
                  }
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (row of report().rows; track $index) {
                  <tr hlmTr>
                    @for (cell of row; track $index; let i = $index) {
                      <td hlmTd [class.text-right]="report().columns[i].kind" [class.tabular-nums]="report().columns[i].kind">{{ format(cell, report().columns[i]) }}</td>
                    }
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd [attr.colspan]="report().columns.length" class="text-muted-foreground py-6 text-center">ไม่มีข้อมูล</td></tr>
                }
                @if (report().total; as total) {
                  <tr hlmTr class="bg-muted/40 font-semibold">
                    @for (cell of total; track $index; let i = $index) {
                      <td hlmTd [class.text-right]="report().columns[i].kind" [class.tabular-nums]="report().columns[i].kind">{{ format(cell, report().columns[i]) }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>

    <section hlmCard class="mt-6">
      <div hlmCardHeader>
        <h3 hlmCardTitle>ขั้นตอนการทำงานของระบบการเงิน</h3>
        <p hlmCardDescription>คลิกแต่ละขั้นตอนเพื่อไปยังหน้าที่เกี่ยวข้อง</p>
      </div>
      <div hlmCardContent>
        <ol class="flex flex-wrap items-center gap-2">
          @for (s of workflow; track $index; let last = $last) {
            <li class="flex items-center gap-2">
              <a [routerLink]="s.path" class="hover:bg-primary hover:text-primary-foreground flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition">
                <span class="bg-primary/10 text-primary flex size-5 items-center justify-center rounded-full text-xs font-semibold">{{ $index + 1 }}</span>
                {{ s.label }}
              </a>
              @if (!last) {
                <ng-icon name="lucideChevronRight" class="text-muted-foreground" />
              }
            </li>
          }
        </ol>
      </div>
    </section>

    <div class="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ความสัมพันธ์ของข้อมูล</h3>
          <p hlmCardDescription>ตารางหลักของระบบการเงินและบัญชี และการเชื่อมโยงกับระบบทะเบียนนักเรียน/บุคลากร</p>
        </div>
        <div hlmCardContent>
          <div class="grid gap-2 md:grid-cols-2">
            @for (r of relations; track $index) {
              <div class="rounded-md border p-2.5 text-sm">
                <p class="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                  <span class="bg-muted rounded px-1.5 py-0.5">{{ r.from }}</span>
                  <ng-icon name="lucideArrowRight" class="text-muted-foreground" />
                  <span class="bg-primary/10 text-primary rounded px-1.5 py-0.5">{{ r.to }}</span>
                </p>
                <p class="text-muted-foreground mt-1 text-xs">{{ r.label }}</p>
              </div>
            }
          </div>
        </div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>จำนวนข้อมูลในแต่ละตาราง</h3>
        </div>
        <div hlmCardContent>
          <div class="max-h-[32rem] space-y-1 overflow-y-auto text-sm">
            @for (t of tableCounts(); track t.name) {
              <div class="flex justify-between border-b py-1 last:border-0">
                <span class="font-mono text-xs">{{ t.name }}</span>
                <span class="tabular-nums">{{ t.count.toLocaleString() }}</span>
              </div>
            }
          </div>
        </div>
      </section>
    </div>
  `,
})
export class FinanceReportsPage {
  protected readonly fs = inject(FinanceService);
  protected readonly workflow = FINANCE_WORKFLOW;
  protected readonly relations = RELATIONS;
  protected readonly selected = signal('income');
  protected readonly statements = [
    { label: 'งบทดลอง', path: '/admin/finance/trial-balance' },
    { label: 'งบกำไรขาดทุน', path: '/admin/finance/income-statement' },
    { label: 'งบดุล', path: '/admin/finance/balance-sheet' },
    { label: 'งบกระแสเงินสด', path: '/admin/finance/cash-flow' },
  ];

  /** Fiscal-year months (YYYY-MM) up to today. */
  private readonly months = computed(() => {
    const { from, to } = this.fs.range();
    const out: string[] = [];
    for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) out.push(d.toISOString().slice(0, 7));
    return out;
  });

  /** Monthly totals of revenue or expense accounts, grouped by account prefix. */
  private monthlyByGroup(type: 'REVENUE' | 'EXPENSE', groups: { label: string; match: (code: string) => boolean }[]) {
    const db = this.fs.db();
    const { from, to } = this.fs.range();
    const accounts = this.fs.accountById();
    const journals = new Map(db.journals.filter((j) => j.journal_date >= from && j.journal_date <= to && j.source !== 'CLOSING' && j.source !== 'OPENING').map((j) => [j.journal_id, j.journal_date.slice(0, 7)]));
    const cells = new Map<string, number>();
    for (const d of db.journalDetails) {
      const month = journals.get(d.journal_id);
      const a = accounts.get(d.account_id);
      if (!month || a?.account_type !== type) continue;
      const g = groups.findIndex((x) => x.match(a.account_code));
      if (g < 0) continue;
      const amount = type === 'REVENUE' ? d.credit_amount - d.debit_amount : d.debit_amount - d.credit_amount;
      cells.set(`${month}|${g}`, (cells.get(`${month}|${g}`) ?? 0) + amount);
    }
    const rows = this.months().map((m) => {
      const values = groups.map((_, g) => round2(cells.get(`${m}|${g}`) ?? 0));
      return [monthLabel(m), ...values, round2(values.reduce((s, v) => s + v, 0))];
    });
    const total = ['รวม', ...groups.map((_, g) => sum(rows, (r) => r[g + 1] as number)), sum(rows, (r) => r[groups.length + 1] as number)];
    return { columns: [{ label: 'เดือน' }, ...groups.map((g) => ({ label: g.label, kind: 'money' as const })), { label: 'รวม', kind: 'money' as const }], rows, total };
  }

  protected readonly reports = computed<Report[]>(() => {
    const db = this.fs.db();
    const fy = this.fs.fy();
    const termId = this.fs.termId();
    const levels = this.fs.reg.levels();
    const invoices = this.fs.invoices().filter((i) => i.status !== 'CANCEL' && i.status !== 'DRAFT');

    const income = this.monthlyByGroup('REVENUE', [
      { label: 'ค่าเล่าเรียน', match: (c) => c === '4101' },
      { label: 'ค่าธรรมเนียมอื่น', match: (c) => c.startsWith('41') && c !== '4101' },
      ...INCOME_TYPES.filter((t, i, all) => all.findIndex((x) => x.account === t.account) === i).map((t) => ({ label: t.label, match: (c: string) => c === t.account })),
    ]);
    const expense = this.monthlyByGroup('EXPENSE', [
      { label: 'บุคลากร', match: (c) => c.startsWith('51') },
      { label: 'สาธารณูปโภค', match: (c) => c.startsWith('52') },
      { label: 'ดำเนินงาน', match: (c) => c.startsWith('53') },
      { label: 'ทุน/ส่วนลด', match: (c) => c.startsWith('54') },
      { label: 'ค่าเสื่อมราคา', match: (c) => c.startsWith('55') },
      { label: 'อื่น ๆ', match: (c) => c.startsWith('59') },
    ]);

    const termInvoices = invoices.filter((i) => i.semester_id === termId);
    const byLevel = new Map<string, typeof termInvoices>();
    for (const i of termInvoices) byLevel.set(i.levelCode || '-', [...(byLevel.get(i.levelCode || '-') ?? []), i]);
    const tuitionRows = [...byLevel]
      .sort(([a], [b]) => (levels.get(a)?.seq ?? 99) - (levels.get(b)?.seq ?? 99))
      .map(([code, list]) => {
        const billed = sum(list, (i) => i.total_amount);
        const paid = sum(list, (i) => i.paid_amount);
        return [levels.get(code)?.name_th ?? code, list.length, sum(list, (i) => i.subtotal), sum(list, (i) => i.discount), billed, paid, round2(billed - paid), pct(paid, billed)];
      });
    const tBilled = sum(termInvoices, (i) => i.total_amount);
    const tPaid = sum(termInvoices, (i) => i.paid_amount);

    const academicYear = this.fs.term()?.academic_year ?? '';
    const invoiceIds = new Set(invoices.filter((i) => this.fs.reg.yearsById().get(i.semester_id)?.academic_year === academicYear).map((i) => i.invoice_id));
    const granted = new Map<string, number>();
    for (const d of db.invoiceDetails) if (d.scholarship_id && invoiceIds.has(d.invoice_id)) granted.set(d.scholarship_id, (granted.get(d.scholarship_id) ?? 0) - d.amount);
    const scholarshipRows = db.scholarships.map((s) => {
      const recipients = db.studentScholarships.filter((x) => x.scholarship_id === s.scholarship_id && x.academic_year === academicYear && x.status === 'ACTIVE').length;
      return [s.scholarship_name, s.category === 'SCHOLARSHIP' ? 'ทุนการศึกษา' : 'ส่วนลด', s.discount_type === 'FULL' ? 'เต็มจำนวน' : s.discount_type === 'PERCENT' ? `${s.discount_value}%` : `${baht(s.discount_value)} บาท`, recipients, round2(granted.get(s.scholarship_id) ?? 0)];
    });

    const buckets = Object.keys(AGING_LABEL) as AgingBucket[];
    const open = this.fs.openInvoices();
    const byStage = new Map<string, number[]>();
    for (const i of open) {
      const key = levels.get(i.levelCode)?.name_th ?? (i.levelCode || '-');
      const row = byStage.get(key) ?? buckets.map(() => 0);
      row[buckets.indexOf(agingBucket(i.due_date, this.fs.today))] += i.balance;
      byStage.set(key, row);
    }
    const arRows = [...byStage]
      .sort(([a], [b]) => a.localeCompare(b, 'th'))
      .map(([k, v]) => [k, ...v.map(round2), round2(v.reduce((s, x) => s + x, 0))]);
    for (const a of db.arInvoices.filter((x) => x.status === 'UNPAID' || x.status === 'PARTIAL')) {
      const v = buckets.map((b) => (agingBucket(a.due_date, this.fs.today) === b ? round2(a.amount - a.paid_amount) : 0));
      arRows.push([`ลูกหนี้อื่น: ${a.customer_name}`, ...v, round2(a.amount - a.paid_amount)]);
    }

    const { from, to } = this.fs.range();
    const apRows = db.vendors
      .map((v) => {
        const list = db.apInvoices.filter((a) => a.vendor_id === v.vendor_id && a.status !== 'CANCEL' && a.invoice_date >= from && a.invoice_date <= to);
        const total = sum(list, (a) => a.total_amount);
        const paid = sum(list, (a) => a.paid_amount);
        const allOpen = sum(db.apInvoices.filter((a) => a.vendor_id === v.vendor_id && (a.status === 'UNPAID' || a.status === 'PARTIAL')), (a) => a.total_amount - a.paid_amount);
        return [v.vendor_name, list.length, total, paid, allOpen];
      })
      .filter((r) => r[1] || r[4]);

    const used = this.fs.budgetUsed();
    const budgetRows = FIN_DEPARTMENTS.map((d) => {
      const b = db.budgets.find((x) => x.fiscal_year_id === fy?.fiscal_year_id && x.department_id === d.value);
      const amount = b?.budget_amount ?? 0;
      const u = round2(b ? (used.get(b.budget_id) ?? 0) : 0);
      return [d.label, amount, u, round2(amount - u), pct(u, amount)];
    });

    const expenseTypeRows = EXPENSE_TYPES.map((t) => {
      const list = db.expenses.filter((e) => e.expense_type === t.value && e.status === 'PAID' && (e.paid_date ?? '') >= from && (e.paid_date ?? '') <= to);
      const ap = db.apInvoices.filter((a) => a.expense_type === t.value && a.status !== 'CANCEL' && a.invoice_date >= from && a.invoice_date <= to);
      return [t.label, list.length, sum(list, (e) => e.amount), ap.length, sum(ap, (a) => a.total_amount), round2(sum(list, (e) => e.amount) + sum(ap, (a) => a.total_amount))];
    }).filter((r) => r[1] || r[3]);

    return [
      { key: 'income', title: 'รายงานรายรับ', icon: 'lucideArrowDownLeft', description: `รายได้รายเดือนแยกตามประเภท (เกณฑ์คงค้าง) · ${fy?.year_name ?? ''}`, ...income },
      { key: 'expense', title: 'รายงานรายจ่าย', icon: 'lucideArrowUpRight', description: `ค่าใช้จ่ายรายเดือนแยกตามหมวด · ${fy?.year_name ?? ''}`, ...expense },
      {
        key: 'expense-type',
        title: 'รายจ่ายตามประเภท',
        icon: 'lucideReceipt',
        description: 'รายจ่ายตรง (จ่ายแล้ว) และใบแจ้งหนี้เจ้าหนี้ แยกตามประเภทรายจ่าย',
        columns: [{ label: 'ประเภท' }, { label: 'รายจ่ายตรง (รายการ)', kind: 'count' }, { label: 'จำนวนเงิน', kind: 'money' }, { label: 'ใบแจ้งหนี้เจ้าหนี้', kind: 'count' }, { label: 'จำนวนเงิน', kind: 'money' }, { label: 'รวม', kind: 'money' }],
        rows: expenseTypeRows,
        total: ['รวม', sum(expenseTypeRows, (r) => r[1] as number), sum(expenseTypeRows, (r) => r[2] as number), sum(expenseTypeRows, (r) => r[3] as number), sum(expenseTypeRows, (r) => r[4] as number), sum(expenseTypeRows, (r) => r[5] as number)],
      },
      {
        key: 'tuition',
        title: 'ค่าเล่าเรียนตามระดับชั้น',
        icon: 'lucideGraduationCap',
        byTerm: true,
        description: `ยอดเรียกเก็บและการชำระของภาคเรียน ${this.fs.term() ? this.fs.term()!.semester + '/' + this.fs.term()!.academic_year : ''} แยกตามระดับชั้น`,
        columns: [{ label: 'ระดับชั้น' }, { label: 'ใบแจ้งหนี้', kind: 'count' }, { label: 'ยอดก่อนส่วนลด', kind: 'money' }, { label: 'ส่วนลด/ทุน', kind: 'money' }, { label: 'ยอดเรียกเก็บ', kind: 'money' }, { label: 'ชำระแล้ว', kind: 'money' }, { label: 'ค้างชำระ', kind: 'money' }, { label: '% จัดเก็บ', kind: 'pct' }],
        rows: tuitionRows,
        total: ['รวม', termInvoices.length, sum(termInvoices, (i) => i.subtotal), sum(termInvoices, (i) => i.discount), tBilled, tPaid, round2(tBilled - tPaid), pct(tPaid, tBilled)],
      },
      {
        key: 'scholarship',
        title: 'ทุนการศึกษาและส่วนลด',
        icon: 'lucideAward',
        byTerm: true,
        description: `ผู้ได้รับและมูลค่าที่หักในใบแจ้งหนี้ ปีการศึกษา ${academicYear}`,
        columns: [{ label: 'ทุน/ส่วนลด' }, { label: 'ประเภท' }, { label: 'อัตรา' }, { label: 'ผู้ได้รับ', kind: 'count' }, { label: 'มูลค่าที่หัก', kind: 'money' }],
        rows: scholarshipRows,
        total: ['รวม', '', '', sum(scholarshipRows, (r) => r[3] as number), sum(scholarshipRows, (r) => r[4] as number)],
      },
      {
        key: 'ar',
        title: 'ลูกหนี้ค้างชำระ (Aging)',
        icon: 'lucideHourglass',
        description: `ยอดค้างชำระ ณ ${monthDay(this.fs.today)} แยกตามอายุหนี้ · นักเรียนแยกตามระดับชั้น`,
        columns: [{ label: 'กลุ่ม' }, ...buckets.map((b) => ({ label: AGING_LABEL[b], kind: 'money' as const })), { label: 'รวม', kind: 'money' }],
        rows: arRows,
        total: ['รวม', ...buckets.map((_, i) => sum(arRows, (r) => r[i + 1] as number)), sum(arRows, (r) => r[buckets.length + 1] as number)],
      },
      {
        key: 'ap',
        title: 'เจ้าหนี้',
        icon: 'lucideTruck',
        description: `ยอดตั้งหนี้และจ่ายชำระในปีงบประมาณ และยอดค้างจ่ายคงเหลือทั้งหมดรายเจ้าหนี้`,
        columns: [{ label: 'เจ้าหนี้' }, { label: 'ใบแจ้งหนี้', kind: 'count' }, { label: 'ยอดตั้งหนี้', kind: 'money' }, { label: 'จ่ายแล้ว', kind: 'money' }, { label: 'ค้างจ่ายคงเหลือ', kind: 'money' }],
        rows: apRows,
        total: ['รวม', sum(apRows, (r) => r[1] as number), sum(apRows, (r) => r[2] as number), sum(apRows, (r) => r[3] as number), sum(apRows, (r) => r[4] as number)],
      },
      {
        key: 'budget',
        title: 'งบประมาณ',
        icon: 'lucidePiggyBank',
        description: `งบประมาณที่ได้รับ ใช้ไป และคงเหลือของแต่ละฝ่าย · ${fy?.year_name ?? ''}`,
        columns: [{ label: 'ฝ่าย' }, { label: 'งบประมาณ', kind: 'money' }, { label: 'ใช้ไป', kind: 'money' }, { label: 'คงเหลือ', kind: 'money' }, { label: '% ใช้ไป', kind: 'pct' }],
        rows: budgetRows,
        total: ['รวม', sum(budgetRows, (r) => r[1] as number), sum(budgetRows, (r) => r[2] as number), sum(budgetRows, (r) => r[3] as number), pct(sum(budgetRows, (r) => r[2] as number), sum(budgetRows, (r) => r[1] as number))],
      },
    ];
  });

  protected readonly report = computed(() => this.reports().find((r) => r.key === this.selected()) ?? this.reports()[0]);

  protected readonly tableCounts = computed(() => {
    const db = this.fs.db();
    return (Object.keys(FN_TABLE_NAMES) as FnTableKey[])
      .filter((k) => k !== 'meta')
      .map((k) => ({ name: FN_TABLE_NAMES[k], count: (db[k] as unknown[]).length }));
  });

  protected format(cell: Cell, column: Column): string {
    if (typeof cell !== 'number') return cell;
    if (column.kind === 'money') return cell ? baht(cell) : '-';
    if (column.kind === 'pct') return `${cell}%`;
    return cell.toLocaleString('th-TH');
  }

  protected exportCsv(): void {
    const r = this.report();
    downloadCsv(`finance-${r.key}.csv`, [r.columns.map((c) => c.label), ...r.rows, ...(r.total ? [r.total] : [])]);
  }
}

function monthDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}
