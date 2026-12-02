import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { labelOf, PROGRAMS, STUDENT_STATUS_LABEL } from '../../core/master-data';
import type { StudentStatusCode } from '../../core/models';
import { RegistryService } from '../../core/registry.service';
import { downloadCsv } from '../../core/utils';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

const PAGE_SIZE = 25;

@Component({
  selector: 'app-students-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ข้อมูลนักเรียน (ST_STUDENT)" [description]="'นักเรียนทั้งหมด ' + reg.studentRows().length + ' คน · แสดง ' + filtered().length + ' คน'">
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()">
        <ng-icon name="lucideDownload" /> Export CSV
      </button>
      <a hlmBtn size="sm" routerLink="/admin/students/new">
        <ng-icon name="lucideUserPlus" /> เพิ่มนักเรียน / รับย้ายเข้า
      </a>
    </app-page-header>

    <div class="mb-4 flex flex-wrap gap-2">
      <button hlmBtn size="sm" [variant]="status() === '' ? 'default' : 'outline'" (click)="status.set('')">
        ทั้งหมด <span class="tabular-nums opacity-70">{{ reg.studentRows().length }}</span>
      </button>
      @for (s of statusCounts(); track s.code) {
        <button hlmBtn size="sm" [variant]="status() === s.code ? 'default' : 'outline'" (click)="status.set(s.code)">
          {{ s.label }} <span class="tabular-nums opacity-70">{{ s.count }}</span>
        </button>
      }
    </div>

    <div hlmCard>
      <div hlmCardContent class="grid gap-3 md:grid-cols-5">
        <input hlmInput class="md:col-span-2" placeholder="ค้นหา ชื่อ / รหัสนักเรียน / เลขประชาชน / ชื่ออังกฤษ" [ngModel]="q()" (ngModelChange)="q.set($event)" />
        <hlm-native-select [ngModel]="level()" (ngModelChange)="level.set($event); room.set('')">
          <option hlmNativeSelectOption value="">ทุกระดับชั้น</option>
          @for (l of reg.db().mGradeLevel; track l.level_code) {
            <option hlmNativeSelectOption [value]="l.level_code">{{ l.full_name_th }}</option>
          }
        </hlm-native-select>
        <hlm-native-select [ngModel]="room()" (ngModelChange)="room.set($event)">
          <option hlmNativeSelectOption value="">ทุกห้องเรียน</option>
          @for (r of rooms(); track r.classroom_id) {
            <option hlmNativeSelectOption [value]="r.classroom_id">{{ r.classroom_code }}</option>
          }
        </hlm-native-select>
        <hlm-native-select [ngModel]="gender()" (ngModelChange)="gender.set($event)">
          <option hlmNativeSelectOption value="">ทุกเพศ</option>
          <option hlmNativeSelectOption value="M">ชาย</option>
          <option hlmNativeSelectOption value="F">หญิง</option>
        </hlm-native-select>
      </div>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขประจำตัว</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>เลขประชาชน</th>
                <th hlmTh>ชั้น / ห้อง</th>
                <th hlmTh class="text-right">เลขที่</th>
                <th hlmTh>แผนการเรียน</th>
                <th hlmTh>ครูประจำชั้น</th>
                <th hlmTh>วันที่เข้าเรียน</th>
                <th hlmTh>สถานะ</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (s of paged(); track s.student_id) {
                <tr hlmTr class="cursor-pointer" (click)="open(s.student_id)">
                  <td hlmTd>
                    <span class="font-mono">{{ s.student_id }}</span>
                    <span class="text-muted-foreground block text-xs">รหัส {{ s.student_code }}</span>
                  </td>
                  <td hlmTd>
                    {{ s.name }}
                    <span class="text-muted-foreground block text-xs">{{ s.first_name_en }} {{ s.last_name_en }}</span>
                  </td>
                  <td hlmTd class="text-xs">{{ s.citizen_id | citizenId }}</td>
                  <td hlmTd>
                    {{ s.roomCode }}
                    @if (s.placement?.year; as y) {
                      <span class="text-muted-foreground block text-xs">ปี {{ y.academic_year }}</span>
                    }
                  </td>
                  <td hlmTd class="text-right tabular-nums">{{ s.studentNo ?? '-' }}</td>
                  <td hlmTd class="text-xs">{{ s.placement ? (s.placement.room.program | label: 'program') : '-' }}</td>
                  <td hlmTd class="text-xs">{{ s.teacher }}</td>
                  <td hlmTd class="text-xs">{{ s.admission_date | thaiDate }}</td>
                  <td hlmTd><app-status-badge kind="student" [value]="s.current_status" /></td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="9" class="text-muted-foreground py-8 text-center">ไม่พบนักเรียน</td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (pages() > 1) {
          <div class="mt-4 flex items-center justify-between text-sm">
            <span class="text-muted-foreground">หน้า {{ page() + 1 }} / {{ pages() }}</span>
            <div class="flex gap-2">
              <button hlmBtn variant="outline" size="sm" [disabled]="page() === 0" (click)="page.set(page() - 1)">
                <ng-icon name="lucideChevronLeft" /> ก่อนหน้า
              </button>
              <button hlmBtn variant="outline" size="sm" [disabled]="page() >= pages() - 1" (click)="page.set(page() + 1)">
                ถัดไป <ng-icon name="lucideChevronRight" />
              </button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class StudentsPage {
  protected readonly reg = inject(RegistryService);
  private readonly router = inject(Router);
  protected readonly q = signal('');
  protected readonly level = signal('');
  protected readonly room = signal('');
  protected readonly gender = signal('');
  protected readonly status = signal<StudentStatusCode | ''>('');
  protected readonly page = signal(0);

  constructor() {
    effect(() => {
      this.q();
      this.level();
      this.room();
      this.gender();
      this.status();
      this.page.set(0);
    });
  }

  protected readonly statusCounts = computed(() => {
    const rows = this.reg.studentRows();
    return (Object.entries(STUDENT_STATUS_LABEL) as [StudentStatusCode, string][])
      .map(([code, label]) => ({ code, label, count: rows.filter((r) => r.current_status === code).length }))
      .filter((s) => s.count > 0);
  });

  protected readonly rooms = computed(() =>
    this.reg.db().classrooms.filter((r) => !this.level() || r.level_code === this.level()),
  );

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    const levelSeq = new Map(this.reg.db().mGradeLevel.map((l) => [l.level_code, l.seq]));
    return this.reg
      .studentRows()
      .filter(
        (s) =>
          (!q ||
            `${s.student_id} ${s.student_code} ${s.first_name_th} ${s.last_name_th} ${s.first_name_en} ${s.last_name_en} ${s.citizen_id}`
              .toLowerCase()
              .includes(q)) &&
          (!this.level() || s.levelCode === this.level()) &&
          (!this.room() || s.placement?.room.classroom_id === this.room()) &&
          (!this.gender() || s.gender === this.gender()) &&
          (!this.status() || s.current_status === this.status()),
      )
      .sort(
        (a, b) =>
          (levelSeq.get(a.levelCode) ?? 99) - (levelSeq.get(b.levelCode) ?? 99) ||
          a.roomCode.localeCompare(b.roomCode) ||
          (a.studentNo ?? 0) - (b.studentNo ?? 0),
      );
  });
  protected readonly pages = computed(() => Math.ceil(this.filtered().length / PAGE_SIZE));
  protected readonly paged = computed(() => this.filtered().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE));

  protected open(id: string): void {
    this.router.navigate(['/admin/students', id]);
  }

  protected exportCsv(): void {
    const header = ['เลขประจำตัว', 'รหัสนักเรียน', 'เลขประชาชน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ชื่ออังกฤษ', 'เพศ', 'วันเกิด', 'ชั้น', 'ห้อง', 'เลขที่', 'แผนการเรียน', 'วันที่เข้าเรียน', 'สถานะ'];
    const rows = this.filtered().map((s) => [
      s.student_id,
      s.student_code,
      `'${s.citizen_id}`,
      this.reg.prefixName(s.prefix_code),
      s.first_name_th,
      s.last_name_th,
      `${s.first_name_en} ${s.last_name_en}`,
      s.gender === 'M' ? 'ชาย' : 'หญิง',
      s.birth_date,
      this.reg.levelName(s.levelCode),
      s.roomCode,
      s.studentNo,
      s.placement ? labelOf(PROGRAMS, s.placement.room.program) : '',
      s.admission_date,
      STUDENT_STATUS_LABEL[s.current_status],
    ]);
    downloadCsv(`students-${this.reg.currentYear()}.csv`, [header, ...rows]);
  }
}
