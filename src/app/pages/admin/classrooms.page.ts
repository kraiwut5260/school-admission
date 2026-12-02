import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AdmissionStore } from '../../core/admission-store';
import { PROGRAMS, TEACHERS, teacherName } from '../../core/master-data';
import type { ProgramCode, StClassroom } from '../../core/models';
import { assignClass, isStudying, renumberRoom, yearRow } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { downloadCsv } from '../../core/utils';
import { FieldComponent } from '../../shared/field.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-classrooms-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatusBadgeComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="จัดการห้องเรียน (ST_CLASSROOM / ST_STUDENT_CLASS)" description="กำหนดนักเรียนเข้าห้อง ย้ายห้อง เรียงเลขที่ และจัดการข้อมูลห้องเรียน">
      <hlm-native-select [ngModel]="year()" (ngModelChange)="year.set($event)" size="sm">
        @for (y of reg.years(); track y) {
          <option hlmNativeSelectOption [value]="y">ปีการศึกษา {{ y }}{{ y === reg.currentYear() ? ' (ปัจจุบัน)' : '' }}</option>
        }
      </hlm-native-select>  
      <button hlmBtn variant="outline" size="sm" (click)="openRoom(null)"><ng-icon name="lucidePlus" /> เพิ่มห้องเรียน</button>
    </app-page-header>

    @if (unassigned().length) {
      <div hlmAlert class="mb-4">
        <ng-icon name="lucideTriangleAlert" />
        <h4 hlmAlertTitle>นักเรียนที่ยังไม่ได้จัดห้องในปี {{ year() }}: {{ unassigned().length }} คน</h4>
        <p hlmAlertDescription>เลือกห้องเรียนแล้วกด "เพิ่มนักเรียนเข้าห้อง" เพื่อจัดห้อง</p>
      </div>
    }

    <div class="mb-4 flex flex-wrap gap-2">
      <button hlmBtn size="sm" [variant]="level() === '' ? 'default' : 'outline'" (click)="level.set('')">ทุกระดับ</button>
      @for (l of reg.db().mGradeLevel; track l.level_code) {
        <button hlmBtn size="sm" [variant]="level() === l.level_code ? 'default' : 'outline'" (click)="level.set(l.level_code)">{{ l.name_th }}</button>
      }
    </div>

    <div class="grid gap-6 xl:grid-cols-5">
      <section class="grid content-start gap-3 sm:grid-cols-2 xl:col-span-2">
        @for (r of rooms(); track r.classroom_id) {
          <button
            type="button"
            class="bg-card rounded-xl border p-4 text-left text-sm shadow-xs transition"
            [class]="selectedId() === r.classroom_id ? 'border-primary ring-primary/30 ring-2' : 'hover:border-primary/50'"
            (click)="selectedId.set(r.classroom_id)"
          >
            <div class="flex items-center justify-between">
              <span class="text-base font-semibold">{{ r.classroom_code }}</span>
              <span hlmBadge variant="outline">{{ r.program | label: 'program' }}</span>
            </div>
            <p class="text-muted-foreground mt-1 truncate text-xs">{{ teacher(r.homeroom_teacher_id) }}</p>
            <div class="mt-3 flex items-center justify-between text-xs">
              <span>ชาย {{ r.boys }} · หญิง {{ r.girls }}</span>
              <span class="tabular-nums">{{ r.count }}/{{ r.max_student }}</span>
            </div>
            <hlm-progress class="mt-1 h-1.5" [value]="(r.count / r.max_student) * 100"><hlm-progress-indicator /></hlm-progress>
          </button>
        }
      </section>

      <section hlmCard class="xl:col-span-3">
        @if (selected(); as r) {
          <div hlmCardHeader>
            <h3 hlmCardTitle>ห้อง {{ r.classroom_code }} · ปีการศึกษา {{ year() }}</h3>
            <p hlmCardDescription>
              {{ reg.levelName(r.level_code) }} · {{ r.program | label: 'program' }} · ครูประจำชั้น {{ teacher(r.homeroom_teacher_id) }} ·
              {{ roster().length }}/{{ r.max_student }} คน
            </p>
          </div>
          <div hlmCardContent class="flex flex-wrap gap-2">
            <button hlmBtn size="sm" (click)="openAssign()" [disabled]="!yearId()"><ng-icon name="lucideUserPlus" /> เพิ่มนักเรียนเข้าห้อง</button>
            <button hlmBtn variant="outline" size="sm" (click)="renumber()" [disabled]="!roster().length"><ng-icon name="lucideListOrdered" /> เรียงเลขที่ใหม่</button>
            <button hlmBtn variant="outline" size="sm" (click)="exportRoster()" [disabled]="!roster().length"><ng-icon name="lucideDownload" /> รายชื่อ CSV</button>
            <button hlmBtn variant="outline" size="sm" (click)="openRoom(r)"><ng-icon name="lucidePencilLine" /> แก้ไขห้อง</button>
            <button hlmBtn variant="ghost" size="sm" (click)="deleteRoom(r)"><ng-icon name="lucideTrash2" /> ลบห้อง</button>
          </div>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh class="w-14 text-right">เลขที่</th>
                    <th hlmTh>เลขประจำตัว</th>
                    <th hlmTh>ชื่อ-นามสกุล</th>
                    <th hlmTh>สถานะ</th>
                    <th hlmTh>วันที่เข้าห้อง</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (row of roster(); track row.student_class_id) {
                    <tr hlmTr>
                      <td hlmTd class="text-right tabular-nums">{{ row.student_no }}</td>
                      <td hlmTd><a class="font-mono hover:underline" [routerLink]="['/admin/students', row.student_id]">{{ row.student_id }}</a></td>
                      <td hlmTd>{{ row.name }}</td>
                      <td hlmTd><app-status-badge kind="student" [value]="row.status" /></td>
                      <td hlmTd class="text-xs">{{ row.enroll_date | thaiDate }}</td>
                      <td hlmTd class="text-right">
                        <button hlmBtn variant="ghost" size="sm" (click)="openMove(row.student_id)"><ng-icon name="lucideArrowRightLeft" /> ย้ายห้อง</button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ยังไม่มีนักเรียนในห้องนี้</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else {
          <div hlmCardContent class="text-muted-foreground flex flex-col items-center gap-2 py-16 text-center text-sm">
            <ng-icon name="lucideDoorOpen" class="text-4xl" />
            เลือกห้องเรียนเพื่อดูรายชื่อนักเรียน
          </div>
        }
      </section>
    </div>

    <!-- Move -->
    <hlm-dialog [state]="moveStudent() ? 'open' : 'closed'" (closed)="moveStudent.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>ย้ายห้องเรียน</h3>
          <p hlmDialogDescription>{{ moveName() }} · ปีการศึกษา {{ year() }}</p>
        </hlm-dialog-header>
        <div class="grid gap-3">
          <app-field label="ย้ายไปห้อง" [required]="true">
            <hlm-native-select [(ngModel)]="moveForm.to">
              @for (r of moveTargets(); track r.classroom_id) {
                <option hlmNativeSelectOption [value]="r.classroom_id">{{ r.classroom_code }} · {{ r.program | label: 'program' }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="วันที่ย้าย" [required]="true">
            <input hlmInput type="date" [(ngModel)]="moveForm.date" />
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="moveStudent.set(null)">ยกเลิก</button>
          <button hlmBtn (click)="saveMove()">ย้ายห้อง</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <!-- Assign -->
    <hlm-dialog [state]="assignOpen() ? 'open' : 'closed'" (closed)="assignOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>เพิ่มนักเรียนเข้าห้อง {{ selected()?.classroom_code }}</h3>
          <p hlmDialogDescription>นักเรียนที่กำลังศึกษาแต่ยังไม่มีห้องในปีการศึกษา {{ year() }}</p>
        </hlm-dialog-header>
        <div class="max-h-[50vh] space-y-1 overflow-y-auto">
          @for (u of unassigned(); track u.student_id) {
            <label class="hover:bg-muted flex items-center gap-3 rounded-md border p-2 text-sm">
              <hlm-checkbox [checked]="picked().includes(u.student_id)" (checkedChange)="togglePick(u.student_id, $event)" />
              <span class="font-mono text-xs">{{ u.student_id }}</span>
              <span class="flex-1">{{ u.name }}</span>
              <span class="text-muted-foreground text-xs">ล่าสุด: {{ u.roomCode }}</span>
            </label>
          } @empty {
            <p class="text-muted-foreground py-6 text-center text-sm">ไม่มีนักเรียนที่รอจัดห้อง</p>
          }
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="assignOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveAssign()" [disabled]="!picked().length">เพิ่ม {{ picked().length }} คน</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>

    <!-- Room -->
    <hlm-dialog [state]="roomOpen() ? 'open' : 'closed'" (closed)="roomOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ roomForm.classroom_id ? 'แก้ไขห้องเรียน' : 'เพิ่มห้องเรียน' }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="ระดับชั้น" [required]="true">
            <hlm-native-select [(ngModel)]="roomForm.level_code" [disabled]="!!roomForm.classroom_id">
              @for (l of reg.db().mGradeLevel; track l.level_code) {
                <option hlmNativeSelectOption [value]="l.level_code">{{ l.full_name_th }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ห้องที่" [required]="true">
            <input hlmInput [(ngModel)]="roomForm.room_no" [disabled]="!!roomForm.classroom_id" />
          </app-field>
          <app-field label="แผนการเรียน">
            <hlm-native-select [(ngModel)]="roomForm.program">
              @for (p of programs; track p.value) {
                <option hlmNativeSelectOption [value]="p.value">{{ p.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="จำนวนรับสูงสุด">
            <input hlmInput type="number" [(ngModel)]="roomForm.max_student" />
          </app-field>
          <app-field label="ครูประจำชั้น (homeroom_teacher_id)" class="sm:col-span-2">
            <hlm-native-select [(ngModel)]="roomForm.homeroom_teacher_id">
              @for (t of teachers; track t.id) {
                <option hlmNativeSelectOption [value]="t.id">{{ t.id }} · {{ t.name }}</option>
              }
            </hlm-native-select>
          </app-field>
        </div>
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="roomOpen.set(false)">ยกเลิก</button>
          <button hlmBtn (click)="saveRoom()">บันทึก</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ClassroomsPage {
  private readonly store = inject(AdmissionStore);
  protected readonly reg = inject(RegistryService);
  protected readonly programs = PROGRAMS;
  protected readonly teachers = TEACHERS;
  protected readonly teacher = teacherName;

  protected readonly year = signal(this.reg.currentYear());
  protected readonly level = signal('');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly moveStudent = signal<string | null>(null);
  protected readonly assignOpen = signal(false);
  protected readonly roomOpen = signal(false);
  protected readonly picked = signal<string[]>([]);
  protected moveForm = { to: '', date: '' };
  protected roomForm = this.blankRoom();

  protected readonly yearId = computed(() => yearRow(this.reg.db(), this.year())?.academic_year_id ?? '');

  private readonly openRows = computed(() =>
    this.reg.db().studentClasses.filter((c) => c.academic_year_id === this.yearId() && !c.leave_date),
  );

  protected readonly rooms = computed(() => {
    const students = new Map(this.reg.db().students.map((s) => [s.student_id, s]));
    const rows = this.openRows();
    return this.reg
      .db()
      .classrooms.filter((r) => !this.level() || r.level_code === this.level())
      .map((r) => {
        const inRoom = rows.filter((c) => c.classroom_id === r.classroom_id);
        const boys = inRoom.filter((c) => students.get(c.student_id)?.gender === 'M').length;
        return { ...r, count: inRoom.length, boys, girls: inRoom.length - boys };
      });
  });

  protected readonly selected = computed(() => this.reg.db().classrooms.find((r) => r.classroom_id === this.selectedId()));

  protected readonly roster = computed(() => {
    const id = this.selectedId();
    if (!id) return [];
    const students = new Map(this.reg.db().students.map((s) => [s.student_id, s]));
    return this.reg.roster(this.yearId(), id).map((c) => {
      const s = students.get(c.student_id)!;
      return { ...c, name: this.reg.fullName(s), status: s.current_status, gender: s.gender };
    });
  });

  protected readonly unassigned = computed(() => this.reg.unassignedIn(this.year()));

  protected readonly moveName = computed(() => {
    const s = this.reg.db().students.find((x) => x.student_id === this.moveStudent());
    return s ? this.reg.fullName(s) : '';
  });

  protected readonly moveTargets = computed(() => {
    const current = this.selected();
    return this.reg
      .db()
      .classrooms.filter((r) => r.classroom_id !== current?.classroom_id)
      .sort((a, b) => Number(b.level_code === current?.level_code) - Number(a.level_code === current?.level_code));
  });

  private blankRoom() {
    return { classroom_id: '', level_code: 'P1', room_no: '', program: 'REGULAR' as ProgramCode, max_student: 40, homeroom_teacher_id: TEACHERS[0].id };
  }

  protected openMove(studentId: string): void {
    this.moveForm = { to: this.moveTargets()[0]?.classroom_id ?? '', date: this.store.now().slice(0, 10) };
    this.moveStudent.set(studentId);
  }

  protected async saveMove(): Promise<void> {
    const sid = this.moveStudent();
    const { to, date } = this.moveForm;
    if (!sid || !to || !date) return;
    await this.store.mutate(['studentClasses'], (db) => assignClass(db, sid, this.yearId(), to, date));
    this.moveStudent.set(null);
    toast.success(`ย้ายไปห้อง ${this.reg.roomCode(to)} แล้ว`);
  }

  protected openAssign(): void {
    this.picked.set([]);
    this.assignOpen.set(true);
  }

  protected togglePick(id: string, on: boolean): void {
    this.picked.update((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
  }

  protected async saveAssign(): Promise<void> {
    const roomId = this.selectedId();
    const ids = this.picked();
    if (!roomId || !ids.length) return;
    const date = this.store.now().slice(0, 10);
    await this.store.mutate(['studentClasses'], (db) => {
      for (const id of ids) assignClass(db, id, this.yearId(), roomId, date);
    });
    this.assignOpen.set(false);
    toast.success(`เพิ่มนักเรียน ${ids.length} คนเข้าห้องแล้ว`);
  }

  protected async renumber(): Promise<void> {
    const roomId = this.selectedId();
    if (!roomId) return;
    await this.store.mutate(['studentClasses'], (db) => renumberRoom(db, this.yearId(), roomId));
    toast.success('เรียงเลขที่ใหม่แล้ว (ชายก่อนหญิง เรียงตามชื่อ)');
  }

  protected exportRoster(): void {
    const r = this.selected();
    if (!r) return;
    const rows = this.roster().map((c) => [c.student_no, c.student_id, c.name, c.gender === 'M' ? 'ชาย' : 'หญิง']);
    downloadCsv(`roster-${r.classroom_code.replace('/', '-')}-${this.year()}.csv`, [['เลขที่', 'เลขประจำตัว', 'ชื่อ-นามสกุล', 'เพศ'], ...rows]);
  }

  protected openRoom(r: StClassroom | null): void {
    this.roomForm = r
      ? { classroom_id: r.classroom_id, level_code: r.level_code, room_no: r.room_no, program: r.program, max_student: r.max_student, homeroom_teacher_id: r.homeroom_teacher_id }
      : { ...this.blankRoom(), level_code: this.level() || 'P1' };
    this.roomOpen.set(true);
  }

  protected async saveRoom(): Promise<void> {
    const f = { ...this.roomForm, max_student: Number(this.roomForm.max_student) || 40 };
    const level = this.reg.levels().get(f.level_code);
    if (!level || !f.room_no.trim()) {
      toast.error('กรุณาระบุระดับชั้นและห้องที่');
      return;
    }
    const code = `${level.name_th}/${f.room_no.trim()}`;
    if (!f.classroom_id && this.reg.db().classrooms.some((r) => r.classroom_code === code)) {
      toast.error(`มีห้อง ${code} อยู่แล้ว`);
      return;
    }
    const id = f.classroom_id || `C-${f.level_code}-${f.room_no.trim()}`;
    await this.store.mutate(['classrooms'], (db) => {
      const existing = db.classrooms.find((r) => r.classroom_id === id);
      if (existing) {
        Object.assign(existing, { program: f.program, max_student: f.max_student, homeroom_teacher_id: f.homeroom_teacher_id });
      } else {
        db.classrooms.push({
          classroom_id: id,
          classroom_code: code,
          classroom_name: `ห้อง ${code}`,
          level_code: f.level_code,
          room_no: f.room_no.trim(),
          max_student: f.max_student,
          homeroom_teacher_id: f.homeroom_teacher_id,
          program: f.program,
        });
        const seq = new Map(db.mGradeLevel.map((l) => [l.level_code, l.seq]));
        db.classrooms.sort((a, b) => (seq.get(a.level_code) ?? 0) - (seq.get(b.level_code) ?? 0) || Number(a.room_no) - Number(b.room_no));
      }
    });
    this.roomOpen.set(false);
    this.selectedId.set(id);
    toast.success(`บันทึกห้อง ${code} แล้ว`);
  }

  protected async deleteRoom(r: StClassroom): Promise<void> {
    if (this.reg.db().studentClasses.some((c) => c.classroom_id === r.classroom_id)) {
      toast.error('ลบไม่ได้ ห้องนี้มีประวัตินักเรียนแล้ว');
      return;
    }
    if (!confirm(`ลบห้อง ${r.classroom_code}?`)) return;
    await this.store.mutate(['classrooms'], (db) => {
      db.classrooms = db.classrooms.filter((x) => x.classroom_id !== r.classroom_id);
    });
    this.selectedId.set(null);
    toast.success('ลบห้องเรียนแล้ว');
  }
}
