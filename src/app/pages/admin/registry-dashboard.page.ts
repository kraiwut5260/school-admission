import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ChartConfiguration } from 'chart.js';
import { PROGRAMS, STUDENT_STATUS_LABEL } from '../../core/master-data';
import type { StudentStatusCode } from '../../core/models';
import { isStudying, yearRow } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { groupCount } from '../../core/utils';
import { ChartComponent } from '../../shared/chart.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatCardComponent } from '../../shared/stat-card.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

const PALETTE = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569'];
const STATUS_COLOR: Record<StudentStatusCode, string> = {
  ACTIVE: '#16a34a',
  SUSPEND: '#f59e0b',
  LEAVE: '#64748b',
  TRANSFER_OUT: '#94a3b8',
  TRANSFER_IN: '#0ea5e9',
  DROPOUT: '#dc2626',
  GRADUATED: '#7c3aed',
};

const WORKFLOW: { label: string; link: string; table: string }[] = [
  { label: 'รับสมัคร', link: '/admin/applicants', table: 'ADM_APPLICANT' },
  { label: 'ผ่านการคัดเลือก', link: '/admin/results', table: 'ADM_RESULT' },
  { label: 'มอบตัว', link: '/admin/enrollment', table: 'ADM_CONFIRM' },
  { label: 'สร้างรหัสนักเรียน', link: '/admin/students', table: 'ST_STUDENT' },
  { label: 'กำหนดห้องเรียน', link: '/admin/classrooms', table: 'ST_STUDENT_CLASS' },
  { label: 'ลงทะเบียนเรียน', link: '/admin/classrooms', table: 'AC_ENROLLMENT' },
  { label: 'บันทึกผลการเรียน', link: '/admin/certificates', table: 'AC_STUDENT_GRADE' },
  { label: 'เลื่อนชั้นประจำปี', link: '/admin/promotion', table: 'ST_STUDENT_CLASS' },
  { label: 'สำเร็จการศึกษา / ย้ายออก', link: '/admin/student-status', table: 'ST_GRADUATION' },
];

const SYSTEMS = [
  { label: 'ทะเบียน', icon: 'lucideGraduationCap', table: 'ST_*' },
  { label: 'การเงิน', icon: 'lucideWallet', table: 'FN_STUDENT_INVOICE' },
  { label: 'วิชาการ', icon: 'lucideBookOpen', table: 'AC_ENROLLMENT' },
  { label: 'วัดผล', icon: 'lucideClipboardList', table: 'AC_STUDENT_GRADE' },
  { label: 'เวลาเรียน', icon: 'lucideCalendarCheck', table: 'AT_ATTENDANCE' },
  { label: 'ห้องสมุด', icon: 'lucideLibrary', table: 'LB_MEMBER' },
  { label: 'รถรับส่ง', icon: 'lucideBus', table: 'TR_STUDENT_ROUTE' },
  { label: 'หอพัก', icon: 'lucideBed', table: 'DM_STUDENT_DORM' },
];

