import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, labelOf, PROGRAMS, ROUNDS, STAGE_LABEL } from '../../core/master-data';
import type { Stage } from '../../core/models';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-applicants-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ผู้สมัคร" [description]="'ทั้งหมด ' + store.applicants().length + ' คน · พบ ' + filtered().length + ' คน'">
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()">
        <ng-icon name="lucideFileText" />
        Export CSV
      </button>
      <a hlmBtn size="sm" routerLink="/apply">
        <ng-icon name="lucideUserPlus" />
        เพิ่มใบสมัคร
      </a>
    </app-page-header>

    <div hlmCard>
      <div hlmCardContent class="grid gap-3 md:grid-cols-6">
        <input hlmInput class="md:col-span-2" placeholder="ค้นหา ชื่อ / เลขที่สมัคร / เลขประชาชน / โทรศัพท์" [ngModel]="q()" (ngModelChange)="q.set($event); page.set(0)" />
        <hlm-native-select [ngModel]="grade()" (ngModelChange)="grade.set($event); page.set(0)">
          <option hlmNativeSelectOption value="">ทุกระดับชั้น</option>
          @for (g of grades; track g.value) {
            <option hlmNativeSelectOption [value]="g.value">{{ g.label }}</option>
          }
        </hlm-native-select>
        <hlm-native-select [ngModel]="program()" (ngModelChange)="program.set($event); page.set(0)">
          <option hlmNativeSelectOption value="">ทุกแผนการเรียน</option>
          @for (p of programs; track p.value) {
            <option hlmNativeSelectOption [value]="p.value">{{ p.label }}</option>
          }
        </hlm-native-select>
        <hlm-native-select [ngModel]="round()" (ngModelChange)="round.set($event); page.set(0)">
          <option hlmNativeSelectOption value="">ทุกรอบ</option>
          @for (r of rounds; track r.value) {
            <option hlmNativeSelectOption [value]="r.value">{{ r.label }}</option>
          }
        </hlm-native-select>
        <hlm-native-select [ngModel]="stage()" (ngModelChange)="stage.set($event); page.set(0)">
          <option hlmNativeSelectOption value="">ทุกสถานะ</option>
          @for (s of stages; track s[0]) {
            <option hlmNativeSelectOption [value]="s[0]">{{ s[1] }}</option>
          }
        </hlm-native-select>
      </div>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่สมัคร</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>เลขประชาชน</th>
                <th hlmTh>ระดับ/ชั้น</th>
                <th hlmTh>แผนการเรียน</th>
                <th hlmTh>รอบ</th>
                <th hlmTh>จังหวัด</th>
                <th hlmTh>วันที่สมัคร</th>
                <th hlmTh>สถานะ</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (a of paged(); track a.application_no) {
                <tr hlmTr class="cursor-pointer" (click)="open(a.application_no)">
                  <td hlmTd class="font-mono text-xs">{{ a.application_no }}</td>
                  <td hlmTd>
                    <div class="flex items-center gap-2">
                      <hlm-avatar class="size-7">
                        @if (a.photo_data_url) {
                          <img hlmAvatarImage [src]="a.photo_data_url" alt="" />
                        }
                        <span hlmAvatarFallback class="text-[10px]">{{ a.first_name.slice(0, 2) }}</span>
                      </hlm-avatar>
                      {{ a.prefix_name }}{{ a.first_name }} {{ a.last_name }}
                    </div>
                  </td>
                  <td hlmTd class="text-xs">{{ a.citizen_id | citizenId }}</td>
                  <td hlmTd>{{ a.entry_grade }}</td>
                  <td hlmTd>{{ a.program | label: 'program' }}</td>
                  <td hlmTd>{{ a.round | label: 'round' }}</td>
                  <td hlmTd>{{ a.province }}</td>
                  <td hlmTd class="text-xs">{{ a.created_at | thaiDate: true }}</td>
                  <td hlmTd><app-status-badge kind="stage" [value]="store.stageMap().get(a.application_no)" /></td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="9" class="text-muted-foreground py-10 text-center">ไม่พบข้อมูล</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="mt-4 flex items-center justify-between text-sm">
          <span class="text-muted-foreground">หน้า {{ page() + 1 }} / {{ pageCount() }}</span>
          <div class="flex gap-2">
            <button hlmBtn variant="outline" size="sm" [disabled]="page() === 0" (click)="page.set(page() - 1)">
              <ng-icon name="lucideChevronLeft" />
            </button>
            <button hlmBtn variant="outline" size="sm" [disabled]="page() >= pageCount() - 1" (click)="page.set(page() + 1)">
              <ng-icon name="lucideChevronRight" />
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ApplicantsPage {
  protected readonly store = inject(AdmissionStore);
  private readonly router = inject(Router);
  protected readonly grades = GRADE_LEVELS;
  protected readonly programs = PROGRAMS;
  protected readonly rounds = ROUNDS;
  protected readonly stages = Object.entries(STAGE_LABEL) as [Stage, string][];

  protected readonly q = signal('');
  protected readonly grade = signal('');
  protected readonly program = signal('');
  protected readonly round = signal('');
  protected readonly stage = signal('');
  protected readonly page = signal(0);

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    const stages = this.store.stageMap();
    return this.store
      .applicants()
      .filter(
        (a) =>
          (!q ||
            `${a.first_name} ${a.last_name} ${a.first_name_en} ${a.last_name_en} ${a.application_no} ${a.citizen_id} ${a.phone_no}`
              .toLowerCase()
              .includes(q)) &&
          (!this.grade() || a.grade_level === this.grade()) &&
          (!this.program() || a.program === this.program()) &&
          (!this.round() || a.round === this.round()) &&
          (!this.stage() || stages.get(a.application_no) === this.stage()),
      )
      .sort((a, b) => b.application_no.localeCompare(a.application_no));
  });
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  protected readonly paged = computed(() => this.filtered().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE));

  protected open(no: string): void {
    this.router.navigate(['/admin/applicants', no]);
  }

  protected exportCsv(): void {
    const stages = this.store.stageMap();
    const header = ['เลขที่สมัคร', 'เลขประชาชน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ระดับชั้น', 'ชั้น', 'แผนการเรียน', 'รอบ', 'จังหวัด', 'โทรศัพท์', 'วันที่สมัคร', 'สถานะ'];
    const rows = this.filtered().map((a) => [
      a.application_no,
      `'${a.citizen_id}`,
      a.prefix_name,
      a.first_name,
      a.last_name,
      labelOf(GRADE_LEVELS, a.grade_level),
      a.entry_grade,
      labelOf(PROGRAMS, a.program),
      labelOf(ROUNDS, a.round),
      a.province,
      a.phone_no,
      a.created_at,
      STAGE_LABEL[stages.get(a.application_no) ?? 'SUBMITTED'],
    ]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `applicants-${this.store.settings().academic_year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
