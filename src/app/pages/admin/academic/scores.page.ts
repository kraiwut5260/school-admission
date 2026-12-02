import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { ASSESSMENT_LABEL, ASSESSMENT_ORDER } from '../../../core/academic/master';
import type { AcAssessment } from '../../../core/academic/models';
import { attendanceScore, mapGrade, pullAssignmentScores, round, setScore, tally, weightedTotal, weightTotal } from '../../../core/academic/ops';
import { ACADEMIC_OFFICER_ID } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { gradeTone, SectionPickerComponent, sectionSelection, TermSelectComponent } from './shared';
@Component({
  selector: 'app-scores-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatCardComponent, TermSelectComponent, SectionPickerComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="คะแนน (STUDENT_SCORE)" description="บันทึกคะแนนแต่ละการประเมิน ระบบคำนวณคะแนนรวมตามน้ำหนักและแสดงเกรดโดยประมาณทันที">
      <app-term-select />
    </app-page-header>

    <div class="mb-4 flex flex-wrap items-center gap-2">
      <app-section-picker [(value)]="selected" />
      <div class="ml-auto flex flex-wrap gap-2">
        <button hlmBtn variant="outline" size="sm" [disabled]="!hasAssignmentColumn()" (click)="pullHomework()"><ng-icon name="lucideRefreshCw" /> ดึงคะแนนจากการบ้าน</button>
        <button hlmBtn variant="outline" size="sm" [disabled]="!rows().length" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
        <button hlmBtn size="sm" [disabled]="!edits().size" (click)="save()"><ng-icon name="lucideSave" /> บันทึก ({{ edits().size }})</button>
      </div>
    </div>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="คะแนนเฉลี่ย (เต็ม 100)" [value]="stats().avg" icon="lucideSigma" />
      <app-stat-card label="คะแนนสูงสุด" [value]="stats().max" icon="lucideTrendingUp" iconClass="bg-emerald-100 text-emerald-700" [hint]="'ต่ำสุด ' + stats().min" />
      <app-stat-card label="ยังไม่มีคะแนน (ช่อง)" [value]="stats().blank" icon="lucideCircleAlert" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="คาดว่าไม่ผ่าน (< 50)" [value]="stats().failing" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" hint="เฉพาะผู้มีคะแนนครบ" />
    </div>

    <section hlmCard>
      <div hlmCardHeader>
        <h3 hlmCardTitle>สมุดบันทึกคะแนน · {{ ac.sectionLabel(selected()) }}</h3>
        <p hlmCardDescription>
          น้ำหนักรวม {{ weight() }}%
          @if (weight() !== 100) {
            <span class="text-red-600">(ต้องเท่ากับ 100% — แก้ไขที่เมนูการสอบ)</span>
          }
          · ช่องที่แก้ไขแล้วจะแสดงสีเหลืองจนกว่าจะกดบันทึก
        </p>
      </div>
      <div hlmCardContent>
        @if (!assessments().length) {
          <div class="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
            ยังไม่ได้กำหนดการสอบ/การประเมินของรายวิชานี้
            <a hlmBtn size="sm" routerLink="/admin/academic/assessments" [queryParams]="{ section: selected() }">กำหนดการประเมิน</a>
          </div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-sm">
              <thead>
                <tr class="bg-muted/50 text-xs">
                  <th class="border p-2 text-left">ที่</th>
                  <th class="border p-2 text-left">ชื่อ-นามสกุล</th>
                  <th class="border p-2 text-right">เวลาเรียน</th>
                  @for (a of assessments(); track a.assessment_id) {
                    <th class="border p-2 text-center">
                      {{ label[a.assessment_type] }}
                      <span class="text-muted-foreground block font-normal">เต็ม {{ a.max_score }} · {{ a.weight }}%</span>
                    </th>
                  }
                  <th class="border p-2 text-right">รวม (100)</th>
                  <th class="border p-2 text-center">เกรด*</th>
                </tr>
              </thead>
              <tbody>
                @for (r of rows(); track r.student_id; let i = $index) {
                  <tr class="hover:bg-muted/30">
                    <td class="border p-1.5 text-right text-xs tabular-nums">{{ i + 1 }}</td>
                    <td class="border p-1.5 whitespace-nowrap">
                      {{ r.name }}
                      <span class="text-muted-foreground block font-mono text-[11px]">{{ r.student_id }}</span>
                    </td>
                    <td class="border p-1.5 text-right text-xs tabular-nums" [class.text-red-600]="r.rate < minAttendance">{{ r.rate }}%</td>
                    @for (a of assessments(); track a.assessment_id) {
                      @if (a.assessment_type === 'ATTENDANCE') {
                        <td class="bg-muted/40 border p-1.5 text-right text-sm tabular-nums" title="คำนวณจากเวลาเรียนอัตโนมัติ">{{ r.scores[a.assessment_id] }}</td>
                      } @else {
                        <td class="border p-1" [class.bg-amber-50]="edits().has(a.assessment_id + '|' + r.student_id)">
                          <input
                            type="number"
                            class="focus:ring-primary/40 w-16 rounded border bg-transparent px-1.5 py-1 text-right text-sm tabular-nums focus:ring-2 focus:outline-none"
                            min="0"
                            [max]="a.max_score"
                            step="0.5"
                            [ngModel]="r.scores[a.assessment_id]"
                            (change)="edit(a.assessment_id, a.max_score, r.student_id, $any($event.target).value)"
                          />
                        </td>
                      }
                    }
                    <td class="border p-1.5 text-right font-medium tabular-nums">
                      {{ r.total }}
                      @if (!r.complete) {
                        <span class="text-muted-foreground block text-[10px]">ยังไม่ครบ</span>
                      }
                    </td>
                    <td class="border p-1.5 text-center">
                      <span class="rounded px-1.5 py-0.5 text-xs font-semibold" [class]="tone(r.grade)">{{ r.grade }}</span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="text-muted-foreground mt-2 text-xs">คะแนนการเข้าเรียน = เวลาเรียน (%) × คะแนนเต็ม คำนวณอัตโนมัติจากการเช็กชื่อ</p>
          <p class="text-muted-foreground text-xs">* เกรดโดยประมาณจากเกณฑ์ปัจจุบัน — ผลการเรียนจริงคำนวณและอนุมัติที่เมนู "ผลการเรียน"</p>
        }
      </div>
    </section>
  `,
})
export class ScoresPage {
  protected readonly ac = inject(AcademicService);
  readonly sectionParam = input<string | undefined>(undefined, { alias: 'section' });
  protected readonly selected = sectionSelection(this.ac, this.sectionParam);
  protected readonly label = ASSESSMENT_LABEL;
  protected readonly tone = gradeTone;
  protected readonly minAttendance = this.ac.db().meta.min_attendance;

  protected readonly edits = linkedSignal<string, Map<string, number | null>>({
    source: () => this.selected(),
    computation: () => new Map(),
  });

  protected readonly assessments = computed(() =>
    this.ac
      .db()
      .assessments.filter((a) => a.section_id === this.selected())
      .sort((a, b) => ASSESSMENT_ORDER[a.assessment_type] - ASSESSMENT_ORDER[b.assessment_type]),
  );
  protected readonly weight = computed(() => weightTotal(this.assessments()));
  protected readonly hasAssignmentColumn = computed(() => this.assessments().some((a) => a.assessment_type === 'ASSIGNMENT'));

  private readonly scoreMap = computed(() => {
    const ids = new Set(this.assessments().map((a) => a.assessment_id));
    return new Map(this.ac.db().scores.filter((s) => ids.has(s.assessment_id)).map((s) => [`${s.assessment_id}|${s.student_id}`, s.score]));
  });

  protected readonly rows = computed(() => {
    const names = this.ac.studentNames();
    const scores = this.scoreMap();
    const edits = this.edits();
    const att = this.ac.attendance().get(this.selected());
    const config = this.ac.db().gradeConfig;
    const subject = this.ac.sectionById().get(this.selected())?.subject;
    const countsGpa = this.ac.db().subjectTypes.find((t) => t.code === subject?.subject_type)?.counts_gpa ?? true;
    return (this.ac.enrolled().get(this.selected()) ?? [])
      .map((sid) => {
        const rate = tally(att?.get(sid) ?? []).rate;
        const value = (a: AcAssessment) => {
          if (a.assessment_type === 'ATTENDANCE') return attendanceScore(a.max_score, rate);
          const k = `${a.assessment_id}|${sid}`;
          return edits.has(k) ? edits.get(k)! : (scores.get(k) ?? null);
        };
        const byId: Record<string, number | null> = {};
        for (const a of this.assessments()) byId[a.assessment_id] = value(a);
        const { total, complete } = weightedTotal(this.assessments(), value);
        let grade = '-';
        if (rate < this.minAttendance) grade = 'มส';
        else if (!complete) grade = 'ร';
        else if (!countsGpa) grade = total >= 50 ? 'ผ' : 'มผ';
        else grade = mapGrade(config, total)?.grade_code ?? '-';
        return { student_id: sid, name: names.get(sid) ?? sid, scores: byId, total, complete, rate, grade };
      })
      .sort((a, b) => a.student_id.localeCompare(b.student_id));
  });

  protected readonly stats = computed(() => {
    const rows = this.rows();
    const done = rows.filter((r) => r.complete);
    const totals = done.map((r) => r.total);
    return {
      avg: totals.length ? round(totals.reduce((a, b) => a + b, 0) / totals.length, 1) : 0,
      max: totals.length ? Math.max(...totals) : 0,
      min: totals.length ? Math.min(...totals) : 0,
      blank: rows.reduce((n, r) => n + Object.values(r.scores).filter((v) => v === null).length, 0),
      failing: done.filter((r) => r.total < 50).length,
    };
  });

  protected edit(assessmentId: string, max: number, studentId: string, raw: string): void {
    const v = raw === '' ? null : Number(raw);
    if (v !== null && (Number.isNaN(v) || v < 0 || v > max)) {
      toast.error(`คะแนนต้องอยู่ระหว่าง 0–${max}`);
      return;
    }
    this.edits.update((m) => new Map(m).set(`${assessmentId}|${studentId}`, v));
  }

  protected async save(): Promise<void> {
    const edits = this.edits();
    const now = this.ac.now();
    const by = this.ac.sectionById().get(this.selected())?.teacherId ?? ACADEMIC_OFFICER_ID;
    await this.ac.store.mutate(['scores', 'assessments'], (db) => {
      const touched = new Set<string>();
      for (const [key, value] of edits) {
        const [aid, sid] = key.split('|');
        setScore(db, aid, sid, value, by, now);
        touched.add(aid);
      }
      for (const a of db.assessments) if (touched.has(a.assessment_id) && a.status === 'PLANNED') a.status = 'DONE';
    });
    this.edits.set(new Map());
    toast.success(`บันทึกคะแนน ${edits.size} ช่องแล้ว`);
  }

  protected async pullHomework(): Promise<void> {
    const id = this.selected();
    const by = this.ac.sectionById().get(id)?.teacherId ?? ACADEMIC_OFFICER_ID;
    const n = await this.ac.store.mutate(['scores'], (db) => pullAssignmentScores(db, id, by, this.ac.now()));
    if (n) toast.success(`ดึงคะแนนการบ้าน (งานที่ปิดรับแล้ว) ให้ ${n} คน`);
    else toast.info('ยังไม่มีงานที่ปิดรับและตรวจแล้ว');
  }

  protected exportCsv(): void {
    const s = this.ac.sectionById().get(this.selected());
    downloadCsv(`scores-${s?.section_code ?? 'section'}.csv`, [
      ['เลขประจำตัว', 'ชื่อ-นามสกุล', 'เวลาเรียน (%)', ...this.assessments().map((a) => `${a.title} (${a.max_score})`), 'รวม', 'เกรด'],
      ...this.rows().map((r) => [r.student_id, r.name, r.rate, ...this.assessments().map((a) => r.scores[a.assessment_id]), r.total, r.grade]),
    ]);
  }
}
