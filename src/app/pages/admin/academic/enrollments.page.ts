import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { classYearId, syncCourseStudents } from '../../../core/academic/ops';
import { isStudying } from '../../../core/registry-ops';
import { downloadCsv, uid } from '../../../core/utils';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { SectionPickerComponent, sectionSelection, TermSelectComponent } from './shared';

@Component({
  selector: 'app-enrollments-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatCardComponent, TermSelectComponent, SectionPickerComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="จัดนักเรียนเข้ารายวิชา (COURSE_STUDENT)" description="ดึงรายชื่อจากห้องเรียน (ST_STUDENT_CLASS) เข้าทุกรายวิชาของห้อง หรือเพิ่ม/ถอนรายบุคคล">
      <app-term-select />
      <button hlmBtn size="sm" (click)="syncAll()"><ng-icon name="lucideRefreshCw" /> ซิงค์รายชื่อทั้งภาคเรียน</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="การลงทะเบียน (คน-วิชา)" [value]="stats().enrolled" icon="lucideClipboardList" />
      <app-stat-card label="Section ที่ยังไม่มีนักเรียน" [value]="stats().empty" icon="lucideUsers" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="Section ที่เกินจำนวนรับ" [value]="stats().over" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" />
      <app-stat-card label="ถอนรายวิชา / ออกระหว่างภาค" [value]="stats().dropped" icon="lucideUserMinus" iconClass="bg-slate-100 text-slate-700" />
    </div>

    <section hlmCard>
      <div hlmCardHeader>
        <h3 hlmCardTitle>รายชื่อนักเรียนในรายวิชา</h3>
        <p hlmCardDescription>
          @if (section(); as s) {
            {{ s.section_code }} · ครู {{ s.teacherName }} · {{ roster().length }}/{{ s.max_student }} คน
          }
        </p>
      </div>
      <div hlmCardContent class="flex flex-wrap items-center gap-2">
        <app-section-picker [(value)]="selected" />
        <div class="ml-auto flex flex-wrap gap-2">
          <label class="flex items-center gap-2 text-sm"><hlm-checkbox [checked]="showDropped()" (checkedChange)="showDropped.set($event)" /> แสดงผู้ถอน</label>
          <button hlmBtn variant="outline" size="sm" [disabled]="!selected()" (click)="syncOne()"><ng-icon name="lucideRefreshCw" /> ซิงค์รายวิชานี้</button>
          <button hlmBtn variant="outline" size="sm" [disabled]="!selected()" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
          <button hlmBtn size="sm" [disabled]="!selected()" (click)="openAdd()"><ng-icon name="lucideUserPlus" /> เพิ่มนักเรียน</button>
        </div>
      </div>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh class="w-14 text-right">ลำดับ</th>
                <th hlmTh>เลขประจำตัว</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>ห้องเรียนหลัก</th>
                <th hlmTh>วันที่ลงทะเบียน</th>
                <th hlmTh>สถานะ</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of visible(); track r.course_student_id; let i = $index) {
                <tr hlmTr [class.opacity-50]="r.status === 'DROPPED'">
                  <td hlmTd class="text-right tabular-nums">{{ i + 1 }}</td>
                  <td hlmTd><a class="font-mono hover:underline" [routerLink]="['/admin/students', r.student_id]">{{ r.student_id }}</a></td>
                  <td hlmTd>{{ r.name }}</td>
                  <td hlmTd>
                    {{ r.classCode }}
                    @if (r.guest) {
                      <span hlmBadge variant="outline" class="ml-1">ต่างห้อง</span>
                    }
                  </td>
                  <td hlmTd class="text-xs">{{ r.enrollment_date | thaiDate }}</td>
                  <td hlmTd>
                    @if (r.status === 'ENROLLED') {
                      <span hlmBadge>ลงทะเบียน</span>
                    } @else {
                      <span hlmBadge variant="secondary">ถอนแล้ว</span>
                    }
                  </td>
                  <td hlmTd class="text-right">
                    @if (r.status === 'ENROLLED') {
                      <button hlmBtn variant="ghost" size="sm" (click)="setStatus(r.course_student_id, 'DROPPED')"><ng-icon name="lucideUserMinus" /> ถอน</button>
                    } @else {
                      <button hlmBtn variant="ghost" size="sm" (click)="setStatus(r.course_student_id, 'ENROLLED')"><ng-icon name="lucideUndo2" /> คืนสถานะ</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ยังไม่มีนักเรียนในรายวิชานี้ — กด "ซิงค์รายวิชานี้" เพื่อดึงรายชื่อจากห้องเรียน</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="addOpen() ? 'open' : 'closed'" (closed)="addOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>เพิ่มนักเรียนเข้ารายวิชา</h3>
          <p hlmDialogDescription>{{ ac.sectionLabel(selected()) }} · เลือกนักเรียนที่กำลังศึกษา (เช่น เรียนข้ามห้อง/เรียนซ่อม)</p>
        </hlm-dialog-header>
        <input hlmInput placeholder="ค้นหาเลขประจำตัว / ชื่อ / ห้อง" [ngModel]="search()" (ngModelChange)="search.set($event)" />
        <div class="max-h-[45vh] space-y-1 overflow-y-auto">
          @for (c of candidates(); track c.student_id) {
            <label class="hover:bg-muted flex items-center gap-3 rounded-md border p-2 text-sm">
              <hlm-checkbox [checked]="picked().includes(c.student_id)" (checkedChange)="togglePick(c.student_id, $event)" />
              <span class="font-mono text-xs">{{ c.student_id }}</span>
              <span class="flex-1">{{ c.name }}</span>
              <span class="text-muted-foreground text-xs">{{ c.roomCode }}</span>
            </label>
          } @empty {
            <p class="text-muted-foreground py-6 text-center text-sm">ไม่พบนักเรียน</p>
          }
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="addOpen.set(false)">ยกเลิก</button>
          <button hlmBtn [disabled]="!picked().length" (click)="saveAdd()">เพิ่ม {{ picked().length }} คน</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class EnrollmentsPage {
  protected readonly ac = inject(AcademicService);
  readonly sectionParam = input<string | undefined>(undefined, { alias: 'section' });
  protected readonly selected = sectionSelection(this.ac, this.sectionParam);
  protected readonly showDropped = signal(false);
  protected readonly addOpen = signal(false);
  protected readonly search = signal('');
  protected readonly picked = signal<string[]>([]);

  protected readonly section = computed(() => this.ac.sectionById().get(this.selected()));

  private readonly classOf = computed(() => {
    const reg = this.ac.reg.db();
    const term = this.ac.term();
    const yearId = term ? classYearId(reg, term) : '';
    return new Map(reg.studentClasses.filter((c) => c.academic_year_id === yearId && !c.leave_date).map((c) => [c.student_id, c]));
  });

  protected readonly stats = computed(() => {
    const ids = new Set(this.ac.sections().map((s) => s.section_id));
    const rows = this.ac.db().courseStudents.filter((c) => ids.has(c.section_id));
    const live = this.ac.openSections();
    return {
      enrolled: rows.filter((r) => r.status === 'ENROLLED').length,
      dropped: rows.filter((r) => r.status === 'DROPPED').length,
      empty: live.filter((s) => !s.students).length,
      over: live.filter((s) => s.students > s.max_student).length,
    };
  });

  protected readonly roster = computed(() => {
    const s = this.section();
    if (!s) return [];
    const names = this.ac.studentNames();
    const classOf = this.classOf();
    return this.ac
      .db()
      .courseStudents.filter((c) => c.section_id === s.section_id)
      .map((c) => {
        const placement = classOf.get(c.student_id);
        return {
          ...c,
          name: names.get(c.student_id) ?? c.student_id,
          classCode: this.ac.reg.roomCode(placement?.classroom_id),
          guest: placement?.classroom_id !== s.classroom_id,
          no: placement?.student_no ?? 999,
        };
      })
      .sort((a, b) => Number(a.guest) - Number(b.guest) || a.no - b.no || a.student_id.localeCompare(b.student_id));
  });

  protected readonly visible = computed(() => this.roster().filter((r) => this.showDropped() || r.status === 'ENROLLED'));

  protected readonly candidates = computed(() => {
    const q = this.search().trim().toLowerCase();
    const inSection = new Set(this.roster().filter((r) => r.status === 'ENROLLED').map((r) => r.student_id));
    const classOf = this.classOf();
    return this.ac.reg
      .studentRows()
      .filter((s) => isStudying(s.current_status) && classOf.has(s.student_id) && !inSection.has(s.student_id))
      .map((s) => ({ ...s, roomCode: this.ac.reg.roomCode(classOf.get(s.student_id)?.classroom_id) }))
      .filter((s) => !q || s.student_id.includes(q) || s.name.toLowerCase().includes(q) || s.roomCode.includes(q))
      .slice(0, 100);
  });

  protected async syncAll(): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const r = await this.ac.store.mutate(['courseStudents'], (db) => syncCourseStudents(db, reg, termId));
    toast.success(`ซิงค์แล้ว: เพิ่ม ${r.added} รายการ · ถอน ${r.dropped} รายการ (นักเรียนที่ย้ายออก/ไม่มีห้อง)`);
  }

  protected async syncOne(): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const id = this.selected();
    const r = await this.ac.store.mutate(['courseStudents'], (db) => syncCourseStudents(db, reg, termId, [id]));
    toast.success(`ซิงค์รายวิชาแล้ว: เพิ่ม ${r.added} · ถอน ${r.dropped}`);
  }

  protected async setStatus(id: string, status: 'ENROLLED' | 'DROPPED'): Promise<void> {
    await this.ac.store.mutate(['courseStudents'], (db) => {
      const row = db.courseStudents.find((c) => c.course_student_id === id);
      if (row) row.status = status;
    });
    toast.success(status === 'DROPPED' ? 'ถอนรายวิชาแล้ว' : 'คืนสถานะลงทะเบียนแล้ว');
  }

  protected openAdd(): void {
    this.picked.set([]);
    this.search.set('');
    this.addOpen.set(true);
  }

  protected togglePick(id: string, on: boolean): void {
    this.picked.update((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
  }

  protected async saveAdd(): Promise<void> {
    const s = this.section();
    const ids = this.picked();
    if (!s || !ids.length) return;
    const start = this.ac.term()?.start_date ?? this.ac.today;
    const date = this.ac.today > start ? this.ac.today : start;
    if (s.students + ids.length > s.max_student && !confirm(`จำนวนนักเรียนจะเกินที่รับได้ (${s.max_student} คน) ต้องการเพิ่มต่อหรือไม่?`)) return;
    await this.ac.store.mutate(['courseStudents'], (db) => {
      for (const sid of ids) {
        const row = db.courseStudents.find((c) => c.section_id === s.section_id && c.student_id === sid);
        if (row) row.status = 'ENROLLED';
        else db.courseStudents.push({ course_student_id: uid('CE'), section_id: s.section_id, student_id: sid, enrollment_date: date, status: 'ENROLLED' });
      }
    });
    this.addOpen.set(false);
    toast.success(`เพิ่มนักเรียน ${ids.length} คนแล้ว`);
  }

  protected exportCsv(): void {
    const s = this.section();
    if (!s) return;
    downloadCsv(`roster-${s.section_code}.csv`, [
      ['ลำดับ', 'เลขประจำตัว', 'ชื่อ-นามสกุล', 'ห้องเรียนหลัก', 'วันที่ลงทะเบียน', 'สถานะ'],
      ...this.visible().map((r, i) => [i + 1, r.student_id, r.name, r.classCode, r.enrollment_date, r.status]),
    ]);
  }
}
