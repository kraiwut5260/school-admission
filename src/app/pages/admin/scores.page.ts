import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, labelOf, SUBJECT_FULL_SCORE, SUBJECTS, SUBJECTS_BY_LEVEL } from '../../core/master-data';
import type { GradeLevel, SubjectCode } from '../../core/models';
import { thaiDate } from '../../core/utils';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-scores-page',
  imports: [FormsModule, PageHeaderComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบบันทึกคะแนนสอบ" description="บันทึกคะแนนรายวิชา ระบบคำนวณคะแนนรวม เปอร์เซ็นต์ และลำดับที่ให้อัตโนมัติ" />

    <div hlmCard class="mb-6">
      <div hlmCardContent class="grid gap-3 md:grid-cols-3">
        <div class="flex flex-col gap-1.5">
          <label hlmLabel>ระดับชั้น</label>
          <hlm-native-select [ngModel]="level()" (ngModelChange)="level.set($event); session.set('')">
            @for (g of grades; track g.value) {
              <option hlmNativeSelectOption [value]="g.value">{{ g.label }}</option>
            }
          </hlm-native-select>
        </div>
        <div class="flex flex-col gap-1.5">
          <label hlmLabel>ห้องสอบ</label>
          <hlm-native-select [ngModel]="session()" (ngModelChange)="session.set($event)">
            <option hlmNativeSelectOption value="">ทุกห้อง</option>
            @for (s of sessions(); track s.session_id) {
              <option hlmNativeSelectOption [value]="s.session_id">{{ s.label }}</option>
            }
          </hlm-native-select>
        </div>
        <div class="flex flex-col justify-end gap-1.5">
          <p class="text-muted-foreground text-xs">บันทึกแล้ว {{ progress().done }} / {{ progress().total }} คน</p>
          <hlm-progress [value]="progress().total ? (progress().done / progress().total) * 100 : 0">
            <hlm-progress-indicator />
          </hlm-progress>
        </div>
      </div>
    </div>

    <div hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>ที่นั่ง</th>
                <th hlmTh>ผู้สมัคร</th>
                @for (s of subjects(); track s) {
                  <th hlmTh class="text-center">
                    {{ s | label: 'subject' }}
                    <span class="text-muted-foreground block text-[10px] font-normal">เต็ม {{ fullScore[s] }}</span>
                  </th>
                }
                <th hlmTh class="text-right">รวม</th>
                <th hlmTh class="text-right">%</th>
                <th hlmTh class="text-right">ลำดับ*</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (row of rows(); track row.no) {
                <tr hlmTr>
                  <td hlmTd class="font-mono text-xs">{{ row.seat }}</td>
                  <td hlmTd>
                    <p class="text-sm">{{ row.name }}</p>
                    <p class="text-muted-foreground font-mono text-[11px]">{{ row.no }} · {{ row.group }}</p>
                  </td>
                  @for (s of subjects(); track s) {
                    <td hlmTd class="text-center">
                      <input
                        hlmInput
                        type="number"
                        min="0"
                        [max]="fullScore[s]"
                        class="h-8 w-20 text-center"
                        [value]="row.scores[s] ?? ''"
                        (change)="save(row.no, s, $any($event.target).value)"
                      />
                    </td>
                  }
                  <td hlmTd class="text-right font-medium tabular-nums">{{ row.total }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ row.percent.toFixed(2) }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ row.rank }}</td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="10" class="text-muted-foreground py-8 text-center">ยังไม่มีผู้เข้าสอบในระดับชั้นนี้</td></tr>
              }
            </tbody>
          </table>
        </div>
        <p class="text-muted-foreground mt-3 text-xs">* ลำดับเบื้องต้นภายในกลุ่มชั้น/แผนการเรียนเดียวกัน · ยืนยันผลที่เมนูประกาศผล</p>
      </div>
    </div>
  `,
})
export class ScoresPage {
  protected readonly store = inject(AdmissionStore);
  protected readonly grades = GRADE_LEVELS;
  protected readonly fullScore = SUBJECT_FULL_SCORE;
  protected readonly level = signal<GradeLevel>('LOWER_SECONDARY');
  protected readonly session = signal('');

  protected readonly subjects = computed(() => SUBJECTS_BY_LEVEL[this.level()]);
  protected readonly sessions = computed(() =>
    this.store
      .db()
      .examSessions.filter((s) => s.grade_level === this.level())
      .map((s) => ({ session_id: s.session_id, label: `${thaiDate(s.exam_date)} · ${s.building} ห้อง ${s.room}` })),
  );

  private readonly allRows = computed(() => {
    const db = this.store.db();
    const rows = db.exams
      .filter((e) => {
        const s = db.examSessions.find((x) => x.session_id === e.session_id);
        return s?.grade_level === this.level();
      })
      .map((e) => {
        const a = db.applicants.find((x) => x.application_no === e.application_no)!;
        const scoreRows = db.scores.filter((s) => s.application_no === e.application_no);
        const scores = Object.fromEntries(scoreRows.map((s) => [s.subject, s.score])) as Partial<Record<SubjectCode, number | null>>;
        const total = scoreRows.reduce((sum, s) => sum + (s.score ?? 0), 0);
        const full = scoreRows.reduce((sum, s) => sum + s.full_score, 0);
        return {
          no: e.application_no,
          session_id: e.session_id,
          seat: e.seat_no,
          name: `${a.prefix_name}${a.first_name} ${a.last_name}`,
          groupKey: ops.groupKeyOf(a),
          group: `${a.entry_grade} ${a.program}`,
          scores,
          total,
          percent: full ? (total / full) * 100 : 0,
          complete: scoreRows.length > 0 && scoreRows.every((s) => s.score !== null),
          rank: 0,
        };
      });
    const byGroup = new Map<string, typeof rows>();
    rows.forEach((r) => byGroup.set(r.groupKey, [...(byGroup.get(r.groupKey) ?? []), r]));
    byGroup.forEach((list) => [...list].sort((x, y) => y.percent - x.percent).forEach((r, i) => (r.rank = i + 1)));
    return rows.sort((a, b) => a.seat.localeCompare(b.seat));
  });

  protected readonly rows = computed(() => this.allRows().filter((r) => !this.session() || r.session_id === this.session()));
  protected readonly progress = computed(() => ({
    done: this.rows().filter((r) => r.complete).length,
    total: this.rows().length,
  }));

  protected async save(no: string, subject: SubjectCode, raw: string): Promise<void> {
    const value = raw === '' ? null : Number(raw);
    if (value !== null && (Number.isNaN(value) || value < 0 || value > SUBJECT_FULL_SCORE[subject])) {
      toast.error(`คะแนน${labelOf(SUBJECTS, subject)}ต้องอยู่ระหว่าง 0 - ${SUBJECT_FULL_SCORE[subject]}`);
      return;
    }
    await this.store.mutate(['scores'], (db) => ops.setScore(db, no, subject, value));
  }
}
