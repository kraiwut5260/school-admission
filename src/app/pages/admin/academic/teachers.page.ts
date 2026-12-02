import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService, type SectionView } from '../../../core/academic/academic.service';
import { MAX_TEACHER_HOURS } from '../../../core/academic/master';
import { autoAssignTeachers, entryConflicts } from '../../../core/academic/ops';
import { DEPARTMENTS } from '../../../core/master-data';
import type { DeptCode } from '../../../core/models';
import { downloadCsv, uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { TermSelectComponent } from './shared';

const PAGE = 50;

@Component({
  selector: 'app-teachers-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="จัดครูผู้สอน (COURSE_TEACHER)" description="กำหนดครูผู้สอนหลัก (MAIN) และครูผู้ช่วย (ASSISTANT) ของแต่ละรายวิชา พร้อมตรวจสอบภาระงานสอน">
      <app-term-select />
      <button hlmBtn size="sm" (click)="autoAssign()"><ng-icon name="lucideWandSparkles" /> จัดครูอัตโนมัติ</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="ครูที่มีคาบสอน" [value]="stats().active" icon="lucideUsers" [hint]="'จากครูทั้งหมด ' + ac.teachers.length + ' คน'" />
      <app-stat-card label="Section ที่ยังไม่มีครู" [value]="stats().missing" icon="lucideUserX" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="ภาระสอนเฉลี่ย (ชม./สัปดาห์)" [value]="stats().avg" icon="lucideHourglass" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="ครูสอนเกิน {{ max }} ชม." [value]="stats().over" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" />
    </div>

    <hlm-tabs tab="sections">
      <hlm-tabs-list>
        <button hlmTabsTrigger="sections">กำหนดครูรายวิชา</button>
        <button hlmTabsTrigger="load">ภาระงานสอนรายบุคคล</button>
      </hlm-tabs-list>

      <div hlmTabsContent="sections">
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <hlm-native-select size="sm" [ngModel]="classId()" (ngModelChange)="classId.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกห้องเรียน</option>
            @for (c of ac.classGroups(); track c.classroom_id) {
              <option hlmNativeSelectOption [value]="c.classroom_id">{{ c.classroom_code }}</option>
            }
          </hlm-native-select>
          <hlm-native-select size="sm" [ngModel]="dept()" (ngModelChange)="dept.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกกลุ่มสาระ</option>
            @for (d of depts; track d[0]) {
              <option hlmNativeSelectOption [value]="d[0]">{{ d[1] }}</option>
            }
          </hlm-native-select>
          <hlm-native-select size="sm" [ngModel]="teacherFilter()" (ngModelChange)="teacherFilter.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ครูทุกคน</option>
            @for (t of ac.teachers; track t.id) {
              <option hlmNativeSelectOption [value]="t.id">{{ t.name }}</option>
            }
          </hlm-native-select>
          <label class="flex items-center gap-2 text-sm">
            <hlm-checkbox [checked]="missingOnly()" (checkedChange)="missingOnly.set($event); page.set(1)" /> เฉพาะที่ยังไม่มีครู
          </label>
          <span class="text-muted-foreground ml-auto text-sm">{{ filtered().length }} รายการ</span>
        </div>
        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รายวิชา</th>
                    <th hlmTh>ห้อง</th>
                    <th hlmTh>กลุ่มสาระ</th>
                    <th hlmTh class="text-right">ชม./สัปดาห์</th>
                    <th hlmTh>ครูผู้สอนหลัก</th>
                    <th hlmTh>ครูผู้ช่วย</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (s of paged(); track s.section_id) {
                    <tr hlmTr>
                      <td hlmTd><span class="font-mono">{{ s.subjectCode }}</span> {{ s.subjectName }}</td>
                      <td hlmTd>{{ s.classCode }}</td>
                      <td hlmTd class="text-xs">{{ deptName(s.subject?.dept) }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ s.hours }}</td>
                      <td hlmTd>
                        @if (s.teacherId) {
                          {{ s.teacherName }}
                          <span class="text-muted-foreground text-xs">({{ ac.load().get(s.teacherId) ?? 0 }} ชม.)</span>
                        } @else {
                          <span hlmBadge variant="destructive">ยังไม่กำหนด</span>
                        }
                      </td>
                      <td hlmTd class="text-xs">{{ assistants(s.section_id) || '-' }}</td>
                      <td hlmTd class="text-right">
                        <button hlmBtn variant="ghost" size="sm" (click)="openEdit(s)"><ng-icon name="lucideUserCog" /> กำหนดครู</button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="7" class="text-muted-foreground py-8 text-center">ไม่พบรายวิชา</td></tr>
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
      </div>

      <div hlmTabsContent="load">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ภาระงานสอน · ภาคเรียนที่ {{ ac.termText() }}</h3>
            <p hlmCardDescription>นับเฉพาะชั่วโมงที่เป็นครูผู้สอนหลัก · เกณฑ์ไม่เกิน {{ max }} ชม./สัปดาห์</p>
            <div hlmCardAction><button hlmBtn variant="outline" size="sm" (click)="exportLoad()"><ng-icon name="lucideDownload" /> CSV</button></div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รหัส</th>
                    <th hlmTh>ชื่อครู</th>
                    <th hlmTh>กลุ่มสาระ</th>
                    <th hlmTh class="text-right">รายวิชา (หลัก)</th>
                    <th hlmTh class="text-right">ผู้ช่วย</th>
                    <th hlmTh>ชม./สัปดาห์</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (t of loadRows(); track t.id) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono text-xs">{{ t.id }}</td>
                      <td hlmTd>{{ t.name }}</td>
                      <td hlmTd class="text-xs">{{ deptName(t.dept) }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.sections }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.assist }}</td>
                      <td hlmTd class="min-w-48">
                        <div class="flex items-center gap-2">
                          <hlm-progress class="h-1.5 flex-1" [value]="(t.hours / max) * 100"><hlm-progress-indicator /></hlm-progress>
                          <span class="w-8 text-right text-xs tabular-nums" [class.text-red-600]="t.hours > max" [class.font-semibold]="t.hours > max">{{ t.hours }}</span>
                        </div>
                      </td>
                      <td hlmTd class="text-right">
                        <a hlmBtn variant="ghost" size="sm" routerLink="/admin/academic/schedule" [queryParams]="{ view: 'teacher', target: t.id }"><ng-icon name="lucideCalendarDays" /> ตารางสอน</a>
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

    <hlm-dialog [state]="editing() ? 'open' : 'closed'" (closed)="editing.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>กำหนดครูผู้สอน</h3>
          <p hlmDialogDescription>{{ editing()?.subjectCode }} {{ editing()?.subjectName }} · ห้อง {{ editing()?.classCode }} · {{ editing()?.hours }} ชม./สัปดาห์</p>
        </hlm-dialog-header>
        <div class="grid gap-3">
          <app-field label="ครูผู้สอนหลัก (MAIN)" [required]="true" hint="เรียงครูในกลุ่มสาระเดียวกันก่อน · ตัวเลขคือชั่วโมงสอนปัจจุบัน">
            <hlm-native-select [(ngModel)]="form.main">
              <option hlmNativeSelectOption value="">- ยังไม่กำหนด -</option>
              @for (t of candidates(); track t.id) {
                <option hlmNativeSelectOption [value]="t.id">{{ t.name }} · {{ deptName(t.dept) }} · {{ t.hours }} ชม.</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ครูผู้ช่วย (ASSISTANT)">
            <hlm-native-select [(ngModel)]="form.assistant">
              <option hlmNativeSelectOption value="">- ไม่มี -</option>
              @for (t of candidates(); track t.id) {
                <option hlmNativeSelectOption [value]="t.id">{{ t.name }} · {{ deptName(t.dept) }}</option>
              }
            </hlm-native-select>
          </app-field>
          <p class="text-muted-foreground text-xs">เมื่อเปลี่ยนครูผู้สอนหลัก คาบในตารางเรียนของรายวิชานี้จะเปลี่ยนเป็นครูคนใหม่ และระบบจะตรวจสอบตารางชนให้</p>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="editing.set(null)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TeachersPage {
  protected readonly ac = inject(AcademicService);
  protected readonly max = MAX_TEACHER_HOURS;
  protected readonly depts = Object.entries(DEPARTMENTS) as [DeptCode, string][];
  protected readonly classId = signal('');
  protected readonly dept = signal('');
  protected readonly teacherFilter = signal('');
  protected readonly missingOnly = signal(false);
  protected readonly page = signal(1);
  protected readonly editing = signal<SectionView | null>(null);
  protected form = { main: '', assistant: '' };

  protected readonly filtered = computed(() => {
    const t = this.teacherFilter();
    const bySection = this.ac.teachersBySection();
    return this.ac
      .openSections()
      .filter(
        (s) =>
          (!this.classId() || s.classroom_id === this.classId()) &&
          (!this.dept() || s.subject?.dept === this.dept()) &&
          (!this.missingOnly() || !s.teacherId) &&
          (!t || bySection.get(s.section_id)?.some((x) => x.teacher_id === t)),
      );
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE)));
  protected readonly paged = computed(() => this.filtered().slice((this.page() - 1) * PAGE, this.page() * PAGE));

  protected readonly loadRows = computed(() => {
    const load = this.ac.load();
    const main = new Map<string, number>();
    const assist = new Map<string, number>();
    for (const s of this.ac.openSections()) {
      for (const t of this.ac.teachersBySection().get(s.section_id) ?? []) {
        const map = t.role === 'MAIN' ? main : assist;
        map.set(t.teacher_id, (map.get(t.teacher_id) ?? 0) + 1);
      }
    }
    return this.ac.teachers
      .filter((t) => !this.dept() || t.dept === this.dept())
      .map((t) => ({ ...t, hours: load.get(t.id) ?? 0, sections: main.get(t.id) ?? 0, assist: assist.get(t.id) ?? 0 }))
      .sort((a, b) => b.hours - a.hours);
  });

  protected readonly stats = computed(() => {
    const load = [...this.ac.load().values()];
    return {
      active: load.filter((h) => h > 0).length,
      missing: this.ac.openSections().filter((s) => !s.teacherId).length,
      avg: load.length ? Math.round(load.reduce((a, b) => a + b, 0) / load.length) : 0,
      over: load.filter((h) => h > MAX_TEACHER_HOURS).length,
    };
  });

  protected readonly candidates = computed(() => {
    const dept = this.editing()?.subject?.dept;
    const load = this.ac.load();
    return this.ac.teachers
      .map((t) => ({ ...t, hours: load.get(t.id) ?? 0 }))
      .sort((a, b) => Number(b.dept === dept) - Number(a.dept === dept) || a.hours - b.hours);
  });

  protected deptName(code: DeptCode | undefined): string {
    return code ? DEPARTMENTS[code] : '-';
  }

  protected assistants(sectionId: string): string {
    return (this.ac.teachersBySection().get(sectionId) ?? [])
      .filter((t) => t.role === 'ASSISTANT')
      .map((t) => this.ac.teacherName(t.teacher_id))
      .join(', ');
  }

  protected openEdit(s: SectionView): void {
    const assistant = this.ac.teachersBySection().get(s.section_id)?.find((t) => t.role === 'ASSISTANT')?.teacher_id ?? '';
    this.form = { main: s.teacherId ?? '', assistant };
    this.editing.set(s);
  }

  protected async save(): Promise<void> {
    const s = this.editing();
    if (!s) return;
    const { main, assistant } = this.form;
    if (main && main === assistant) {
      toast.error('ครูผู้สอนหลักและครูผู้ช่วยต้องเป็นคนละคน');
      return;
    }
    const termId = this.ac.termId();
    const clashes = await this.ac.store.mutate(['courseTeachers', 'schedules'], (db) => {
      db.courseTeachers = db.courseTeachers.filter((t) => t.section_id !== s.section_id);
      if (main) db.courseTeachers.push({ course_teacher_id: uid('CT'), section_id: s.section_id, teacher_id: main, role: 'MAIN', teaching_hours: s.hours, status: 'ACTIVE' });
      if (assistant) db.courseTeachers.push({ course_teacher_id: uid('CT'), section_id: s.section_id, teacher_id: assistant, role: 'ASSISTANT', teaching_hours: 0, status: 'ACTIVE' });
      let clash = 0;
      for (const e of db.schedules) {
        if (e.section_id !== s.section_id || e.status !== 'ACTIVE') continue;
        e.teacher_id = main;
        if (main && entryConflicts(db, termId, e).some((c) => c.type === 'TEACHER')) clash++;
      }
      return clash;
    });
    this.editing.set(null);
    if (clashes) toast.warning(`บันทึกแล้ว แต่ครูคนใหม่มีคาบชน ${clashes} คาบ — ตรวจสอบที่เมนู "ตรวจสอบตารางชน"`);
    else toast.success('บันทึกครูผู้สอนแล้ว');
    const hours = this.ac.load().get(main) ?? 0;
    if (main && hours > MAX_TEACHER_HOURS) toast.warning(`${this.ac.teacherName(main)} มีภาระสอน ${hours} ชม./สัปดาห์ (เกิน ${MAX_TEACHER_HOURS})`);
  }

  protected async autoAssign(): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const n = await this.ac.store.mutate(['courseTeachers'], (db) => autoAssignTeachers(db, reg, termId));
    if (n) toast.success(`จัดครูผู้สอนให้ ${n} Section (ครูประจำชั้นสอนแนะแนว · เลือกครูในกลุ่มสาระที่ภาระงานน้อยที่สุด)`);
    else toast.info('ทุก Section มีครูผู้สอนหลักแล้ว');
  }

  protected exportLoad(): void {
    downloadCsv(`teacher-load-${this.ac.termId()}.csv`, [
      ['รหัส', 'ชื่อครู', 'กลุ่มสาระ', 'รายวิชา (หลัก)', 'ผู้ช่วย', 'ชม./สัปดาห์'],
      ...this.loadRows().map((t) => [t.id, t.name, this.deptName(t.dept), t.sections, t.assist, t.hours]),
    ]);
  }
}
