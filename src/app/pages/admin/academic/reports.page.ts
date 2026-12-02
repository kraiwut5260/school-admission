import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ChartConfiguration } from 'chart.js';
import { AcademicService, type SectionView } from '../../../core/academic/academic.service';
import { ACADEMIC_WORKFLOW, AC_TABLE_NAMES, MAX_TEACHER_HOURS } from '../../../core/academic/master';
import type { AcGrade, AttendanceStatus } from '../../../core/academic/models';
import { classYearId, gpaOf, round, subjectWeight, tally } from '../../../core/academic/ops';
import { DEPARTMENTS } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { ChartComponent } from '../../../shared/chart.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { CHART_COLORS, gradeTone, TermSelectComponent } from './shared';

/** 4.25 — how the academic tables relate (parent → children). */
const RELATIONS: { from: string; to: string[] }[] = [
  { from: 'ACADEMIC_YEAR', to: ['SEMESTER'] },
  { from: 'SEMESTER', to: ['COURSE_SECTION'] },
  { from: 'CURRICULUM', to: ['SUBJECT'] },
  { from: 'SUBJECT', to: ['COURSE_SECTION'] },
  { from: 'COURSE_SECTION', to: ['COURSE_TEACHER', 'COURSE_STUDENT', 'CLASS_SCHEDULE', 'LESSON', 'ASSIGNMENT', 'EXAM', 'STUDENT_GRADE'] },
  { from: 'LESSON', to: ['LEARNING_MATERIAL', 'ATTENDANCE'] },
  { from: 'ATTENDANCE', to: ['ATTENDANCE_DETAIL'] },
  { from: 'ASSIGNMENT', to: ['ASSIGNMENT_SUBMISSION'] },
  { from: 'EXAM', to: ['STUDENT_SCORE'] },
  { from: 'STUDENT (ST_STUDENT)', to: ['COURSE_STUDENT', 'ATTENDANCE_DETAIL', 'ASSIGNMENT_SUBMISSION', 'STUDENT_SCORE', 'STUDENT_GRADE'] },
];

