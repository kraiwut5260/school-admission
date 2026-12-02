import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { FinanceService } from '../../../core/finance/finance.service';
import { ACCOUNT_TYPES } from '../../../core/finance/master';
import type { AccountType } from '../../../core/finance/models';
import { accountTotals, balanceSheet, cashFlow, incomeStatement, round2, sum, trialBalance, type StatementLine } from '../../../core/finance/ops';
import { labelOf, SCHOOL } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent, pct, toneOf } from './shared';

type Tab = 'trial' | 'income' | 'balance' | 'cashflow';

const TAB_PATH: Record<Tab, string> = {
  trial: 'trial-balance',
  income: 'income-statement',
  balance: 'balance-sheet',
  cashflow: 'cash-flow',
};

const TITLES: Record<Tab, string> = {
  trial: 'งบทดลอง (Trial Balance)',
  income: 'งบกำไรขาดทุน (Income Statement)',
  balance: 'งบดุล / งบแสดงฐานะการเงิน (Balance Sheet)',
  cashflow: 'งบกระแสเงินสด (Cash Flow Statement)',
};

@Component({
  selector: 'app-statements-page',
  imports: [FormsModule, NgTemplateOutlet, RouterLink, FieldComponent, PageHeaderComponent, FySelectComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="no-print">
      <app-page-header title="งบการเงิน" description="สร้างจากสมุดรายวันโดยตรง (เกณฑ์คงค้าง) · ตัวเลขอัปเดตทันทีเมื่อมีการบันทึกรายการ">
        <app-fy-select />
        <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
        <button hlmBtn variant="outline" size="sm" (click)="print()"><ng-icon name="lucidePrinter" /> พิมพ์</button>
      </app-page-header>

      <div class="mb-4 flex flex-wrap items-end gap-3">
        <hlm-tabs [tab]="tab()" (tabActivated)="go($event)">
          <hlm-tabs-list>
            <button hlmTabsTrigger="trial">งบทดลอง</button>
            <button hlmTabsTrigger="income">งบกำไรขาดทุน</button>
            <button hlmTabsTrigger="balance">งบดุล</button>
            <button hlmTabsTrigger="cashflow">งบกระแสเงินสด</button>
          </hlm-tabs-list>
        </hlm-tabs>
        <div class="ml-auto flex flex-wrap items-end gap-3">
          @if (tab() === 'income' || tab() === 'cashflow') {
            <app-field label="ตั้งแต่"><input hlmInput type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" /></app-field>
          }
          <app-field [label]="tab() === 'income' || tab() === 'cashflow' ? 'ถึง' : 'ณ วันที่'"><input hlmInput type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" /></app-field>
          @if (tab() === 'trial') {
            <label class="flex h-9 items-center gap-2 text-sm">
              <hlm-checkbox [checked]="afterClosing()" (checkedChange)="afterClosing.set($event)" /> หลังปิดบัญชี
            </label>
          }
        </div>
      </div>
    </div>

    <section hlmCard class="print:border-0 print:shadow-none">
      <div hlmCardHeader class="text-center">
        <p class="text-muted-foreground text-sm">{{ school.name_th }}</p>
        <h2 class="text-lg font-semibold">{{ title() }}</h2>
        <p class="text-muted-foreground text-sm">
          @if (tab() === 'income' || tab() === 'cashflow') {
            สำหรับงวดตั้งแต่วันที่ {{ from() | thaiDate }} ถึง {{ to() | thaiDate }}
          } @else {
            ณ วันที่ {{ to() | thaiDate }}
          }
        </p>
      </div>
      <div hlmCardContent>
        @switch (tab()) {
          @case ('trial') {
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh rowspan="2">รหัสบัญชี</th>
                    <th hlmTh rowspan="2">ชื่อบัญชี</th>
                    <th hlmTh rowspan="2" class="no-print">หมวด</th>
                    <th hlmTh colspan="2" class="text-center">ยอดรวม</th>
                    <th hlmTh colspan="2" class="text-center">ยอดคงเหลือ</th>
                  </tr>
                  <tr hlmTr>
                    <th hlmTh class="text-right">เดบิต</th>
                    <th hlmTh class="text-right">เครดิต</th>
                    <th hlmTh class="text-right">เดบิต</th>
                    <th hlmTh class="text-right">เครดิต</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of trial(); track r.account.account_id) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono">
                        <a class="hover:underline" routerLink="/admin/finance/ledger" [queryParams]="{ account: r.account.account_id }">{{ r.account.account_code }}</a>
                      </td>
                      <td hlmTd>{{ r.account.account_name }}</td>
                      <td hlmTd class="no-print"><span hlmBadge variant="outline" [class]="typeTone(r.account.account_type)">{{ typeLabel(r.account.account_type) }}</span></td>
                      <td hlmTd class="text-right tabular-nums">{{ r.debit | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.credit | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.balanceDebit ? (r.balanceDebit | baht) : '' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.balanceCredit ? (r.balanceCredit | baht) : '' }}</td>
                    </tr>
                  }
                  <tr hlmTr class="border-t-2 font-semibold">
                    <td hlmTd colspan="2" class="text-right">รวม</td>
                    <td hlmTd class="no-print"></td>
                    <td hlmTd class="text-right tabular-nums">{{ trialTotals().debit | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ trialTotals().credit | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ trialTotals().balanceDebit | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ trialTotals().balanceCredit | baht }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ng-container [ngTemplateOutlet]="check" [ngTemplateOutletContext]="{ ok: trialTotals().ok, text: 'ยอดคงเหลือด้านเดบิตเท่ากับด้านเครดิต' }" />
          }

          @case ('income') {
            <div class="mx-auto max-w-3xl space-y-6">
              <div>
                <h4 class="mb-2 font-semibold">รายได้</h4>
                <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="{ rows: pl().revenue, base: pl().totalRevenue }" />
                <div class="flex justify-between border-t py-2 font-semibold"><span>รวมรายได้</span><span class="tabular-nums">{{ pl().totalRevenue | baht }}</span></div>
              </div>
              <div>
                <h4 class="mb-2 font-semibold">ค่าใช้จ่าย</h4>
                @for (g of expenseGroups(); track g.label) {
                  <p class="text-muted-foreground mt-3 text-xs font-medium">{{ g.label }}</p>
                  <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="{ rows: g.rows, base: pl().totalRevenue }" />
                }
                <div class="flex justify-between border-t py-2 font-semibold"><span>รวมค่าใช้จ่าย</span><span class="tabular-nums">{{ pl().totalExpense | baht }}</span></div>
              </div>
              <div class="flex justify-between border-y-4 border-double py-3 text-lg font-bold" [class.text-red-600]="pl().net < 0" [class.text-emerald-700]="pl().net >= 0">
                <span>{{ pl().net >= 0 ? 'รายได้สูงกว่าค่าใช้จ่ายสุทธิ' : 'ค่าใช้จ่ายสูงกว่ารายได้สุทธิ' }}</span>
                <span class="tabular-nums">{{ pl().net | baht }}</span>
              </div>
              <p class="text-muted-foreground text-xs">อัตรากำไรสุทธิ {{ margin() }}% ของรายได้รวม</p>
            </div>
          }

          @case ('balance') {
            <div class="grid gap-8 lg:grid-cols-2">
              <div>
                <h4 class="mb-2 font-semibold">สินทรัพย์</h4>
                @for (g of assetGroups(); track g.label) {
                  <p class="text-muted-foreground mt-3 text-xs font-medium">{{ g.label }}</p>
                  <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="{ rows: g.rows }" />
                  <div class="flex justify-between py-1 text-sm font-medium"><span>รวม{{ g.label }}</span><span class="tabular-nums">{{ g.total | baht }}</span></div>
                }
                <div class="flex justify-between border-y-4 border-double py-2 font-bold"><span>รวมสินทรัพย์</span><span class="tabular-nums">{{ bs().totalAssets | baht }}</span></div>
              </div>
              <div>
                <h4 class="mb-2 font-semibold">หนี้สิน</h4>
                <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="{ rows: bs().liabilities }" />
                <div class="flex justify-between border-t py-2 font-semibold"><span>รวมหนี้สิน</span><span class="tabular-nums">{{ bs().totalLiabilities | baht }}</span></div>
                <h4 class="mt-4 mb-2 font-semibold">ส่วนของเจ้าของ</h4>
                <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="{ rows: bs().equity }" />
                <div class="flex justify-between py-1 text-sm">
                  <span class="pl-4">รายได้สูงกว่า(ต่ำกว่า)ค่าใช้จ่ายงวดปัจจุบัน</span>
                  <span class="tabular-nums" [class.text-red-600]="bs().surplus < 0">{{ bs().surplus | baht }}</span>
                </div>
                <div class="flex justify-between border-t py-2 font-semibold"><span>รวมส่วนของเจ้าของ</span><span class="tabular-nums">{{ bs().totalEquity | baht }}</span></div>
                <div class="flex justify-between border-y-4 border-double py-2 font-bold">
                  <span>รวมหนี้สินและส่วนของเจ้าของ</span>
                  <span class="tabular-nums">{{ liabEquity() | baht }}</span>
                </div>
              </div>
            </div>
            <ng-container [ngTemplateOutlet]="check" [ngTemplateOutletContext]="{ ok: bs().balanced, text: 'สินทรัพย์ = หนี้สิน + ส่วนของเจ้าของ' }" />
          }

          @case ('cashflow') {
            <div class="mx-auto max-w-3xl space-y-5">
              @for (s of cf().sections; track s.section) {
                <div>
                  <h4 class="mb-1 font-semibold">{{ s.label }}</h4>
                  @for (i of s.items; track i.label) {
                    <div class="flex justify-between py-1 text-sm">
                      <span class="pl-4">{{ i.label }}</span>
                      <span class="tabular-nums" [class.text-red-600]="i.amount < 0">{{ paren(i.amount) }}</span>
                    </div>
                  }
                  <div class="flex justify-between border-t py-1.5 font-medium">
                    <span>เงินสดสุทธิ{{ s.total >= 0 ? 'ได้มาจาก' : 'ใช้ไปใน' }}{{ s.label.replace('กระแสเงินสดจาก', '') }}</span>
                    <span class="tabular-nums" [class.text-red-600]="s.total < 0">{{ paren(s.total) }}</span>
                  </div>
                </div>
              }
              <div class="space-y-1 border-t pt-3">
                <div class="flex justify-between font-semibold"><span>เงินสดและรายการเทียบเท่าเงินสดเพิ่มขึ้น(ลดลง)สุทธิ</span><span class="tabular-nums">{{ paren(cf().net) }}</span></div>
                <div class="flex justify-between text-sm"><span>เงินสดและรายการเทียบเท่าเงินสด ณ วันต้นงวด</span><span class="tabular-nums">{{ cf().opening | baht }}</span></div>
                <div class="flex justify-between border-y-4 border-double py-2 font-bold"><span>เงินสดและรายการเทียบเท่าเงินสด ณ วันสิ้นงวด</span><span class="tabular-nums">{{ cf().closing | baht }}</span></div>
              </div>
              <div class="text-muted-foreground grid gap-2 text-sm sm:grid-cols-3">
                @for (c of cashAccounts(); track c.code) {
                  <div class="rounded-md border p-2">
                    <p class="text-xs">{{ c.code }} {{ c.name }}</p>
                    <p class="text-foreground font-medium tabular-nums">{{ c.balance | baht }}</p>
                  </div>
                }
              </div>
              <ng-container [ngTemplateOutlet]="check" [ngTemplateOutletContext]="{ ok: cashMatches(), text: 'เงินสดปลายงวดตรงกับยอดคงเหลือบัญชีเงินสด/เงินฝากธนาคาร' }" />
            </div>
          }
        }
      </div>
    </section>

    <ng-template #lines let-rows="rows" let-base="base">
      @for (l of rows; track l.account.account_id) {
        <div class="flex justify-between py-1 text-sm">
          <a class="pl-4 hover:underline" routerLink="/admin/finance/ledger" [queryParams]="{ account: l.account.account_id }">
            <span class="text-muted-foreground font-mono text-xs">{{ l.account.account_code }}</span> {{ l.account.account_name }}
          </a>
          <span class="flex gap-4">
            @if (base) {
              <span class="text-muted-foreground no-print w-14 text-right text-xs">{{ share(l.amount, base) }}%</span>
            }
            <span class="w-32 text-right tabular-nums" [class.text-red-600]="l.amount < 0">{{ paren(l.amount) }}</span>
          </span>
        </div>
      } @empty {
        <p class="text-muted-foreground py-1 pl-4 text-sm">-</p>
      }
    </ng-template>

    <ng-template #check let-ok="ok" let-text="text">
      <div class="mt-4 flex items-center gap-2 rounded-md p-3 text-sm" [class]="ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'">
        <ng-icon [name]="ok ? 'lucideCircleCheck' : 'lucideTriangleAlert'" />
        {{ ok ? 'ถูกต้อง: ' : 'ไม่สมดุล: ' }}{{ text }}
      </div>
    </ng-template>
  `,
})
export class StatementsPage {
  protected readonly fs = inject(FinanceService);
  private readonly router = inject(Router);
  readonly tabData = input<Tab>('trial', { alias: 'tab' });
  protected readonly school = SCHOOL;
  protected readonly tab = linkedSignal<Tab>(() => this.tabData());
  protected readonly from = linkedSignal(() => this.fs.range().from);
  protected readonly to = linkedSignal(() => this.fs.range().to);
  protected readonly afterClosing = signal(false);
  protected readonly title = computed(() => TITLES[this.tab()]);

  protected readonly trial = computed(() => trialBalance(this.fs.db(), this.to(), this.afterClosing()).sort((a, b) => a.account.account_code.localeCompare(b.account.account_code)));
  protected readonly trialTotals = computed(() => {
    const rows = this.trial();
    const t = {
      debit: sum(rows, (r) => r.debit),
      credit: sum(rows, (r) => r.credit),
      balanceDebit: sum(rows, (r) => r.balanceDebit),
      balanceCredit: sum(rows, (r) => r.balanceCredit),
    };
    return { ...t, ok: Math.abs(t.balanceDebit - t.balanceCredit) < 0.01 };
  });

  protected readonly pl = computed(() => incomeStatement(this.fs.db(), this.from(), this.to()));
  protected readonly margin = computed(() => pct(this.pl().net, this.pl().totalRevenue));
  protected readonly expenseGroups = computed(() =>
    EXPENSE_GROUPS.map((g) => ({ label: g.label, rows: this.pl().expense.filter((l) => g.match(l.account.account_code)) })).filter((g) => g.rows.length),
  );

  protected readonly bs = computed(() => balanceSheet(this.fs.db(), this.to()));
  protected readonly liabEquity = computed(() => round2(this.bs().totalLiabilities + this.bs().totalEquity));
  protected readonly assetGroups = computed(() =>
    [
      { label: 'สินทรัพย์หมุนเวียน', match: (c: string) => c < '1500' },
      { label: 'สินทรัพย์ไม่หมุนเวียน', match: (c: string) => c >= '1500' },
    ]
      .map((g) => {
        const rows = this.bs().assets.filter((l) => g.match(l.account.account_code));
        return { label: g.label, rows, total: sum(rows, (l) => l.amount) };
      })
      .filter((g) => g.rows.length),
  );

  protected readonly cf = computed(() => cashFlow(this.fs.db(), this.from(), this.to()));
  protected readonly cashAccounts = computed(() => {
    const db = this.fs.db();
    const totals = accountTotals(db, { to: this.to() });
    return db.accounts
      .filter((a) => a.is_cash)
      .map((a) => {
        const t = totals.get(a.account_id);
        return { code: a.account_code, name: a.account_name, balance: t ? round2(t.debit - t.credit) : 0 };
      });
  });
  protected readonly cashMatches = computed(() => Math.abs(sum(this.cashAccounts(), (c) => c.balance) - this.cf().closing) < 0.01);

  protected go(tab: string): void {
    this.tab.set(tab as Tab);
    void this.router.navigate(['/admin/finance', TAB_PATH[tab as Tab]]);
  }

  protected typeLabel(type: AccountType): string {
    return labelOf(ACCOUNT_TYPES, type);
  }

  protected typeTone(type: AccountType): string {
    return toneOf(ACCOUNT_TYPES, type);
  }

  protected share(amount: number, base: number): number {
    return pct(amount, base);
  }

  /** Accounting style: negatives in parentheses. */
  protected paren(amount: number): string {
    const text = Math.abs(amount).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return amount < 0 ? `(${text})` : text;
  }

  protected print(): void {
    window.print();
  }

  protected exportCsv(): void {
    const tab = this.tab();
    const file = `${TAB_PATH[tab]}-${this.to()}.csv`;
    const line = (l: StatementLine) => [l.account.account_code, l.account.account_name, l.amount];
    if (tab === 'trial') {
      downloadCsv(file, [
        ['รหัสบัญชี', 'ชื่อบัญชี', 'เดบิต', 'เครดิต', 'คงเหลือเดบิต', 'คงเหลือเครดิต'],
        ...this.trial().map((r) => [r.account.account_code, r.account.account_name, r.debit, r.credit, r.balanceDebit, r.balanceCredit]),
      ]);
    } else if (tab === 'income') {
      const p = this.pl();
      downloadCsv(file, [['รหัสบัญชี', 'ชื่อบัญชี', 'จำนวนเงิน'], ['', 'รายได้', ''], ...p.revenue.map(line), ['', 'รวมรายได้', p.totalRevenue], ['', 'ค่าใช้จ่าย', ''], ...p.expense.map(line), ['', 'รวมค่าใช้จ่าย', p.totalExpense], ['', 'สุทธิ', p.net]]);
    } else if (tab === 'balance') {
      const b = this.bs();
      downloadCsv(file, [
        ['รหัสบัญชี', 'ชื่อบัญชี', 'จำนวนเงิน'],
        ...b.assets.map(line),
        ['', 'รวมสินทรัพย์', b.totalAssets],
        ...b.liabilities.map(line),
        ['', 'รวมหนี้สิน', b.totalLiabilities],
        ...b.equity.map(line),
        ['', 'รายได้สูงกว่าค่าใช้จ่ายงวดปัจจุบัน', b.surplus],
        ['', 'รวมส่วนของเจ้าของ', b.totalEquity],
      ]);
    } else {
      const c = this.cf();
      downloadCsv(file, [
        ['รายการ', 'จำนวนเงิน'],
        ...c.sections.flatMap((s) => [[s.label, ''], ...s.items.map((i) => [i.label, i.amount]), [`รวม${s.label}`, s.total]]),
        ['เพิ่มขึ้น(ลดลง)สุทธิ', c.net],
        ['ต้นงวด', c.opening],
        ['ปลายงวด', c.closing],
      ]);
    }
  }
}

const EXPENSE_GROUPS: { label: string; match: (code: string) => boolean }[] = [
  { label: 'ค่าใช้จ่ายบุคลากร', match: (c) => c.startsWith('51') },
  { label: 'ค่าสาธารณูปโภค', match: (c) => c.startsWith('52') },
  { label: 'ค่าใช้จ่ายดำเนินงาน', match: (c) => c.startsWith('53') },
  { label: 'ทุนการศึกษาและส่วนลด', match: (c) => c.startsWith('54') },
  { label: 'ค่าเสื่อมราคา', match: (c) => c.startsWith('55') },
  { label: 'ค่าใช้จ่ายอื่น', match: (c) => !/^5[1-5]/.test(c) },
];
