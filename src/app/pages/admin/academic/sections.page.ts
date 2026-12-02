import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService, type SectionView } from '../../../core/academic/academic.service';
import { SECTION_STATUS_LABEL } from '../../../core/academic/master';
import type { SectionStatus } from '../../../core/academic/models';
import { homeRoomId, openSections, sectionCode, termRow } from '../../../core/academic/ops';
import { downloadCsv, uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { TermSelectComponent } from './shared';

const PAGE = 50;

@Component({
  selector: 'app-sections-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="เปิดรายวิชา (COURSE_SECTION)" description="เปิดรายวิชาตามหลักสูตรให้แต่ละห้องเรียนในภาคเรียน · รหัส Section = รหัสวิชา-ปี-ภาค-ระดับ-ห้อง">
      <app-term-select />
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <button hlmBtn variant="outline" size="sm" (click)="openAdd()"><ng-icon name="lucidePlus" /> เปิดรายวิชาเพิ่ม</button>
      <button hlmBtn size="sm" (click)="autoOpen()"><ng-icon name="lucideWandSparkles" /> เปิดรายวิชาตามหลักสูตร</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <app-stat-card label="รายวิชาที่เปิด (Section)" [value]="stats().open" icon="lucideBookCopy" [hint]="'ยกเลิก ' + stats().cancelled + ' · ปิด ' + stats().closed" />
      <app-stat-card label="ห้องเรียนที่มีรายวิชา" [value]="ac.classGroups().length" icon="lucideDoorOpen" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="ยังไม่มีครูผู้สอน" [value]="stats().noTeacher" icon="lucideUserX" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="ยังไม่มีนักเรียน" [value]="stats().noStudent" icon="lucideUsers" iconClass="bg-red-100 text-red-700" />
      <app-stat-card label="จัดตารางยังไม่ครบ" [value]="stats().unscheduled" icon="lucideCalendarClock" iconClass="bg-violet-100 text-violet-700" />
    </div>

    @if (!ac.sections().length) {
      <div hlmAlert class="mb-4">
        <ng-icon name="lucideInfo" />
        <h4 hlmAlertTitle>ภาคเรียนนี้ยังไม่ได้เปิดรายวิชา</h4>
        <p hlmAlertDescription>กด "เปิดรายวิชาตามหลักสูตร" เพื่อเปิดทุกรายวิชาของหลักสูตรที่ใช้งานให้ทุกห้องเรียนโดยอัตโนมัติ</p>
      </div>
    }

    <div class="mb-4 flex flex-wrap items-center gap-2">
      <input hlmInput class="h-8 w-56" placeholder="ค้นหารหัส / ชื่อวิชา / ครู" [ngModel]="q()" (ngModelChange)="q.set($event); page.set(1)" />
      <hlm-native-select size="sm" [ngModel]="classId()" (ngModelChange)="classId.set($event); page.set(1)">
        <option hlmNativeSelectOption value="">ทุกห้องเรียน</option>
        @for (c of ac.classGroups(); track c.classroom_id) {
          <option hlmNativeSelectOption [value]="c.classroom_id">{{ c.classroom_code }}</option>
        }
      </hlm-native-select>
      <hlm-native-select size="sm" [ngModel]="status()" (ngModelChange)="status.set($event); page.set(1)">
        <option hlmNativeSelectOption value="">ทุกสถานะ</option>
        @for (s of statuses; track s[0]) {
          <option hlmNativeSelectOption [value]="s[0]">{{ s[1] }}</option>
        }
      </hlm-native-select>
      <span class="text-muted-foreground ml-auto text-sm">{{ filtered().length }} รายการ</span>
    </div>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>รหัส Section</th>
                <th hlmTh>รายวิชา</th>
                <th hlmTh>ห้อง</th>
                <th hlmTh>ครูผู้สอน</th>
                <th hlmTh class="text-right">นักเรียน</th>
                <th hlmTh class="text-right">คาบในตาราง</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (s of paged(); track s.section_id) {
                <tr hlmTr [class.opacity-50]="s.status === 'CANCELLED'">
                  <td hlmTd class="font-mono text-xs">{{ s.section_code }}</td>
                  <td hlmTd>
                    <span class="font-mono">{{ s.subjectCode }}</span> {{ s.subjectName }}
                    <span class="text-muted-foreground block text-xs">{{ s.subject?.credit ? s.subject?.credit + ' นก.' : s.hours + ' ชม./สัปดาห์' }}</span>
                  </td>
                  <td hlmTd>{{ s.classCode }}</td>
                  <td hlmTd>
                    @if (s.teacherId) {
                      {{ s.teacherName }}
                    } @else {
                      <a class="text-amber-700 hover:underline" routerLink="/admin/academic/teachers">ยังไม่กำหนด</a>
                    }
                  </td>
                  <td hlmTd class="text-right tabular-nums" [class.text-red-600]="s.students > s.max_student">{{ s.students }}/{{ s.max_student }}</td>
                  <td hlmTd class="text-right tabular-nums" [class.text-amber-700]="s.scheduled < s.hours">{{ s.scheduled }}/{{ s.hours }}</td>
                  <td hlmTd>
                    <span hlmBadge [variant]="s.status === 'OPEN' ? 'default' : s.status === 'CLOSED' ? 'secondary' : 'destructive'">{{ statusLabel[s.status] }}</span>
                  </td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    @if (s.status === 'CANCELLED') {
                      <button hlmBtn variant="ghost" size="sm" (click)="setStatus(s, 'OPEN')"><ng-icon name="lucideUndo2" /> เปิดใหม่</button>
                      @if (!inUse(s)) {
                        <button hlmBtn variant="ghost" size="sm" (click)="remove(s)"><ng-icon name="lucideTrash2" /></button>
                      }
                    } @else {
                      @if (s.status === 'OPEN') {
                        <button hlmBtn variant="ghost" size="sm" (click)="setStatus(s, 'CLOSED')" title="ปิดรายวิชา"><ng-icon name="lucideLock" /></button>
                      } @else {
                        <button hlmBtn variant="ghost" size="sm" (click)="setStatus(s, 'OPEN')" title="เปิดรายวิชา"><ng-icon name="lucideLockOpen" /></button>
                      }
                      <button hlmBtn variant="ghost" size="sm" (click)="setStatus(s, 'CANCELLED')" title="ยกเลิก"><ng-icon name="lucideCircleX" /></button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="8" class="text-muted-foreground py-8 text-center">ไม่พบรายวิชา</td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (pages() > 1) {
          <div class="mt-3 flex items-center justify-end gap-2 text-sm">
            <button hlmBtn variant="outline" size="sm" [disabled]="page() === 1" (click)="page.set(page() - 1)"><ng-icon name="lucideChevronLeft" /></button>
            <span class="tabular-nums">หน้า {{ page() }} / {{ pages() }}</span>
            <button hlmBtn variant="outline" size="sm" [disabled]="page() === pages()" (click)="page.set(page() + 1)"><ng-icon name="lucideChevronRight" /></button>
          </div>
        }
      </div>
    </section>

    <section hlmCard class="mt-6">
      <div hlmCardHeader><h3 hlmCardTitle>ขั้นตอนถัดไป</h3></div>
      <div hlmCardContent class="flex flex-wrap gap-2">
        <a hlmBtn variant="outline" size="sm" routerLink="/admin/academic/teachers"><ng-icon name="lucideUserCog" /> จัดครูผู้สอน</a>
        <a hlmBtn variant="outline" size="sm" routerLink="/admin/academic/enrollments"><ng-icon name="lucideUserPlus" /> จัดนักเรียนเข้ารายวิชา</a>
        <a hlmBtn variant="outline" size="sm" routerLink="/admin/academic/schedule"><ng-icon name="lucideCalendarDays" /> จัดตารางเรียน</a>
      </div>
    </section>

    <hlm-dialog [state]="addOpen() ? 'open' : 'closed'" (closed)="addOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>เปิดรายวิชาเพิ่ม · ภาคเรียนที่ {{ ac.termText() }}</h3>
          <p hlmDialogDescription>เลือกระดับชั้น รายวิชา และห้องเรียนที่ต้องการเปิด</p>
        </hlm-dialog-header>
        <div class="grid gap-3">
          <app-field label="ระดับชั้น" [required]="true">
            <hlm-native-select [ngModel]="addLevel()" (ngModelChange)="addLevel.set($event); addSubject.set(''); addClasses.set([])">
              @for (l of levels(); track l.level_code) {
                <option hlmNativeSelectOption [value]="l.level_code">{{ l.full_name_th }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="รายวิชา" [required]="true">
            <hlm-native-select [ngModel]="addSubject()" (ngModelChange)="addSubject.set($event)">
              <option hlmNativeSelectOption value="">- เลือกรายวิชา -</option>
              @for (s of levelSubjects(); track s.subject_id) {
                <option hlmNativeSelectOption [value]="s.subject_id">{{ s.subject_code }} {{ s.subject_name }} ({{ s.hours_per_week }} ชม.)</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ห้องเรียน" [required]="true">
            <div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
              @for (c of levelClasses(); track c.classroom_id) {
                <label class="flex items-center gap-2 rounded-md border p-2 text-sm" [class.opacity-50]="c.exists">
                  <hlm-checkbox [checked]="addClasses().includes(c.classroom_id)" [disabled]="c.exists" (checkedChange)="toggleClass(c.classroom_id, $event)" />
                  {{ c.classroom_code }}
                </label>
              }
            </div>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="addOpen.set(false)">ยกเลิก</button>
          <button hlmBtn [disabled]="!addSubject() || !addClasses().length" (click)="saveAdd()">เปิด {{ addClasses().length }} Section</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SectionsPage {
  protected readonly ac = inject(AcademicService);
  protected readonly statusLabel = SECTION_STATUS_LABEL;
  protected readonly statuses = Object.entries(SECTION_STATUS_LABEL) as [SectionStatus, string][];
  protected readonly q = signal('');
  protected readonly classId = signal('');
  protected readonly status = signal('');
  protected readonly page = signal(1);
  protected readonly addOpen = signal(false);
  protected readonly addLevel = signal('M1');
  protected readonly addSubject = signal('');
  protected readonly addClasses = signal<string[]>([]);

  protected readonly levels = computed(() => this.ac.reg.db().mGradeLevel.filter((l) => l.stage !== 'KINDERGARTEN'));

  protected readonly stats = computed(() => {
    const rows = this.ac.sections();
    const live = rows.filter((s) => s.status !== 'CANCELLED');
    return {
      open: rows.filter((s) => s.status === 'OPEN').length,
      closed: rows.filter((s) => s.status === 'CLOSED').length,
      cancelled: rows.filter((s) => s.status === 'CANCELLED').length,
      noTeacher: live.filter((s) => !s.teacherId).length,
      noStudent: live.filter((s) => !s.students).length,
      unscheduled: live.filter((s) => s.scheduled < s.hours).length,
    };
  });

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.ac
      .sections()
      .filter(
        (s) =>
          (!this.classId() || s.classroom_id === this.classId()) &&
          (!this.status() || s.status === this.status()) &&
          (!q || s.subjectCode.toLowerCase().includes(q) || s.subjectName.toLowerCase().includes(q) || s.teacherName.toLowerCase().includes(q) || s.section_code.toLowerCase().includes(q)),
      );
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE)));
  protected readonly paged = computed(() => this.filtered().slice((this.page() - 1) * PAGE, this.page() * PAGE));

  protected readonly levelSubjects = computed(() => {
    const active = new Set(this.ac.db().curricula.filter((c) => c.status === 'ACTIVE').map((c) => c.curriculum_id));
    const sem = this.ac.term()?.semester ?? 1;
    return this.ac
      .db()
      .subjects.filter((s) => s.level_code === this.addLevel() && s.status === 'ACTIVE' && active.has(s.curriculum_id) && (s.semester === 0 || s.semester === sem));
  });

  protected readonly levelClasses = computed(() => {
    const subject = this.addSubject();
    const existing = new Set(this.ac.sections().filter((s) => s.subject_id === subject).map((s) => s.classroom_id));
    return this.ac
      .reg.db()
      .classrooms.filter((c) => c.level_code === this.addLevel())
      .map((c) => ({ ...c, exists: existing.has(c.classroom_id) }));
  });

  protected inUse(s: SectionView): boolean {
    const db = this.ac.db();
    return s.students > 0 || db.lessons.some((l) => l.section_id === s.section_id) || db.assessments.some((a) => a.section_id === s.section_id);
  }

  protected async autoOpen(): Promise<void> {
    const termId = this.ac.termId();
    const reg = this.ac.reg.db();
    const created = await this.ac.store.mutate(['sections'], (db) => openSections(db, reg, termId, this.ac.now()));
    if (created) toast.success(`เปิดรายวิชาใหม่ ${created} Section (รายวิชาที่เปิดแล้วจะไม่ถูกสร้างซ้ำ)`);
    else toast.info('เปิดครบทุกรายวิชาตามหลักสูตรแล้ว ไม่มี Section ใหม่');
  }

  protected openAdd(): void {
    this.addSubject.set('');
    this.addClasses.set([]);
    this.addOpen.set(true);
  }

  protected toggleClass(id: string, on: boolean): void {
    this.addClasses.update((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
  }

  protected async saveAdd(): Promise<void> {
    const reg = this.ac.reg.db();
    const term = termRow(reg, this.ac.termId());
    const subject = this.ac.subjects().get(this.addSubject());
    if (!term || !subject) return;
    const ids = this.addClasses();
    const now = this.ac.now();
    await this.ac.store.mutate(['sections'], (db) => {
      for (const id of ids) {
        const room = reg.classrooms.find((c) => c.classroom_id === id);
        if (!room) continue;
        db.sections.push({
          section_id: uid('CS'),
          section_code: sectionCode(subject.subject_code, term, room.level_code, room.room_no),
          semester_id: term.academic_year_id,
          academic_year: term.academic_year,
          semester_no: term.semester,
          subject_id: subject.subject_id,
          classroom_id: id,
          level_code: room.level_code,
          room_id: homeRoomId(db, id),
          max_student: room.max_student,
          status: 'OPEN',
          created_at: now,
        });
      }
    });
    this.addOpen.set(false);
    toast.success(`เปิด ${subject.subject_code} ให้ ${ids.length} ห้องแล้ว`);
  }

  protected async setStatus(s: SectionView, status: SectionStatus): Promise<void> {
    if (status === 'CANCELLED' && !confirm(`ยกเลิกรายวิชา ${s.subjectCode} ห้อง ${s.classCode}? คาบในตารางเรียนจะถูกยกเลิกด้วย`)) return;
    await this.ac.store.mutate(['sections', 'schedules'], (db) => {
      const row = db.sections.find((x) => x.section_id === s.section_id);
      if (row) row.status = status;
      if (status === 'CANCELLED') {
        for (const e of db.schedules) if (e.section_id === s.section_id) e.status = 'INACTIVE';
      }
    });
    toast.success(`${s.subjectCode} ห้อง ${s.classCode}: ${SECTION_STATUS_LABEL[status]}`);
  }

  protected async remove(s: SectionView): Promise<void> {
    if (!confirm(`ลบ Section ${s.section_code}?`)) return;
    await this.ac.store.mutate(['sections', 'courseTeachers', 'schedules'], (db) => {
      db.sections = db.sections.filter((x) => x.section_id !== s.section_id);
      db.courseTeachers = db.courseTeachers.filter((x) => x.section_id !== s.section_id);
      db.schedules = db.schedules.filter((x) => x.section_id !== s.section_id);
    });
    toast.success('ลบ Section แล้ว');
  }

  protected exportCsv(): void {
    downloadCsv(`sections-${this.ac.termId()}.csv`, [
      ['section_code', 'รหัสวิชา', 'ชื่อวิชา', 'ห้อง', 'ครูผู้สอน', 'นักเรียน', 'รับได้', 'ชม./สัปดาห์', 'คาบในตาราง', 'สถานะ'],
      ...this.filtered().map((s) => [s.section_code, s.subjectCode, s.subjectName, s.classCode, s.teacherName, s.students, s.max_student, s.hours, s.scheduled, SECTION_STATUS_LABEL[s.status]]),
    ]);
  }
}
