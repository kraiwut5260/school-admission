import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { FINANCE_OFFICER, FISCAL_STATUSES } from '../../../core/finance/master';
import type { FnFiscalYear } from '../../../core/finance/models';
import { closeFiscalYear, closePeriod, incomeStatement, monthLabel, monthlyResult, POSTING } from '../../../core/finance/ops';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, toneOf } from './shared';

@Component({
  selector: 'app-fiscal-years-page',
  imports: [FormsModule, PageHeaderComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ปีงบประมาณ (FISCAL_YEAR)" description="ปีงบประมาณ 1 ต.ค. – 30 ก.ย. · ปิดงวดรายเดือนเพื่อล็อกการบันทึกย้อนหลัง และปิดบัญชีสิ้นปีเพื่อโอนผลการดำเนินงานเข้าบัญชีทุน">
      <button hlmBtn size="sm" (click)="addYear()"><ng-icon name="lucidePlus" /> เพิ่มปีงบประมาณ</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      @for (f of years(); track f.fiscal_year_id) {
        <button
          type="button"
          hlmCard
          class="text-left transition hover:shadow-md"
          [class.ring-2]="selectedId() === f.fiscal_year_id"
          [class.ring-primary]="selectedId() === f.fiscal_year_id"
          (click)="selectedId.set(f.fiscal_year_id)"
        >
          <div hlmCardHeader>
            <div class="flex items-center justify-between gap-2">
              <h3 hlmCardTitle>{{ f.year_name }}</h3>
              <span hlmBadge variant="outline" [class]="tone(f.status)">{{ statusLabel(f.status) }}</span>
            </div>
            <p hlmCardDescription>{{ f.start_date | thaiDate }} – {{ f.end_date | thaiDate }}</p>
          </div>
          <div hlmCardContent class="space-y-1 text-sm">
            <div class="flex justify-between"><span class="text-muted-foreground">รายรับ</span><span class="tabular-nums">{{ f.revenue | baht }}</span></div>
            <div class="flex justify-between"><span class="text-muted-foreground">รายจ่าย</span><span class="tabular-nums">{{ f.expense | baht }}</span></div>
            <div class="flex justify-between font-medium">
              <span>สุทธิ</span><span class="tabular-nums" [class.text-red-600]="f.net < 0" [class.text-emerald-700]="f.net > 0">{{ f.net | baht }}</span>
            </div>
            <p class="text-muted-foreground pt-1 text-xs">
              {{ f.journals }} รายการบัญชี · ปิดงวดถึง {{ f.closed_through ? label(f.closed_through) : '-' }}
            </p>
          </div>
        </button>
      }
    </div>

    @if (selected(); as f) {
      <section hlmCard>
        <div hlmCardHeader class="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <h3 hlmCardTitle>งวดบัญชีรายเดือน · {{ f.year_name }}</h3>
            <p hlmCardDescription>เดือนที่ปิดงวดแล้วจะไม่สามารถบันทึก แก้ไข หรือกลับรายการที่ลงวันที่ในเดือนนั้นได้</p>
          </div>
          <div class="flex flex-wrap gap-2">
            @if (f.status !== 'CLOSED') {
              <button hlmBtn variant="outline" size="sm" [disabled]="!f.closed_through || f.closed_through < f.start_date.slice(0, 7)" (click)="reopen(f)">
                <ng-icon name="lucideLockOpen" /> เปิดงวดล่าสุด
              </button>
              <button hlmBtn variant="destructive" size="sm" (click)="closeYear(f)"><ng-icon name="lucideLock" /> ปิดบัญชีสิ้นปี</button>
            } @else {
              <span class="text-muted-foreground text-sm">ปิดบัญชีเมื่อ {{ f.closed_at | thaiDate: true }}</span>
            }
          </div>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>เดือน</th>
                  <th hlmTh class="text-right">รายรับ</th>
                  <th hlmTh class="text-right">รายจ่าย</th>
                  <th hlmTh class="text-right">สุทธิ</th>
                  <th hlmTh class="text-right">รายการบัญชี</th>
                  <th hlmTh>สถานะงวด</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (m of months(); track m.month) {
                  <tr hlmTr>
                    <td hlmTd>{{ label(m.month) }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ m.revenue | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ m.expense | baht }}</td>
                    <td hlmTd class="text-right tabular-nums" [class.text-red-600]="m.revenue - m.expense < 0">{{ m.revenue - m.expense | baht }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ m.journals }}</td>
                    <td hlmTd>
                      @if (m.locked) {
                        <span hlmBadge variant="outline" class="bg-slate-100 text-slate-700"><ng-icon name="lucideLock" /> ปิดงวดแล้ว</span>
                      } @else if (m.month > todayMonth) {
                        <span class="text-muted-foreground text-xs">ยังไม่ถึง</span>
                      } @else {
                        <span hlmBadge variant="outline" class="bg-emerald-100 text-emerald-800">เปิดบันทึก</span>
                      }
                    </td>
                    <td hlmTd class="text-right">
                      @if (!m.locked && f.status !== 'CLOSED' && m.month <= todayMonth) {
                        <button hlmBtn variant="ghost" size="sm" (click)="lock(f, m.month)"><ng-icon name="lucideLock" /> ปิดงวดถึงเดือนนี้</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    }
  `,
})
export class FiscalYearsPage {
  protected readonly fs = inject(FinanceService);
  protected readonly todayMonth = this.fs.today.slice(0, 7);
  protected readonly selectedId = signal(this.fs.currentFyId());

  protected readonly years = computed(() => {
    const db = this.fs.db();
    return [...this.fs.fiscalYears()].reverse().map((f) => {
      const pl = incomeStatement(db, f.start_date, f.end_date);
      return { ...f, revenue: pl.totalRevenue, expense: pl.totalExpense, net: pl.net, journals: db.journals.filter((j) => j.fiscal_year_id === f.fiscal_year_id).length };
    });
  });
  protected readonly selected = computed(() => this.years().find((f) => f.fiscal_year_id === this.selectedId()));

  protected readonly months = computed(() => {
    const f = this.selected();
    if (!f) return [];
    const db = this.fs.db();
    const counts = new Map<string, number>();
    for (const j of db.journals) if (j.fiscal_year_id === f.fiscal_year_id) counts.set(j.journal_date.slice(0, 7), (counts.get(j.journal_date.slice(0, 7)) ?? 0) + 1);
    return monthlyResult(db, f.start_date, f.end_date).map((m) => ({
      ...m,
      journals: counts.get(m.month) ?? 0,
      locked: f.status === 'CLOSED' || (!!f.closed_through && m.month <= f.closed_through),
    }));
  });

  protected tone(status: string): string {
    return toneOf(FISCAL_STATUSES, status);
  }

  protected statusLabel(status: string): string {
    return FISCAL_STATUSES.find((s) => s.value === status)?.label ?? status;
  }

  protected label(month: string): string {
    return monthLabel(month);
  }

  protected async lock(f: FnFiscalYear, month: string): Promise<void> {
    if (!confirm(`ปิดงวดบัญชีถึงเดือน ${monthLabel(month)}? รายการที่ลงวันที่ก่อนหรือในเดือนนี้จะแก้ไขไม่ได้`)) return;
    if (await this.fs.run(['fiscalYears'], (db) => closePeriod(db, f.fiscal_year_id, month))) toast.success(`ปิดงวดถึง ${monthLabel(month)} แล้ว`);
  }

  protected async reopen(f: FnFiscalYear): Promise<void> {
    const current = f.closed_through;
    if (!current) return;
    const [y, m] = current.split('-').map(Number);
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    if (!confirm(`เปิดงวด ${monthLabel(current)} เพื่อแก้ไขรายการ?`)) return;
    await this.fs.run(['fiscalYears'], (db) => {
      const row = db.fiscalYears.find((x) => x.fiscal_year_id === f.fiscal_year_id)!;
      row.closed_through = prev < f.start_date.slice(0, 7) ? null : prev;
    });
    toast.success(`เปิดงวด ${monthLabel(current)} แล้ว`);
  }

  protected async closeYear(f: FnFiscalYear): Promise<void> {
    const early = this.fs.today <= f.end_date;
    const msg = early
      ? `${f.year_name} ยังไม่สิ้นสุด (${f.end_date}) ยืนยันปิดบัญชีก่อนกำหนด? ระบบจะโอนรายได้/ค่าใช้จ่ายเข้าบัญชี 3201 และล็อกทั้งปี`
      : `ปิดบัญชี ${f.year_name}? ระบบจะโอนรายได้/ค่าใช้จ่ายเข้าบัญชี 3201 และล็อกทั้งปี`;
    if (!confirm(msg)) return;
    const res = await this.fs.run(POSTING, (db) => closeFiscalYear(db, f.fiscal_year_id, FINANCE_OFFICER, this.fs.now()));
    if (res) toast.success(`ปิดบัญชี ${f.year_name} แล้ว ผลการดำเนินงานสุทธิ ${res.value.toLocaleString()} บาท`);
  }

  protected async addYear(): Promise<void> {
    const last = this.fs.fiscalYears()[0];
    const code = last ? Number(last.year_code) + 1 : Number(this.fs.today.slice(0, 4)) + 544;
    const ce = code - 543;
    await this.fs.store.mutate(['fiscalYears'], (db) => {
      db.fiscalYears.push({
        fiscal_year_id: `FY-${code}`,
        year_code: String(code),
        year_name: `ปีงบประมาณ ${code}`,
        start_date: `${ce - 1}-10-01`,
        end_date: `${ce}-09-30`,
        status: 'PLANNED',
        closed_through: null,
        closed_at: null,
      });
    });
    toast.success(`เพิ่มปีงบประมาณ ${code} แล้ว`);
  }
}
