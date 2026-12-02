import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { ASSIGNMENT_STATUS_LABEL, SUBMISSION_STATUS_LABEL } from '../../../core/academic/master';
import type { AcAssignment, AcSubmission, SubmissionStatus } from '../../../core/academic/models';
import { closeAssignment, submissionStatusFor } from '../../../core/academic/ops';
import { downloadCsv, uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { SectionPickerComponent, sectionSelection, TermSelectComponent } from './shared';

interface Row {
  key: string;
  student_id: string;
  name: string;
  submission_id: string | null;
  status: SubmissionStatus | 'PENDING';
  submitted_at: string | null;
  score: number | null;
  feedback: string;
}

const STATUS_TONE: Record<SubmissionStatus | 'PENDING', string> = {
  SUBMITTED: 'bg-emerald-100 text-emerald-800',
  LATE: 'bg-amber-100 text-amber-800',
  MISSING: 'bg-red-100 text-red-800',
  PENDING: 'bg-muted text-muted-foreground',
};

@Component({
  selector: 'app-assignments-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, SectionPickerComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="การบ้าน (ASSIGNMENT / ASSIGNMENT_SUBMISSION)" description="มอบหมายงาน ติดตามการส่ง (ตรงเวลา / ส่งช้า / ไม่ส่ง) และตรวจให้คะแนน">
      <app-term-select />
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="งานที่มอบหมาย (ทั้งภาค)" [value]="termStats().total" icon="lucideNotebookPen" [hint]="'เปิดรับอยู่ ' + termStats().open + ' งาน'" />
      <app-stat-card label="รอตรวจ" [value]="termStats().ungraded" icon="lucideHourglass" iconClass="bg-amber-100 text-amber-700" hint="งานที่ส่งแล้วแต่ยังไม่ให้คะแนน" />
      <app-stat-card label="อัตราส่งตรงเวลา (%)" [value]="termStats().onTime" icon="lucideCircleCheck" iconClass="bg-emerald-100 text-emerald-700" />
      <app-stat-card label="ไม่ส่งงาน" [value]="termStats().missing" icon="lucideCircleX" iconClass="bg-red-100 text-red-700" hint="รายการ (คน-งาน)" />
    </div>

    <div class="mb-4 flex flex-wrap items-center gap-2">
      <app-section-picker [(value)]="selected" />
      <button hlmBtn size="sm" class="ml-auto" [disabled]="!selected()" (click)="openForm(null)"><ng-icon name="lucidePlus" /> มอบหมายงาน</button>
    </div>

    <div class="grid gap-6 xl:grid-cols-3">
      <section class="space-y-2">
        @for (a of assignments(); track a.assignment_id) {
          <button
            type="button"
            class="bg-card w-full rounded-xl border p-3 text-left text-sm shadow-xs transition"
            [class]="assignmentId() === a.assignment_id ? 'border-primary ring-primary/30 ring-2' : 'hover:border-primary/50'"
            (click)="assignmentId.set(a.assignment_id)"
          >
            <div class="flex items-start justify-between gap-2">
              <span class="font-medium">{{ a.title }}</span>
              <span hlmBadge [variant]="a.status === 'OPEN' ? 'default' : 'secondary'">{{ assignmentStatus[a.status] }}</span>
            </div>
            <p class="text-muted-foreground mt-1 text-xs">กำหนดส่ง {{ a.due_date | thaiDate }} · เต็ม {{ a.max_score }} คะแนน</p>
            <div class="mt-2 flex flex-wrap gap-1 text-[11px]">
              <span class="rounded bg-emerald-100 px-1.5 text-emerald-800">ตรงเวลา {{ a.onTime }}</span>
              <span class="rounded bg-amber-100 px-1.5 text-amber-800">ช้า {{ a.late }}</span>
              <span class="rounded bg-red-100 px-1.5 text-red-800">ไม่ส่ง {{ a.missing }}</span>
              @if (a.ungraded) {
                <span class="rounded bg-violet-100 px-1.5 text-violet-800">รอตรวจ {{ a.ungraded }}</span>
              }
            </div>
          </button>
        } @empty {
          <p class="text-muted-foreground rounded-xl border border-dashed py-10 text-center text-sm">ยังไม่มีงานในรายวิชานี้</p>
        }
      </section>

      <section hlmCard class="xl:col-span-2">
        @if (assignment(); as a) {
          <div hlmCardHeader>
            <h3 hlmCardTitle>{{ a.title }}</h3>
            <p hlmCardDescription>
              มอบหมาย {{ a.assigned_date | thaiDate }} · กำหนดส่ง {{ a.due_date | thaiDate }} · คะแนนเต็ม {{ a.max_score }}
              @if (a.description) {
                <br />{{ a.description }}
              }
            </p>
          </div>
          <div hlmCardContent class="flex flex-wrap gap-2">
            <button hlmBtn size="sm" [disabled]="!edits().size" (click)="saveScores()"><ng-icon name="lucideSave" /> บันทึกคะแนน ({{ edits().size }})</button>
            @if (a.status === 'OPEN') {
              <button hlmBtn variant="outline" size="sm" (click)="close(a)"><ng-icon name="lucideLock" /> ปิดรับงาน</button>
            } @else {
              <button hlmBtn variant="outline" size="sm" (click)="reopen(a)"><ng-icon name="lucideLockOpen" /> เปิดรับงานอีกครั้ง</button>
            }
            <button hlmBtn variant="ghost" size="sm" (click)="openForm(a)"><ng-icon name="lucidePencilLine" /> แก้ไข</button>
            <button hlmBtn variant="ghost" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
            @if (!hasSubmissions()) {
              <button hlmBtn variant="ghost" size="sm" (click)="remove(a)"><ng-icon name="lucideTrash2" /> ลบ</button>
            }
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>นักเรียน</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh>ส่งเมื่อ</th>
                    <th hlmTh class="w-24">คะแนน</th>
                    <th hlmTh>ข้อเสนอแนะ</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of rows(); track r.key) {
                    <tr hlmTr>
                      <td hlmTd>
                        {{ r.name }}
                        <span class="text-muted-foreground block font-mono text-xs">{{ r.student_id }}</span>
                      </td>
                      <td hlmTd><span class="rounded-md px-2 py-0.5 text-xs" [class]="tone[r.status]">{{ statusText(r.status) }}</span></td>
                      <td hlmTd class="text-xs">
                        @if (r.submitted_at) {
                          {{ r.submitted_at | thaiDate: true }}
                        } @else if (r.status === 'PENDING') {
                          <button hlmBtn variant="outline" size="sm" (click)="recordSubmission(r)"><ng-icon name="lucideUpload" /> บันทึกการส่ง</button>
                        } @else {
                          -
                        }
                      </td>
                      <td hlmTd>
                        @if (r.submission_id) {
                          <input
                            hlmInput
                            type="number"
                            class="h-8 w-20"
                            min="0"
                            [max]="a.max_score"
                            [ngModel]="r.score"
                            (change)="edit(r, 'score', $any($event.target).value)"
                          />
                        }
                      </td>
                      <td hlmTd>
                        @if (r.submission_id) {
                          <input hlmInput class="h-8" [ngModel]="r.feedback" (change)="edit(r, 'feedback', $any($event.target).value)" />
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else {
          <div hlmCardContent class="text-muted-foreground flex flex-col items-center gap-2 py-16 text-center text-sm">
            <ng-icon name="lucideNotebookPen" class="text-4xl" />
            เลือกงานเพื่อดูการส่งและให้คะแนน
          </div>
        }
      </section>
    </div>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ form.assignment_id ? 'แก้ไขงาน' : 'มอบหมายงาน' }}</h3>
          <p hlmDialogDescription>{{ ac.sectionLabel(selected()) }}</p>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-3">
          <app-field label="ชื่องาน" [required]="true" class="sm:col-span-3">
            <input hlmInput [(ngModel)]="form.title" />
          </app-field>
          <app-field label="รายละเอียด" class="sm:col-span-3">
            <textarea hlmTextarea rows="3" [(ngModel)]="form.description"></textarea>
          </app-field>
          <app-field label="บทเรียน" class="sm:col-span-3">
            <hlm-native-select [(ngModel)]="form.lesson_id">
              <option hlmNativeSelectOption value="">- ไม่ระบุ -</option>
              @for (l of lessons(); track l.lesson_id) {
                <option hlmNativeSelectOption [value]="l.lesson_id">ครั้งที่ {{ l.lesson_no }} · {{ l.topic }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="วันที่มอบหมาย" [required]="true">
            <input hlmInput type="date" [(ngModel)]="form.assigned_date" />
          </app-field>
          <app-field label="กำหนดส่ง" [required]="true">
            <input hlmInput type="date" [(ngModel)]="form.due_date" />
          </app-field>
          <app-field label="คะแนนเต็ม" [required]="true">
            <input hlmInput type="number" min="1" [(ngModel)]="form.max_score" />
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
export class AssignmentsPage {
  protected readonly ac = inject(AcademicService);
  readonly sectionParam = input<string | undefined>(undefined, { alias: 'section' });
  protected readonly selected = sectionSelection(this.ac, this.sectionParam);
  protected readonly assignmentStatus = ASSIGNMENT_STATUS_LABEL;
  protected readonly tone = STATUS_TONE;
  protected readonly formOpen = signal(false);
  protected form = { assignment_id: '', title: '', description: '', lesson_id: '', assigned_date: '', due_date: '', max_score: 10 };

  protected readonly lessons = computed(() =>
    this.ac
      .db()
      .lessons.filter((l) => l.section_id === this.selected())
      .sort((a, b) => a.lesson_no - b.lesson_no),
  );

  private readonly submissionsByAssignment = computed(() => {
    const map = new Map<string, AcSubmission[]>();
    for (const s of this.ac.db().submissions) {
      const list = map.get(s.assignment_id) ?? [];
      list.push(s);
      map.set(s.assignment_id, list);
    }
    return map;
  });

  protected readonly termStats = computed(() => {
    const ids = new Set(this.ac.sections().map((s) => s.section_id));
    const assignments = this.ac.db().assignments.filter((a) => ids.has(a.section_id));
    const subs = assignments.flatMap((a) => this.submissionsByAssignment().get(a.assignment_id) ?? []);
    const done = subs.filter((s) => s.status !== 'MISSING').length;
    return {
      total: assignments.length,
      open: assignments.filter((a) => a.status === 'OPEN').length,
      ungraded: subs.filter((s) => s.status !== 'MISSING' && s.score === null).length,
      missing: subs.filter((s) => s.status === 'MISSING').length,
      onTime: subs.length ? Math.round((subs.filter((s) => s.status === 'SUBMITTED').length / subs.length) * 100) : 0,
      done,
    };
  });

  protected readonly assignments = computed(() =>
    this.ac
      .db()
      .assignments.filter((a) => a.section_id === this.selected())
      .sort((a, b) => b.due_date.localeCompare(a.due_date))
      .map((a) => {
        const subs = this.submissionsByAssignment().get(a.assignment_id) ?? [];
        return {
          ...a,
          onTime: subs.filter((s) => s.status === 'SUBMITTED').length,
          late: subs.filter((s) => s.status === 'LATE').length,
          missing: subs.filter((s) => s.status === 'MISSING').length,
          ungraded: subs.filter((s) => s.status !== 'MISSING' && s.score === null).length,
        };
      }),
  );

  protected readonly assignmentId = linkedSignal<string[], string>({
    source: () => this.assignments().map((a) => a.assignment_id),
    computation: (ids, prev) => (prev && ids.includes(prev.value) ? prev.value : (ids[0] ?? '')),
  });
  protected readonly assignment = computed(() => this.ac.db().assignments.find((a) => a.assignment_id === this.assignmentId()));
  protected readonly hasSubmissions = computed(() => (this.submissionsByAssignment().get(this.assignmentId()) ?? []).some((s) => s.status !== 'MISSING'));

  protected readonly edits = linkedSignal<string, Map<string, { score: number | null; feedback: string }>>({
    source: () => this.assignmentId(),
    computation: () => new Map(),
  });

  protected readonly rows = computed<Row[]>(() => {
    const a = this.assignment();
    if (!a) return [];
    const names = this.ac.studentNames();
    const subs = new Map((this.submissionsByAssignment().get(a.assignment_id) ?? []).map((s) => [s.student_id, s]));
    const students = new Set([...(this.ac.enrolled().get(a.section_id) ?? []), ...subs.keys()]);
    const edits = this.edits();
    const order: Record<Row['status'], number> = { PENDING: 0, SUBMITTED: 1, LATE: 2, MISSING: 3 };
    return [...students]
      .map((sid) => {
        const s = subs.get(sid);
        const e = s ? edits.get(s.submission_id) : undefined;
        return {
          key: sid,
          student_id: sid,
          name: names.get(sid) ?? sid,
          submission_id: s?.submission_id ?? null,
          status: s?.status ?? 'PENDING',
          submitted_at: s?.submitted_at ?? null,
          score: e ? e.score : (s?.score ?? null),
          feedback: e ? e.feedback : (s?.feedback ?? ''),
        } satisfies Row;
      })
      .sort((x, y) => order[x.status] - order[y.status] || x.student_id.localeCompare(y.student_id));
  });

  protected statusText(s: Row['status']): string {
    return s === 'PENDING' ? 'ยังไม่ส่ง' : SUBMISSION_STATUS_LABEL[s];
  }

  protected edit(r: Row, field: 'score' | 'feedback', value: string): void {
    if (!r.submission_id) return;
    const max = this.assignment()?.max_score ?? 0;
    const current = { score: r.score, feedback: r.feedback };
    if (field === 'score') {
      const v = value === '' ? null : Number(value);
      if (v !== null && (Number.isNaN(v) || v < 0 || v > max)) {
        toast.error(`คะแนนต้องอยู่ระหว่าง 0–${max}`);
        return;
      }
      current.score = v;
    } else {
      current.feedback = value;
    }
    this.edits.update((m) => new Map(m).set(r.submission_id!, current));
  }

  protected async saveScores(): Promise<void> {
    const edits = this.edits();
    await this.ac.store.mutate(['submissions'], (db) => {
      for (const s of db.submissions) {
        const e = edits.get(s.submission_id);
        if (e) Object.assign(s, e);
      }
    });
    this.edits.set(new Map());
    toast.success(`บันทึกคะแนน ${edits.size} รายการแล้ว`);
  }

  protected async recordSubmission(r: Row): Promise<void> {
    const a = this.assignment();
    if (!a) return;
    const at = this.ac.now();
    const status = submissionStatusFor(at, a.due_date);
    await this.ac.store.mutate(['submissions'], (db) => {
      db.submissions.push({ submission_id: uid('SB'), assignment_id: a.assignment_id, student_id: r.student_id, submitted_at: at, file_path: `submissions/${r.student_id}.pdf`, score: null, feedback: '', status });
    });
    toast.success(`บันทึกการส่งงานของ ${r.name} (${SUBMISSION_STATUS_LABEL[status]})`);
  }

  protected async close(a: AcAssignment): Promise<void> {
    const n = await this.ac.store.mutate(['assignments', 'submissions'], (db) => closeAssignment(db, a.assignment_id));
    toast.success(`ปิดรับงานแล้ว · บันทึก "ไม่ส่ง" ${n} คน (คะแนน 0)`);
  }

  protected async reopen(a: AcAssignment): Promise<void> {
    await this.ac.store.mutate(['assignments', 'submissions'], (db) => {
      const row = db.assignments.find((x) => x.assignment_id === a.assignment_id);
      if (row) row.status = 'OPEN';
      db.submissions = db.submissions.filter((s) => !(s.assignment_id === a.assignment_id && s.status === 'MISSING'));
    });
    toast.success('เปิดรับงานอีกครั้งแล้ว (ลบรายการ "ไม่ส่ง" ออก)');
  }

  protected openForm(a: AcAssignment | null): void {
    const due = new Date(this.ac.today);
    due.setDate(due.getDate() + 7);
    this.form = a
      ? { assignment_id: a.assignment_id, title: a.title, description: a.description, lesson_id: a.lesson_id ?? '', assigned_date: a.assigned_date, due_date: a.due_date, max_score: a.max_score }
      : { assignment_id: '', title: '', description: '', lesson_id: '', assigned_date: this.ac.today, due_date: due.toISOString().slice(0, 10), max_score: 10 };
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const sectionId = this.selected();
    const max = Number(f.max_score);
    if (!f.title.trim() || !f.assigned_date || !f.due_date || !sectionId) {
      toast.error('กรุณากรอกชื่องาน วันที่มอบหมาย และกำหนดส่ง');
      return;
    }
    if (f.due_date < f.assigned_date) {
      toast.error('กำหนดส่งต้องไม่ก่อนวันที่มอบหมาย');
      return;
    }
    if (!max || max < 1) {
      toast.error('คะแนนเต็มต้องมากกว่า 0');
      return;
    }
    const id = f.assignment_id || uid('AG');
    await this.ac.store.mutate(['assignments'], (db) => {
      const values = { title: f.title.trim(), description: f.description.trim(), lesson_id: f.lesson_id || null, assigned_date: f.assigned_date, due_date: f.due_date, max_score: max };
      const row = db.assignments.find((a) => a.assignment_id === id);
      if (row) Object.assign(row, values);
      else db.assignments.push({ assignment_id: id, section_id: sectionId, status: 'OPEN', ...values });
    });
    this.formOpen.set(false);
    this.assignmentId.set(id);
    toast.success('บันทึกงานแล้ว');
  }

  protected async remove(a: AcAssignment): Promise<void> {
    if (!confirm(`ลบงาน "${a.title}"?`)) return;
    await this.ac.store.mutate(['assignments', 'submissions'], (db) => {
      db.assignments = db.assignments.filter((x) => x.assignment_id !== a.assignment_id);
      db.submissions = db.submissions.filter((s) => s.assignment_id !== a.assignment_id);
    });
    toast.success('ลบงานแล้ว');
  }

  protected exportCsv(): void {
    const a = this.assignment();
    if (!a) return;
    downloadCsv(`assignment-${a.assignment_id}.csv`, [
      ['เลขประจำตัว', 'ชื่อ-นามสกุล', 'สถานะ', 'ส่งเมื่อ', `คะแนน (เต็ม ${a.max_score})`, 'ข้อเสนอแนะ'],
      ...this.rows().map((r) => [r.student_id, r.name, this.statusText(r.status), r.submitted_at, r.score, r.feedback]),
    ]);
  }
}