@Component({
  selector: 'app-registry-dashboard-page',
  imports: [RouterLink, ChartComponent, PageHeaderComponent, StatCardComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="ภาพรวมระบบทะเบียนนักเรียน"
      [description]="'ปีการศึกษา ' + reg.currentYear() + ' ภาคเรียนที่ ' + (reg.term()?.semester ?? '-') + ' · ข้อมูลจาก ST_STUDENT และตารางที่เกี่ยวข้อง'"
    >
      <a hlmBtn variant="outline" size="sm" routerLink="/admin/students"><ng-icon name="lucideUsers" /> ข้อมูลนักเรียน</a>
      <a hlmBtn size="sm" routerLink="/admin/students/new"><ng-icon name="lucideUserPlus" /> เพิ่มนักเรียน</a>
    </app-page-header>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
      <app-stat-card label="กำลังศึกษา" [value]="stats().studying" icon="lucideUsers" [hint]="'ชาย ' + stats().boys + ' · หญิง ' + stats().girls" />
      <app-stat-card label="ห้องเรียน" [value]="stats().rooms" icon="lucideDoorOpen" iconClass="bg-sky-100 text-sky-700" [hint]="'เฉลี่ย ' + stats().perRoom + ' คน/ห้อง'" />
      <app-stat-card label="พักการเรียน" [value]="stats().suspended" icon="lucideClock" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="ย้ายเข้า / ย้ายออก ปีนี้" [value]="stats().transferIn + stats().transferOut" icon="lucideArrowRightLeft" iconClass="bg-slate-100 text-slate-700" [hint]="'เข้า ' + stats().transferIn + ' · ออก ' + stats().transferOut" />
      <app-stat-card label="สำเร็จการศึกษา (ปีล่าสุด)" [value]="stats().graduated" icon="lucideGraduationCap" iconClass="bg-violet-100 text-violet-700" [hint]="'ปีการศึกษา ' + stats().gradYear" />
      <app-stat-card label="ยังไม่ได้จัดห้อง" [value]="stats().unassigned" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" />
    </div>

    <div class="mt-6 grid gap-6 xl:grid-cols-3">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>นักเรียนแยกตามระดับชั้น</h3>
          <p hlmCardDescription>ปีการศึกษา {{ reg.currentYear() }} (แยกชาย/หญิง)</p>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="levelChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>สถานภาพนักเรียนทั้งหมด</h3></div>
        <div hlmCardContent><app-chart class="h-72" [config]="statusChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>แผนการเรียน</h3></div>
        <div hlmCardContent><app-chart class="h-72" [config]="programChart()" /></div>
      </section>
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>จำนวนนักเรียนย้อนหลัง</h3>
          <p hlmCardDescription>นักเรียนในห้องเรียน และนักเรียนใหม่ต่อปีการศึกษา</p>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="trendChart()" /></div>
      </section>
    </div>

    <section hlmCard class="mt-6">
      <div hlmCardHeader>
        <h3 hlmCardTitle>Workflow ระบบทะเบียนนักเรียน</h3>
        <p hlmCardDescription>คลิกแต่ละขั้นตอนเพื่อไปยังหน้าที่เกี่ยวข้อง</p>
      </div>
      <div hlmCardContent class="flex flex-wrap items-center gap-2">
        @for (w of workflow; track w.label; let last = $last; let i = $index) {
          <a [routerLink]="w.link" class="hover:border-primary hover:bg-primary/5 rounded-lg border px-3 py-2 text-sm">
            <span class="text-muted-foreground mr-1 text-xs">{{ i + 1 }}.</span>{{ w.label }}
            <span class="text-muted-foreground block font-mono text-[10px]">{{ w.table }}</span>
          </a>
          @if (!last) {
            <ng-icon name="lucideArrowRight" class="text-muted-foreground" />
          }
        }
      </div>
    </section>

    <div class="mt-6 grid gap-6 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ความสัมพันธ์ระหว่างระบบ</h3>
          <p hlmCardDescription>ST_STUDENT.student_id เป็นคีย์กลางเชื่อมทุกระบบ</p>
        </div>
        <div hlmCardContent class="flex flex-col items-center gap-1 text-sm">
          <span class="rounded-md border px-3 py-1">ระบบรับสมัคร <span class="text-muted-foreground font-mono text-xs">ADM_APPLICANT</span></span>
          <ng-icon name="lucideArrowRight" class="text-muted-foreground rotate-90" />
          <span class="rounded-md border px-3 py-1">มอบตัว</span>
          <ng-icon name="lucideArrowRight" class="text-muted-foreground rotate-90" />
          <span class="bg-primary text-primary-foreground rounded-md px-3 py-1 font-medium">ข้อมูลนักเรียน <span class="font-mono text-xs opacity-80">ST_STUDENT</span></span>
          <ng-icon name="lucideArrowRight" class="text-muted-foreground rotate-90" />
          <div class="grid w-full grid-cols-2 gap-2">
            @for (s of systems; track s.label) {
              <div class="flex items-center gap-2 rounded-md border px-2 py-1.5">
                <ng-icon [name]="s.icon" class="text-primary" />
                <span class="leading-tight">
                  {{ s.label }}
                  <span class="text-muted-foreground block font-mono text-[10px]">{{ s.table }}</span>
                </span>
              </div>
            }
          </div>
        </div>
      </section>

      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>การเปลี่ยนสถานะล่าสุด</h3>
          <div hlmCardAction><a hlmBtn variant="outline" size="sm" routerLink="/admin/student-status">ดูทั้งหมด</a></div>
        </div>
        <div hlmCardContent>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>วันที่</th>
                <th hlmTh>นักเรียน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh>หมายเหตุ</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (h of recentChanges(); track h.status_history_id) {
                <tr hlmTr>
                  <td hlmTd class="text-xs whitespace-nowrap">{{ h.effective_date | thaiDate }}</td>
                  <td hlmTd><a class="hover:underline" [routerLink]="['/admin/students', h.student_id]">{{ h.name }}</a></td>
                  <td hlmTd><app-status-badge kind="student" [value]="h.status_code" /></td>
                  <td hlmTd class="text-xs">{{ h.remark }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class RegistryDashboardPage {
  protected readonly reg = inject(RegistryService);
  protected readonly workflow = WORKFLOW;
  protected readonly systems = SYSTEMS;

  private readonly currentRows = computed(() => {
    const db = this.reg.db();
    const year = yearRow(db, this.reg.currentYear());
    const students = new Map(db.students.map((s) => [s.student_id, s]));
    return db.studentClasses
      .filter((c) => c.academic_year_id === year?.academic_year_id && !c.leave_date)
      .map((c) => ({ c, s: students.get(c.student_id)!, room: this.reg.rooms().get(c.classroom_id)! }))
      .filter((x) => x.s && x.room);
  });

  protected readonly stats = computed(() => {
    const db = this.reg.db();
    const studying = db.students.filter((s) => isStudying(s.current_status));
    const seated = new Set(this.currentRows().map((x) => x.s.student_id));
    const rooms = new Set(this.currentRows().map((x) => x.room.classroom_id)).size;
    const year = yearRow(db, this.reg.currentYear());
    const since = year?.start_date ?? '';
    const gradYear = db.graduations.reduce((m, g) => (g.graduation_year > m ? g.graduation_year : m), '');
    return {
      studying: studying.length,
      boys: studying.filter((s) => s.gender === 'M').length,
      girls: studying.filter((s) => s.gender === 'F').length,
      rooms,
      perRoom: rooms ? (seated.size / rooms).toFixed(1) : '0',
      suspended: db.students.filter((s) => s.current_status === 'SUSPEND').length,
      transferIn: db.transfers.filter((t) => t.transfer_type === 'IN' && t.transfer_date >= since).length,
      transferOut: db.transfers.filter((t) => t.transfer_type === 'OUT' && t.transfer_date >= since).length,
      graduated: db.graduations.filter((g) => g.graduation_year === gradYear).length,
      gradYear: gradYear || '-',
      unassigned: this.reg.unassignedCount(),
    };
  });

  protected readonly levelChart = computed<ChartConfiguration>(() => {
    const levels = this.reg.db().mGradeLevel;
    const rows = this.currentRows();
    const count = (code: string, g: 'M' | 'F') => rows.filter((x) => x.room.level_code === code && x.s.gender === g).length;
    return {
      type: 'bar',
      data: {
        labels: levels.map((l) => l.name_th),
        datasets: [
          { label: 'ชาย', data: levels.map((l) => count(l.level_code, 'M')), backgroundColor: '#3b82f6' },
          { label: 'หญิง', data: levels.map((l) => count(l.level_code, 'F')), backgroundColor: '#f472b6' },
        ],
      },
      options: { scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } },
    };
  });

  protected readonly statusChart = computed<ChartConfiguration>(() => {
    const counts = groupCount(this.reg.db().students, (s) => s.current_status);
    const codes = (Object.keys(STUDENT_STATUS_LABEL) as StudentStatusCode[]).filter((c) => counts.get(c));
    return {
      type: 'doughnut',
      data: {
        labels: codes.map((c) => STUDENT_STATUS_LABEL[c]),
        datasets: [{ data: codes.map((c) => counts.get(c) ?? 0), backgroundColor: codes.map((c) => STATUS_COLOR[c]) }],
      },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' } as ChartConfiguration['options'],
    };
  });

  protected readonly programChart = computed<ChartConfiguration>(() => {
    const counts = groupCount(this.currentRows(), (x) => x.room.program);
    return {
      type: 'pie',
      data: {
        labels: PROGRAMS.map((p) => p.label),
        datasets: [{ data: PROGRAMS.map((p) => counts.get(p.value) ?? 0), backgroundColor: PALETTE }],
      },
      options: { plugins: { legend: { position: 'bottom' } } },
    };
  });

  protected readonly trendChart = computed<ChartConfiguration>(() => {
    const db = this.reg.db();
    const years = this.reg.years();
    const seated = years.map((y) => {
      const row = yearRow(db, y);
      return new Set(db.studentClasses.filter((c) => c.academic_year_id === row?.academic_year_id && c.status !== 'MOVED').map((c) => c.student_id)).size;
    });
    const newcomers = years.map((y) => db.students.filter((s) => s.student_id.startsWith(y.slice(-2)) && s.student_id.length === 7).length);
    return {
      type: 'bar',
      data: {
        labels: years,
        datasets: [
          { type: 'bar', label: 'นักเรียนในห้องเรียน', data: seated, backgroundColor: '#93c5fd' },
          { type: 'line', label: 'นักเรียนใหม่', data: newcomers, borderColor: '#16a34a', backgroundColor: '#16a34a', tension: 0.3 },
        ],
      },
      options: { interaction: { mode: 'index', intersect: false }, scales: { y: { beginAtZero: true } } },
    } as ChartConfiguration;
  });

  protected readonly recentChanges = computed(() => {
    const db = this.reg.db();
    const first = new Map<string, string>();
    for (const h of [...db.statusHistory].sort((a, b) => a.effective_date.localeCompare(b.effective_date))) {
      if (!first.has(h.student_id)) first.set(h.student_id, h.status_history_id);
    }
    const names = new Map(db.students.map((s) => [s.student_id, this.reg.fullName(s)]));
    return db.statusHistory
      .filter((h) => first.get(h.student_id) !== h.status_history_id)
      .sort((a, b) => b.effective_date.localeCompare(a.effective_date))
      .slice(0, 8)
      .map((h) => ({ ...h, name: names.get(h.student_id) ?? '-' }));
  });
}