@Component({
  selector: 'app-academic-reports-page',
  imports: [FormsModule, RouterLink, ChartComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="รายงานระบบการเรียนการสอน" [description]="'Dashboard ผู้บริหารและรายงานวิชาการ · ภาคเรียนที่ ' + ac.termText() + ' · ข้อมูล ณ วันที่ ' + todayText">
      <app-term-select />
    </app-page-header>

    <hlm-tabs tab="overview">
      <hlm-tabs-list>
        <button hlmTabsTrigger="overview">ภาพรวมผู้บริหาร</button>
        <button hlmTabsTrigger="students">ผลการเรียนนักเรียน</button>
        <button hlmTabsTrigger="attendance">การเข้าเรียน</button>
        <button hlmTabsTrigger="teachers">การสอนของครู</button>
        <button hlmTabsTrigger="workflow">Workflow / ความสัมพันธ์ข้อมูล</button>
      </hlm-tabs-list>

      <div hlmTabsContent="overview">
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <app-stat-card label="นักเรียนที่ลงทะเบียนเรียน" [value]="overview().students" icon="lucideGraduationCap" [hint]="overview().enrollments.toLocaleString() + ' รายการ (คน-วิชา)'" />
          <app-stat-card label="รายวิชาที่เปิดสอน" [value]="overview().sections" icon="lucideBookCopy" iconClass="bg-sky-100 text-sky-700" [hint]="'ครูผู้สอน ' + overview().teachers + ' คน'" />
          <app-stat-card label="อัตราการมาเรียน (%)" [value]="overview().attendance" icon="lucideClipboardCheck" iconClass="bg-emerald-100 text-emerald-700" [hint]="'เสี่ยง มส. ' + overview().risk + ' คน-วิชา'" />
          <app-stat-card label="ส่งงานตรงเวลา (%)" [value]="overview().onTime" icon="lucideNotebookPen" iconClass="bg-violet-100 text-violet-700" [hint]="'ไม่ส่ง ' + overview().missing + ' รายการ'" />
          <app-stat-card label="GPA เฉลี่ย" [value]="overview().gpa" icon="lucideAward" iconClass="bg-amber-100 text-amber-700" [hint]="'จากผลการเรียน ' + overview().graded.toLocaleString() + ' รายการ'" />
          <app-stat-card label="ความคืบหน้าการสอน (%)" [value]="overview().progress" icon="lucidePresentation" iconClass="bg-sky-100 text-sky-700" [hint]="'สอนแล้ว ' + overview().taught.toLocaleString() + ' คาบ'" />
          <app-stat-card label="ตารางชน" [value]="ac.conflicts().length" icon="lucideTriangleAlert" [iconClass]="ac.conflicts().length ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'" />
          <app-stat-card label="ครูสอนเกินเกณฑ์" [value]="overview().overload" icon="lucideUserCog" iconClass="bg-red-100 text-red-700" [hint]="'มากกว่า ' + maxHours + ' ชม./สัปดาห์'" />
        </div>

        <div class="mt-6 grid gap-6 xl:grid-cols-3">
          <section hlmCard class="xl:col-span-2">
            <div hlmCardHeader>
              <h3 hlmCardTitle>อัตราการมาเรียนและ GPA รายระดับชั้น</h3>
            </div>
            <div hlmCardContent><app-chart class="h-72" [config]="levelChart()" /></div>
          </section>
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>สถานะการเข้าเรียน</h3></div>
            <div hlmCardContent><app-chart class="h-72" [config]="attendanceChart()" /></div>
          </section>
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>การกระจายของเกรด</h3></div>
            <div hlmCardContent><app-chart class="h-72" [config]="gradeChart()" /></div>
          </section>
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>การส่งการบ้าน</h3></div>
            <div hlmCardContent><app-chart class="h-72" [config]="homeworkChart()" /></div>
          </section>
          <section hlmCard>
            <div hlmCardHeader><h3 hlmCardTitle>ภาระงานสอนของครู</h3><p hlmCardDescription>จำนวนครูตามช่วงชั่วโมงสอน/สัปดาห์</p></div>
            <div hlmCardContent><app-chart class="h-72" [config]="loadChart()" /></div>
          </section>
          <section hlmCard class="xl:col-span-3">
            <div hlmCardHeader><h3 hlmCardTitle>ผลสัมฤทธิ์รายกลุ่มสาระ</h3><p hlmCardDescription>GPA เฉลี่ยและร้อยละผู้ได้เกรด 0/F/มส</p></div>
            <div hlmCardContent><app-chart class="h-72" [config]="deptChart()" /></div>
          </section>
        </div>
      </div>

      <div hlmTabsContent="students">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ผลการเรียนรายห้อง</h3>
            <p hlmCardDescription>GPA ภาคเรียนถ่วงน้ำหนักด้วยหน่วยกิต (ประถมใช้ชั่วโมง/สัปดาห์)</p>
            <div hlmCardAction class="flex gap-2">
              <hlm-native-select size="sm" [ngModel]="classId()" (ngModelChange)="classId.set($event)">
                @for (c of ac.classGroups(); track c.classroom_id) {
                  <option hlmNativeSelectOption [value]="c.classroom_id">ห้อง {{ c.classroom_code }}</option>
                }
              </hlm-native-select>
              <button hlmBtn variant="outline" size="sm" (click)="exportStudents()"><ng-icon name="lucideDownload" /> CSV</button>
            </div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh class="text-right">ที่</th>
                    <th hlmTh>เลขประจำตัว</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh class="text-right">รายวิชา</th>
                    <th hlmTh class="text-right">มีผลการเรียน</th>
                    <th hlmTh class="text-right">เวลาเรียน</th>
                    <th hlmTh class="text-right">GPA</th>
                    <th hlmTh>ต้องแก้ไข</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of studentRows(); track r.student_id) {
                    <tr hlmTr>
                      <td hlmTd class="text-right tabular-nums">{{ r.no }}</td>
                      <td hlmTd class="font-mono text-xs">{{ r.student_id }}</td>
                      <td hlmTd>{{ r.name }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.subjects }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.graded }}</td>
                      <td hlmTd class="text-right tabular-nums" [class.text-red-600]="r.rate < minAttendance">{{ r.rate }}%</td>
                      <td hlmTd class="text-right font-semibold tabular-nums">{{ r.gpa ?? '-' }}</td>
                      <td hlmTd class="text-xs">
                        @for (c of r.flags; track c) {
                          <span class="mr-1 rounded px-1.5 py-0.5" [class]="tone(c)">{{ c }}</span>
                        }
                      </td>
                      <td hlmTd class="text-right"><button hlmBtn variant="ghost" size="sm" (click)="transcript.set(r.student_id)"><ng-icon name="lucideEye" /></button></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="attendance">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>สรุปการเข้าเรียนรายห้อง</h3>
            <div hlmCardAction><button hlmBtn variant="outline" size="sm" (click)="exportAttendance()"><ng-icon name="lucideDownload" /> CSV</button></div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ห้อง</th>
                    <th hlmTh class="text-right">นักเรียน</th>
                    <th hlmTh class="text-right">มา</th>
                    <th hlmTh class="text-right">สาย</th>
                    <th hlmTh class="text-right">ขาด</th>
                    <th hlmTh class="text-right">ลา</th>
                    <th hlmTh>อัตราการมาเรียน</th>
                    <th hlmTh class="text-right">เสี่ยง มส. (คน)</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of attendanceRows(); track r.classroom_id) {
                    <tr hlmTr>
                      <td hlmTd class="font-medium">{{ r.classCode }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.students }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.present.toLocaleString() }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.late }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.absent }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.leave }}</td>
                      <td hlmTd class="min-w-40">
                        <div class="flex items-center gap-2">
                          <hlm-progress class="h-1.5 flex-1" [value]="r.rate"><hlm-progress-indicator /></hlm-progress>
                          <span class="w-12 text-right text-xs tabular-nums">{{ r.rate }}%</span>
                        </div>
                      </td>
                      <td hlmTd class="text-right tabular-nums" [class.font-semibold]="r.risk" [class.text-red-600]="r.risk">{{ r.risk }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="teachers">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>รายงานการสอนของครู</h3>
            <p hlmCardDescription>ความครบถ้วนของการบันทึกบทเรียน การเช็กชื่อ และการตรวจงาน</p>
            <div hlmCardAction><button hlmBtn variant="outline" size="sm" (click)="exportTeachers()"><ng-icon name="lucideDownload" /> CSV</button></div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ครู</th>
                    <th hlmTh>กลุ่มสาระ</th>
                    <th hlmTh class="text-right">รายวิชา</th>
                    <th hlmTh class="text-right">ชม./สัปดาห์</th>
                    <th hlmTh class="text-right">สอนแล้ว (คาบ)</th>
                    <th hlmTh>เช็กชื่อครบ</th>
                    <th hlmTh class="text-right">งานที่มอบหมาย</th>
                    <th hlmTh class="text-right">รอตรวจ</th>
                    <th hlmTh class="text-right">ประกาศเกรด</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (t of teacherRows(); track t.id) {
                    <tr hlmTr>
                      <td hlmTd>{{ t.name }}</td>
                      <td hlmTd class="text-xs">{{ t.deptName }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.sections }}</td>
                      <td hlmTd class="text-right tabular-nums" [class.text-red-600]="t.hours > maxHours">{{ t.hours }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ t.taught }}</td>
                      <td hlmTd class="min-w-36">
                        <div class="flex items-center gap-2">
                          <hlm-progress class="h-1.5 flex-1" [value]="t.attendancePct"><hlm-progress-indicator /></hlm-progress>
                          <span class="w-10 text-right text-xs tabular-nums">{{ t.attendancePct }}%</span>
                        </div>
                      </td>
                      <td hlmTd class="text-right tabular-nums">{{ t.assignments }}</td>
                      <td hlmTd class="text-right tabular-nums" [class.text-amber-700]="t.ungraded">{{ t.ungraded }}</td>
                      <td hlmTd class="text-right text-xs tabular-nums">{{ t.announced }}/{{ t.sections }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="workflow">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>Workflow ระบบการเรียนการสอน</h3>
            <p hlmCardDescription>คลิกแต่ละขั้นตอนเพื่อไปยังหน้าที่เกี่ยวข้อง</p>
          </div>
          <div hlmCardContent class="flex flex-wrap items-center gap-2">
            @for (w of workflow; track $index; let last = $last; let i = $index) {
              <a [routerLink]="w.path" class="hover:border-primary hover:bg-primary/5 rounded-lg border px-3 py-2 text-sm">
                <span class="text-muted-foreground mr-1 text-xs">{{ i + 1 }}.</span>{{ w.label }}
              </a>
              @if (!last) {
                <ng-icon name="lucideArrowRight" class="text-muted-foreground" />
              }
            }
          </div>
        </section>
        <div class="mt-6 grid gap-6 xl:grid-cols-2">
          <section hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>ความสัมพันธ์ของข้อมูล</h3>
              <p hlmCardDescription>ตารางแม่ → ตารางลูก (1 : N)</p>
            </div>
            <div hlmCardContent class="space-y-2 text-sm">
              @for (r of relations; track r.from) {
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="bg-primary text-primary-foreground rounded-md px-2 py-0.5 font-mono text-xs">{{ r.from }}</span>
                  <ng-icon name="lucideArrowRight" class="text-muted-foreground" />
                  @for (t of r.to; track t) {
                    <span class="rounded-md border px-2 py-0.5 font-mono text-xs">{{ t }}</span>
                  }
                </div>
              }
            </div>
          </section>
          <section hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>ตารางข้อมูลในระบบ</h3>
              <p hlmCardDescription>จำนวนแถวในแต่ละตาราง (ทุกภาคเรียน)</p>
            </div>
            <div hlmCardContent>
              <div class="grid grid-cols-2 gap-1.5 text-xs">
                @for (t of tableSizes(); track t.name) {
                  <div class="flex items-center justify-between rounded-md border px-2 py-1">
                    <span class="font-mono">{{ t.name }}</span>
                    <span class="tabular-nums">{{ t.rows.toLocaleString() }}</span>
                  </div>
                }
              </div>
            </div>
          </section>
        </div>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="transcript() ? 'open' : 'closed'" (closed)="transcript.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>ผลการเรียน ภาคเรียนที่ {{ ac.termText() }}</h3>
          <p hlmDialogDescription>{{ transcriptName() }} · GPA {{ transcriptGpa() ?? '-' }}</p>
        </hlm-dialog-header>
        <div class="max-h-[60vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>รหัสวิชา</th>
                <th hlmTh>ชื่อวิชา</th>
                <th hlmTh class="text-right">นก./ชม.</th>
                <th hlmTh class="text-right">เวลาเรียน</th>
                <th hlmTh class="text-right">คะแนน</th>
                <th hlmTh class="text-center">เกรด</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of transcriptRows(); track r.section_id) {
                <tr hlmTr>
                  <td hlmTd class="font-mono">{{ r.subjectCode }}</td>
                  <td hlmTd>{{ r.subjectName }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.weight }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.rate }}%</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.grade?.total_score ?? '-' }}</td>
                  <td hlmTd class="text-center">
                    <span class="rounded px-1.5 py-0.5 text-xs font-semibold" [class]="tone(r.grade?.grade_code)">{{ r.grade?.grade_code ?? 'รอผล' }}</span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn (click)="transcript.set(null)">ปิด</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AcademicReportsPage {
  protected readonly ac = inject(AcademicService);
  protected readonly maxHours = MAX_TEACHER_HOURS;
  protected readonly workflow = ACADEMIC_WORKFLOW;
  protected readonly relations = RELATIONS;
  protected readonly tone = gradeTone;
  protected readonly minAttendance = this.ac.db().meta.min_attendance;
  protected readonly todayText = new Date(this.ac.today).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  protected readonly classId = linkedSignal(() => this.ac.classGroups()[0]?.classroom_id ?? '');
  protected readonly transcript = signal<string | null>(null);

  private readonly termGrades = computed(() => {
    const sections = this.ac.sectionById();
    return this.ac.db().grades.filter((g) => sections.get(g.section_id)?.status !== 'CANCELLED' && sections.has(g.section_id));
  });

  private readonly gradeByKey = computed(() => new Map(this.termGrades().map((g) => [`${g.section_id}|${g.student_id}`, g])));

  private readonly termDetails = computed(() => {
    const ids = new Set(this.ac.sections().map((s) => s.section_id));
    const sessions = new Map(this.ac.db().attendance.filter((a) => ids.has(a.section_id)).map((a) => [a.attendance_id, a.section_id]));
    return this.ac.db().attendanceDetails.filter((d) => sessions.has(d.attendance_id));
  });

  private readonly termSubmissions = computed(() => {
    const ids = new Set(this.ac.sections().map((s) => s.section_id));
    const assignments = new Set(this.ac.db().assignments.filter((a) => ids.has(a.section_id)).map((a) => a.assignment_id));
    return this.ac.db().submissions.filter((s) => assignments.has(s.assignment_id));
  });

  private weighted(rows: { g: AcGrade; s: SectionView }[]): number | null {
    return gpaOf(rows.filter((x) => x.s.subject).map((x) => ({ grade_point: x.g.grade_point, weight: subjectWeight(x.s.subject!) })));
  }

  private readonly gradeRows = computed(() => {
    const sections = this.ac.sectionById();
    return this.termGrades().map((g) => ({ g, s: sections.get(g.section_id)! }));
  });

  protected readonly overview = computed(() => {
    const sections = this.ac.openSections();
    const students = new Set<string>();
    let enrollments = 0;
    for (const s of sections) {
      for (const sid of this.ac.enrolled().get(s.section_id) ?? []) {
        students.add(sid);
        enrollments++;
      }
    }
    const statuses = this.termDetails().map((d) => d.attendance_status);
    const t = tally(statuses);
    const subs = this.termSubmissions();
    const lessons = this.ac.db().lessons.filter((l) => this.ac.sectionById().has(l.section_id));
    const due = lessons.filter((l) => l.lesson_date <= this.ac.today && l.status !== 'CANCELLED').length;
    const taught = lessons.filter((l) => l.status === 'TAUGHT').length;
    let risk = 0;
    for (const s of sections) {
      const att = this.ac.attendance().get(s.section_id);
      for (const sid of this.ac.enrolled().get(s.section_id) ?? []) {
        const x = tally(att?.get(sid) ?? []);
        if (x.total && x.rate < this.minAttendance) risk++;
      }
    }
    return {
      students: students.size,
      enrollments,
      sections: sections.length,
      teachers: [...this.ac.load().values()].filter((h) => h > 0).length,
      attendance: t.rate,
      risk,
      onTime: subs.length ? Math.round((subs.filter((s) => s.status === 'SUBMITTED').length / subs.length) * 100) : 0,
      missing: subs.filter((s) => s.status === 'MISSING').length,
      gpa: this.weighted(this.gradeRows()) ?? 0,
      graded: this.termGrades().length,
      taught,
      progress: due ? Math.round((taught / due) * 100) : 0,
      overload: [...this.ac.load().values()].filter((h) => h > MAX_TEACHER_HOURS).length,
    };
  });

  protected readonly levelChart = computed<ChartConfiguration>(() => {
    const levels = this.ac.reg.db().mGradeLevel.filter((l) => l.stage !== 'KINDERGARTEN');
    const sectionLevel = new Map(this.ac.sections().map((s) => [s.section_id, s.level_code]));
    const sessionLevel = new Map(this.ac.db().attendance.map((a) => [a.attendance_id, sectionLevel.get(a.section_id)]));
    const counts = new Map<string, { ok: number; total: number }>();
    for (const d of this.termDetails()) {
      const lv = sessionLevel.get(d.attendance_id);
      if (!lv) continue;
      const c = counts.get(lv) ?? { ok: 0, total: 0 };
      c.total++;
      if (d.attendance_status === 'PRESENT' || d.attendance_status === 'LATE') c.ok++;
      counts.set(lv, c);
    }
    const gpa = levels.map((l) => this.weighted(this.gradeRows().filter((x) => x.s.level_code === l.level_code)) ?? 0);
    return {
      type: 'bar',
      data: {
        labels: levels.map((l) => l.name_th),
        datasets: [
          { type: 'bar', label: 'อัตรามาเรียน (%)', data: levels.map((l) => { const c = counts.get(l.level_code); return c?.total ? round((c.ok / c.total) * 100, 1) : 0; }), backgroundColor: '#93c5fd', yAxisID: 'y' },
          { type: 'line', label: 'GPA', data: gpa, borderColor: '#16a34a', backgroundColor: '#16a34a', yAxisID: 'y1', tension: 0.3 },
        ],
      },
      options: {
        interaction: { mode: 'index', intersect: false },
        scales: { y: { min: 50, max: 100, position: 'left' }, y1: { min: 0, max: 4, position: 'right', grid: { drawOnChartArea: false } } },
      },
    } as ChartConfiguration;
  });

  protected readonly attendanceChart = computed<ChartConfiguration>(() => {
    const t = tally(this.termDetails().map((d) => d.attendance_status));
    return {
      type: 'doughnut',
      data: { labels: ['มาเรียน', 'สาย', 'ขาด', 'ลา'], datasets: [{ data: [t.present, t.late, t.absent, t.leave], backgroundColor: ['#16a34a', '#f59e0b', '#dc2626', '#0ea5e9'] }] },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' } as ChartConfiguration['options'],
    };
  });

  protected readonly gradeChart = computed<ChartConfiguration>(() => {
    const order = [...this.ac.db().gradeConfig.map((c) => c.grade_code), 'ร', 'มส', 'ผ', 'มผ'];
    const counts = new Map<string, number>();
    for (const g of this.termGrades()) counts.set(g.grade_code, (counts.get(g.grade_code) ?? 0) + 1);
    const shown = order.filter((c) => counts.get(c));
    return {
      type: 'doughnut',
      data: { labels: shown, datasets: [{ data: shown.map((c) => counts.get(c) ?? 0), backgroundColor: CHART_COLORS.concat(CHART_COLORS) }] },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '55%' } as ChartConfiguration['options'],
    };
  });

  protected readonly homeworkChart = computed<ChartConfiguration>(() => {
    const subs = this.termSubmissions();
    const n = (s: string) => subs.filter((x) => x.status === s).length;
    return {
      type: 'pie',
      data: { labels: ['ส่งตรงเวลา', 'ส่งช้า', 'ไม่ส่ง'], datasets: [{ data: [n('SUBMITTED'), n('LATE'), n('MISSING')], backgroundColor: ['#16a34a', '#f59e0b', '#dc2626'] }] },
      options: { plugins: { legend: { position: 'bottom' } } },
    };
  });

  protected readonly loadChart = computed<ChartConfiguration>(() => {
    const buckets = ['0', '1–10', '11–16', '17–22', '> 22'];
    const counts = [0, 0, 0, 0, 0];
    for (const t of this.ac.teachers) {
      const h = this.ac.load().get(t.id) ?? 0;
      counts[h === 0 ? 0 : h <= 10 ? 1 : h <= 16 ? 2 : h <= MAX_TEACHER_HOURS ? 3 : 4]++;
    }
    return {
      type: 'bar',
      data: { labels: buckets, datasets: [{ label: 'จำนวนครู', data: counts, backgroundColor: ['#cbd5e1', '#93c5fd', '#60a5fa', '#2563eb', '#dc2626'] }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    };
  });

  protected readonly deptChart = computed<ChartConfiguration>(() => {
    const depts = Object.entries(DEPARTMENTS).filter(([code]) => code !== 'GUID');
    const gpa = depts.map(([code]) => this.weighted(this.gradeRows().filter((x) => x.s.subject?.dept === code)) ?? 0);
    const fail = depts.map(([code]) => {
      const rows = this.gradeRows().filter((x) => x.s.subject?.dept === code);
      return rows.length ? round((rows.filter((x) => x.g.grade_code === 'F' || x.g.grade_code === 'มส').length / rows.length) * 100, 1) : 0;
    });
    return {
      type: 'bar',
      data: {
        labels: depts.map(([, name]) => name),
        datasets: [
          { type: 'bar', label: 'GPA', data: gpa, backgroundColor: '#2563eb', yAxisID: 'y' },
          { type: 'line', label: '% 0/F/มส', data: fail, borderColor: '#dc2626', backgroundColor: '#dc2626', yAxisID: 'y1', tension: 0.3 },
        ],
      },
      options: {
        interaction: { mode: 'index', intersect: false },
        scales: { y: { min: 0, max: 4 }, y1: { min: 0, position: 'right', grid: { drawOnChartArea: false } } },
      },
    } as ChartConfiguration;
  });

  // ---------- students ----------

  private readonly studentNo = computed(() => {
    const reg = this.ac.reg.db();
    const term = this.ac.term();
    const yearId = term ? classYearId(reg, term) : '';
    return reg.studentClasses.filter((c) => c.academic_year_id === yearId && !c.leave_date);
  });

  protected readonly studentRows = computed(() => {
    const names = this.ac.studentNames();
    const sections = this.ac.openSections().filter((s) => s.classroom_id === this.classId());
    const grades = this.gradeByKey();
    return this.studentNo()
      .filter((c) => c.classroom_id === this.classId())
      .sort((a, b) => a.student_no - b.student_no)
      .map((c) => {
        const mine = sections.filter((s) => this.ac.enrolled().get(s.section_id)?.includes(c.student_id));
        const rows = mine.map((s) => ({ s, g: grades.get(`${s.section_id}|${c.student_id}`) })).filter((x): x is { s: SectionView; g: AcGrade } => !!x.g);
        const statuses = mine.flatMap((s) => this.ac.attendance().get(s.section_id)?.get(c.student_id) ?? []);
        const flags = [...new Set(rows.map((x) => x.g.grade_code).filter((code) => ['F', 'มส', 'ร', 'มผ'].includes(code)))];
        return {
          student_id: c.student_id,
          no: c.student_no,
          name: names.get(c.student_id) ?? c.student_id,
          subjects: mine.length,
          graded: rows.length,
          rate: tally(statuses).rate,
          gpa: this.weighted(rows),
          flags,
        };
      });
  });

  protected readonly transcriptName = computed(() => this.ac.studentNames().get(this.transcript() ?? '') ?? '');
  protected readonly transcriptRows = computed(() => {
    const sid = this.transcript();
    if (!sid) return [];
    const grades = this.gradeByKey();
    return this.ac
      .openSections()
      .filter((s) => this.ac.enrolled().get(s.section_id)?.includes(sid))
      .map((s) => ({
        ...s,
        weight: s.subject ? subjectWeight(s.subject) : 0,
        rate: tally(this.ac.attendance().get(s.section_id)?.get(sid) ?? []).rate,
        grade: grades.get(`${s.section_id}|${sid}`),
      }));
  });
  protected readonly transcriptGpa = computed(() =>
    gpaOf(this.transcriptRows().filter((r) => r.grade).map((r) => ({ grade_point: r.grade!.grade_point, weight: r.weight }))),
  );

  // ---------- attendance ----------

  protected readonly attendanceRows = computed(() => {
    const byClass = new Map<string, SectionView[]>();
    for (const s of this.ac.openSections()) byClass.set(s.classroom_id, [...(byClass.get(s.classroom_id) ?? []), s]);
    return this.ac.classGroups().map((c) => {
      const sections = byClass.get(c.classroom_id) ?? [];
      const all: AttendanceStatus[] = [];
      const risky = new Set<string>();
      const students = new Set<string>();
      for (const s of sections) {
        const att = this.ac.attendance().get(s.section_id);
        for (const sid of this.ac.enrolled().get(s.section_id) ?? []) {
          students.add(sid);
          const list = att?.get(sid) ?? [];
          all.push(...list);
          const t = tally(list);
          if (t.total && t.rate < this.minAttendance) risky.add(sid);
        }
      }
      const t = tally(all);
      return { classroom_id: c.classroom_id, classCode: c.classroom_code, students: students.size, ...t, risk: risky.size };
    });
  });

  // ---------- teachers ----------

  protected readonly teacherRows = computed(() => {
    const db = this.ac.db();
    const sectionsOf = new Map<string, SectionView[]>();
    for (const s of this.ac.openSections()) if (s.teacherId) sectionsOf.set(s.teacherId, [...(sectionsOf.get(s.teacherId) ?? []), s]);
    const lessonsBySection = new Map<string, { due: number; taught: number }>();
    for (const l of db.lessons) {
      const x = lessonsBySection.get(l.section_id) ?? { due: 0, taught: 0 };
      if (l.lesson_date <= this.ac.today && l.status !== 'CANCELLED') x.due++;
      if (l.status === 'TAUGHT') x.taught++;
      lessonsBySection.set(l.section_id, x);
    }
    const closed = new Map<string, number>();
    for (const a of db.attendance) if (a.status === 'CLOSED') closed.set(a.section_id, (closed.get(a.section_id) ?? 0) + 1);
    const assignmentsBySection = new Map<string, string[]>();
    for (const a of db.assignments) assignmentsBySection.set(a.section_id, [...(assignmentsBySection.get(a.section_id) ?? []), a.assignment_id]);
    const ungradedByAssignment = new Map<string, number>();
    for (const s of db.submissions) if (s.status !== 'MISSING' && s.score === null) ungradedByAssignment.set(s.assignment_id, (ungradedByAssignment.get(s.assignment_id) ?? 0) + 1);
    const announced = new Set(db.grades.filter((g) => g.status === 'ANNOUNCED').map((g) => g.section_id));
    return this.ac.teachers
      .filter((t) => sectionsOf.has(t.id))
      .map((t) => {
        const secs = sectionsOf.get(t.id)!;
        const due = secs.reduce((n, s) => n + (lessonsBySection.get(s.section_id)?.due ?? 0), 0);
        const done = secs.reduce((n, s) => n + (closed.get(s.section_id) ?? 0), 0);
        const assignmentIds = secs.flatMap((s) => assignmentsBySection.get(s.section_id) ?? []);
        return {
          ...t,
          deptName: DEPARTMENTS[t.dept],
          sections: secs.length,
          hours: this.ac.load().get(t.id) ?? 0,
          taught: secs.reduce((n, s) => n + (lessonsBySection.get(s.section_id)?.taught ?? 0), 0),
          attendancePct: due ? Math.min(100, Math.round((done / due) * 100)) : 100,
          assignments: assignmentIds.length,
          ungraded: assignmentIds.reduce((n, id) => n + (ungradedByAssignment.get(id) ?? 0), 0),
          announced: secs.filter((s) => announced.has(s.section_id)).length,
        };
      })
      .sort((a, b) => a.attendancePct - b.attendancePct || b.ungraded - a.ungraded);
  });

  protected readonly tableSizes = computed(() => {
    const db = this.ac.db();
    return (Object.keys(AC_TABLE_NAMES) as (keyof typeof AC_TABLE_NAMES)[])
      .filter((k) => k !== 'meta')
      .map((k) => ({ name: AC_TABLE_NAMES[k], rows: (db[k] as unknown[]).length }));
  });

  // ---------- CSV ----------

  protected exportStudents(): void {
    const code = this.ac.reg.roomCode(this.classId());
    downloadCsv(`gpa-${code.replace('/', '-')}-${this.ac.termId()}.csv`, [
      ['เลขที่', 'เลขประจำตัว', 'ชื่อ-นามสกุล', 'รายวิชา', 'มีผลการเรียน', 'เวลาเรียน (%)', 'GPA', 'ต้องแก้ไข'],
      ...this.studentRows().map((r) => [r.no, r.student_id, r.name, r.subjects, r.graded, r.rate, r.gpa, r.flags.join(' ')]),
    ]);
  }

  protected exportAttendance(): void {
    downloadCsv(`attendance-by-class-${this.ac.termId()}.csv`, [
      ['ห้อง', 'นักเรียน', 'มา', 'สาย', 'ขาด', 'ลา', 'อัตรามาเรียน (%)', 'เสี่ยง มส.'],
      ...this.attendanceRows().map((r) => [r.classCode, r.students, r.present, r.late, r.absent, r.leave, r.rate, r.risk]),
    ]);
  }

  protected exportTeachers(): void {
    downloadCsv(`teaching-report-${this.ac.termId()}.csv`, [
      ['ครู', 'กลุ่มสาระ', 'รายวิชา', 'ชม./สัปดาห์', 'สอนแล้ว', 'เช็กชื่อครบ (%)', 'งานที่มอบหมาย', 'รอตรวจ', 'ประกาศเกรด'],
      ...this.teacherRows().map((t) => [t.name, t.deptName, t.sections, t.hours, t.taught, t.attendancePct, t.assignments, t.ungraded, t.announced]),
    ]);
  }
}
