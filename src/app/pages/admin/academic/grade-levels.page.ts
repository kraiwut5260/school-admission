import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AcademicService } from '../../../core/academic/academic.service';
import { DAYS, PERIODS } from '../../../core/academic/master';
import { classYearId } from '../../../core/academic/ops';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';
import { TermSelectComponent } from './shared';

const SLOTS = PERIODS.length * DAYS.length;

@Component({
  selector: 'app-grade-levels-page',
  imports: [RouterLink, PageHeaderComponent, TermSelectComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระดับชั้น (GRADE_LEVEL)" description="โครงสร้างเวลาเรียนของแต่ละระดับชั้น เทียบกับจำนวนคาบที่มีในตารางสอน">
      <app-term-select />
    </app-page-header>

    <div class="grid gap-6 xl:grid-cols-3">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <h3 hlmCardTitle>ระดับชั้นและโครงสร้างเวลาเรียน · ภาคเรียนที่ {{ ac.termText() }}</h3>
          <p hlmCardDescription>ข้อมูลระดับชั้นมาจาก M_GRADE_LEVEL (ใช้ร่วมกับระบบทะเบียน)</p>
        </div>
        <div hlmCardContent>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>ระดับชั้น</th>
                  <th hlmTh>ช่วงชั้น</th>
                  <th hlmTh class="text-right">ห้อง</th>
                  <th hlmTh class="text-right">นักเรียน</th>
                  <th hlmTh class="text-right">รายวิชาภาคนี้</th>
                  <th hlmTh class="text-right">ชม./สัปดาห์</th>
                  <th hlmTh class="text-right">หน่วยกิต</th>
                  <th hlmTh>ใช้คาบเรียน ({{ slots }} คาบ/สัปดาห์)</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (l of rows(); track l.level_code) {
                  <tr hlmTr>
                    <td hlmTd class="font-medium">{{ l.full_name_th }}</td>
                    <td hlmTd class="text-xs">{{ l.stage | label: 'grade' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ l.rooms }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ l.students }}</td>
                    <td hlmTd class="text-right tabular-nums">
                      @if (l.subjects) {
                        <a class="hover:underline" routerLink="/admin/academic/subjects" [queryParams]="{ level: l.level_code }">{{ l.subjects }}</a>
                      } @else {
                        -
                      }
                    </td>
                    <td hlmTd class="text-right tabular-nums">{{ l.hours || '-' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ l.credits || '-' }}</td>
                    <td hlmTd class="min-w-40">
                      @if (l.stage === 'KINDERGARTEN') {
                        <span class="text-muted-foreground text-xs">จัดประสบการณ์ (ไม่ใช้ตารางรายวิชา)</span>
                      } @else {
                        <div class="flex items-center gap-2">
                          <hlm-progress class="h-1.5 flex-1" [value]="(l.hours / slots) * 100"><hlm-progress-indicator /></hlm-progress>
                          <span class="text-xs tabular-nums" [class.text-red-600]="l.hours > slots">{{ l.hours }}/{{ slots }}</span>
                        </div>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div class="space-y-6">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle class="flex items-center gap-2"><ng-icon name="lucideClock" class="text-primary" /> คาบเรียนมาตรฐาน</h3>
            <p hlmCardDescription>{{ periods.length }} คาบ/วัน · {{ days.length }} วัน/สัปดาห์ · คาบละ 60 นาที</p>
          </div>
          <div hlmCardContent class="space-y-1.5">
            @for (p of periods; track p.no) {
              <div class="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm">
                <span class="font-medium">คาบ {{ p.no }}</span>
                <span class="text-muted-foreground tabular-nums">{{ p.start }} – {{ p.end }}</span>
              </div>
              @if (p.no === 3) {
                <div class="rounded-md border border-dashed px-3 py-1 text-center text-xs text-amber-700">พักกลางวัน 11:30 – 12:30</div>
              }
            }
          </div>
        </section>
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>เกณฑ์เวลาเรียน</h3>
          </div>
          <div hlmCardContent class="text-muted-foreground space-y-2 text-sm">
            <p>• ประถมศึกษา: คิดน้ำหนักรายวิชาตามจำนวนชั่วโมง/สัปดาห์ (ไม่มีหน่วยกิต)</p>
            <p>• มัธยมศึกษา: 1 ชั่วโมง/สัปดาห์/ภาคเรียน = 0.5 หน่วยกิต</p>
            <p>• ต้องมีเวลาเรียนไม่น้อยกว่า {{ ac.db().meta.min_attendance }}% จึงมีสิทธิ์สอบปลายภาค (มิฉะนั้นได้ "มส")</p>
          </div>
        </section>
      </div>
    </div>
  `,
})
export class GradeLevelsPage {
  protected readonly ac = inject(AcademicService);
  protected readonly periods = PERIODS;
  protected readonly days = DAYS;
  protected readonly slots = SLOTS;

  protected readonly rows = computed(() => {
    const reg = this.ac.reg.db();
    const term = this.ac.term();
    const yearId = term ? classYearId(reg, term) : undefined;
    const sections = this.ac.sections().filter((s) => s.status !== 'CANCELLED');
    return reg.mGradeLevel.map((l) => {
      const rooms = reg.classrooms.filter((c) => c.level_code === l.level_code);
      const roomIds = new Set(rooms.map((r) => r.classroom_id));
      const students = reg.studentClasses.filter((c) => c.academic_year_id === yearId && roomIds.has(c.classroom_id) && !c.leave_date).length;
      const first = rooms.find((r) => sections.some((s) => s.classroom_id === r.classroom_id));
      const own = sections.filter((s) => s.classroom_id === first?.classroom_id);
      return {
        ...l,
        rooms: rooms.length,
        students,
        subjects: own.length,
        hours: own.reduce((sum, s) => sum + s.hours, 0),
        credits: own.reduce((sum, s) => sum + (s.subject?.credit ?? 0), 0),
      };
    });
  });
}
