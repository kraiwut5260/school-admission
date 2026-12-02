import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { ELIGIBILITY_LABEL, GRADE_LEVELS, PROGRAMS } from '../../core/master-data';
import type { EligibilityCheck, EligibilityStatus } from '../../core/models';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

const CHECK_CODES: { code: EligibilityCheck['code']; label: string }[] = [
  { code: 'AGE', label: 'อายุ' },
  { code: 'GPA', label: 'GPA' },
  { code: 'WINDOW', label: 'ช่วงเวลา' },
  { code: 'DOCUMENTS', label: 'เอกสาร' },
  { code: 'DUPLICATE', label: 'ไม่ซ้ำ' },
  { code: 'PAYMENT', label: 'ชำระเงิน' },
];

@Component({
  selector: 'app-eligibility-page',
  imports: [RouterLink, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบตรวจสอบคุณสมบัติ" description="ตรวจสอบอัตโนมัติ: อายุ · GPA · สมัครภายในเวลา · เอกสารครบ · ไม่สมัครซ้ำ · ชำระเงินแล้ว">
      <a hlmBtn variant="outline" size="sm" routerLink="/admin/settings">
        <ng-icon name="lucideSettings" />
        ตั้งค่าเกณฑ์
      </a>
      <button hlmBtn size="sm" (click)="runPending()">
        <ng-icon name="lucideWandSparkles" />
        ตรวจสอบอัตโนมัติ (ชำระแล้ว + รอตรวจ {{ pendingPaid().length }})
      </button>
    </app-page-header>

    <div class="mb-6 grid gap-4 md:grid-cols-2">
      <div hlmCard size="sm">
        <div hlmCardHeader><h3 hlmCardTitle>เกณฑ์อายุ (ณ {{ store.settings().age_reference_date | thaiDate }})</h3></div>
        <div hlmCardContent class="grid grid-cols-2 gap-2 text-sm">
          @for (g of grades; track g.value) {
            <span class="text-mute  d-foreground">{{ g.label }}</span>
            <span>{{ store.settings().grade_rules[g.value].min_age }} - {{ store.settings().grade_rules[g.value].max_age }} ปี</span>
          }
        </div>
      </div>
      <div hlmCard size="sm">
        <div hlmCardHeader><h3 hlmCardTitle>เกณฑ์ GPA ขั้นต่ำ</h3></div>
        <div hlmCardContent class="grid grid-cols-2 gap-2 text-sm">
          @for (p of programs; track p.value) {
            <span class="text-muted-foreground">{{ p.label }}</span>
            <span>{{ store.settings().program_rules[p.value].min_gpa.toFixed(2) }}</span>
          }
        </div>
      </div>
    </div>

    <div hlmCard>
      <div hlmCardHeader>
        <div class="flex flex-wrap gap-2">
          @for (s of statuses; track s[0]) {
            <button hlmBtn size="sm" [variant]="filter() === s[0] ? 'default' : 'outline'" (click)="filter.set(s[0])">
              {{ s[1] }} ({{ countBy(s[0]) }})
            </button>
          }
        </div>
      </div>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่สมัคร</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>ชั้น/แผน</th>
                @for (c of checkCodes; track c.code) {
                  <th hlmTh class="text-center">{{ c.label }}</th>
                }
                <th hlmTh>สถานะ</th>
                <th hlmTh class="text-right"></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (a of rows(); track a.application_no) {
                <tr hlmTr>
                  <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/applicants', a.application_no]">{{ a.application_no }}</a></td>
                  <td hlmTd>{{ a.first_name }} {{ a.last_name }}</td>
                  <td hlmTd class="text-xs">{{ a.entry_grade }} {{ a.program | label: 'program' }}</td>
                  @for (c of checkCodes; track c.code) {
                    <td hlmTd class="text-center">
                      @if (checkOf(a.eligibility_notes, c.code); as chk) {
                        <ng-icon
                          [name]="chk.passed ? 'lucideCircleCheck' : 'lucideCircleX'"
                          [class]="chk.passed ? 'text-emerald-600' : 'text-destructive'"
                          [attr.title]="chk.detail"
                        />
                      } @else {
                        <span class="text-muted-foreground">·</span>
                      }
                    </td>
                  }
                  <td hlmTd><app-status-badge kind="eligibility" [value]="a.eligibility_status" /></td>
                  <td hlmTd class="text-right">
                    <div class="flex justify-end gap-1">
                      <button hlmBtn variant="outline" size="sm" (click)="run([a.application_no])">ตรวจ</button>
                      <button hlmBtn variant="outline" size="icon-sm" title="กำหนดผ่าน" (click)="override(a.application_no, 'PASSED')"><ng-icon name="lucideCheck" /></button>
                      <button hlmBtn variant="outline" size="icon-sm" title="กำหนดไม่ผ่าน" (click)="override(a.application_no, 'FAILED')"><ng-icon name="lucideX" /></button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="11" class="text-muted-foreground py-8 text-center">ไม่มีรายการ</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class EligibilityPage {
  protected readonly store = inject(AdmissionStore);
  protected readonly grades = GRADE_LEVELS;
  protected readonly programs = PROGRAMS;
  protected readonly checkCodes = CHECK_CODES;
  protected readonly statuses = Object.entries(ELIGIBILITY_LABEL) as [EligibilityStatus, string][];
  protected readonly filter = signal<EligibilityStatus>('PENDING');

  protected readonly rows = computed(() =>
    this.store
      .applicants()
      .filter((a) => a.eligibility_status === this.filter())
      .sort((a, b) => a.application_no.localeCompare(b.application_no)),
  );
  protected readonly pendingPaid = computed(() => {
    const db = this.store.db();
    return this.store
      .applicants()
      .filter((a) => a.eligibility_status === 'PENDING' && ops.isApplicationFeePaid(db, a.application_no))
      .map((a) => a.application_no);
  });

  protected countBy(status: EligibilityStatus): number {
    return this.store.applicants().filter((a) => a.eligibility_status === status).length;
  }

  protected checkOf(checks: EligibilityCheck[], code: EligibilityCheck['code']): EligibilityCheck | undefined {
    return checks.find((c) => c.code === code);
  }

  protected async run(nos: string[]): Promise<void> {
    const n = await this.store.mutate(['applicants'], (db) => ops.runEligibility(db, nos, this.store.now()));
    toast.success(`ตรวจสอบคุณสมบัติ ${n} รายการ`);
  }

  protected async runPending(): Promise<void> {
    const nos = this.pendingPaid();
    if (!nos.length) {
      toast.info('ไม่มีผู้สมัครที่ชำระเงินแล้วและรอตรวจสอบ');
      return;
    }
    const before = new Set(this.store.applicants().filter((a) => a.eligibility_status === 'PASSED').map((a) => a.application_no));
    await this.run(nos);
    const passed = this.store.applicants().filter((a) => nos.includes(a.application_no) && a.eligibility_status === 'PASSED' && !before.has(a.application_no)).length;
    toast.info(`ผ่าน ${passed} · ไม่ผ่าน ${nos.length - passed}`);
  }

  protected async override(no: string, status: EligibilityStatus): Promise<void> {
    await this.store.mutate(['applicants'], (db) => ops.setEligibility(db, no, status, this.store.now()));
    toast.success('บันทึกแล้ว');
  }
}
