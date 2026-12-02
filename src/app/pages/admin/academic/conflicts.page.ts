import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { dayLabel, MAX_TEACHER_HOURS } from '../../../core/academic/master';
import type { AcClassSchedule } from '../../../core/academic/models';
import { findConflicts, relocateEntry, type ScheduleConflict } from '../../../core/academic/ops';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { TermSelectComponent } from './shared';

const TYPE_LABEL: Record<ScheduleConflict['type'], string> = { TEACHER: 'ครูสอนชน', ROOM: 'ห้องชน', CLASS: 'ห้องเรียนชน' };

@Component({
  selector: 'app-conflicts-page',
  imports: [RouterLink, PageHeaderComponent, StatCardComponent, TermSelectComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ตรวจสอบตารางชน" description="ครูต้องไม่สอนซ้อนเวลา · ห้องต้องไม่ถูกใช้ซ้อนเวลา · นักเรียนห้องเดียวกันต้องไม่มีสองวิชาในเวลาเดียวกัน">
      <app-term-select />
      <button hlmBtn size="sm" [disabled]="!ac.conflicts().length" (click)="fixAll()"><ng-icon name="lucideWandSparkles" /> แก้ไขอัตโนมัติทั้งหมด</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="ตารางชนทั้งหมด" [value]="ac.conflicts().length" icon="lucideTriangleAlert" [iconClass]="ac.conflicts().length ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'" />
      <app-stat-card label="ครูสอนชน" [value]="countOf('TEACHER')" icon="lucideUserX" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="ห้องชน" [value]="countOf('ROOM')" icon="lucideDoorOpen" iconClass="bg-violet-100 text-violet-700" />
      <app-stat-card label="ห้องเรียน (นักเรียน) ชน" [value]="countOf('CLASS')" icon="lucideUsers" iconClass="bg-sky-100 text-sky-700" />
    </div>

    <section hlmCard>
      <div hlmCardHeader>
        <h3 hlmCardTitle>รายการตารางชน · ภาคเรียนที่ {{ ac.termText() }}</h3>
        <p hlmCardDescription>"ย้ายอัตโนมัติ" จะหาคาบว่างที่ครู ห้อง และห้องเรียนว่างพร้อมกัน</p>
      </div>
      <div hlmCardContent>
        @if (rows().length) {
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>ประเภท</th>
                  <th hlmTh>ชนที่</th>
                  <th hlmTh>วัน / เวลา</th>
                  <th hlmTh>คาบที่ 1</th>
                  <th hlmTh>คาบที่ 2</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (c of rows(); track $index) {
                  <tr hlmTr>
                    <td hlmTd><span hlmBadge variant="destructive">{{ c.label }}</span></td>
                    <td hlmTd class="font-medium">{{ c.who }}</td>
                    <td hlmTd class="text-xs whitespace-nowrap">{{ c.day }} {{ c.time }}</td>
                    <td hlmTd class="text-xs">{{ c.aText }}</td>
                    <td hlmTd class="text-xs">{{ c.bText }}</td>
                    <td hlmTd class="text-right whitespace-nowrap">
                      <button hlmBtn variant="outline" size="sm" (click)="relocate(c.b)"><ng-icon name="lucideMove" /> ย้ายคาบที่ 2</button>
                      <a hlmBtn variant="ghost" size="sm" routerLink="/admin/academic/schedule" [queryParams]="c.link"><ng-icon name="lucideCalendarDays" /> ดูตาราง</a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="flex flex-col items-center gap-2 py-10 text-center text-emerald-700">
            <ng-icon name="lucideCircleCheck" class="text-4xl" />
            <p class="font-medium">ไม่มีตารางชน</p>
            <p class="text-muted-foreground text-sm">ครู ห้อง และห้องเรียนทุกห้องไม่มีคาบซ้อนเวลากัน</p>
          </div>
        }
      </div>
    </section>

    <div class="mt-6 grid gap-6 xl:grid-cols-3">
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>รายวิชาที่คาบยังไม่ครบ</h3>
          <p hlmCardDescription>คาบในตาราง น้อยกว่า ชั่วโมง/สัปดาห์ ของรายวิชา</p>
        </div>
        <div hlmCardContent class="max-h-80 space-y-1.5 overflow-y-auto">
          @for (s of incomplete(); track s.section_id) {
            <a class="hover:bg-muted flex items-center justify-between rounded-md border px-2 py-1.5 text-xs" routerLink="/admin/academic/schedule" [queryParams]="{ view: 'class', target: s.classroom_id }">
              <span><span class="font-mono">{{ s.subjectCode }}</span> {{ s.subjectName }} · {{ s.classCode }}</span>
              <span class="font-semibold text-amber-700 tabular-nums">{{ s.scheduled }}/{{ s.hours }}</span>
            </a>
          } @empty {
            <p class="text-sm text-emerald-700">ครบทุกรายวิชา</p>
          }
        </div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ครูภาระสอนเกิน {{ max }} ชม.</h3>
        </div>
        <div hlmCardContent class="max-h-80 space-y-1.5 overflow-y-auto">
          @for (t of overloaded(); track t.id) {
            <a class="hover:bg-muted flex items-center justify-between rounded-md border px-2 py-1.5 text-xs" routerLink="/admin/academic/schedule" [queryParams]="{ view: 'teacher', target: t.id }">
              <span>{{ t.name }}</span>
              <span class="font-semibold text-red-600 tabular-nums">{{ t.hours }} ชม.</span>
            </a>
          } @empty {
            <p class="text-sm text-emerald-700">ไม่มีครูที่สอนเกินเกณฑ์</p>
          }
        </div>
      </section>
      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ห้องที่ความจุไม่พอ</h3>
          <p hlmCardDescription>จำนวนนักเรียนในรายวิชามากกว่าความจุห้องที่ใช้</p>
        </div>
        <div hlmCardContent class="max-h-80 space-y-1.5 overflow-y-auto">
          @for (r of capacity(); track r.key) {
            <div class="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
              <span>{{ r.room }} · {{ r.section }}</span>
              <span class="font-semibold text-amber-700 tabular-nums">{{ r.students }}/{{ r.capacity }}</span>
            </div>
          } @empty {
            <p class="text-sm text-emerald-700">ความจุห้องเพียงพอทุกคาบ</p>
          }
        </div>
      </section>
    </div>
  `,
})
export class ConflictsPage {
  protected readonly ac = inject(AcademicService);
  protected readonly max = MAX_TEACHER_HOURS;

  protected countOf(type: ScheduleConflict['type']): number {
    return this.ac.conflicts().filter((c) => c.type === type).length;
  }

  private describe(e: AcClassSchedule): string {
    const s = this.ac.sectionById().get(e.section_id);
    return `${s?.subjectCode ?? ''} ${s?.subjectName ?? ''} · ${s?.classCode ?? ''} · ${this.ac.teacherName(e.teacher_id)} · ห้อง ${this.ac.rooms().get(e.room_id)?.room_code ?? '-'}`;
  }

  protected readonly rows = computed(() =>
    this.ac.conflicts().map((c) => ({
      ...c,
      label: TYPE_LABEL[c.type],
      who: c.type === 'TEACHER' ? this.ac.teacherName(c.key) : c.type === 'ROOM' ? this.ac.roomCode(c.key) : `ห้อง ${this.ac.reg.roomCode(c.key)}`,
      day: dayLabel(c.day),
      time: `${c.b.start_time}–${c.a.end_time > c.b.end_time ? c.b.end_time : c.a.end_time}`,
      aText: this.describe(c.a),
      bText: this.describe(c.b),
      link: c.type === 'TEACHER' ? { view: 'teacher', target: c.key } : c.type === 'ROOM' ? { view: 'room', target: c.key } : { view: 'class', target: c.key },
    })),
  );

  protected readonly incomplete = computed(() => this.ac.openSections().filter((s) => s.scheduled < s.hours));

  protected readonly overloaded = computed(() => {
    const load = this.ac.load();
    return this.ac.teachers
      .map((t) => ({ ...t, hours: load.get(t.id) ?? 0 }))
      .filter((t) => t.hours > MAX_TEACHER_HOURS)
      .sort((a, b) => b.hours - a.hours);
  });

  protected readonly capacity = computed(() => {
    const seen = new Set<string>();
    const out: { key: string; room: string; section: string; students: number; capacity: number }[] = [];
    for (const e of this.ac.db().schedules) {
      const s = this.ac.sectionById().get(e.section_id);
      const room = this.ac.rooms().get(e.room_id);
      if (e.status !== 'ACTIVE' || !s || !room || !room.capacity) continue;
      const key = `${e.room_id}|${e.section_id}`;
      if (seen.has(key) || s.students <= room.capacity) continue;
      seen.add(key);
      out.push({ key, room: `${room.room_code} ${room.room_name}`, section: `${s.subjectCode} ${s.classCode}`, students: s.students, capacity: room.capacity });
    }
    return out;
  });

  protected async relocate(e: AcClassSchedule): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const choice = await this.ac.store.mutate(['schedules'], (db) => relocateEntry(db, reg, termId, e.schedule_id));
    if (choice) toast.success(`ย้ายไปวัน${dayLabel(choice.day)} คาบ ${choice.period} · ห้อง ${this.ac.rooms().get(choice.room_id)?.room_code ?? ''}`);
    else toast.error('ไม่พบคาบว่างที่ครู ห้อง และห้องเรียนว่างพร้อมกัน — กรุณาจัดเองที่หน้าจัดตารางเรียน');
  }

  protected async fixAll(): Promise<void> {
    const reg = this.ac.reg.db();
    const termId = this.ac.termId();
    const result = await this.ac.store.mutate(['schedules'], (db) => {
      let moved = 0;
      for (let guard = 0; guard < 50; guard++) {
        const next = findConflicts(db, termId)[0];
        if (!next || !relocateEntry(db, reg, termId, next.b.schedule_id)) break;
        moved++;
      }
      return { moved, left: findConflicts(db, termId).length };
    });
    if (result.left) toast.warning(`ย้ายแล้ว ${result.moved} คาบ · เหลือ ${result.left} จุดที่ต้องจัดเอง`);
    else toast.success(`แก้ไขตารางชนเรียบร้อย (ย้าย ${result.moved} คาบ)`);
  }
}
