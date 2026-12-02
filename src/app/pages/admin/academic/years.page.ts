import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { AdmissionStore } from '../../../core/admission-store';
import type { StAcademicYear } from '../../../core/models';
import { addAcademicYear, setCurrentYear } from '../../../core/registry-ops';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';

function weeksBetween(start: string, end: string): number {
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / (7 * 86_400_000));
}

@Component({
  selector: 'app-academic-years-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, StatCardComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      [title]="tab() === 'years' ? 'ปีการศึกษา (ACADEMIC_YEAR)' : 'ภาคเรียน (SEMESTER)'"
      description="ใช้ร่วมกับระบบทะเบียน (ST_ACADEMIC_YEAR) · ภาคเรียนปัจจุบันเป็นค่าเริ่มต้นของทุกหน้าในระบบการเรียนการสอน"
    >
      <button hlmBtn size="sm" (click)="openAdd()"><ng-icon name="lucidePlus" /> เพิ่มปีการศึกษา</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="ปีการศึกษาในระบบ" [value]="years().length" icon="lucideCalendarRange" />
      <app-stat-card label="ภาคเรียนทั้งหมด" [value]="ac.terms().length" icon="lucideCalendarDays" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card
        label="ภาคเรียนปัจจุบัน"
        [value]="current()?.semester ?? 0"
        icon="lucideCalendarCheck"
        iconClass="bg-emerald-100 text-emerald-700"
        [hint]="'ปีการศึกษา ' + (current()?.academic_year ?? '-')"
      />
      <app-stat-card label="สัปดาห์ที่ของภาคเรียน" [value]="currentWeek()" icon="lucideTimer" iconClass="bg-amber-100 text-amber-700" [hint]="'ณ วันที่ ' + (ac.today | thaiDate)" />
    </div>

    <hlm-tabs [tab]="tab()">
      <hlm-tabs-list>
        <button hlmTabsTrigger="years">ปีการศึกษา</button>
        <button hlmTabsTrigger="semesters">ภาคเรียน</button>
      </hlm-tabs-list>

      <div hlmTabsContent="years">
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ปีการศึกษา</th>
                    <th hlmTh>วันเริ่มต้น</th>
                    <th hlmTh>วันสิ้นสุด</th>
                    <th hlmTh class="text-right">ภาคเรียน</th>
                    <th hlmTh class="text-right">นักเรียนในห้องเรียน</th>
                    <th hlmTh class="text-right">รายวิชาที่เปิด</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (y of years(); track y.year) {
                    <tr hlmTr>
                      <td hlmTd class="font-semibold">{{ y.year }}</td>
                      <td hlmTd>{{ y.start | thaiDate }}</td>
                      <td hlmTd>{{ y.end | thaiDate }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ y.terms }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ y.students }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ y.sections }}</td>
                      <td hlmTd>
                        @if (y.current) {
                          <span hlmBadge>ปีการศึกษาปัจจุบัน</span>
                        } @else if (y.end < ac.today) {
                          <span hlmBadge variant="secondary">สิ้นสุดแล้ว</span>
                        } @else {
                          <span hlmBadge variant="outline">ยังไม่เริ่ม</span>
                        }
                      </td>
                      <td hlmTd class="text-right">
                        @if (!y.used) {
                          <button hlmBtn variant="ghost" size="sm" (click)="removeYear(y.year)"><ng-icon name="lucideTrash2" /> ลบ</button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="semesters">
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>semester_id</th>
                    <th hlmTh>ปีการศึกษา</th>
                    <th hlmTh>ภาคเรียนที่</th>
                    <th hlmTh>วันเปิดภาค</th>
                    <th hlmTh>วันปิดภาค</th>
                    <th hlmTh class="text-right">สัปดาห์</th>
                    <th hlmTh class="text-right">รายวิชา</th>
                    <th hlmTh class="text-right">คาบที่สอนแล้ว</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (t of semesters(); track t.academic_year_id) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono text-xs">{{ t.academic_year_id }}</td>
                      <td hlmTd>{{ t.academic_year }}</td>
                      <td hlmTd>{{ t.semester }}</td>
                      <td hlmTd>{{ t.start_date | thaiDate }}</td>
                      <td hlmTd>{{ t.end_date | thaiDate }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.weeks }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.sections }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.taught }}</td>
                      <td hlmTd>
                        @if (t.is_current) {
                          <span hlmBadge>ภาคเรียนปัจจุบัน</span>
                        } @else if (t.end_date < ac.today) {
                          <span hlmBadge variant="secondary">สิ้นสุดแล้ว</span>
                        } @else {
                          <span hlmBadge variant="outline">ยังไม่เริ่ม</span>
                        }
                      </td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        @if (!t.is_current) {
                          <button hlmBtn variant="outline" size="sm" (click)="makeCurrent(t)"><ng-icon name="lucideCircleCheck" /> ตั้งเป็นปัจจุบัน</button>
                        }
                        <button hlmBtn variant="ghost" size="sm" (click)="openEdit(t)"><ng-icon name="lucidePencilLine" /> แก้ไข</button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="addOpen() ? 'open' : 'closed'" (closed)="addOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>เพิ่มปีการศึกษา</h3>
          <p hlmDialogDescription>ระบบจะสร้างภาคเรียนที่ 1 และ 2 ให้อัตโนมัติ (แก้ไขวันที่ภายหลังได้)</p>
        </hlm-dialog-header>
        <app-field label="ปีการศึกษา (พ.ศ.)" [required]="true">
          <input hlmInput type="number" [(ngModel)]="newYear" />
        </app-field>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="addOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveAdd()">เพิ่ม</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="editing() ? 'open' : 'closed'" (closed)="editing.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>แก้ไขภาคเรียน {{ editing()?.semester }}/{{ editing()?.academic_year }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="วันเปิดภาคเรียน" [required]="true">
            <input hlmInput type="date" [(ngModel)]="form.start" />
          </app-field>
          <app-field label="วันปิดภาคเรียน" [required]="true">
            <input hlmInput type="date" [(ngModel)]="form.end" />
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="editing.set(null)">ยกเลิก</button>
          <button hlmBtn (click)="saveEdit()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AcademicYearsPage {
  private readonly registry = inject(AdmissionStore);
  protected readonly ac = inject(AcademicService);
  readonly tab = input<'years' | 'semesters'>('years');

  protected readonly addOpen = signal(false);
  protected readonly editing = signal<StAcademicYear | null>(null);
  protected newYear = '';
  protected form = { start: '', end: '' };

  protected readonly current = computed(() => this.ac.reg.term());
  protected readonly currentWeek = computed(() => {
    const t = this.current();
    if (!t || this.ac.today < t.start_date) return 0;
    return Math.min(weeksBetween(t.start_date, this.ac.today) + 1, weeksBetween(t.start_date, t.end_date));
  });

  protected readonly years = computed(() => {
    const reg = this.ac.reg.db();
    const sections = this.ac.db().sections;
    return this.ac.reg.years().map((year) => {
      const rows = reg.academicYears.filter((y) => y.academic_year === year);
      const ids = new Set(rows.map((r) => r.academic_year_id));
      const students = reg.studentClasses.filter((c) => ids.has(c.academic_year_id) && !c.leave_date).length;
      const sectionCount = sections.filter((s) => s.academic_year === year).length;
      return {
        year,
        start: rows.map((r) => r.start_date).sort()[0] ?? '',
        end: rows.map((r) => r.end_date).sort().at(-1) ?? '',
        terms: rows.length,
        students,
        sections: sectionCount,
        current: rows.some((r) => r.is_current),
        used: students > 0 || sectionCount > 0 || rows.some((r) => r.is_current) || reg.studentClasses.some((c) => ids.has(c.academic_year_id)),
      };
    }).reverse();
  });

  protected readonly semesters = computed(() => {
    const db = this.ac.db();
    const sectionTerm = new Map(db.sections.map((s) => [s.section_id, s.semester_id]));
    const taught = new Map<string, number>();
    for (const l of db.lessons) {
      if (l.status !== 'TAUGHT') continue;
      const t = sectionTerm.get(l.section_id);
      if (t) taught.set(t, (taught.get(t) ?? 0) + 1);
    }
    return this.ac.terms().map((t) => ({
      ...t,
      weeks: weeksBetween(t.start_date, t.end_date),
      sections: db.sections.filter((s) => s.semester_id === t.academic_year_id).length,
      taught: taught.get(t.academic_year_id) ?? 0,
    }));
  });

  protected openAdd(): void {
    const last = this.ac.reg.years().at(-1);
    this.newYear = String(Number(last ?? 2569) + 1);
    this.addOpen.set(true);
  }

  protected async saveAdd(): Promise<void> {
    const year = String(this.newYear).trim();
    if (!/^25\d\d$/.test(year)) {
      toast.error('กรุณาระบุปีการศึกษาเป็น พ.ศ. 4 หลัก');
      return;
    }
    if (this.ac.reg.years().includes(year)) {
      toast.error(`มีปีการศึกษา ${year} อยู่แล้ว`);
      return;
    }
    await this.registry.mutate(['academicYears'], (db) => addAcademicYear(db, year));
    this.addOpen.set(false);
    toast.success(`เพิ่มปีการศึกษา ${year} (ภาคเรียนที่ 1 และ 2) แล้ว`);
  }

  protected async removeYear(year: string): Promise<void> {
    if (!confirm(`ลบปีการศึกษา ${year}?`)) return;
    await this.registry.mutate(['academicYears'], (db) => {
      db.academicYears = db.academicYears.filter((y) => y.academic_year !== year);
    });
    toast.success(`ลบปีการศึกษา ${year} แล้ว`);
  }

  protected async makeCurrent(t: StAcademicYear): Promise<void> {
    await this.registry.mutate(['academicYears'], (db) => setCurrentYear(db, t.academic_year_id));
    this.ac.termId.set(t.academic_year_id);
    toast.success(`ตั้งภาคเรียนที่ ${t.semester}/${t.academic_year} เป็นภาคเรียนปัจจุบันแล้ว`);
  }

  protected openEdit(t: StAcademicYear): void {
    this.form = { start: t.start_date, end: t.end_date };
    this.editing.set(t);
  }

  protected async saveEdit(): Promise<void> {
    const t = this.editing();
    if (!t) return;
    const { start, end } = this.form;
    if (!start || !end || start >= end) {
      toast.error('วันปิดภาคเรียนต้องอยู่หลังวันเปิดภาคเรียน');
      return;
    }
    const overlap = this.ac.terms().find(
      (x) => x.academic_year_id !== t.academic_year_id && start <= x.end_date && x.start_date <= end,
    );
    if (overlap) {
      toast.error(`ช่วงวันที่ซ้อนกับภาคเรียนที่ ${overlap.semester}/${overlap.academic_year}`);
      return;
    }
    await this.registry.mutate(['academicYears'], (db) => {
      const row = db.academicYears.find((y) => y.academic_year_id === t.academic_year_id);
      if (row) Object.assign(row, { start_date: start, end_date: end });
    });
    this.editing.set(null);
    toast.success('บันทึกวันที่ภาคเรียนแล้ว');
  }
}
