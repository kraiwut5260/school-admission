import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import * as ops from '../../core/admission-ops';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS } from '../../core/master-data';
import type { ExamSession, GradeLevel } from '../../core/models';
import { uid } from '../../core/utils';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-exams-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ระบบสอบคัดเลือก" description="จัดรอบสอบ วันสอบ เวลา อาคาร ห้องสอบ และเลขที่นั่งสอบ">
      <button hlmBtn size="sm" (click)="openCreate()">
        <ng-icon name="lucidePlus" />
        เพิ่มห้องสอบ
      </button>
    </app-page-header>

    <div class="space-y-6">
      @for (g of levels(); track g.value) {
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>{{ g.label }}</h3>
            <p hlmCardDescription>
              ผ่านคุณสมบัติ {{ g.eligible }} คน · จัดที่นั่งแล้ว {{ g.assigned }} คน · รอจัด {{ g.waiting }} คน · ที่นั่งว่าง {{ g.free }}
            </p>
            <div hlmCardAction>
              <button hlmBtn size="sm" [disabled]="!g.waiting" (click)="autoAssign(g.value)">
                <ng-icon name="lucideWandSparkles" />
                จัดที่นั่งอัตโนมัติ
              </button>
            </div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>วันสอบ</th>
                    <th hlmTh>เวลา</th>
                    <th hlmTh>อาคาร</th>
                    <th hlmTh>ห้องสอบ</th>
                    <th hlmTh class="w-48">ที่นั่ง</th>
                    <th hlmTh class="text-right"></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (s of g.sessions; track s.session.session_id) {
                    <tr hlmTr>
                      <td hlmTd>{{ s.session.exam_date | thaiDate }}</td>
                      <td hlmTd>{{ s.session.exam_time }}</td>
                      <td hlmTd>{{ s.session.building }}</td>
                      <td hlmTd>{{ s.session.room }}</td>
                      <td hlmTd>
                        <div class="flex items-center gap-2">
                          <hlm-progress [value]="(s.taken / s.session.capacity) * 100" class="w-24">
                            <hlm-progress-indicator />
                          </hlm-progress>
                          <span class="text-xs tabular-nums">{{ s.taken }}/{{ s.session.capacity }}</span>
                        </div>
                      </td>
                      <td hlmTd class="text-right">
                        <div class="flex justify-end gap-1">
                          <button hlmBtn variant="outline" size="sm" (click)="viewing.set(s.session.session_id)">
                            <ng-icon name="lucideUsers" /> รายชื่อ
                          </button>
                          <button hlmBtn variant="ghost" size="icon-sm" [disabled]="s.taken > 0" (click)="remove(s.session.session_id)">
                            <ng-icon name="lucideTrash2" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground text-center">ยังไม่มีห้องสอบ</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      }
    </div>

    <hlm-dialog [state]="viewing() ? 'open' : 'closed'" (closed)="viewing.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-3xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>รายชื่อผู้เข้าสอบ ห้อง {{ viewingSession()?.room }}</h3>
          <p hlmDialogDescription>{{ viewingSession()?.exam_date | thaiDate }} · {{ viewingSession()?.exam_time }} · {{ viewingSession()?.building }}</p>
        </hlm-dialog-header>
        <div class="max-h-[60vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>เลขที่นั่ง</th>
                <th hlmTh>เลขที่สมัคร</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>ชั้น/แผน</th>
                <th hlmTh class="text-right">บัตรสอบ</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (row of seatList(); track row.e.application_no) {
                <tr hlmTr>
                  <td hlmTd class="font-mono">{{ row.e.seat_no }}</td>
                  <td hlmTd class="font-mono text-xs">{{ row.e.application_no }}</td>
                  <td hlmTd>{{ row.name }}</td>
                  <td hlmTd class="text-xs">{{ row.detail }}</td>
                  <td hlmTd class="text-right">
                    <a hlmBtn variant="ghost" size="icon-sm" [routerLink]="['/print/exam-card', row.e.application_no]" target="_blank">
                      <ng-icon name="lucidePrinter" />
                    </a>
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="5" class="text-muted-foreground text-center">ยังไม่มีผู้เข้าสอบ</td></tr>
              }
            </tbody>
          </table>
        </div>
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="creating() ? 'open' : 'closed'" (closed)="creating.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>เพิ่มห้องสอบ</h3>
        </hlm-dialog-header>
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2 flex flex-col gap-1.5">
            <label hlmLabel>ระดับชั้น</label>
            <hlm-native-select [(ngModel)]="draft.grade_level">
              @for (g of grades; track g.value) {
                <option hlmNativeSelectOption [value]="g.value">{{ g.label }}</option>
              }
            </hlm-native-select>
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>วันสอบ</label>
            <input hlmInput type="date" [(ngModel)]="draft.exam_date" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>เวลา</label>
            <input hlmInput [(ngModel)]="draft.exam_time" placeholder="08:30-12:00" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>อาคาร</label>
            <input hlmInput [(ngModel)]="draft.building" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>ห้องสอบ</label>
            <input hlmInput [(ngModel)]="draft.room" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label hlmLabel>จำนวนที่นั่ง</label>
            <input hlmInput type="number" min="1" [(ngModel)]="draft.capacity" />
          </div>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="creating.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="create()">
            <ng-icon name="lucideSave" /> บันทึก
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ExamsPage {
  protected readonly store = inject(AdmissionStore);
  protected readonly grades = GRADE_LEVELS;
  protected readonly viewing = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected draft: Omit<ExamSession, 'session_id'> = this.blankDraft();

  private today(): string {
    return this.store.now().slice(0, 10);
  }

  protected readonly levels = computed(() => {
    const db = this.store.db();
    return GRADE_LEVELS.map((g) => {
      const sessions = db.examSessions
        .filter((s) => s.grade_level === g.value)
        .sort((a, b) => (a.exam_date + a.room).localeCompare(b.exam_date + b.room))
        .map((session) => ({ session, taken: db.exams.filter((e) => e.session_id === session.session_id).length }));
      const eligible = this.store.applicants().filter((a) => a.grade_level === g.value && a.eligibility_status === 'PASSED');
      const assigned = eligible.filter((a) => db.exams.some((e) => e.application_no === a.application_no)).length;
      return {
        ...g,
        sessions,
        eligible: eligible.length,
        assigned,
        waiting: eligible.length - assigned,
        free: sessions
          .filter((x) => x.session.exam_date >= this.today())
          .reduce((s, x) => s + x.session.capacity - x.taken, 0),
      };
    });
  });

  protected readonly viewingSession = computed(() => this.store.db().examSessions.find((s) => s.session_id === this.viewing()));
  protected readonly seatList = computed(() => {
    const db = this.store.db();
    return db.exams
      .filter((e) => e.session_id === this.viewing())
      .sort((a, b) => a.seat_no.localeCompare(b.seat_no))
      .map((e) => {
        const a = db.applicants.find((x) => x.application_no === e.application_no);
        return { e, name: a ? `${a.prefix_name}${a.first_name} ${a.last_name}` : '-', detail: a ? `${a.entry_grade} ${a.program}` : '' };
      });
  });

  private blankDraft(): Omit<ExamSession, 'session_id'> {
    return { grade_level: 'PRIMARY', exam_date: '', exam_time: '08:30-12:00', building: '', room: '', capacity: 30 };
  }

  protected openCreate(): void {
    this.draft = this.blankDraft();
    this.creating.set(true);
  }

  protected async create(): Promise<void> {
    const d = this.draft;
    if (!d.exam_date || !d.building || !d.room || d.capacity < 1) {
      toast.error('กรุณากรอกข้อมูลห้องสอบให้ครบ');
      return;
    }
    await this.store.mutate(['examSessions'], (db) => {
      db.examSessions.push({ ...d, capacity: Number(d.capacity), session_id: uid('S-') });
    });
    this.creating.set(false);
    toast.success('เพิ่มห้องสอบแล้ว');
  }

  protected async remove(id: string): Promise<void> {
    await this.store.mutate(['examSessions'], (db) => {
      db.examSessions = db.examSessions.filter((s) => s.session_id !== id);
    });
    toast.info('ลบห้องสอบแล้ว');
  }

  protected async autoAssign(level: GradeLevel): Promise<void> {
    const n = await this.store.mutate(['exams', 'scores'], (db) => ops.autoAssignSeats(db, level, this.today()));
    const left = this.levels().find((l) => l.value === level)?.waiting ?? 0;
    if (n) toast.success(`จัดที่นั่งสอบ ${n} คน`, { description: left ? `ที่นั่งไม่พอ ยังเหลือ ${left} คน กรุณาเพิ่มห้องสอบ` : undefined });
    else toast.error('ไม่มีที่นั่งว่างในรอบสอบที่ยังไม่ถึงกำหนด กรุณาเพิ่มห้องสอบ');
  }
}
