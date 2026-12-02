import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { ATTENDANCE_STATUSES } from '../../../core/academic/master';
import type { AttendanceStatus } from '../../../core/academic/models';
import { classYearId, startAttendance, tally } from '../../../core/academic/ops';
import { ACADEMIC_OFFICER_ID } from '../../../core/master-data';
import { downloadCsv } from '../../../core/utils';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { SectionPickerComponent, sectionSelection, TermSelectComponent } from './shared';

interface Edit {
  status: AttendanceStatus;
  remark: string;
}

@Component({
  selector: 'app-attendance-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, StatCardComponent, TermSelectComponent, SectionPickerComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="การเข้าเรียน (ATTENDANCE / ATTENDANCE_DETAIL)" description="เช็กชื่อรายคาบ: มาเรียน / ขาด / สาย / ลา · ต้องมีเวลาเรียนไม่น้อยกว่า {{ min }}% จึงมีสิทธิ์สอบ">
      <app-term-select />
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="อัตราการมาเรียน (ทั้งภาค)" [value]="termStats().rate" icon="lucideClipboardCheck" [hint]="'% (มา + สาย) จาก ' + termStats().records.toLocaleString() + ' รายการ'" />
      <app-stat-card label="คาบที่ยังไม่เช็กชื่อ" [value]="pending().length" icon="lucideClock" iconClass="bg-amber-100 text-amber-700" hint="ถึงวันที่ปัจจุบัน" />
      <app-stat-card label="นักเรียนเสี่ยง มส." [value]="risk().length" icon="lucideShieldAlert" iconClass="bg-red-100 text-red-700" hint="คน-วิชา ที่เวลาเรียนต่ำกว่าเกณฑ์" />
      <app-stat-card label="ขาดเรียนวันนี้" [value]="termStats().absentToday" icon="lucideUserX" iconClass="bg-slate-100 text-slate-700" [hint]="ac.today | thaiDate" />
    </div>

    <hlm-tabs tab="roll">
      <hlm-tabs-list>
        <button hlmTabsTrigger="roll">เช็กชื่อ</button>
        <button hlmTabsTrigger="summary">สรุปรายวิชา</button>
        <button hlmTabsTrigger="risk">นักเรียนเสี่ยง มส. ({{ risk().length }})</button>
        <button hlmTabsTrigger="pending">ยังไม่เช็กชื่อ ({{ pending().length }})</button>
      </hlm-tabs-list>

      <div hlmTabsContent="roll">
        <section hlmCard>
          <div hlmCardHeader>
            <div class="flex flex-wrap items-center gap-2">
              <app-section-picker [(value)]="selected" />
              <hlm-native-select size="sm" class="min-w-64" [ngModel]="lessonId()" (ngModelChange)="lessonId.set($event)">
                @for (l of lessons(); track l.lesson_id) {
                  <option hlmNativeSelectOption [value]="l.lesson_id">ครั้งที่ {{ l.lesson_no }} · {{ l.lesson_date | thaiDate }}{{ l.lesson_date === ac.today ? ' (วันนี้)' : '' }}</option>
                } @empty {
                  <option hlmNativeSelectOption value="">ยังไม่มีคาบที่ถึงกำหนด</option>
                }
              </hlm-native-select>
            </div>
          </div>
          <div hlmCardContent>
            @if (!lesson()) {
              <p class="text-muted-foreground py-8 text-center text-sm">เลือกรายวิชาและคาบเรียน</p>
            } @else if (!session()) {
              <div class="flex flex-col items-center gap-3 py-10 text-center">
                <ng-icon name="lucideClipboardList" class="text-muted-foreground text-4xl" />
                <p class="text-sm">คาบนี้ยังไม่ได้เช็กชื่อ ({{ lesson()!.topic }})</p>
                <button hlmBtn (click)="start()"><ng-icon name="lucideClipboardCheck" /> เริ่มเช็กชื่อ ({{ enrolledCount() }} คน)</button>
              </div>
            } @else {
              <div class="mb-3 flex flex-wrap items-center gap-2">
                @for (s of statuses; track s.value) {
                  <span class="rounded-md border px-2 py-1 text-xs" [class]="s.tone">{{ s.label }} {{ sheetTally()[s.value] }}</span>
                }
                <span class="text-muted-foreground text-sm">อัตรามาเรียน {{ sheetTally().rate }}%</span>
                <div class="ml-auto flex flex-wrap gap-2">
                  @if (session()!.status === 'OPEN') {
                    <button hlmBtn variant="outline" size="sm" (click)="markAll('PRESENT')"><ng-icon name="lucideCheck" /> ทุกคนมาเรียน</button>
                    <button hlmBtn variant="outline" size="sm" [disabled]="!dirty()" (click)="save(false)"><ng-icon name="lucideSave" /> บันทึก</button>
                    <button hlmBtn size="sm" (click)="save(true)"><ng-icon name="lucideLock" /> บันทึกและปิดการเช็กชื่อ</button>
                  } @else {
                    <span hlmBadge variant="secondary">ปิดการเช็กชื่อแล้ว</span>
                    <button hlmBtn variant="outline" size="sm" (click)="reopen()"><ng-icon name="lucideLockOpen" /> เปิดแก้ไข</button>
                  }
                </div>
              </div>
              <div hlmTableContainer>
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh class="w-12 text-right">ที่</th>
                      <th hlmTh>เลขประจำตัว</th>
                      <th hlmTh>ชื่อ-นามสกุล</th>
                      <th hlmTh>สถานะ</th>
                      <th hlmTh>เวลาเข้า</th>
                      <th hlmTh>หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (r of sheet(); track r.detail_id; let i = $index) {
                      <tr hlmTr>
                        <td hlmTd class="text-right tabular-nums">{{ i + 1 }}</td>
                        <td hlmTd class="font-mono text-xs">{{ r.student_id }}</td>
                        <td hlmTd>{{ r.name }}</td>
                        <td hlmTd>
                          <div class="flex gap-1">
                            @for (s of statuses; track s.value) {
                              <button
                                type="button"
                                class="rounded-md border px-2 py-0.5 text-xs transition"
                                [class]="r.status === s.value ? s.tone + ' font-semibold' : 'text-muted-foreground hover:bg-muted'"
                                [disabled]="session()!.status !== 'OPEN'"
                                (click)="mark(r.detail_id, s.value, r.remark)"
                              >
                                {{ s.short }}
                              </button>
                            }
                          </div>
                        </td>
                        <td hlmTd class="text-xs tabular-nums">{{ r.check_in_time ?? '-' }}</td>
                        <td hlmTd>
                          <input hlmInput class="h-7 text-xs" [disabled]="session()!.status !== 'OPEN'" [ngModel]="r.remark" (change)="mark(r.detail_id, r.status, $any($event.target).value)" />
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        </section>
      </div>

      <div hlmTabsContent="summary">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>สรุปเวลาเรียนรายวิชา</h3>
            <p hlmCardDescription>{{ ac.sectionLabel(selected()) }} · เช็กชื่อแล้ว {{ closedCount() }} คาบ</p>
            <div hlmCardAction><button hlmBtn variant="outline" size="sm" (click)="exportSummary()"><ng-icon name="lucideDownload" /> CSV</button></div>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>เลขประจำตัว</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh class="text-right">มา</th>
                    <th hlmTh class="text-right">สาย</th>
                    <th hlmTh class="text-right">ขาด</th>
                    <th hlmTh class="text-right">ลา</th>
                    <th hlmTh>เวลาเรียน</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of summary(); track r.student_id) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono text-xs">{{ r.student_id }}</td>
                      <td hlmTd>{{ r.name }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.present }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.late }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.absent }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ r.leave }}</td>
                      <td hlmTd class="min-w-40">
                        <div class="flex items-center gap-2">
                          <hlm-progress class="h-1.5 flex-1" [value]="r.rate"><hlm-progress-indicator /></hlm-progress>
                          <span class="w-12 text-right text-xs tabular-nums" [class.text-red-600]="r.rate < min" [class.font-semibold]="r.rate < min">{{ r.rate }}%</span>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="risk">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>นักเรียนที่เวลาเรียนต่ำกว่า {{ min }}%</h3>
            <p hlmCardDescription>หากไม่แก้ไขจะได้ผลการเรียน "มส" (ไม่มีสิทธิ์สอบ) ในรายวิชานั้น</p>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>นักเรียน</th>
                    <th hlmTh>ห้อง</th>
                    <th hlmTh>รายวิชา</th>
                    <th hlmTh class="text-right">ขาด / ลา / สาย</th>
                    <th hlmTh class="text-right">เวลาเรียน</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (r of risk(); track r.key) {
                    <tr hlmTr>
                      <td hlmTd><a class="hover:underline" [routerLink]="['/admin/students', r.student_id]">{{ r.name }}</a></td>
                      <td hlmTd>{{ r.classCode }}</td>
                      <td hlmTd class="text-xs">{{ r.subject }}</td>
                      <td hlmTd class="text-right text-xs tabular-nums">{{ r.absent }} / {{ r.leave }} / {{ r.late }}</td>
                      <td hlmTd class="text-right font-semibold text-red-600 tabular-nums">{{ r.rate }}%</td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="5" class="py-8 text-center text-emerald-700">ไม่มีนักเรียนที่เวลาเรียนต่ำกว่าเกณฑ์</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div hlmTabsContent="pending">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>คาบที่ยังไม่ได้เช็กชื่อ / ยังไม่ปิดการเช็กชื่อ</h3>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>วันที่</th>
                    <th hlmTh>รายวิชา</th>
                    <th hlmTh>ครูผู้สอน</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (p of pending().slice(0, 100); track p.lesson_id) {
                    <tr hlmTr>
                      <td hlmTd class="text-xs">{{ p.lesson_date | thaiDate }}</td>
                      <td hlmTd>{{ p.label }}</td>
                      <td hlmTd class="text-xs">{{ p.teacher }}</td>
                      <td hlmTd>
                        @if (p.open) {
                          <span hlmBadge variant="outline">กำลังเช็กชื่อ</span>
                        } @else {
                          <span hlmBadge variant="destructive">ยังไม่เช็กชื่อ</span>
                        }
                      </td>
                      <td hlmTd class="text-right">
                        <button hlmBtn variant="ghost" size="sm" (click)="goTo(p.section_id, p.lesson_id)"><ng-icon name="lucideClipboardCheck" /> เช็กชื่อ</button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="5" class="py-8 text-center text-emerald-700">เช็กชื่อครบทุกคาบแล้ว</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </hlm-tabs>
  `,
})
export class AttendancePage {
  protected readonly ac = inject(AcademicService);
  readonly sectionParam = input<string | undefined>(undefined, { alias: 'section' });
  readonly lessonParam = input<string | undefined>(undefined, { alias: 'lesson' });
  protected readonly selected = sectionSelection(this.ac, this.sectionParam);
  protected readonly statuses = ATTENDANCE_STATUSES;
  protected readonly min = this.ac.db().meta.min_attendance;
  private readonly jump = signal<string | null>(null);

  protected readonly lessons = computed(() =>
    this.ac
      .db()
      .lessons.filter((l) => l.section_id === this.selected() && l.status !== 'CANCELLED' && l.lesson_date <= this.ac.today)
      .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date)),
  );

  protected readonly lessonId = linkedSignal<{ ids: string[]; wanted: string | undefined }, string>({
    source: () => ({ ids: this.lessons().map((l) => l.lesson_id), wanted: this.jump() ?? this.lessonParam() }),
    computation: (src, prev) => {
      if (src.wanted && src.ids.includes(src.wanted) && src.wanted !== prev?.source.wanted) return src.wanted;
      if (prev && src.ids.includes(prev.value)) return prev.value;
      if (src.wanted && src.ids.includes(src.wanted)) return src.wanted;
      return src.ids[0] ?? '';
    },
  });

  protected readonly lesson = computed(() => this.lessons().find((l) => l.lesson_id === this.lessonId()));
  protected readonly session = computed(() => this.ac.db().attendance.find((a) => a.lesson_id === this.lessonId()));
  protected readonly enrolledCount = computed(() => this.ac.enrolled().get(this.selected())?.length ?? 0);

  protected readonly edits = linkedSignal<string | undefined, Map<string, Edit>>({
    source: () => this.session()?.attendance_id,
    computation: () => new Map(),
  });
  protected readonly dirty = computed(() => this.edits().size > 0);

  protected readonly sheet = computed(() => {
    const s = this.session();
    if (!s) return [];
    const names = this.ac.studentNames();
    const edits = this.edits();
    const reg = this.ac.reg.db();
    const term = this.ac.term();
    const yearId = term ? classYearId(reg, term) : '';
    const no = new Map(reg.studentClasses.filter((c) => c.academic_year_id === yearId).map((c) => [c.student_id, c.student_no]));
    return this.ac
      .db()
      .attendanceDetails.filter((d) => d.attendance_id === s.attendance_id)
      .map((d) => {
        const e = edits.get(d.detail_id);
        return { ...d, name: names.get(d.student_id) ?? d.student_id, status: e?.status ?? d.attendance_status, remark: e?.remark ?? d.remark, no: no.get(d.student_id) ?? 999 };
      })
      .sort((a, b) => a.no - b.no || a.student_id.localeCompare(b.student_id));
  });

  protected readonly sheetTally = computed(() => {
    const t = tally(this.sheet().map((r) => r.status));
    return { PRESENT: t.present, LATE: t.late, ABSENT: t.absent, LEAVE: t.leave, rate: t.rate } as Record<AttendanceStatus, number> & { rate: number };
  });

  protected readonly closedCount = computed(() => this.ac.db().attendance.filter((a) => a.section_id === this.selected()).length);

  protected readonly summary = computed(() => {
    const names = this.ac.studentNames();
    const att = this.ac.attendance().get(this.selected());
    return (this.ac.enrolled().get(this.selected()) ?? [])
      .map((sid) => ({ student_id: sid, name: names.get(sid) ?? sid, ...tally(att?.get(sid) ?? []) }))
      .sort((a, b) => a.rate - b.rate || a.student_id.localeCompare(b.student_id));
  });

  protected readonly termStats = computed(() => {
    const ids = new Set(this.ac.sections().map((s) => s.section_id));
    const sessions = this.ac.db().attendance.filter((a) => ids.has(a.section_id));
    const sessionIds = new Set(sessions.map((a) => a.attendance_id));
    const today = new Set(sessions.filter((a) => a.attendance_date === this.ac.today).map((a) => a.attendance_id));
    let present = 0;
    let total = 0;
    const absentToday = new Set<string>();
    for (const d of this.ac.db().attendanceDetails) {
      if (!sessionIds.has(d.attendance_id)) continue;
      total++;
      if (d.attendance_status === 'PRESENT' || d.attendance_status === 'LATE') present++;
      if (today.has(d.attendance_id) && d.attendance_status === 'ABSENT') absentToday.add(d.student_id);
    }
    return { records: total, rate: total ? Math.round((present / total) * 1000) / 10 : 100, absentToday: absentToday.size };
  });

  protected readonly risk = computed(() => {
    const names = this.ac.studentNames();
    const out: { key: string; student_id: string; name: string; classCode: string; subject: string; rate: number; absent: number; leave: number; late: number }[] = [];
    for (const s of this.ac.openSections()) {
      const att = this.ac.attendance().get(s.section_id);
      if (!att) continue;
      for (const sid of this.ac.enrolled().get(s.section_id) ?? []) {
        const t = tally(att.get(sid) ?? []);
        if (t.total && t.rate < this.min) {
          out.push({ key: `${s.section_id}|${sid}`, student_id: sid, name: names.get(sid) ?? sid, classCode: s.classCode, subject: `${s.subjectCode} ${s.subjectName}`, rate: t.rate, absent: t.absent, leave: t.leave, late: t.late });
        }
      }
    }
    return out.sort((a, b) => a.rate - b.rate);
  });

  protected readonly pending = computed(() => {
    const sessions = new Map(this.ac.db().attendance.map((a) => [a.lesson_id, a.status]));
    const sections = this.ac.sectionById();
    return this.ac
      .db()
      .lessons.filter((l) => l.lesson_date <= this.ac.today && l.status !== 'CANCELLED' && sections.get(l.section_id)?.status === 'OPEN' && sessions.get(l.lesson_id) !== 'CLOSED')
      .map((l) => {
        const s = sections.get(l.section_id)!;
        return { ...l, label: `${s.subjectCode} ${s.subjectName} · ${s.classCode}`, teacher: s.teacherName, open: sessions.get(l.lesson_id) === 'OPEN' };
      })
      .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date));
  });

  protected goTo(sectionId: string, lessonId: string): void {
    this.selected.set(sectionId);
    this.jump.set(lessonId);
    toast.info('เลือกคาบแล้ว — ไปที่แท็บ "เช็กชื่อ"');
  }

  protected async start(): Promise<void> {
    const l = this.lesson();
    if (!l) return;
    const teacher = this.ac.sectionById().get(l.section_id)?.teacherId ?? ACADEMIC_OFFICER_ID;
    const checkIn = this.ac.now().slice(11, 16);
    await this.ac.store.mutate(['attendance', 'attendanceDetails', 'lessons'], (db) => {
      startAttendance(db, l.section_id, l.lesson_id, l.lesson_date, teacher, checkIn);
      const row = db.lessons.find((x) => x.lesson_id === l.lesson_id);
      if (row && row.status === 'PLANNED') row.status = 'TAUGHT';
    });
    toast.success('เริ่มเช็กชื่อแล้ว (ตั้งค่าเริ่มต้นเป็น "มาเรียน" ทุกคน)');
  }

  protected mark(detailId: string, status: AttendanceStatus, remark: string): void {
    this.edits.update((m) => new Map(m).set(detailId, { status, remark }));
  }

  protected markAll(status: AttendanceStatus): void {
    const m = new Map<string, Edit>();
    for (const r of this.sheet()) m.set(r.detail_id, { status, remark: r.remark });
    this.edits.set(m);
  }

  protected async save(close: boolean): Promise<void> {
    const s = this.session();
    if (!s) return;
    const edits = this.edits();
    const time = this.ac.now().slice(11, 16);
    await this.ac.store.mutate(edits.size ? ['attendance', 'attendanceDetails'] : ['attendance'], (db) => {
      if (edits.size) {
        for (const d of db.attendanceDetails) {
          const e = edits.get(d.detail_id);
          if (!e) continue;
          const wasAbsent = d.attendance_status === 'ABSENT' || d.attendance_status === 'LEAVE';
          d.attendance_status = e.status;
          d.remark = e.remark;
          if (e.status === 'ABSENT' || e.status === 'LEAVE') d.check_in_time = null;
          else if (wasAbsent || !d.check_in_time) d.check_in_time = time;
        }
      }
      if (close) {
        const row = db.attendance.find((a) => a.attendance_id === s.attendance_id);
        if (row) row.status = 'CLOSED';
      }
    });
    this.edits.set(new Map());
    toast.success(close ? 'บันทึกและปิดการเช็กชื่อแล้ว' : 'บันทึกการเช็กชื่อแล้ว');
  }

  protected async reopen(): Promise<void> {
    const s = this.session();
    if (!s) return;
    await this.ac.store.mutate(['attendance'], (db) => {
      const row = db.attendance.find((a) => a.attendance_id === s.attendance_id);
      if (row) row.status = 'OPEN';
    });
    toast.success('เปิดให้แก้ไขการเช็กชื่อแล้ว');
  }

  protected exportSummary(): void {
    downloadCsv(`attendance-${this.ac.sectionById().get(this.selected())?.section_code ?? 'section'}.csv`, [
      ['เลขประจำตัว', 'ชื่อ-นามสกุล', 'มา', 'สาย', 'ขาด', 'ลา', 'ทั้งหมด', 'เวลาเรียน (%)'],
      ...this.summary().map((r) => [r.student_id, r.name, r.present, r.late, r.absent, r.leave, r.total, r.rate]),
    ]);
  }
}
