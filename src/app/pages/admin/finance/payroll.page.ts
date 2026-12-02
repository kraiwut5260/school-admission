import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { FinanceService } from '../../../core/finance/finance.service';
import { FIN_DEPARTMENTS, FINANCE_OFFICER, PAYROLL_STATUSES, THAI_MONTHS_FULL } from '../../../core/finance/master';
import type { FnEmployee, FnPayroll, PayrollStatus } from '../../../core/finance/models';
import { generatePayroll, payPayroll, POSTING, recalcPayroll, remitPayroll, remittance, round2, sum } from '../../../core/finance/ops';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { BahtPipe, FySelectComponent, MoneyCardComponent, toneOf } from './shared';

interface MonthOption {
  key: string;
  year: number;
  month: number;
  label: string;
}

@Component({
  selector: 'app-payroll-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, FySelectComponent, MoneyCardComponent, BahtPipe, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="เงินเดือน (PAYROLL)" description="สร้างรายการ → ตรวจแก้ค่าล่วงเวลา/รายการหัก → อนุมัติ → จ่ายเงิน (ลงบัญชีอัตโนมัติ) → นำส่งภาษีและประกันสังคม">
      <app-fy-select />
      <hlm-native-select size="sm" [ngModel]="monthKey()" (ngModelChange)="monthKey.set($event)">
        @for (m of months(); track m.key) {
          <option [value]="m.key">{{ m.label }}</option>
        }
      </hlm-native-select>
    </app-page-header>

    <hlm-tabs tab="payroll">
      <hlm-tabs-list class="mb-4">
        <button hlmTabsTrigger="payroll">รายการเงินเดือน</button>
        <button hlmTabsTrigger="employees">ข้อมูลเงินเดือนบุคลากร</button>
      </hlm-tabs-list>

      <div hlmTabsContent="payroll">
        <div class="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <app-money-card label="รวมเงินได้" [value]="totals().gross" icon="lucideBanknote" [hint]="rows().length + ' คน'" />
          <app-money-card label="ภาษีหัก ณ ที่จ่าย" [value]="totals().tax" icon="lucideReceiptText" iconClass="bg-amber-100 text-amber-700" />
          <app-money-card label="ประกันสังคม (ลูกจ้าง)" [value]="totals().sso" icon="lucideShieldCheck" iconClass="bg-sky-100 text-sky-700" [hint]="'นายจ้างสมทบเท่ากัน ' + (totals().sso | baht)" />
          <app-money-card label="เงินเดือนสุทธิที่ต้องจ่าย" [value]="totals().net" icon="lucideWallet" iconClass="bg-emerald-100 text-emerald-700" />
        </div>

        <section hlmCard class="mb-4">
          <div hlmCardContent class="flex flex-wrap items-center gap-3 py-4">
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <span class="font-medium">{{ current()?.label }}</span>
              @for (s of statusCounts(); track s.value) {
                <span hlmBadge [class]="s.tone">{{ s.label }} {{ s.count }}</span>
              }
              @if (remit(); as r) {
                @if (r.journal) {
                  <span hlmBadge class="bg-emerald-100 text-emerald-800">นำส่งภาษี/ประกันสังคมแล้ว {{ r.journal.journal_date | thaiDate }}</span>
                } @else if (r.people) {
                  <span hlmBadge class="bg-amber-100 text-amber-800">รอนำส่ง ภ.ง.ด.1 {{ r.tax | baht }} · ปกส. {{ r.sso | baht }}</span>
                }
              }
            </div>
            <div class="ml-auto flex flex-wrap gap-2">
              @if (missing() > 0) {
                <button hlmBtn size="sm" variant="outline" (click)="generate()"><ng-icon name="lucidePlus" /> สร้างรายการ ({{ missing() }} คน)</button>
              }
              @if (countOf('DRAFT') > 0) {
                <button hlmBtn size="sm" (click)="approve()"><ng-icon name="lucideBadgeCheck" /> อนุมัติ ({{ countOf('DRAFT') }})</button>
              }
              @if (countOf('APPROVED') > 0) {
                <button hlmBtn size="sm" (click)="openPay()"><ng-icon name="lucideBanknote" /> จ่ายเงินเดือน ({{ countOf('APPROVED') }})</button>
              }
              @if (remit()?.people && !remit()?.journal) {
                <button hlmBtn size="sm" variant="outline" (click)="remitOpen.set(true)"><ng-icon name="lucideLandmark" /> นำส่งภาษี/ประกันสังคม</button>
              }
              <button hlmBtn size="sm" variant="outline" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
            </div>
          </div>
        </section>

        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-end gap-3">
            <app-field label="ค้นหา" class="min-w-60 flex-1"><input hlmInput placeholder="ชื่อ / รหัส / ตำแหน่ง" [ngModel]="search()" (ngModelChange)="search.set($event)" /></app-field>
            <app-field label="ฝ่าย">
              <hlm-native-select [ngModel]="dept()" (ngModelChange)="dept.set($event)">
                <option value="">ทุกฝ่าย</option>
                @for (d of departments; track d.value) {
                  <option [value]="d.value">{{ d.label }}</option>
                }
              </hlm-native-select>
            </app-field>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-[65vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>บุคลากร</th>
                    <th hlmTh class="text-right">เงินเดือน</th>
                    <th hlmTh class="text-right">ค่าล่วงเวลา</th>
                    <th hlmTh class="text-right">ค่าตอบแทน</th>
                    <th hlmTh class="text-right">ประกันสังคม</th>
                    <th hlmTh class="text-right">ภาษี</th>
                    <th hlmTh class="text-right">หักอื่น</th>
                    <th hlmTh class="text-right">สุทธิ</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of filtered(); track r.payroll_id) {
                    <tr hlmTr>
                      <td hlmTd>
                        <p class="font-medium">{{ r.emp?.name ?? r.personnel_id }}</p>
                        <p class="text-muted-foreground text-xs">{{ r.personnel_id }} · {{ r.emp?.position }} · {{ fs.departmentName(r.emp?.department_id) }}</p>
                      </td>
                      <td hlmTd class="text-right tabular-nums">{{ r.salary | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.overtime ? (r.overtime | baht) : '-' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.allowance ? (r.allowance | baht) : '-' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.social_security | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.tax | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.other_deduction ? (r.other_deduction | baht) : '-' }}</td>
                      <td hlmTd class="text-right font-medium tabular-nums">{{ r.net_pay | baht }}</td>
                      <td hlmTd><span hlmBadge [class]="tone(r.status)">{{ statusLabel(r.status) }}</span></td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        @if (r.status === 'DRAFT') {
                          <button hlmBtn variant="ghost" size="sm" title="แก้ไข" (click)="openEdit(r)"><ng-icon name="lucidePencilLine" /></button>
                          <button hlmBtn variant="ghost" size="sm" title="ลบ" (click)="remove(r)"><ng-icon name="lucideTrash2" /></button>
                        }
                        <a hlmBtn variant="ghost" size="sm" title="สลิปเงินเดือน" target="_blank" [routerLink]="['/print/finance/payslip', r.payroll_id]"><ng-icon name="lucidePrinter" /></a>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr>
                      <td hlmTd colspan="10" class="text-muted-foreground py-8 text-center">
                        ยังไม่มีรายการเงินเดือนของเดือนนี้ · กด "สร้างรายการ" เพื่อดึงข้อมูลเงินเดือนจากทะเบียนบุคลากร
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="employees">
        <section hlmCard>
          <div hlmCardHeader class="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <h3 hlmCardTitle>ทะเบียนเงินเดือนบุคลากร</h3>
              <p hlmCardDescription>ข้อมูลชั่วคราวแทนระบบบุคลากร (PERSONNEL) · ครู {{ teacherCount() }} คน · เจ้าหน้าที่ {{ staffCount() }} คน</p>
            </div>
            <button hlmBtn size="sm" (click)="openEmployee(null)"><ng-icon name="lucideUserPlus" /> เพิ่มบุคลากร</button>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer class="max-h-[65vh] overflow-y-auto">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รหัส</th>
                    <th hlmTh>ชื่อ-สกุล</th>
                    <th hlmTh>ตำแหน่ง / ฝ่าย</th>
                    <th hlmTh class="text-right">เงินเดือน</th>
                    <th hlmTh class="text-right">เงินประจำตำแหน่ง</th>
                    <th hlmTh>บัญชีธนาคาร</th>
                    <th hlmTh>ประกันสังคม</th>
                    <th hlmTh>เริ่มงาน</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (e of employees(); track e.personnel_id) {
                    <tr hlmTr [class.opacity-50]="e.status !== 'ACTIVE'">
                      <td hlmTd class="font-mono text-xs">{{ e.personnel_id }}</td>
                      <td hlmTd class="font-medium">{{ e.name }}</td>
                      <td hlmTd class="text-sm">{{ e.position }}<br /><span class="text-muted-foreground text-xs">{{ fs.departmentName(e.department_id) }}</span></td>
                      <td hlmTd class="text-right tabular-nums">{{ e.base_salary | baht }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ e.position_allowance ? (e.position_allowance | baht) : '-' }}</td>
                      <td hlmTd class="font-mono text-xs">{{ e.bank_account }}</td>
                      <td hlmTd>{{ e.social_security ? 'ใช่' : '-' }}</td>
                      <td hlmTd class="text-xs">{{ e.start_date | thaiDate }}</td>
                      <td hlmTd class="text-right"><button hlmBtn variant="ghost" size="sm" (click)="openEmployee(e)"><ng-icon name="lucidePencilLine" /></button></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="editing() ? 'open' : 'closed'" (closed)="editing.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (editing(); as p) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>แก้ไขเงินเดือน · {{ fs.employeeById().get(p.personnel_id)?.name }}</h3>
            <p hlmDialogDescription>ระบบคำนวณประกันสังคม ภาษีหัก ณ ที่จ่าย และยอดสุทธิใหม่ให้อัตโนมัติ</p>
          </hlm-dialog-header>
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="เงินเดือน"><input hlmInput type="number" min="0" [(ngModel)]="form.salary" /></app-field>
            <app-field label="ค่าล่วงเวลา"><input hlmInput type="number" min="0" [(ngModel)]="form.overtime" /></app-field>
            <app-field label="ค่าตอบแทน/เงินประจำตำแหน่ง"><input hlmInput type="number" min="0" [(ngModel)]="form.allowance" /></app-field>
            <app-field label="รายการหักอื่น (เงินกู้/สหกรณ์)"><input hlmInput type="number" min="0" [(ngModel)]="form.other_deduction" /></app-field>
          </div>
          <div class="bg-muted/50 grid grid-cols-3 gap-2 rounded-md p-3 text-sm">
            <div><p class="text-muted-foreground text-xs">ประกันสังคม</p><p class="tabular-nums">{{ preview().social_security | baht }}</p></div>
            <div><p class="text-muted-foreground text-xs">ภาษี</p><p class="tabular-nums">{{ preview().tax | baht }}</p></div>
            <div><p class="text-muted-foreground text-xs">สุทธิ</p><p class="font-semibold tabular-nums">{{ preview().net_pay | baht }}</p></div>
          </div>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="editing.set(null)">ยกเลิก</button>
            <button hlmBtn (click)="saveEdit()">บันทึก</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="payOpen() ? 'open' : 'closed'" (closed)="payOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>จ่ายเงินเดือน {{ current()?.label }}</h3>
          <p hlmDialogDescription>โอนเข้าบัญชีบุคลากร {{ countOf('APPROVED') }} คน รวม ฿{{ approvedNet() | baht }}</p>
        </hlm-dialog-header>
        <app-field label="วันที่จ่าย" [required]="true"><input hlmInput type="date" [(ngModel)]="payDate" /></app-field>
        <p class="text-muted-foreground text-xs">
          บันทึกบัญชี: Dr เงินเดือน/ค่าล่วงเวลา/ค่าตอบแทน/เงินสมทบประกันสังคม · Cr ภาษีหัก ณ ที่จ่ายค้างจ่าย / ประกันสังคมค้างจ่าย / เงินฝากธนาคาร
        </p>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="payOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="pay()">ยืนยันจ่าย</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="remitOpen() ? 'open' : 'closed'" (closed)="remitOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>นำส่งภาษีและประกันสังคม {{ current()?.label }}</h3>
          <p hlmDialogDescription>กำหนดนำส่งภายในวันที่ 7 ของเดือนถัดไป</p>
        </hlm-dialog-header>
        @if (remit(); as r) {
          <div class="grid grid-cols-2 gap-3 text-sm">
            <div class="rounded-md border p-3"><p class="text-muted-foreground text-xs">ภ.ง.ด.1 ({{ r.people }} คน)</p><p class="font-semibold tabular-nums">{{ r.tax | baht }}</p></div>
            <div class="rounded-md border p-3"><p class="text-muted-foreground text-xs">ประกันสังคม (ลูกจ้าง+นายจ้าง)</p><p class="font-semibold tabular-nums">{{ r.sso | baht }}</p></div>
          </div>
        }
        <app-field label="วันที่นำส่ง" [required]="true"><input hlmInput type="date" [(ngModel)]="remitDate" /></app-field>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="remitOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="doRemit()">ยืนยันนำส่ง</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="employeeOpen() ? 'open' : 'closed'" (closed)="employeeOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header><h3 hlmDialogTitle>{{ employeeId ? 'แก้ไขข้อมูลบุคลากร' : 'เพิ่มบุคลากร' }}</h3></hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ชื่อ-สกุล" [required]="true" class="sm:col-span-2"><input hlmInput [(ngModel)]="emp.name" /></app-field>
          <app-field label="ตำแหน่ง" [required]="true"><input hlmInput [(ngModel)]="emp.position" /></app-field>
          <app-field label="ฝ่าย">
            <hlm-native-select [(ngModel)]="emp.department_id">
              @for (d of departments; track d.value) {
                <option hlmNativeSelectOption [value]="d.value">{{ d.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="เงินเดือน" [required]="true"><input hlmInput type="number" min="0" [(ngModel)]="emp.base_salary" /></app-field>
          <app-field label="เงินประจำตำแหน่ง"><input hlmInput type="number" min="0" [(ngModel)]="emp.position_allowance" /></app-field>
          <app-field label="เลขที่บัญชีธนาคาร"><input hlmInput [(ngModel)]="emp.bank_account" /></app-field>
          <app-field label="วันที่เริ่มงาน"><input hlmInput type="date" [(ngModel)]="emp.start_date" /></app-field>
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="emp.social_security" (checkedChange)="emp.social_security = $event" /> ผู้ประกันตน (ประกันสังคม)</label>
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="emp.status === 'ACTIVE'" (checkedChange)="emp.status = $event ? 'ACTIVE' : 'INACTIVE'" /> ปฏิบัติงานอยู่</label>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="employeeOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveEmployee()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class PayrollPage {
  protected readonly fs = inject(FinanceService);
  protected readonly departments = FIN_DEPARTMENTS;
  protected readonly search = signal('');
  protected readonly dept = signal('');
  protected readonly editing = signal<FnPayroll | null>(null);
  protected readonly payOpen = signal(false);
  protected readonly remitOpen = signal(false);
  protected readonly employeeOpen = signal(false);
  protected form = { salary: 0, overtime: 0, allowance: 0, other_deduction: 0 };
  protected payDate = '';
  protected remitDate = '';
  protected employeeId = '';
  protected emp = this.blankEmployee();

  protected readonly months = computed<MonthOption[]>(() => {
    const fy = this.fs.fy();
    if (!fy) return [];
    const out: MonthOption[] = [];
    for (let d = new Date(`${fy.start_date}T00:00:00Z`); d.toISOString().slice(0, 10) <= fy.end_date; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1;
      out.push({ key: `${year}-${String(month).padStart(2, '0')}`, year, month, label: `${THAI_MONTHS_FULL[month - 1]} ${year + 543}` });
    }
    return out;
  });
  protected readonly monthKey = linkedSignal(() => {
    const today = this.fs.today.slice(0, 7);
    const list = this.months();
    return list.find((m) => m.key === today)?.key ?? list[list.length - 1]?.key ?? today;
  });
  protected readonly current = computed(() => this.months().find((m) => m.key === this.monthKey()));

  protected readonly rows = computed(() => {
    const m = this.current();
    if (!m) return [];
    const emps = this.fs.employeeById();
    return this.fs
      .db()
      .payrolls.filter((p) => p.pay_year === m.year && p.pay_month === m.month)
      .map((p) => ({ ...p, emp: emps.get(p.personnel_id) }))
      .sort((a, b) => a.personnel_id.localeCompare(b.personnel_id));
  });
  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const dept = this.dept();
    return this.rows().filter(
      (r) => (!dept || r.emp?.department_id === dept) && (!q || r.personnel_id.toLowerCase().includes(q) || (r.emp?.name ?? '').toLowerCase().includes(q) || (r.emp?.position ?? '').toLowerCase().includes(q)),
    );
  });
  protected readonly totals = computed(() => {
    const rows = this.rows();
    return {
      gross: sum(rows, (r) => r.salary + r.overtime + r.allowance),
      tax: sum(rows, (r) => r.tax),
      sso: sum(rows, (r) => r.social_security),
      net: sum(rows, (r) => r.net_pay),
    };
  });
  protected readonly statusCounts = computed(() =>
    PAYROLL_STATUSES.map((s) => ({ ...s, count: this.rows().filter((r) => r.status === s.value).length })).filter((s) => s.count),
  );
  protected readonly approvedNet = computed(() => sum(this.rows().filter((r) => r.status === 'APPROVED'), (r) => r.net_pay));
  /** Active staff who have started by month end but have no payroll row yet. */
  protected readonly missing = computed(() => {
    const m = this.current();
    if (!m) return 0;
    const monthEnd = new Date(Date.UTC(m.year, m.month, 0)).toISOString().slice(0, 10);
    const have = new Set(this.rows().map((r) => r.personnel_id));
    return this.fs.db().employees.filter((e) => e.status === 'ACTIVE' && e.start_date <= monthEnd && !have.has(e.personnel_id)).length;
  });
  protected readonly remit = computed(() => {
    const m = this.current();
    return m ? remittance(this.fs.db(), m.year, m.month) : undefined;
  });

  protected readonly employees = computed(() => [...this.fs.db().employees].sort((a, b) => a.personnel_id.localeCompare(b.personnel_id)));
  protected readonly teacherCount = computed(() => this.fs.db().employees.filter((e) => e.status === 'ACTIVE' && e.personnel_id.startsWith('T')).length);
  protected readonly staffCount = computed(() => this.fs.db().employees.filter((e) => e.status === 'ACTIVE' && !e.personnel_id.startsWith('T')).length);

  protected preview(): FnPayroll {
    const p = this.editing()!;
    const row = { ...p, ...this.numbers() };
    recalcPayroll(row, this.fs.employeeById().get(p.personnel_id));
    return row;
  }

  private numbers() {
    const f = this.form;
    return { salary: Number(f.salary) || 0, overtime: Number(f.overtime) || 0, allowance: Number(f.allowance) || 0, other_deduction: Number(f.other_deduction) || 0 };
  }

  protected countOf(status: PayrollStatus): number {
    return this.rows().filter((r) => r.status === status).length;
  }

  protected tone(status: PayrollStatus): string {
    return toneOf(PAYROLL_STATUSES, status);
  }

  protected statusLabel(status: PayrollStatus): string {
    return PAYROLL_STATUSES.find((s) => s.value === status)?.label ?? status;
  }

  protected async generate(): Promise<void> {
    const m = this.current();
    if (!m) return;
    const res = await this.fs.run(['payrolls'], (db) => generatePayroll(db, m.year, m.month));
    if (res) toast.success(`สร้างรายการเงินเดือน ${res.value} คน`);
  }

  protected async approve(): Promise<void> {
    const m = this.current();
    if (!m) return;
    const res = await this.fs.run(['payrolls'], (db) => {
      const rows = db.payrolls.filter((p) => p.pay_year === m.year && p.pay_month === m.month && p.status === 'DRAFT');
      for (const p of rows) p.status = 'APPROVED';
      return rows.length;
    });
    if (res) toast.success(`อนุมัติเงินเดือน ${res.value} รายการ`);
  }

  protected openPay(): void {
    const m = this.current();
    if (!m) return;
    const monthEnd = new Date(Date.UTC(m.year, m.month, 0)).toISOString().slice(0, 10);
    this.payDate = monthEnd < this.fs.today ? monthEnd : this.fs.today;
    this.payOpen.set(true);
  }

  protected async pay(): Promise<void> {
    const m = this.current();
    if (!m || !this.payDate) return;
    const res = await this.fs.run([...POSTING, 'payrolls'], (db) => payPayroll(db, m.year, m.month, this.payDate, FINANCE_OFFICER, this.fs.now()));
    if (!res) return;
    this.payOpen.set(false);
    this.remitDate = this.nextSeventh(m);
    toast.success(`จ่ายเงินเดือน ${res.value} คนแล้ว และบันทึกบัญชีอัตโนมัติ`, { action: { label: 'นำส่งภาษี', onClick: () => this.remitOpen.set(true) } });
  }

  private nextSeventh(m: MonthOption): string {
    const d = new Date(Date.UTC(m.year, m.month, 7)).toISOString().slice(0, 10);
    return d < this.fs.today ? d : this.fs.today;
  }

  protected async doRemit(): Promise<void> {
    const m = this.current();
    if (!m) return;
    const date = this.remitDate || this.nextSeventh(m);
    const res = await this.fs.run(POSTING, (db) => remitPayroll(db, m.year, m.month, date, FINANCE_OFFICER, this.fs.now()));
    if (!res) return;
    this.remitOpen.set(false);
    toast.success('บันทึกนำส่งภาษีหัก ณ ที่จ่ายและประกันสังคมแล้ว');
  }

  protected openEdit(p: FnPayroll): void {
    this.form = { salary: p.salary, overtime: p.overtime, allowance: p.allowance, other_deduction: p.other_deduction };
    this.editing.set(p);
  }

  protected async saveEdit(): Promise<void> {
    const p = this.editing();
    if (!p) return;
    const values = this.numbers();
    const res = await this.fs.run(['payrolls'], (db) => {
      const row = db.payrolls.find((x) => x.payroll_id === p.payroll_id);
      if (!row || row.status !== 'DRAFT') return false;
      Object.assign(row, values);
      recalcPayroll(row, db.employees.find((e) => e.personnel_id === row.personnel_id));
      return true;
    });
    if (!res) return;
    this.editing.set(null);
    toast.success(res.value ? 'บันทึกแล้ว' : 'แก้ไขได้เฉพาะรายการสถานะร่าง');
  }

  protected async remove(p: FnPayroll): Promise<void> {
    if (!confirm('ลบรายการเงินเดือนนี้?')) return;
    await this.fs.run(['payrolls'], (db) => {
      db.payrolls = db.payrolls.filter((x) => x.payroll_id !== p.payroll_id || x.status !== 'DRAFT');
    });
  }

  private blankEmployee(): Omit<FnEmployee, 'personnel_id'> {
    return { name: '', position: 'เจ้าหน้าที่', department_id: 'D-ADMIN', base_salary: 15000, position_allowance: 0, bank_account: '', social_security: true, start_date: this.fs.today, status: 'ACTIVE' };
  }

  protected openEmployee(e: FnEmployee | null): void {
    const { personnel_id, ...rest } = e ?? { personnel_id: '', ...this.blankEmployee() };
    this.employeeId = personnel_id;
    this.emp = rest;
    this.employeeOpen.set(true);
  }

  protected async saveEmployee(): Promise<void> {
    const e = this.emp;
    if (!e.name.trim() || !e.position.trim() || !(Number(e.base_salary) > 0)) {
      toast.error('กรุณาระบุชื่อ ตำแหน่ง และเงินเดือน');
      return;
    }
    const values = { ...e, name: e.name.trim(), position: e.position.trim(), base_salary: round2(Number(e.base_salary)), position_allowance: round2(Number(e.position_allowance) || 0) };
    await this.fs.run(['employees'], (db) => {
      const row = db.employees.find((x) => x.personnel_id === this.employeeId);
      if (row) {
        Object.assign(row, values);
        return;
      }
      const max = Math.max(0, ...db.employees.filter((x) => x.personnel_id.startsWith('S')).map((x) => Number(x.personnel_id.slice(1)) || 0));
      db.employees.push({ personnel_id: `S${String(max + 1).padStart(3, '0')}`, ...values });
    });
    this.employeeOpen.set(false);
    toast.success('บันทึกข้อมูลบุคลากรแล้ว');
  }

  protected exportCsv(): void {
    const m = this.current();
    downloadCsv(`payroll-${m?.key ?? ''}.csv`, [
      ['รหัส', 'ชื่อ', 'ตำแหน่ง', 'ฝ่าย', 'เงินเดือน', 'ค่าล่วงเวลา', 'ค่าตอบแทน', 'ประกันสังคม', 'ภาษี', 'หักอื่น', 'สุทธิ', 'บัญชีธนาคาร', 'สถานะ'],
      ...this.rows().map((r) => [
        r.personnel_id,
        r.emp?.name ?? '',
        r.emp?.position ?? '',
        this.fs.departmentName(r.emp?.department_id),
        r.salary,
        r.overtime,
        r.allowance,
        r.social_security,
        r.tax,
        r.other_deduction,
        r.net_pay,
        r.emp?.bank_account ?? '',
        this.statusLabel(r.status),
      ]),
    ]);
  }
}
