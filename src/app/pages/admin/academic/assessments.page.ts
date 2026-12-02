import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { ASSESSMENT_LABEL, ASSESSMENT_ORDER, ASSESSMENT_TYPES, STANDARD_ASSESSMENT_TEXT } from '../../../core/academic/master';
import type { AcAssessment, AssessmentType } from '../../../core/academic/models';
import { applyStandardAssessments, weightTotal } from '../../../core/academic/ops';
import { uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { SectionPickerComponent, sectionSelection, TermSelectComponent } from './shared';

function addDays(date: string, days: number): string {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-assessments-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, SectionPickerComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="การสอบ / การประเมิน (EXAM)" [description]="'โครงสร้างมาตรฐาน: ' + standardText + ' (น้ำหนักรวมต้องเท่ากับ 100%)'">
      <app-term-select />
      <button hlmBtn size="sm" [disabled]="!stats().without" (click)="applyAll()"><ng-icon name="lucideWandSparkles" /> ใช้โครงสร้างมาตรฐานกับ {{ stats().without }} รายวิชา</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="รายวิชาที่กำหนดการประเมินแล้ว" [value]="stats().with" icon="lucideListChecks" [hint]="'จาก ' + ac.openSections().length + ' รายวิชา'" />
      <app-stat-card label="น้ำหนักรวมไม่เท่ากับ 100%" [value]="stats().badWeight" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" />
      <app-stat-card label="การสอบที่ยังไม่ถึงกำหนด" [value]="stats().upcoming" icon="lucideCalendarClock" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="การสอบที่ยังไม่บันทึกคะแนน" [value]="stats().unscored" icon="lucideHourglass" iconClass="bg-amber-100 text-amber-700" hint="สอบแล้วแต่ยังไม่มีคะแนน" />
    </div>

    <div class="grid gap-6 xl:grid-cols-3">
      <section hlmCard class="xl:col-span-2">
        <div hlmCardHeader>
          <div class="flex flex-wrap items-center gap-2">
            <app-section-picker [(value)]="selected" />
          </div>
        </div>
        <div hlmCardContent>
          @if (!rows().length) {
            <div class="flex flex-col items-center gap-3 py-10 text-center text-sm">
              <p class="text-muted-foreground">รายวิชานี้ยังไม่ได้กำหนดการสอบ/การประเมิน</p>
              <button hlmBtn size="sm" [disabled]="!selected()" (click)="applyOne()"><ng-icon name="lucideSparkles" /> ใช้โครงสร้างมาตรฐาน 10/20/10/30/30</button>
            </div>
          } @else {
            <div class="mb-3 flex flex-wrap items-center gap-2">
              <span class="rounded-md px-2 py-1 text-sm font-medium" [class]="total() === 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'">น้ำหนักรวม {{ total() }}%</span>
              @if (total() !== 100) {
                <span class="text-sm text-red-600">ต้องปรับให้รวมเท่ากับ 100% ก่อนคำนวณเกรด</span>
              }
              <div class="ml-auto flex gap-2">
                <a hlmBtn variant="outline" size="sm" routerLink="/admin/academic/scores" [queryParams]="{ section: selected() }"><ng-icon name="lucideCalculator" /> บันทึกคะแนน</a>
                <button hlmBtn size="sm" (click)="openForm(null)"><ng-icon name="lucidePlus" /> เพิ่มการประเมิน</button>
              </div>
            </div>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>ประเภท</th>
                    <th hlmTh>ชื่อการประเมิน</th>
                    <th hlmTh>วันที่สอบ</th>
                    <th hlmTh class="text-right">คะแนนเต็ม</th>
                    <th hlmTh class="text-right">น้ำหนัก</th>
                    <th hlmTh class="text-right">บันทึกคะแนน</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (a of rows(); track a.assessment_id) {
                    <tr hlmTr>
                      <td hlmTd><span hlmBadge variant="outline">{{ label[a.assessment_type] }}</span></td>
                      <td hlmTd>{{ a.title }}</td>
                      <td hlmTd class="text-xs">{{ a.exam_date ? (a.exam_date | thaiDate) : 'ตลอดภาคเรียน' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ a.max_score }}</td>
                      <td hlmTd class="text-right font-medium tabular-nums">{{ a.weight }}%</td>
                      <td hlmTd class="text-right text-xs tabular-nums">
                        @if (a.assessment_type === 'ATTENDANCE') {
                          <span class="text-muted-foreground">อัตโนมัติจากเวลาเรียน</span>
                        } @else {
                          {{ a.scored }}/{{ enrolled() }}
                        }
                      </td>
                      <td hlmTd>
                        @if (a.status === 'DONE') {
                          <span hlmBadge>ดำเนินการแล้ว</span>
                        } @else {
                          <span hlmBadge variant="secondary">รอดำเนินการ</span>
                        }
                      </td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        <button hlmBtn variant="ghost" size="sm" (click)="openForm(a)"><ng-icon name="lucidePencilLine" /></button>
                        @if (!a.scored) {
                          <button hlmBtn variant="ghost" size="sm" (click)="remove(a)"><ng-icon name="lucideTrash2" /></button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ปฏิทินสอบ · ภาคเรียนที่ {{ ac.termText() }}</h3>
          <p hlmCardDescription>จำนวนรายวิชาที่สอบในแต่ละวัน (กลางภาค/ปลายภาค/สอบย่อย)</p>
        </div>
        <div hlmCardContent class="max-h-[520px] space-y-1.5 overflow-y-auto">
          @for (d of calendar(); track d.key) {
            <div class="flex items-center justify-between rounded-md border px-3 py-2 text-sm" [class.bg-sky-50]="d.date >= ac.today">
              <div>
                <p class="font-medium">{{ d.date | thaiDate }}</p>
                <p class="text-muted-foreground text-xs">{{ label[d.type] }}</p>
              </div>
              <span class="tabular-nums">{{ d.count }} วิชา</span>
            </div>
          } @empty {
            <p class="text-muted-foreground text-sm">ยังไม่มีกำหนดการสอบ</p>
          }
        </div>
      </section>
    </div>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ form.assessment_id ? 'แก้ไขการประเมิน' : 'เพิ่มการประเมิน' }}</h3>
          <p hlmDialogDescription>{{ ac.sectionLabel(selected()) }} · น้ำหนักที่เหลือ {{ remaining() }}%</p>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ประเภท" [required]="true">
            <hlm-native-select [(ngModel)]="form.assessment_type">
              @for (t of types; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          @if (form.assessment_type === 'ATTENDANCE') {
            <p class="text-muted-foreground self-end text-xs sm:pb-2">คะแนน = เวลาเรียน (%) × คะแนนเต็ม คำนวณอัตโนมัติจากการเช็กชื่อ ไม่ต้องบันทึกเอง</p>
          } @else {
            <app-field label="วันที่สอบ" hint="เว้นว่างสำหรับคะแนนเก็บตลอดภาค">
              <input hlmInput type="date" [(ngModel)]="form.exam_date" />
            </app-field>
          }
          <app-field label="ชื่อการประเมิน" [required]="true" class="sm:col-span-2">
            <input hlmInput [(ngModel)]="form.title" />
          </app-field>
          <app-field label="คะแนนเต็ม" [required]="true">
            <input hlmInput type="number" min="1" [(ngModel)]="form.max_score" />
          </app-field>
          <app-field label="น้ำหนัก (%)" [required]="true">
            <input hlmInput type="number" min="0" max="100" [(ngModel)]="form.weight" />
          </app-field>
          <app-field label="สถานะ">
            <hlm-native-select [(ngModel)]="form.status">
              <option hlmNativeSelectOption value="PLANNED">รอดำเนินการ</option>
              <option hlmNativeSelectOption value="DONE">ดำเนินการแล้ว</option>
            </hlm-native-select>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="formOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="save()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AssessmentsPage {
  protected readonly ac = inject(AcademicService);
  readonly sectionParam = input<string | undefined>(undefined, { alias: 'section' });
  protected readonly selected = sectionSelection(this.ac, this.sectionParam);
  protected readonly label = ASSESSMENT_LABEL;
  protected readonly types = ASSESSMENT_TYPES;
  protected readonly standardText = STANDARD_ASSESSMENT_TEXT;
  protected readonly formOpen = signal(false);
  protected form = { assessment_id: '', assessment_type: 'QUIZ' as AssessmentType, title: '', exam_date: '', max_score: 10, weight: 10, status: 'PLANNED' as AcAssessment['status'] };

  private readonly scoredCount = computed(() => {
    const map = new Map<string, number>();
    for (const s of this.ac.db().scores) if (s.score !== null) map.set(s.assessment_id, (map.get(s.assessment_id) ?? 0) + 1);
    return map;
  });

  protected readonly rows = computed(() =>
    this.ac
      .db()
      .assessments.filter((a) => a.section_id === this.selected())
      .map((a) => ({ ...a, scored: this.scoredCount().get(a.assessment_id) ?? 0 }))
      .sort((a, b) => ASSESSMENT_ORDER[a.assessment_type] - ASSESSMENT_ORDER[b.assessment_type]),
  );

  protected readonly total = computed(() => weightTotal(this.rows()));
  protected readonly enrolled = computed(() => this.ac.enrolled().get(this.selected())?.length ?? 0);
  protected remaining(): number {
    const own = this.rows().find((a) => a.assessment_id === this.form.assessment_id)?.weight ?? 0;
    return Math.round((100 - this.total() + own) * 100) / 100;
  }

  protected readonly stats = computed(() => {
    const ids = new Set(this.ac.openSections().map((s) => s.section_id));
    const bySection = new Map<string, AcAssessment[]>();
    for (const a of this.ac.db().assessments) {
      if (!ids.has(a.section_id)) continue;
      bySection.set(a.section_id, [...(bySection.get(a.section_id) ?? []), a]);
    }
    const all = [...bySection.values()].flat();
    return {
      with: bySection.size,
      without: ids.size - bySection.size,
      badWeight: [...bySection.values()].filter((list) => weightTotal(list) !== 100).length,
      upcoming: all.filter((a) => a.exam_date && a.exam_date > this.ac.today).length,
      unscored: all.filter((a) => a.exam_date && a.exam_date <= this.ac.today && !(this.scoredCount().get(a.assessment_id) ?? 0)).length,
    };
  });

  protected readonly calendar = computed(() => {
    const ids = new Set(this.ac.openSections().map((s) => s.section_id));
    const map = new Map<string, { key: string; date: string; type: AssessmentType; count: number }>();
    for (const a of this.ac.db().assessments) {
      if (!ids.has(a.section_id) || !a.exam_date) continue;
      const key = `${a.exam_date}|${a.assessment_type}`;
      const row = map.get(key) ?? { key, date: a.exam_date, type: a.assessment_type, count: 0 };
      row.count++;
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  });

  private standardDates(): Partial<Record<'QUIZ' | 'MIDTERM' | 'FINAL', string>> {
    const t = this.ac.term();
    if (!t) return {};
    return { QUIZ: addDays(t.start_date, 35), MIDTERM: addDays(t.start_date, 63), FINAL: addDays(t.end_date, -14) };
  }

  protected async applyOne(): Promise<void> {
    const id = this.selected();
    if (!id) return;
    const dates = this.standardDates();
    await this.ac.store.mutate(['assessments'], (db) => applyStandardAssessments(db, id, dates, this.ac.today));
    toast.success(`ใช้โครงสร้างมาตรฐานแล้ว: ${STANDARD_ASSESSMENT_TEXT}`);
  }

  protected async applyAll(): Promise<void> {
    const dates = this.standardDates();
    const ids = this.ac.openSections().map((s) => s.section_id);
    const n = await this.ac.store.mutate(['assessments'], (db) => ids.filter((id) => applyStandardAssessments(db, id, dates, this.ac.today) > 0).length);
    toast.success(`กำหนดโครงสร้างคะแนนมาตรฐานให้ ${n} รายวิชาแล้ว`);
  }

  protected openForm(a: AcAssessment | null): void {
    this.form = a
      ? { assessment_id: a.assessment_id, assessment_type: a.assessment_type, title: a.title, exam_date: a.exam_date ?? '', max_score: a.max_score, weight: a.weight, status: a.status }
      : { assessment_id: '', assessment_type: 'QUIZ', title: '', exam_date: this.ac.today, max_score: 10, weight: Math.max(0, 100 - this.total()), status: 'PLANNED' };
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const sectionId = this.selected();
    const max = Number(f.max_score);
    const weight = Number(f.weight);
    if (!f.title.trim() || !max || max < 1 || Number.isNaN(weight) || weight < 0 || !sectionId) {
      toast.error('กรุณากรอกชื่อ คะแนนเต็ม และน้ำหนักให้ถูกต้อง');
      return;
    }
    if (weight > this.remaining()) {
      toast.error(`น้ำหนักเกิน 100% (เหลือได้อีก ${this.remaining()}%)`);
      return;
    }
    const isAttendance = f.assessment_type === 'ATTENDANCE';
    if (isAttendance && this.rows().some((a) => a.assessment_type === 'ATTENDANCE' && a.assessment_id !== f.assessment_id)) {
      toast.error('รายวิชานี้มีคะแนนการเข้าเรียนอยู่แล้ว');
      return;
    }
    const examDate = isAttendance ? '' : f.exam_date;
    const term = this.ac.term();
    if (examDate && term && (examDate < term.start_date || examDate > term.end_date)) {
      toast.error('วันที่สอบต้องอยู่ในช่วงภาคเรียน');
      return;
    }
    await this.ac.store.mutate(['assessments'], (db) => {
      const values = { assessment_type: f.assessment_type, title: f.title.trim(), exam_date: examDate || null, max_score: max, weight, status: f.status };
      const row = f.assessment_id ? db.assessments.find((a) => a.assessment_id === f.assessment_id) : undefined;
      if (row) Object.assign(row, values);
      else db.assessments.push({ assessment_id: uid('AS'), section_id: sectionId, ...values });
    });
    this.formOpen.set(false);
    toast.success('บันทึกการประเมินแล้ว');
  }

  protected async remove(a: AcAssessment): Promise<void> {
    if (!confirm(`ลบ "${a.title}"?`)) return;
    await this.ac.store.mutate(['assessments'], (db) => {
      db.assessments = db.assessments.filter((x) => x.assessment_id !== a.assessment_id);
    });
    toast.success('ลบการประเมินแล้ว');
  }
}
