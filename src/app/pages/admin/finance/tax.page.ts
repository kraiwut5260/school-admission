import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { ACC, FINANCE_OFFICER, PERSONAL_ALLOWANCE, THAI_MONTHS_FULL } from '../../../core/finance/master';
import { accountTotals, normalBalance, POSTING, remitPayroll, remittance, sum, summarizeTax } from '../../../core/finance/ops';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent, MoneyCardComponent } from './shared';

@Component({
  selector: 'app-tax-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, FySelectComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ภาษี (TAX)" description="ภาษีเงินได้หัก ณ ที่จ่ายจากเงินเดือน (ภ.ง.ด.1 รายเดือน, ภ.ง.ด.1ก รายปี, หนังสือรับรอง 50 ทวิ) และเงินสมทบประกันสังคม">
      <app-fy-select />
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-money-card label="ภาษีหัก ณ ที่จ่ายทั้งปีงบประมาณ" [value]="yearTax()" icon="lucideReceiptText" />
      <app-money-card label="ประกันสังคมทั้งปี (2 ฝ่าย)" [value]="yearSso()" icon="lucideShieldCheck" iconClass="bg-sky-100 text-sky-700" />
      <app-money-card label="ภาษีค้างนำส่ง (2102)" [value]="payable().tax" icon="lucideClock" iconClass="bg-amber-100 text-amber-700" />
      <app-money-card label="ประกันสังคมค้างนำส่ง (2103)" [value]="payable().sso" icon="lucideClock" iconClass="bg-amber-100 text-amber-700" />
    </div>

    <hlm-tabs tab="monthly">
      <hlm-tabs-list class="mb-4">
        <button hlmTabsTrigger="monthly">ภ.ง.ด.1 รายเดือน</button>
        <button hlmTabsTrigger="annual">ภ.ง.ด.1ก / 50 ทวิ รายปี</button>
      </hlm-tabs-list>

      <div hlmTabsContent="monthly">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>การนำส่งภาษีและประกันสังคมรายเดือน</h3>
            <p hlmCardDescription>นำส่งภายในวันที่ 7 ของเดือนถัดไป · ระบบบันทึก Dr ภาษีค้างจ่าย/ประกันสังคมค้างจ่าย Cr เงินฝากธนาคาร</p>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>เดือนภาษี</th>
                    <th hlmTh class="text-right">จำนวนผู้มีเงินได้</th>
                    <th hlmTh class="text-right">เงินได้รวม</th>
                    <th hlmTh class="text-right">ภาษีหัก ณ ที่จ่าย</th>
                    <th hlmTh class="text-right">ประกันสังคม</th>
                    <th hlmTh>กำหนดนำส่ง</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (m of monthly(); track m.key) {
                    <tr hlmTr>
                      <td hlmTd class="font-medium">{{ m.label }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ m.people || '-' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ m.gross ? (m.gross | baht) : '-' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ m.tax ? (m.tax | baht) : '-' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ m.sso ? (m.sso | baht) : '-' }}</td>
                      <td hlmTd class="text-xs">{{ m.due | thaiDate }}</td>
                      <td hlmTd>
                        @if (m.remitDate) {
                          <span hlmBadge class="bg-emerald-100 text-emerald-800">นำส่งแล้ว {{ m.remitDate | thaiDate }}</span>
                        } @else if (m.people) {
                          <span hlmBadge [class]="m.due < fs.today ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'">{{ m.due < fs.today ? 'เลยกำหนด' : 'รอนำส่ง' }}</span>
                        } @else if (m.pendingPayroll) {
                          <span hlmBadge variant="outline">ยังไม่จ่ายเงินเดือน</span>
                        } @else {
                          <span class="text-muted-foreground text-xs">-</span>
                        }
                      </td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        @if (m.people && !m.remitDate) {
                          <button hlmBtn size="sm" (click)="remit(m.year, m.month)"><ng-icon name="lucideLandmark" /> นำส่ง</button>
                        }
                        @if (m.hasJournal) {
                          <a hlmBtn variant="ghost" size="sm" routerLink="/admin/finance/journals" [queryParams]="{ q: m.key }" title="รายการบัญชี"><ng-icon name="lucideNotebookTabs" /></a>
                        }
                      </td>
                    </tr>
                  }
                  <tr hlmTr class="font-semibold">
                    <td hlmTd>รวม</td>
                    <td hlmTd></td>
                    <td hlmTd class="text-right tabular-nums">{{ yearGross() | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ yearTax() | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ yearSso() | baht }}</td>
                    <td hlmTd colspan="3"></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="annual">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-end gap-3">
            <div class="mr-auto">
              <h3 hlmCardTitle>สรุปภาษีเงินได้รายปี (ภ.ง.ด.1ก)</h3>
              <p hlmCardDescription>ปีภาษีตามปีปฏิทิน (ม.ค.–ธ.ค.) · ลดหย่อนส่วนตัว {{ allowance | baht }} บาท · หักค่าใช้จ่าย 50% ไม่เกิน 100,000 บาท</p>
            </div>
            <app-field label="ปีภาษี (พ.ศ.)">
              <hlm-native-select [ngModel]="taxYear()" (ngModelChange)="taxYear.set(+$event)">
                @for (y of taxYears(); track y) {
                  <option [value]="y">{{ y }}</option>
                }
              </hlm-native-select>
            </app-field>
            <button hlmBtn variant="outline" size="sm" (click)="rebuild()"><ng-icon name="lucideRefreshCw" /> ประมวลผลใหม่</button>
            <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
          </div>
          <div hlmCardContent>
            <div class="mb-3">
              <app-field label="ค้นหา" class="max-w-sm"><input hlmInput placeholder="ชื่อ / รหัส" [ngModel]="search()" (ngModelChange)="search.set($event)" /></app-field>
            </div>
            <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รหัส</th>
                    <th hlmTh>ชื่อ-สกุล</th>
                    <th hlmTh class="text-right">จำนวนเดือน</th>
                    <th hlmTh class="text-right">เงินได้พึงประเมิน</th>
                    <th hlmTh class="text-right">ประกันสังคม</th>
                    <th hlmTh class="text-right">ภาษีที่หักไว้</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (t of annual(); track t.tax_id) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono text-xs">{{ t.personnel_id }}</td>
                      <td hlmTd>{{ t.name }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.months }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.taxable_income | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.social_security | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.tax_amount | baht }}</td>
                      <td hlmTd class="text-right">
                        <a hlmBtn variant="ghost" size="sm" target="_blank" [routerLink]="['/print/finance/wht', t.tax_id]" title="หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ)">
                          <ng-icon name="lucidePrinter" /> 50 ทวิ
                        </a>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-6 text-center">ยังไม่มีข้อมูลปีภาษีนี้ · กด "ประมวลผลใหม่" หลังจ่ายเงินเดือน</td></tr>
                  }
                </tbody>
              </table>
            </div>
            @if (annualAll().length) {
              <div class="text-muted-foreground mt-3 flex flex-wrap gap-6 text-sm">
                <span>ผู้มีเงินได้ {{ annualAll().length }} คน</span>
                <span>เงินได้รวม ฿{{ annualTotals().income | baht }}</span>
                <span>ภาษีรวม ฿{{ annualTotals().tax | baht }}</span>
                <span>ประมวลผลล่าสุด {{ annualAll()[0].updated_at | thaiDate: true }}</span>
              </div>
            }
          </div>
        </section>
      </div>
    </hlm-tabs>
  `,
})
export class TaxPage {
  protected readonly fs = inject(FinanceService);
  protected readonly allowance = PERSONAL_ALLOWANCE;
  protected readonly search = signal('');

  protected readonly monthly = computed(() => {
    const fy = this.fs.fy();
    if (!fy) return [];
    const db = this.fs.db();
    const out = [];
    for (let d = new Date(`${fy.start_date}T00:00:00Z`); d.toISOString().slice(0, 10) <= fy.end_date; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1;
      const r = remittance(db, year, month);
      const paid = db.payrolls.filter((p) => p.pay_year === year && p.pay_month === month && p.status === 'PAID');
      out.push({
        key: r.key,
        year,
        month,
        label: `${THAI_MONTHS_FULL[month - 1]} ${year + 543}`,
        people: r.people,
        gross: sum(paid, (p) => p.salary + p.overtime + p.allowance),
        tax: r.tax,
        sso: r.sso,
        due: new Date(Date.UTC(year, month, 7)).toISOString().slice(0, 10),
        remitDate: r.journal?.journal_date ?? '',
        hasJournal: paid.length > 0,
        pendingPayroll: db.payrolls.some((p) => p.pay_year === year && p.pay_month === month && p.status !== 'PAID'),
      });
    }
    return out;
  });
  protected readonly yearGross = computed(() => sum(this.monthly(), (m) => m.gross));
  protected readonly yearTax = computed(() => sum(this.monthly(), (m) => m.tax));
  protected readonly yearSso = computed(() => sum(this.monthly(), (m) => m.sso));
  protected readonly payable = computed(() => {
    const db = this.fs.db();
    const totals = accountTotals(db, { to: this.fs.today });
    return {
      tax: normalBalance('LIABILITY', totals.get(`AC-${ACC.WHT_PAYABLE}`)),
      sso: normalBalance('LIABILITY', totals.get(`AC-${ACC.SSO_PAYABLE}`)),
    };
  });

  protected readonly taxYears = computed(() => {
    const years = new Set(this.fs.db().payrolls.map((p) => p.pay_year + 543));
    years.add(Number(this.fs.today.slice(0, 4)) + 543);
    return [...years].sort((a, b) => b - a);
  });
  protected readonly taxYear = linkedSignal(() => Number(this.fs.today.slice(0, 4)) + 543);
  protected readonly annualAll = computed(() => {
    const emps = this.fs.employeeById();
    return this.fs
      .db()
      .taxTransactions.filter((t) => t.tax_year === this.taxYear())
      .map((t) => ({ ...t, name: emps.get(t.personnel_id)?.name ?? t.personnel_id }))
      .sort((a, b) => a.personnel_id.localeCompare(b.personnel_id));
  });
  protected readonly annual = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.annualAll().filter((t) => !q || t.name.toLowerCase().includes(q) || t.personnel_id.toLowerCase().includes(q));
  });
  protected readonly annualTotals = computed(() => ({ income: sum(this.annualAll(), (t) => t.taxable_income), tax: sum(this.annualAll(), (t) => t.tax_amount) }));

  protected async remit(year: number, month: number): Promise<void> {
    const due = new Date(Date.UTC(year, month, 7)).toISOString().slice(0, 10);
    const date = due < this.fs.today ? due : this.fs.today;
    const res = await this.fs.run(POSTING, (db) => remitPayroll(db, year, month, date, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`บันทึกนำส่งภาษี/ประกันสังคม ${THAI_MONTHS_FULL[month - 1]} ${year + 543} แล้ว`);
  }

  protected async rebuild(): Promise<void> {
    const year = this.taxYear();
    const res = await this.fs.run(['taxTransactions'], (db) => summarizeTax(db, year, this.fs.now()));
    if (res) toast.success(`ประมวลผลภาษีปี ${year} แล้ว (${res.value} คน)`);
  }

  protected exportCsv(): void {
    downloadCsv(`pnd1k-${this.taxYear()}.csv`, [
      ['รหัส', 'ชื่อ-สกุล', 'จำนวนเดือน', 'เงินได้พึงประเมิน', 'ประกันสังคม', 'ภาษีที่หักไว้'],
      ...this.annualAll().map((t) => [t.personnel_id, t.name, t.months, t.taxable_income, t.social_security, t.tax_amount]),
    ]);
  }
}
