import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { STUDENT_STATUS_LABEL } from '../../core/master-data';
import type { StudentStatusCode } from '../../core/models';
import { RegistryService } from '../../core/registry.service';
import { downloadCsv } from '../../core/utils';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatCardComponent } from '../../shared/stat-card.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

const STAT_ICONS: Record<StudentStatusCode, [string, string]> = {
  ACTIVE: ['lucideUserCheck', 'bg-emerald-100 text-emerald-700'],
  SUSPEND: ['lucideClock', 'bg-amber-100 text-amber-700'],
  LEAVE: ['lucideUserMinus', 'bg-slate-100 text-slate-700'],
  TRANSFER_OUT: ['lucideArrowRightLeft', 'bg-slate-100 text-slate-700'],
  TRANSFER_IN: ['lucideUserPlus', 'bg-sky-100 text-sky-700'],
  DROPOUT: ['lucideUserX', 'bg-red-100 text-red-700'],
  GRADUATED: ['lucideGraduationCap', 'bg-violet-100 text-violet-700'],
};

@Component({
  selector: 'app-student-status-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatCardComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="สถานภาพนักเรียน" description="กำลังศึกษา พักการเรียน ลาออก ย้ายโรงเรียน และสำเร็จการศึกษา (ST_STUDENT_STATUS_HISTORY, ST_TRANSFER_HISTORY, ST_GRADUATION)" />

    <div class="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
      @for (s of stats(); track s.code) {
        <app-stat-card [label]="s.label" [value]="s.count" [icon]="s.icon" [iconClass]="s.tone" />
      }
    </div>

    <hlm-tabs tab="history">
      <hlm-tabs-list>
        <button hlmTabsTrigger="history">ประวัติการเปลี่ยนสถานะ</button>
        <button hlmTabsTrigger="transfer">ย้ายเข้า / ย้ายออก ({{ transfers().length }})</button>
        <button hlmTabsTrigger="graduation">สำเร็จการศึกษา ({{ graduations().length }})</button>
      </hlm-tabs-list>

      <div hlmTabsContent="history">
        <div hlmCard>
          <div hlmCardContent class="grid gap-3 md:grid-cols-4">
            <input hlmInput class="md:col-span-2" placeholder="ค้นหาชื่อ / เลขประจำตัว / หมายเหตุ" [ngModel]="q()" (ngModelChange)="q.set($event)" />
            <hlm-native-select [ngModel]="code()" (ngModelChange)="code.set($event)">
              <option hlmNativeSelectOption value="">ทุกสถานะ</option>
              @for (s of statusOptions; track s[0]) {
                <option hlmNativeSelectOption [value]="s[0]">{{ s[1] }}</option>
              }
            </hlm-native-select>
            <label class="flex items-center gap-2 text-sm">
              <hlm-switch [checked]="changesOnly()" (checkedChange)="changesOnly.set($event)" />
              เฉพาะการเปลี่ยนสถานะ (ไม่รวมแรกเข้า)
            </label>
          </div>
          <div hlmCardContent>
            <div class="mb-2 flex justify-end">
              <button hlmBtn variant="outline" size="sm" (click)="exportHistory()"><ng-icon name="lucideDownload" /> Export CSV</button>
            </div>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>วันที่มีผล</th>
                    <th hlmTh>เลขประจำตัว</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh>สิ้นสุด</th>
                    <th hlmTh>หมายเหตุ</th>
                    <th hlmTh>ผู้อนุมัติ</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (h of history().slice(0, limit()); track h.status_history_id) {
                    <tr hlmTr>
                      <td hlmTd class="text-xs whitespace-nowrap">{{ h.effective_date | thaiDate }}</td>
                      <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/students', h.student_id]">{{ h.student_id }}</a></td>
                      <td hlmTd>{{ h.name }}</td>
                      <td hlmTd><app-status-badge kind="student" [value]="h.status_code" /></td>
                      <td hlmTd class="text-xs whitespace-nowrap">{{ h.end_date ? (h.end_date | thaiDate) : 'ปัจจุบัน' }}</td>
                      <td hlmTd class="text-xs">{{ h.remark }}</td>
                      <td hlmTd class="text-xs">{{ h.approved_by }}</td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ไม่พบข้อมูล</td></tr>
                  }
                </tbody>
              </table>
            </div>
            @if (history().length > limit()) {
              <div class="mt-3 text-center">
                <button hlmBtn variant="outline" size="sm" (click)="limit.set(limit() + 50)">แสดงเพิ่ม ({{ history().length - limit() }})</button>
              </div>
            }
          </div>
        </div>
      </div>

      <div hlmTabsContent="transfer">
        <div hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>วันที่</th>
                    <th hlmTh>ประเภท</th>
                    <th hlmTh>เลขประจำตัว</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh>โรงเรียน</th>
                    <th hlmTh>จังหวัด</th>
                    <th hlmTh>เหตุผล</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (t of transfers(); track t.transfer_id) {
                    <tr hlmTr>
                      <td hlmTd class="text-xs whitespace-nowrap">{{ t.transfer_date | thaiDate }}</td>
                      <td hlmTd><app-status-badge kind="student" [value]="t.transfer_type === 'IN' ? 'TRANSFER_IN' : 'TRANSFER_OUT'" /></td>
                      <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/students', t.student_id]">{{ t.student_id }}</a></td>
                      <td hlmTd>{{ t.name }}</td>
                      <td hlmTd>{{ t.school_name }}</td>
                      <td hlmTd class="text-xs">{{ t.province || '-' }}</td>
                      <td hlmTd class="text-xs">{{ t.reason || '-' }}</td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ไม่มีข้อมูลการย้าย</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div hlmTabsContent="graduation">
        <div hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ปีการศึกษา</th>
                    <th hlmTh>วันที่จบ</th>
                    <th hlmTh>เลขประจำตัว</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh>ชั้นที่จบ</th>
                    <th hlmTh>เลขที่ประกาศนียบัตร</th>
                    <th hlmTh>เลขที่ ปพ.1</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (g of graduations(); track g.graduation_id) {
                    <tr hlmTr>
                      <td hlmTd>{{ g.graduation_year }}</td>
                      <td hlmTd class="text-xs">{{ g.graduation_date | thaiDate }}</td>
                      <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/students', g.student_id]">{{ g.student_id }}</a></td>
                      <td hlmTd>{{ g.name }}</td>
                      <td hlmTd>{{ reg.levelName(g.level_code) }}</td>
                      <td hlmTd class="font-mono text-xs">{{ g.certificate_no }}</td>
                      <td hlmTd class="font-mono text-xs">{{ g.transcript_no }}</td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ยังไม่มีผู้สำเร็จการศึกษา</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </hlm-tabs>
  `,
})
export class StudentStatusPage {
  protected readonly reg = inject(RegistryService);
  protected readonly statusOptions = Object.entries(STUDENT_STATUS_LABEL) as [StudentStatusCode, string][];
  protected readonly q = signal('');
  protected readonly code = signal('');
  protected readonly changesOnly = signal(true);
  protected readonly limit = signal(50);

  private readonly names = computed(() => new Map(this.reg.db().students.map((s) => [s.student_id, this.reg.fullName(s)])));

  protected readonly stats = computed(() => {
    const students = this.reg.db().students;
    const history = this.reg.db().statusHistory;
    return this.statusOptions
      .filter(([code]) => code !== 'TRANSFER_IN')
      .map(([code, label]) => {
        const [icon, tone] = STAT_ICONS[code];
        return { code, label, icon, tone, count: students.filter((s) => s.current_status === code).length };
      })
      .concat({
        code: 'TRANSFER_IN',
        label: 'รับย้ายเข้า (สะสม)',
        icon: STAT_ICONS.TRANSFER_IN[0],
        tone: STAT_ICONS.TRANSFER_IN[1],
        count: history.filter((h) => h.status_code === 'TRANSFER_IN').length,
      });
  });

  protected readonly history = computed(() => {
    const q = this.q().trim().toLowerCase();
    const names = this.names();
    const firstIds = new Set<string>();
    const firstOf = new Map<string, string>();
    for (const h of [...this.reg.db().statusHistory].sort((a, b) => a.effective_date.localeCompare(b.effective_date))) {
      if (!firstOf.has(h.student_id)) {
        firstOf.set(h.student_id, h.status_history_id);
        firstIds.add(h.status_history_id);
      }
    }
    return this.reg
      .db()
      .statusHistory.filter((h) => !this.changesOnly() || !firstIds.has(h.status_history_id))
      .filter((h) => !this.code() || h.status_code === this.code())
      .map((h) => ({ ...h, name: names.get(h.student_id) ?? '-' }))
      .filter((h) => !q || `${h.student_id} ${h.name} ${h.remark}`.toLowerCase().includes(q))
      .sort((a, b) => b.effective_date.localeCompare(a.effective_date));
  });

  protected readonly transfers = computed(() =>
    this.reg
      .db()
      .transfers.map((t) => ({ ...t, name: this.names().get(t.student_id) ?? '-' }))
      .sort((a, b) => b.transfer_date.localeCompare(a.transfer_date)),
  );

  protected readonly graduations = computed(() =>
    this.reg
      .db()
      .graduations.map((g) => ({ ...g, name: this.names().get(g.student_id) ?? '-' }))
      .sort((a, b) => b.graduation_year.localeCompare(a.graduation_year) || a.certificate_no.localeCompare(b.certificate_no)),
  );

  protected exportHistory(): void {
    const header = ['วันที่มีผล', 'เลขประจำตัว', 'ชื่อ-นามสกุล', 'สถานะ', 'สิ้นสุด', 'หมายเหตุ', 'ผู้อนุมัติ'];
    const rows = this.history().map((h) => [h.effective_date, h.student_id, h.name, STUDENT_STATUS_LABEL[h.status_code], h.end_date, h.remark, h.approved_by]);
    downloadCsv('student-status-history.csv', [header, ...rows]);
  }
}
