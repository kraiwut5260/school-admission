import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ChartConfiguration } from 'chart.js';
import { FinanceService } from '../../../core/finance/finance.service';
import { accountTotals, incomeStatement, monthLabel, monthlyResult, round2, sum } from '../../../core/finance/ops';
import { GRADE_LEVELS, labelOf } from '../../../core/master-data';
import { ChartComponent } from '../../../shared/chart.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { BahtPipe, CHART_COLORS, FnTermSelectComponent, FySelectComponent, MoneyCardComponent, pct } from './shared';

const EXPENSE_GROUPS: { prefix: string; label: string }[] = [
  { prefix: '51', label: 'เงินเดือนและค่าตอบแทน' },
  { prefix: '52', label: 'สาธารณูปโภค' },
  { prefix: '53', label: 'ค่าใช้จ่ายดำเนินงาน' },
  { prefix: '54', label: 'ทุนการศึกษาและส่วนลด' },
  { prefix: '55', label: 'ค่าเสื่อมราคา' },
  { prefix: '59', label: 'ค่าใช้จ่ายอื่น' },
];

@Component({
  selector: 'app-finance-dashboard-page',
  imports: [RouterLink, ChartComponent, PageHeaderComponent, StatCardComponent, FySelectComponent, FnTermSelectComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Dashboard การเงินและบัญชี" [description]="'ข้อมูล ณ วันที่ ' + (fs.today | thaiDate) + ' · บันทึกบัญชีเกณฑ์คงค้าง (Accrual Basis)'">
      <app-fy-select />
      <a hlmBtn size="sm" routerLink="/admin/finance/payments"><ng-icon name="lucideHandCoins" /> รับชำระเงิน</a>
    </app-page-header>

    <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold"><ng-icon name="lucideUserCog" /> สำหรับเจ้าหน้าที่การเงิน</h2>
    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="รายรับวันนี้" [value]="todayIncome().total" icon="lucideArrowDownLeft" iconClass="bg-emerald-100 text-emerald-700" [hint]="todayIncome().count + ' รายการ · ใบเสร็จ ' + todayIncome().receipts + ' ใบ'" />
      <app-money-card label="รายจ่ายวันนี้" [value]="todayExpense().total" icon="lucideArrowUpRight" iconClass="bg-red-100 text-red-700" [hint]="todayExpense().count + ' รายการ'" />
      <app-money-card label="ยอดค้างชำระค่าธรรมเนียม" [value]="fs.studentReceivable()" icon="lucideWalletCards" iconClass="bg-amber-100 text-amber-700" [hint]="'เกินกำหนด ฿' + (overdueAmount() | baht)" />
      <app-stat-card label="นักเรียนค้างชำระ (คน)" [value]="owingStudents()" icon="lucideUsers" iconClass="bg-sky-100 text-sky-700" [hint]="'รออนุมัติรายจ่าย ' + draftExpenses() + ' รายการ'" />
    </div>

    <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold"><ng-icon name="lucideBriefcase" /> สำหรับผู้บริหาร · {{ fs.fy()?.year_name }}</h2>
    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="รายรับทั้งปี" [value]="pl().totalRevenue" icon="lucideTrendingUp" iconClass="bg-emerald-100 text-emerald-700" [hint]="(fs.range().from | thaiDate) + ' – ' + (fs.range().to | thaiDate)" />
      <app-money-card label="รายจ่ายทั้งปี" [value]="pl().totalExpense" icon="lucideTrendingDown" iconClass="bg-red-100 text-red-700" [hint]="'เงินเดือน ' + salaryShare() + '% ของค่าใช้จ่าย'" />
      <app-money-card label="รายได้สูง(ต่ำ)กว่าค่าใช้จ่าย" [value]="pl().net" icon="lucideScale" [signed]="true" [hint]="'อัตรากำไรสุทธิ ' + margin() + '%'" />
      <app-money-card label="เงินสดและเงินฝากคงเหลือ" [value]="cash()" icon="lucideLandmark" iconClass="bg-violet-100 text-violet-700" [hint]="'งบประมาณคงเหลือ ฿' + (budgetLeft() | baht)" />
    </div>

    <div class="mb-6 grid gap-4 xl:grid-cols-3">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader><h3 hlmCardTitle>รายรับ–รายจ่ายรายเดือน</h3><p hlmCardDescription>ตามเกณฑ์คงค้าง ไม่รวมรายการยอดยกมาและปิดบัญชี</p></div>
        <div hlmCardContent><app-chart class="h-72" [config]="monthlyChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>สัดส่วนค่าใช้จ่าย</h3></div>
        <div hlmCardContent><app-chart class="h-72" [config]="expenseChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>สัดส่วนรายรับ</h3></div>
        <div hlmCardContent><app-chart class="h-72" [config]="revenueChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>กระแสเงินสดคงเหลือสิ้นเดือน</h3><p hlmCardDescription>เงินสด + เงินฝากธนาคารทุกบัญชี</p></div>
        <div hlmCardContent><app-chart class="h-72" [config]="cashChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader class="flex flex-row items-start justify-between gap-2">
          <div><h3 hlmCardTitle>อัตราการเก็บค่าธรรมเนียม</h3><p hlmCardDescription>รวม {{ collection().rate }}% ของยอดแจ้งหนี้</p></div>
          <app-fn-term-select />
        </div>
        <div hlmCardContent><app-chart class="h-64" [config]="collectionChart()" /></div>
      </section>
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader class="flex flex-row items-center justify-between">
          <h3 hlmCardTitle>รับชำระล่าสุด</h3>
          <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/payments">ทั้งหมด</a>
        </div>
        <div hlmCardContent class="space-y-2">
          @for (r of recentReceipts(); track r.receipt_id) {
            <div class="flex items-center justify-between gap-2 text-sm">
              <div class="min-w-0">
                <p class="truncate">{{ fs.studentName(r.student_id) }}</p>
                <p class="text-muted-foreground text-xs">{{ r.receipt_no }} · {{ fs.methodLabel(r.payment_method) }} · {{ r.payment_date | thaiDate }}</p>
              </div>
              <span class="font-medium tabular-nums text-emerald-700">{{ r.receive_amount | baht }}</span>
            </div>
          } @empty {
            <p class="text-muted-foreground text-sm">ยังไม่มีการรับชำระ</p>
          }
        </div>
      </section>
      <section hlmCard>
        <div hlmCardHeader class="flex flex-row items-center justify-between">
          <h3 hlmCardTitle>ค้างชำระเกินกำหนดสูงสุด</h3>
          <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/receivables">ลูกหนี้</a>
        </div>
        <div hlmCardContent class="space-y-2">
          @for (i of topOverdue(); track i.invoice_id) {
            <div class="flex items-center justify-between gap-2 text-sm">
              <div class="min-w-0">
                <p class="truncate">{{ i.studentName }} <span class="text-muted-foreground text-xs">({{ i.classCode }})</span></p>
                <p class="text-xs text-red-600">{{ i.invoice_no }} · เกินกำหนด {{ i.overdueDays }} วัน</p>
              </div>
              <span class="font-medium tabular-nums">{{ i.balance | baht }}</span>
            </div>
          } @empty {
            <p class="text-muted-foreground text-sm">ไม่มีรายการเกินกำหนด</p>
          }
        </div>
      </section>
      <section hlmCard>
        <div hlmCardHeader class="flex flex-row items-center justify-between">
          <h3 hlmCardTitle>การใช้งบประมาณ</h3>
          <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/budgets">งบประมาณ</a>
        </div>
        <div hlmCardContent class="space-y-3">
          @for (b of budgets(); track b.budget_id) {
            <div>
              <div class="mb-1 flex justify-between text-xs">
                <span>{{ fs.departmentName(b.department_id) }}</span>
                <span class="tabular-nums" [class.text-red-600]="b.rate > 100">{{ b.rate }}%</span>
              </div>
              <hlm-progress class="h-1.5" [value]="b.rate > 100 ? 100 : b.rate"><hlm-progress-indicator [class.bg-red-500]="b.rate > 100" /></hlm-progress>
            </div>
          } @empty {
            <p class="text-muted-foreground text-sm">ยังไม่ได้ตั้งงบประมาณสำหรับปีนี้</p>
          }
        </div>
      </section>
    </div>
  `,
})
export class FinanceDashboardPage {
  protected readonly fs = inject(FinanceService);

  protected readonly todayIncome = computed(() => {
    const db = this.fs.db();
    const t = this.fs.today;
    const receipts = db.receipts.filter((r) => r.status === 'ISSUED' && r.payment_date === t);
    const others = db.otherIncomes.filter((i) => i.income_date === t);
    const ar = db.arReceipts.filter((r) => r.receipt_date === t);
    return {
      total: round2(sum(receipts, (r) => r.receive_amount) + sum(others, (i) => i.amount) + sum(ar, (r) => r.amount)),
      count: receipts.length + others.length + ar.length,
      receipts: receipts.length,
    };
  });

  protected readonly todayExpense = computed(() => {
    const db = this.fs.db();
    const t = this.fs.today;
    const expenses = db.expenses.filter((e) => e.status === 'PAID' && e.paid_date === t);
    const ap = db.apPayments.filter((p) => p.payment_date === t);
    const payroll = db.payrolls.filter((p) => p.status === 'PAID' && p.paid_date === t);
    return {
      total: round2(sum(expenses, (e) => e.amount) + sum(ap, (p) => p.amount) + sum(payroll, (p) => p.net_pay)),
      count: expenses.length + ap.length + (payroll.length ? 1 : 0),
    };
  });

  protected readonly overdueAmount = computed(() => sum(this.fs.openInvoices().filter((i) => i.overdueDays > 0), (i) => i.balance));
  protected readonly owingStudents = computed(() => new Set(this.fs.openInvoices().map((i) => i.student_id)).size);
  protected readonly draftExpenses = computed(() => this.fs.db().expenses.filter((e) => e.status === 'DRAFT').length);

  protected readonly pl = computed(() => incomeStatement(this.fs.db(), this.fs.range().from, this.fs.range().to));
  protected readonly salaryShare = computed(() => pct(sum(this.pl().expense.filter((l) => l.account.account_code.startsWith('51')), (l) => l.amount), this.pl().totalExpense));
  protected readonly margin = computed(() => pct(this.pl().net, this.pl().totalRevenue));

  protected readonly cash = computed(() => {
    const totals = accountTotals(this.fs.db(), { to: this.fs.range().to });
    return round2(sum(this.fs.db().accounts.filter((a) => a.is_cash), (a) => (totals.get(a.account_id)?.debit ?? 0) - (totals.get(a.account_id)?.credit ?? 0)));
  });

  protected readonly budgets = computed(() => {
    const used = this.fs.budgetUsed();
    return this.fs
      .db()
      .budgets.filter((b) => b.fiscal_year_id === this.fs.fyId())
      .map((b) => ({ ...b, used: used.get(b.budget_id) ?? 0, rate: pct(used.get(b.budget_id) ?? 0, b.budget_amount) }))
      .sort((a, b) => b.rate - a.rate);
  });
  protected readonly budgetLeft = computed(() => round2(sum(this.budgets(), (b) => b.budget_amount - b.used)));

  protected readonly recentReceipts = computed(() =>
    this.fs
      .db()
      .receipts.filter((r) => r.status === 'ISSUED')
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.receipt_no.localeCompare(a.receipt_no))
      .slice(0, 8),
  );
  protected readonly topOverdue = computed(() => [...this.fs.openInvoices()].filter((i) => i.overdueDays > 0).sort((a, b) => b.balance - a.balance).slice(0, 8));

  protected readonly monthlyChart = computed<ChartConfiguration>(() => {
    const fy = this.fs.fy();
    const rows = fy ? monthlyResult(this.fs.db(), fy.start_date, this.fs.range().to) : [];
    return {
      type: 'bar',
      data: {
        labels: rows.map((r) => monthLabel(r.month)),
        datasets: [
          { label: 'รายรับ', data: rows.map((r) => r.revenue), backgroundColor: '#16a34a' },
          { label: 'รายจ่าย', data: rows.map((r) => r.expense), backgroundColor: '#dc2626' },
        ],
      },
      options: { plugins: { legend: { position: 'bottom' } }, scales: { y: { ticks: { callback: (v: string | number) => `${Number(v) / 1_000_000}M` } } } },
    } as ChartConfiguration;
  });

  protected readonly expenseChart = computed<ChartConfiguration>(() => {
    const lines = this.pl().expense;
    const data = EXPENSE_GROUPS.map((g) => sum(lines.filter((l) => l.account.account_code.startsWith(g.prefix)), (l) => l.amount));
    return {
      type: 'doughnut',
      data: { labels: EXPENSE_GROUPS.map((g) => g.label), datasets: [{ data, backgroundColor: CHART_COLORS }] },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' } as ChartConfiguration['options'],
    };
  });

  protected readonly revenueChart = computed<ChartConfiguration>(() => {
    const lines = [...this.pl().revenue].sort((a, b) => b.amount - a.amount);
    const top = lines.slice(0, 6);
    const rest = sum(lines.slice(6), (l) => l.amount);
    return {
      type: 'doughnut',
      data: {
        labels: [...top.map((l) => l.account.account_name.replace('รายได้', '')), ...(rest ? ['อื่น ๆ'] : [])],
        datasets: [{ data: [...top.map((l) => l.amount), ...(rest ? [rest] : [])], backgroundColor: CHART_COLORS }],
      },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' } as ChartConfiguration['options'],
    };
  });

  protected readonly cashChart = computed<ChartConfiguration>(() => {
    const db = this.fs.db();
    const fy = this.fs.fy();
    const cashIds = new Set(db.accounts.filter((a) => a.is_cash).map((a) => a.account_id));
    const dates = new Map(db.journals.map((j) => [j.journal_id, j.journal_date]));
    const months = fy ? monthlyResult(db, fy.start_date, this.fs.range().to).map((r) => r.month) : [];
    const balances = months.map(() => 0);
    for (const d of db.journalDetails) {
      if (!cashIds.has(d.account_id)) continue;
      const month = dates.get(d.journal_id)?.slice(0, 7) ?? '';
      months.forEach((m, i) => {
        if (month <= m) balances[i] += d.debit_amount - d.credit_amount;
      });
    }
    return {
      type: 'line',
      data: { labels: months.map(monthLabel), datasets: [{ label: 'เงินสดคงเหลือ', data: balances.map(round2), borderColor: '#7c3aed', backgroundColor: '#7c3aed22', fill: true, tension: 0.3 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: (v: string | number) => `${(Number(v) / 1_000_000).toFixed(1)}M` } } } },
    } as ChartConfiguration;
  });

  protected readonly collection = computed(() => {
    const invoices = this.fs.invoices().filter((i) => i.semester_id === this.fs.termId() && i.status !== 'CANCEL' && i.status !== 'DRAFT');
    const stages = GRADE_LEVELS.map((g) => {
      const list = invoices.filter((i) => i.stage === g.value);
      return { label: labelOf(GRADE_LEVELS, g.value), billed: sum(list, (i) => i.total_amount), paid: sum(list, (i) => i.paid_amount) };
    });
    return { stages, rate: pct(sum(invoices, (i) => i.paid_amount), sum(invoices, (i) => i.total_amount)) };
  });

  protected readonly collectionChart = computed<ChartConfiguration>(() => {
    const s = this.collection().stages;
    return {
      type: 'bar',
      data: {
        labels: s.map((x) => x.label),
        datasets: [
          { label: 'รับชำระแล้ว', data: s.map((x) => x.paid), backgroundColor: '#16a34a' },
          { label: 'ค้างชำระ', data: s.map((x) => round2(x.billed - x.paid)), backgroundColor: '#f59e0b' },
        ],
      },
      options: { indexAxis: 'y', plugins: { legend: { position: 'bottom' } }, scales: { x: { stacked: true }, y: { stacked: true } } },
    } as ChartConfiguration;
  });
}
