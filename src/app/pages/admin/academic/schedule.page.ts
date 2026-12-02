import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { DAYS, PERIODS, ROOM_TYPES } from '../../../core/academic/master';
import type { AcClassSchedule } from '../../../core/academic/models';
import { autoSchedule, entryConflicts, periodsOf, requiredRoomType, type ScheduleConflict } from '../../../core/academic/ops';
import { labelOf } from '../../../core/master-data';
import { uid } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { UI } from '../../../shared/ui';
import { TermSelectComponent } from './shared';

type View = 'class' | 'teacher' | 'room';

interface Draft {
  schedule_id: string;
  section_id: string;
  day: number;
  period: number;
  length: number;
  room_id: string;
}

const CONFLICT_LABEL: Record<ScheduleConflict['type'], string> = { TEACHER: 'ครูสอนชน', ROOM: 'ห้องชน', CLASS: 'ห้องเรียน (นักเรียน) ชน' };

@Component({
  selector: 'app-schedule-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, TermSelectComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="จัดตารางเรียน (CLASS_SCHEDULE)" description="ตารางเรียนรายห้อง ตารางสอนรายครู และตารางการใช้ห้อง · ระบบป้องกันครู/ห้อง/ห้องเรียนซ้อนเวลากัน">
      <app-term-select />
      <button hlmBtn size="sm" (click)="autoAll()"><ng-icon name="lucideWandSparkles" /> จัดตารางอัตโนมัติ (ทั้งภาคเรียน)</button>
    </app-page-header>

    <div class="mb-4 flex flex-wrap items-center gap-2">
      <div class="bg-muted inline-flex rounded-lg p-1">
        @for (v of views; track v.value) {
          <button type="button" class="rounded-md px-3 py-1 text-sm" [class]="view() === v.value ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'" (click)="setView(v.value)">
            {{ v.label }}
          </button>
        }
      </div>
      <hlm-native-select size="sm" class="min-w-56" [ngModel]="target()" (ngModelChange)="target.set($event)">
        @for (o of targets(); track o.id) {
          <option hlmNativeSelectOption [value]="o.id">{{ o.label }}</option>
        }
      </hlm-native-select>
      @if (conflictIds().size) {
        <a hlmBtn variant="destructive" size="sm" routerLink="/admin/academic/conflicts"><ng-icon name="lucideTriangleAlert" /> ตารางชน {{ ac.conflicts().length }} จุด</a>
      }
    </div>

    <div class="grid gap-6 2xl:grid-cols-4">
      <section hlmCard class="2xl:col-span-3">
        <div hlmCardHeader>
          <h3 hlmCardTitle>{{ title() }}</h3>
          <p hlmCardDescription>ภาคเรียนที่ {{ ac.termText() }} · {{ targetEntries().length }} คาบ/สัปดาห์ · คลิกช่องว่างเพื่อเพิ่มคาบ คลิกคาบเพื่อแก้ไข/ย้าย</p>
        </div>
        <div hlmCardContent class="overflow-x-auto">
          <table class="w-full min-w-[760px] border-collapse text-xs">
            <thead>
              <tr>
                <th class="bg-muted/50 w-24 border p-2 text-left font-medium">คาบ / วัน</th>
                @for (d of days; track d.value) {
                  <th class="bg-muted/50 border p-2 font-medium">{{ d.label }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (p of periods; track p.no) {
                <tr>
                  <td class="bg-muted/30 border p-2 align-top">
                    <p class="font-medium">คาบ {{ p.no }}</p>
                    <p class="text-muted-foreground tabular-nums">{{ p.start }}–{{ p.end }}</p>
                  </td>
                  @for (d of days; track d.value) {
                    <td class="h-16 border p-1 align-top">
                      @for (e of cell(d.value, p.no); track e.schedule_id) {
                        <button
                          type="button"
                          class="mb-1 w-full rounded-md border px-1.5 py-1 text-left leading-tight transition hover:shadow"
                          [class]="conflictIds().has(e.schedule_id) ? 'border-red-400 bg-red-50 text-red-900' : e.tone"
                          (click)="openEdit(e)"
                        >
                          <span class="font-mono font-semibold">{{ e.code }}</span>
                          <span class="block truncate">{{ e.name }}</span>
                          <span class="text-muted-foreground block truncate">{{ e.meta }}</span>
                        </button>
                      } @empty {
                        <button type="button" class="text-muted-foreground/0 hover:text-muted-foreground hover:bg-muted/60 flex size-full min-h-14 items-center justify-center rounded-md" (click)="openAdd(d.value, p.no)">
                          <ng-icon name="lucidePlus" />
                        </button>
                      }
                    </td>
                  }
                </tr>
                @if (p.no === 3) {
                  <tr>
                    <td colspan="6" class="border bg-amber-50 p-1 text-center text-amber-800">พักกลางวัน 11:30 – 12:30</td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </section>

      <div class="space-y-6">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ความครบถ้วนของตาราง</h3>
            <p hlmCardDescription>{{ view() === 'class' ? 'รายวิชาของห้องนี้' : view() === 'teacher' ? 'รายวิชาที่ครูสอน' : 'รายวิชาที่ใช้ห้องนี้' }}</p>
          </div>
          <div hlmCardContent class="space-y-1.5">
            @for (s of targetSections(); track s.section_id) {
              <div class="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs">
                <span class="min-w-0 truncate"><span class="font-mono">{{ s.subjectCode }}</span> {{ s.subjectName }} · {{ s.classCode }}</span>
                <span class="shrink-0 tabular-nums" [class]="s.scheduled < s.hours ? 'font-semibold text-amber-700' : 'text-emerald-700'">{{ s.scheduled }}/{{ s.hours }}</span>
              </div>
            } @empty {
              <p class="text-muted-foreground text-sm">ไม่มีรายวิชา</p>
            }
          </div>
          @if (view() === 'class') {
            <div hlmCardFooter class="flex flex-wrap gap-2">
              <button hlmBtn size="sm" [disabled]="!missingHours()" (click)="autoTarget()"><ng-icon name="lucideSparkles" /> จัดคาบที่ขาด {{ missingHours() }} คาบ</button>
              <button hlmBtn variant="outline" size="sm" [disabled]="!targetEntries().length" (click)="clearTarget()"><ng-icon name="lucideTrash2" /> ล้างตารางห้องนี้</button>
            </div>
          }
        </section>
        <section hlmCard>
          <div hlmCardHeader><h3 hlmCardTitle>สัญลักษณ์</h3></div>
          <div hlmCardContent class="space-y-1.5 text-xs">
            <p class="flex items-center gap-2"><span class="size-3 rounded border border-sky-200 bg-sky-50"></span> ห้องเรียนประจำ</p>
            <p class="flex items-center gap-2"><span class="size-3 rounded border border-violet-200 bg-violet-50"></span> ห้องปฏิบัติการ / ห้องพิเศษ</p>
            <p class="flex items-center gap-2"><span class="size-3 rounded border border-emerald-200 bg-emerald-50"></span> สนาม / โรงยิม</p>
            <p class="flex items-center gap-2"><span class="size-3 rounded border border-red-400 bg-red-50"></span> คาบที่ชนกัน</p>
          </div>
        </section>
      </div>
    </div>

    <hlm-dialog [state]="draft() ? 'open' : 'closed'" (closed)="draft.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ draft()?.schedule_id ? 'แก้ไขคาบเรียน' : 'เพิ่มคาบเรียน' }}</h3>
          <p hlmDialogDescription>ระบบตรวจสอบครู ห้อง และห้องเรียนซ้อนเวลาให้ทันที</p>
        </hlm-dialog-header>
        @if (draft(); as d) {
          <div class="grid gap-3 sm:grid-cols-2">
            <app-field label="รายวิชา (Section)" [required]="true" class="sm:col-span-2">
              <hlm-native-select [ngModel]="d.section_id" (ngModelChange)="pickSection($event)">
                <option hlmNativeSelectOption value="">- เลือกรายวิชา -</option>
                @for (s of draftSections(); track s.section_id) {
                  <option hlmNativeSelectOption [value]="s.section_id">{{ s.subjectCode }} {{ s.subjectName }} · {{ s.classCode }} ({{ s.scheduled }}/{{ s.hours }})</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="วัน">
              <hlm-native-select [ngModel]="d.day" (ngModelChange)="patch({ day: +$event })">
                @for (x of days; track x.value) {
                  <option hlmNativeSelectOption [value]="x.value">{{ x.label }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="เริ่มคาบที่">
              <hlm-native-select [ngModel]="d.period" (ngModelChange)="patch({ period: +$event })">
                @for (p of periods; track p.no) {
                  <option hlmNativeSelectOption [value]="p.no">คาบ {{ p.no }} ({{ p.start }})</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="จำนวนคาบต่อเนื่อง">
              <hlm-native-select [ngModel]="d.length" (ngModelChange)="patch({ length: +$event })">
                <option hlmNativeSelectOption [value]="1">1 คาบ</option>
                <option hlmNativeSelectOption [value]="2">2 คาบ</option>
              </hlm-native-select>
            </app-field>
            <app-field label="ห้อง" [hint]="roomHint()">
              <hlm-native-select [ngModel]="d.room_id" (ngModelChange)="patch({ room_id: $event })">
                @for (r of roomOptions(); track r.room_id) {
                  <option hlmNativeSelectOption [value]="r.room_id">{{ r.room_code }} {{ r.room_name }}</option>
                }
              </hlm-native-select>
            </app-field>
            <div class="bg-muted/40 rounded-md p-2 text-xs sm:col-span-2">
              ครูผู้สอน: <span class="font-medium">{{ ac.teacherName(draftTeacher()) }}</span> · เวลา {{ draftTimes().start }}–{{ draftTimes().end }}
            </div>
          </div>
          @if (draftError()) {
            <div hlmAlert variant="destructive" class="mt-3">
              <ng-icon name="lucideTriangleAlert" />
              <h4 hlmAlertTitle>บันทึกไม่ได้</h4>
              <div hlmAlertDescription>
                @for (m of draftMessages(); track $index) {
                  <p>• {{ m }}</p>
                }
              </div>
            </div>
          } @else if (d.section_id) {
            <p class="mt-3 flex items-center gap-1 text-sm text-emerald-700"><ng-icon name="lucideCircleCheck" /> ไม่มีตารางชน</p>
          }
        }
        <hlm-dialog-footer class="gap-2">
          @if (draft()?.schedule_id) {
            <button hlmBtn variant="ghost" class="mr-auto" (click)="remove()"><ng-icon name="lucideTrash2" /> ลบคาบ</button>
          }
          <button hlmBtn variant="outline" (click)="draft.set(null)">ยกเลิก</button>
          <button hlmBtn [disabled]="draftError()" (click)="save()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SchedulePage {
  protected readonly ac = inject(AcademicService);
  readonly viewParam = input<View | undefined>(undefined, { alias: 'view' });
  readonly targetParam = input<string | undefined>(undefined, { alias: 'target' });

  protected readonly days = DAYS;
  protected readonly periods = PERIODS;
  protected readonly views: { value: View; label: string }[] = [
    { value: 'class', label: 'ตารางเรียนรายห้อง' },
    { value: 'teacher', label: 'ตารางสอนครู' },
    { value: 'room', label: 'ตารางการใช้ห้อง' },
  ];

  protected readonly view = linkedSignal<View>(() => this.viewParam() ?? 'class');
  protected readonly targets = computed(() => {
    switch (this.view()) {
      case 'class':
        return this.ac.classGroups().map((c) => ({ id: c.classroom_id, label: `ห้อง ${c.classroom_code}` }));
      case 'teacher': {
        const load = this.ac.load();
        return this.ac.teachers.map((t) => ({ id: t.id, label: `${t.name} (${load.get(t.id) ?? 0} ชม.)` }));
      }
      case 'room':
        return this.ac.db().rooms.map((r) => ({ id: r.room_id, label: `${r.room_code} ${r.room_name}` }));
    }
  });
  protected readonly target = linkedSignal<{ ids: string[]; param: string | undefined }, string>({
    source: () => ({ ids: this.targets().map((t) => t.id), param: this.targetParam() }),
    computation: (src, prev) => {
      if (src.param && src.ids.includes(src.param) && src.param !== prev?.source.param) return src.param;
      if (prev && src.ids.includes(prev.value)) return prev.value;
      if (src.param && src.ids.includes(src.param)) return src.param;
      return src.ids[0] ?? '';
    },
  });

  protected readonly title = computed(() => this.targets().find((t) => t.id === this.target())?.label ?? '-');
  protected readonly conflictIds = computed(() => {
    const ids = new Set<string>();
    for (const c of this.ac.conflicts()) {
      ids.add(c.a.schedule_id);
      ids.add(c.b.schedule_id);
    }
    return ids;
  });

  private matches(e: AcClassSchedule): boolean {
    const t = this.target();
    switch (this.view()) {
      case 'class':
        return this.ac.sectionById().get(e.section_id)?.classroom_id === t;
      case 'teacher':
        return e.teacher_id === t;
      case 'room':
        return e.room_id === t;
    }
  }

  protected readonly targetEntries = computed(() => {
    const sections = this.ac.sectionById();
    const rooms = this.ac.rooms();
    return this.ac
      .db()
      .schedules.filter((e) => e.status === 'ACTIVE' && sections.has(e.section_id) && this.matches(e))
      .map((e) => {
        const s = sections.get(e.section_id)!;
        const room = rooms.get(e.room_id);
        const type = room?.room_type ?? 'CLASSROOM';
        const meta =
          this.view() === 'class'
            ? `${this.ac.teacherName(e.teacher_id)} · ${room?.room_code ?? '-'}`
            : this.view() === 'teacher'
              ? `${s.classCode} · ${room?.room_code ?? '-'}`
              : `${s.classCode} · ${this.ac.teacherName(e.teacher_id)}`;
        return {
          ...e,
          code: s.subjectCode,
          name: s.subjectName,
          meta,
          periods: periodsOf(e),
          tone: type === 'CLASSROOM' ? 'border-sky-200 bg-sky-50' : type === 'GYM' ? 'border-emerald-200 bg-emerald-50' : 'border-violet-200 bg-violet-50',
        };
      });
  });

  protected cell(day: number, period: number) {
    return this.targetEntries().filter((e) => e.day_of_week === day && e.periods.includes(period));
  }

  protected readonly targetSections = computed(() => {
    const t = this.target();
    const ids = new Set(this.targetEntries().map((e) => e.section_id));
    return this.ac.openSections().filter((s) => {
      if (this.view() === 'class') return s.classroom_id === t;
      if (this.view() === 'teacher') return s.teacherId === t || ids.has(s.section_id);
      return ids.has(s.section_id);
    });
  });

  protected readonly missingHours = computed(() =>
    this.targetSections().reduce((sum, s) => sum + Math.max(0, s.hours - s.scheduled), 0),
  );

  protected setView(v: View): void {
    this.view.set(v);
  }

  // ---------- editor ----------

  protected readonly draft = signal<Draft | null>(null);

  protected readonly draftSections = computed(() => {
    const t = this.target();
    const current = this.draft()?.section_id;
    return this.ac.openSections().filter((s) => {
      if (s.section_id === current) return true;
      if (this.view() === 'class') return s.classroom_id === t;
      if (this.view() === 'teacher') return s.teacherId === t;
      return true;
    });
  });

  protected readonly draftSection = computed(() => this.ac.sectionById().get(this.draft()?.section_id ?? ''));
  protected readonly draftTeacher = computed(() => {
    const d = this.draft();
    if (!d) return '';
    const existing = d.schedule_id ? this.ac.db().schedules.find((e) => e.schedule_id === d.schedule_id) : undefined;
    return existing && existing.section_id === d.section_id ? existing.teacher_id : (this.draftSection()?.teacherId ?? '');
  });

  protected readonly draftTimes = computed(() => {
    const d = this.draft();
    if (!d) return { start: '', end: '' };
    const first = PERIODS.find((p) => p.no === d.period)!;
    const last = PERIODS.find((p) => p.no === Math.min(PERIODS.length, d.period + d.length - 1))!;
    return { start: first.start, end: last.end };
  });

  protected readonly requiredType = computed(() => {
    const s = this.draftSection();
    if (!s?.subject) return 'CLASSROOM';
    return requiredRoomType(s.subject, this.ac.reg.levels().get(s.level_code)?.stage);
  });

  protected readonly roomOptions = computed(() => {
    const type = this.requiredType();
    const home = this.draftSection()?.room_id;
    return this.ac
      .db()
      .rooms.filter((r) => r.status === 'ACTIVE')
      .sort((a, b) => Number(b.room_id === home) - Number(a.room_id === home) || Number(b.room_type === type) - Number(a.room_type === type) || a.room_code.localeCompare(b.room_code));
  });

  protected readonly roomHint = computed(() => `แนะนำ: ${labelOf(ROOM_TYPES, this.requiredType())}`);

  protected readonly draftConflicts = computed(() => {
    const d = this.draft();
    if (!d?.section_id || !d.room_id) return [];
    const times = this.draftTimes();
    return entryConflicts(this.ac.db(), this.ac.termId(), {
      schedule_id: d.schedule_id || undefined,
      section_id: d.section_id,
      teacher_id: this.draftTeacher(),
      room_id: d.room_id,
      day_of_week: d.day,
      start_time: times.start,
      end_time: times.end,
      effective_date: '',
      status: 'ACTIVE',
    });
  });

  protected readonly draftMessages = computed(() => {
    const d = this.draft();
    const out: string[] = [];
    if (!d?.section_id) return out;
    if (d.period + d.length - 1 > PERIODS.length) out.push('คาบต่อเนื่องเกินคาบสุดท้ายของวัน');
    if (d.period === 3 && d.length > 1) out.push('คาบต่อเนื่องคร่อมเวลาพักกลางวัน');
    if (!this.draftTeacher()) out.push('รายวิชานี้ยังไม่มีครูผู้สอน (กำหนดที่เมนู "จัดครูผู้สอน")');
    for (const c of this.draftConflicts()) {
      const other = this.ac.sectionById().get(c.b.section_id);
      const who = c.type === 'TEACHER' ? this.ac.teacherName(c.key) : c.type === 'ROOM' ? this.ac.roomCode(c.key) : this.ac.reg.roomCode(c.key);
      out.push(`${CONFLICT_LABEL[c.type]}: ${who} มีคาบ ${other?.subjectCode ?? ''} ${other?.classCode ?? ''} เวลา ${c.b.start_time}–${c.b.end_time}`);
    }
    return out;
  });

  protected readonly draftError = computed(() => !this.draft()?.section_id || this.draftMessages().length > 0);

  protected openAdd(day: number, period: number): void {
    const t = this.target();
    const first =
      this.view() === 'class'
        ? this.targetSections().find((s) => s.scheduled < s.hours) ?? this.targetSections()[0]
        : this.view() === 'teacher'
          ? this.targetSections().find((s) => s.scheduled < s.hours)
          : undefined;
    const room = this.view() === 'room' ? t : (first?.room_id ?? '');
    this.draft.set({ schedule_id: '', section_id: first?.section_id ?? '', day, period, length: 1, room_id: room });
    if (first && this.view() !== 'room') this.pickSection(first.section_id);
  }

  protected openEdit(e: AcClassSchedule): void {
    const periods = periodsOf(e);
    this.draft.set({ schedule_id: e.schedule_id, section_id: e.section_id, day: e.day_of_week, period: periods[0] ?? 1, length: Math.max(1, periods.length), room_id: e.room_id });
  }

  protected patch(p: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...p } : d));
  }

  protected pickSection(id: string): void {
    this.patch({ section_id: id });
    if (this.view() === 'room') return;
    const type = this.requiredType();
    const home = this.draftSection()?.room_id ?? '';
    const room = type === 'CLASSROOM' ? home : this.roomOptions().find((r) => r.room_type === type)?.room_id ?? home;
    this.patch({ room_id: room });
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    const term = this.ac.term();
    if (!d || !term || this.draftError()) return;
    const times = this.draftTimes();
    const teacher = this.draftTeacher();
    await this.ac.store.mutate(['schedules'], (db) => {
      const values = { section_id: d.section_id, teacher_id: teacher, room_id: d.room_id, day_of_week: d.day, start_time: times.start, end_time: times.end };
      const row = d.schedule_id ? db.schedules.find((e) => e.schedule_id === d.schedule_id) : undefined;
      if (row) Object.assign(row, values);
      else db.schedules.push({ schedule_id: uid('SC'), ...values, effective_date: term.start_date, status: 'ACTIVE' });
    });
    this.draft.set(null);
    toast.success('บันทึกคาบเรียนแล้ว');
  }

  protected async remove(): Promise<void> {
    const id = this.draft()?.schedule_id;
    if (!id) return;
    await this.ac.store.mutate(['schedules'], (db) => {
      db.schedules = db.schedules.filter((e) => e.schedule_id !== id);
    });
    this.draft.set(null);
    toast.success('ลบคาบเรียนแล้ว');
  }

  // ---------- automation ----------

  protected async autoAll(): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const r = await this.ac.store.mutate(['schedules'], (db) => autoSchedule(db, reg, termId));
    this.report(r);
  }

  protected async autoTarget(): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const ids = this.targetSections().map((s) => s.section_id);
    const r = await this.ac.store.mutate(['schedules'], (db) => autoSchedule(db, reg, termId, ids));
    this.report(r);
  }

  private report(r: { placed: number; failed: number; noTeacher: number }): void {
    if (!r.placed && !r.failed && !r.noTeacher) {
      toast.info('ทุกรายวิชามีคาบครบตามชั่วโมงแล้ว');
      return;
    }
    toast.success(`จัดคาบใหม่ ${r.placed} คาบ`);
    if (r.failed) toast.warning(`จัดไม่ได้ ${r.failed} คาบ (ไม่มีช่วงเวลา/ห้องว่าง) — จัดเองหรือเพิ่มห้อง`);
    if (r.noTeacher) toast.warning(`ข้าม ${r.noTeacher} คาบ เพราะยังไม่มีครูผู้สอน`);
  }

  protected async clearTarget(): Promise<void> {
    const ids = new Set(this.targetEntries().map((e) => e.schedule_id));
    if (!confirm(`ล้างตารางเรียนของ${this.title()} (${ids.size} คาบ)?`)) return;
    await this.ac.store.mutate(['schedules'], (db) => {
      db.schedules = db.schedules.filter((e) => !ids.has(e.schedule_id));
    });
    toast.success('ล้างตารางแล้ว');
  }
}
