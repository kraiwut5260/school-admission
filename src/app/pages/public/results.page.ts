import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { groupKeyOf } from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, labelOf, PROGRAMS } from '../../core/master-data';
import type { AdmApplicant, AdmResult, ResultStatus } from '../../core/models';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

interface Row {
  a: AdmApplicant;
  r: AdmResult;
}

@Component({
  selector: 'app-results-page',
  imports: [FormsModule, RouterLink, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-6">
      <h1 class="text-2xl font-semibold">ประกาศผลการคัดเลือก</h1>
      <p class="text-muted-foreground text-sm">ปีการศึกษา {{ store.settings().academic_year }}</p>
    </div>

    <div hlmCard class="mb-6">
      <div hlmCardContent class="flex flex-col gap-3 sm:flex-row">
        <input hlmInput class="flex-1" [(ngModel)]="query" placeholder="กรอกเลขที่สมัคร หรือ เลขประจำตัวประชาชน" (keyup.enter)="search()" />
        <button hlmBtn (click)="search()">
          <ng-icon name="lucideSearch" />
          ตรวจสอบผล
        </button>
      </div>
      @if (searched()) {
        <div hlmCardContent>
          @if (found(); as f) {
            <div class="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p class="font-medium">{{ f.a.prefix_name }}{{ f.a.first_name }} {{ f.a.last_name }}</p>
                <p class="text-muted-foreground text-sm">
                  {{ f.a.application_no }} · {{ f.a.entry_grade }} {{ f.a.program | label: 'program' }} · ลำดับที่ {{ f.r.rank_no }}
                </p>
              </div>
              <div class="flex items-center gap-2">
                <app-status-badge kind="result" [value]="f.r.result" />
                @if (f.r.result === 'PASSED') {
                  <a hlmBtn size="sm" [routerLink]="['/status']">ยืนยันสิทธิ์</a>
                }
              </div>
            </div>
          } @else {
            <p class="text-muted-foreground text-sm">ไม่พบผลการคัดเลือก (อาจยังไม่ประกาศผล หรือข้อมูลไม่ถูกต้อง)</p>
          }
        </div>
      }
    </div>

    @for (g of groups(); track g.key) {
      <section hlmCard class="mb-6">
        <div hlmCardHeader>
          <h3 hlmCardTitle>{{ g.title }}</h3>
          <p hlmCardDescription>ผ่าน {{ g.passed.length }} คน · สำรอง {{ g.reserve.length }} คน</p>
        </div>
        <div hlmCardContent class="grid gap-6 md:grid-cols-2">
          @for (list of [{ label: 'ผ่านการคัดเลือก', rows: g.passed, status: 'PASSED' }, { label: 'สำรอง', rows: g.reserve, status: 'RESERVE' }]; track list.label) {
            <div>
              <p class="mb-2 text-sm font-medium">{{ list.label }}</p>
              <div hlmTableContainer class="rounded-md border">
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh class="w-14">ลำดับ</th>
                      <th hlmTh>เลขที่สมัคร</th>
                      <th hlmTh>ชื่อ-นามสกุล</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (row of list.rows; track row.a.application_no) {
                      <tr hlmTr>
                        <td hlmTd>{{ row.r.rank_no }}</td>
                        <td hlmTd class="font-mono text-xs">{{ row.a.application_no }}</td>
                        <td hlmTd>{{ row.a.first_name }} {{ mask(row.a.last_name) }}</td>
                      </tr>
                    } @empty {
                      <tr hlmTr><td hlmTd colspan="3" class="text-muted-foreground text-center">-</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }
        </div>
      </section>
    } @empty {
      <div hlmAlert>
        <ng-icon name="lucideClock" />
        <h4 hlmAlertTitle>ยังไม่มีการประกาศผล</h4>
        <p hlmAlertDescription>โปรดติดตามประกาศผลตามกำหนดการของโรงเรียน</p>
      </div>
    }
  `,
})
export class ResultsPage {
  protected readonly store = inject(AdmissionStore);
  protected query = '';
  protected readonly searched = signal(false);
  protected readonly found = signal<Row | null>(null);

  private readonly rows = computed<Row[]>(() => {
    const db = this.store.db();
    return db.results
      .filter((r) => r.announced)
      .map((r) => ({ r, a: db.applicants.find((a) => a.application_no === r.application_no)! }))
      .filter((x) => x.a);
  });

  protected readonly groups = computed(() => {
    const map = new Map<string, Row[]>();
    for (const row of this.rows()) {
      const key = groupKeyOf(row.a);
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    const by = (rows: Row[], s: ResultStatus) => rows.filter((x) => x.r.result === s).sort((x, y) => x.r.rank_no - y.r.rank_no);
    return [...map.entries()]
      .map(([key, rows]) => {
        const a = rows[0].a;
        return {
          key,
          title: `${labelOf(GRADE_LEVELS, a.grade_level)} ชั้น ${a.entry_grade} · ${labelOf(PROGRAMS, a.program)}`,
          passed: by(rows, 'PASSED'),
          reserve: by(rows, 'RESERVE'),
        };
      })
      .sort((x, y) => x.key.localeCompare(y.key));
  });

  protected mask(lastName: string): string {
    return lastName.slice(0, 2) + '•••';
  }

  protected search(): void {
    const q = this.query.trim().toUpperCase();
    this.searched.set(true);
    this.found.set(this.rows().find((x) => x.a.application_no === q || x.a.citizen_id === q) ?? null);
  }
}
