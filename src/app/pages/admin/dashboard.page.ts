import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ChartConfiguration } from 'chart.js';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, PROGRAMS } from '../../core/master-data';
import { groupCount, isoDate } from '../../core/utils';
import { ChartComponent } from '../../shared/chart.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatCardComponent } from '../../shared/stat-card.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

const PALETTE = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569'];

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, ChartComponent, StatCardComponent, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Dashboard ผู้บริหาร" [description]="'ภาพรวมการรับสมัคร ปีการศึกษา ' + store.settings().academic_year + ' · อัปเดตอัตโนมัติ'">
      <a hlmBtn variant="outline" size="sm" routerLink="/admin/applicants">
        <ng-icon name="lucideUsers" />
        ดูผู้สมัครทั้งหมด
      </a>
    </app-page-header>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
      <app-stat-card label="ผู้สมัครทั้งหมด" [value]="stats().total" icon="lucideUsers" />
      <app-stat-card label="ชำระเงินแล้ว" [value]="stats().paid" icon="lucideCreditCard" iconClass="bg-sky-100 text-sky-700" [hint]="pct(stats().paid, stats().total)" />
      <app-stat-card label="ผ่านคุณสมบัติ" [value]="stats().eligible" icon="lucideShieldCheck" iconClass="bg-indigo-100 text-indigo-700" [hint]="pct(stats().eligible, stats().paid)" />
      <app-stat-card label="ผ่านการสอบ" [value]="stats().passed" icon="lucideTrophy" iconClass="bg-amber-100 text-amber-700" [hint]="'สำรอง ' + stats().reserve + ' คน'" />
      <app-stat-card label="ยืนยันสิทธิ์" [value]="stats().confirmed" icon="lucideBadgeCheck" iconClass="bg-emerald-100 text-emerald-700" [hint]="pct(stats().confirmed, stats().passed)" />
      <app-stat-card label="มอบตัวแล้ว" [value]="stats().enrolled" icon="lucideGraduationCap" iconClass="bg-violet-100 text-violet-700" [hint]="pct(stats().enrolled, stats().confirmed)" />
    </div>

    <div class="mt-6 grid gap-6 xl:grid-cols-3">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>ผู้สมัครรายวัน</h3>
          <p hlmCardDescription>จำนวนผู้สมัครต่อวันและยอดสะสม</p>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="dailyChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>อัตราการยืนยันสิทธิ์</h3>
          <p hlmCardDescription>จากผู้ผ่านการคัดเลือก {{ stats().confirmTotal }} คน</p>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="confirmChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ผู้สมัครแยกตามระดับชั้น</h3>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="gradeChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ผู้สมัครแยกตามจังหวัด</h3>
          <p hlmCardDescription>10 อันดับแรก</p>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="provinceChart()" /></div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ผู้สมัครแยกตามแผนการเรียน</h3>
        </div>
        <div hlmCardContent><app-chart class="h-72" [config]="programChart()" /></div>
      </section>
    </div>

    <div class="mt-6 grid gap-6 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>Workflow การรับสมัคร</h3>
          <p hlmCardDescription>จำนวนผู้สมัครที่ผ่านแต่ละขั้นตอน</p>
        </div>
        <div hlmCardContent class="space-y-3">
          @for (f of funnel(); track f.label) {
            <div>
              <div class="mb-1 flex justify-between text-sm">
                <span>{{ f.label }}</span>
                <span class="font-medium tabular-nums">{{ f.value }}</span>
              </div>
              <hlm-progress [value]="stats().total ? (f.value / stats().total) * 100 : 0">
                <hlm-progress-indicator />
              </hlm-progress>
            </div>
          }
        </div>
      </section>
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>ผู้สมัครล่าสุด</h3>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>เลขที่สมัคร</th>
                  <th hlmTh>ชื่อ-นามสกุล</th>
                  <th hlmTh>ชั้น/แผน</th>
                  <th hlmTh>วันที่สมัคร</th>
                  <th hlmTh>สถานะ</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (a of recent(); track a.application_no) {
                  <tr hlmTr>
                    <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/applicants', a.application_no]">{{ a.application_no }}</a></td>
                    <td hlmTd>{{ a.first_name }} {{ a.last_name }}</td>
                    <td hlmTd>{{ a.entry_grade }} {{ a.program | label: 'program' }}</td>
                    <td hlmTd>{{ a.created_at | thaiDate: true }}</td>
                    <td hlmTd><app-status-badge kind="stage" [value]="store.stageMap().get(a.application_no)" /></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  `,
})
export class DashboardPage {
  protected readonly store = inject(AdmissionStore);

  protected readonly stats = computed(() => {
    const db = this.store.db();
    const applicants = this.store.applicants();
    const confirms = db.confirms;
    return {
      total: applicants.length,
      paid: db.payments.filter((p) => p.purpose === 'APPLICATION_FEE' && p.status === 'PAID').length,
      eligible: applicants.filter((a) => a.eligibility_status === 'PASSED').length,
      passed: db.results.filter((r) => r.announced && r.result === 'PASSED').length,
      reserve: db.results.filter((r) => r.announced && r.result === 'RESERVE').length,
      confirmed: confirms.filter((c) => c.status === 'CONFIRMED').length,
      waived: confirms.filter((c) => c.status === 'WAIVED').length,
      expired: confirms.filter((c) => c.status === 'EXPIRED').length,
      pending: confirms.filter((c) => c.status === 'PENDING').length,
      confirmTotal: confirms.length,
      enrolled: db.students.filter((s) => s.application_no).length,
      examAssigned: db.exams.length,
    };
  });

  protected readonly funnel = computed(() => {
    const s = this.stats();
    const db = this.store.db();
    return [
      { label: 'กรอกใบสมัครออนไลน์', value: s.total },
      { label: 'ชำระเงิน', value: s.paid },
      { label: 'ผ่านคุณสมบัติ', value: s.eligible },
      { label: 'ออกบัตรสอบ', value: s.examAssigned },
      { label: 'เข้าสอบ (มีคะแนน)', value: new Set(db.scores.filter((x) => x.score !== null).map((x) => x.application_no)).size },
      { label: 'ผ่านการคัดเลือก', value: s.passed },
      { label: 'ยืนยันสิทธิ์', value: s.confirmed },
      { label: 'มอบตัว', value: s.enrolled },
    ];
  });

  protected readonly recent = computed(() =>
    [...this.store.applicants()].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8),
  );

  protected readonly dailyChart = computed<ChartConfiguration>(() => {
    const counts = groupCount(this.store.applicants(), (a) => a.created_at.slice(0, 10));
    const days = [...counts.keys()].sort();
    const labels: string[] = [];
    const daily: number[] = [];
    const cumulative: number[] = [];
    if (days.length) {
      let total = 0;
      for (let d = new Date(days[0]); isoDate(d) <= days[days.length - 1]; d.setDate(d.getDate() + 1)) {
        const key = isoDate(d);
        const n = counts.get(key) ?? 0;
        total += n;
        labels.push(`${d.getDate()}/${d.getMonth() + 1}`);
        daily.push(n);
        cumulative.push(total);
      }
    }
    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { type: 'bar', label: 'รายวัน', data: daily, backgroundColor: '#93c5fd', yAxisID: 'y' },
          { type: 'line', label: 'สะสม', data: cumulative, borderColor: '#2563eb', tension: 0.3, pointRadius: 0, yAxisID: 'y1' },
        ],
      },
      options: {
        interaction: { mode: 'index', intersect: false },
        scales: {
          y: { beginAtZero: true, title: { display: true, text: 'รายวัน' } },
          y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'สะสม' } },
        },
      },
    } as ChartConfiguration;
  });

  protected readonly gradeChart = computed<ChartConfiguration>(() => {
    const counts = groupCount(this.store.applicants(), (a) => a.grade_level);
    return {
      type: 'bar',
      data: {
        labels: GRADE_LEVELS.map((g) => g.label),
        datasets: [{ label: 'ผู้สมัคร', data: GRADE_LEVELS.map((g) => counts.get(g.value) ?? 0), backgroundColor: PALETTE }],
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
    };
  });

  protected readonly provinceChart = computed<ChartConfiguration>(() => {
    const top = [...groupCount(this.store.applicants(), (a) => a.province).entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    return {
      type: 'bar',
      data: {
        labels: top.map(([p]) => p),
        datasets: [{ label: 'ผู้สมัคร', data: top.map(([, n]) => n), backgroundColor: '#0891b2' }],
      },
      options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } },
    };
  });

  protected readonly programChart = computed<ChartConfiguration>(() => {
    const counts = groupCount(this.store.applicants(), (a) => a.program);
    return {
      type: 'doughnut',
      data: {
        labels: PROGRAMS.map((p) => p.label),
        datasets: [{ data: PROGRAMS.map((p) => counts.get(p.value) ?? 0), backgroundColor: PALETTE }],
      },
      options: { plugins: { legend: { position: 'bottom' } } },
    };
  });

  protected readonly confirmChart = computed<ChartConfiguration>(() => {
    const s = this.stats();
    return {
      type: 'doughnut',
      data: {
        labels: ['ยืนยันแล้ว', 'รอยืนยัน', 'สละสิทธิ์', 'หมดสิทธิ์'],
        datasets: [
          { data: [s.confirmed, s.pending, s.waived, s.expired], backgroundColor: ['#16a34a', '#f59e0b', '#dc2626', '#94a3b8'] },
        ],
      },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' } as ChartConfiguration['options'],
    };
  });

  protected pct(part: number, total: number): string {
    return total ? `${((part / total) * 100).toFixed(1)}%` : '0%';
  }
}
