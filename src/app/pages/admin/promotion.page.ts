import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AdmissionStore } from '../../core/admission-store';
import {
  addAcademicYear,
  buildPromotionPlan,
  executePromotion,
  setCurrentYear,
  yearRow,
  type PromotionAction,
  type PromotionRow,
} from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { FieldComponent } from '../../shared/field.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatCardComponent } from '../../shared/stat-card.component';
import { UI } from '../../shared/ui';

const ACTION_LABEL: Record<PromotionAction, string> = { PROMOTE: 'เลื่อนชั้น', REPEAT: 'ซ้ำชั้น', GRADUATE: 'จบการศึกษา' };

@Component({
  selector: 'app-promotion-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="เลื่อนชั้นประจำปี" description="ประมวลผลการเลื่อนชั้น ซ้ำชั้น และจบการศึกษา แล้วสร้างรายการห้องเรียนของปีการศึกษาถัดไปอัตโนมัติ" />

    <section hlmCard class="mb-6">
      <div hlmCardContent class="grid gap-4 md:grid-cols-4">
        <app-field label="จากปีการศึกษา">
          <hlm-native-select [ngModel]="fromYear()" (ngModelChange)="fromYear.set($event)">
            @for (y of reg.years(); track y) {
              <option hlmNativeSelectOption [value]="y">{{ y }}</option>
            }
          </hlm-native-select>
        </app-field>
        <app-field label="ไปปีการศึกษา" [hint]="toExists() ? '' : 'ระบบจะสร้างปีการศึกษาใหม่ให้อัตโนมัติ'">
          <input hlmInput disabled [value]="toYear()" />
        </app-field>
        <app-field label="วันที่มีผล (สิ้นปีการศึกษา)">
          <input hlmInput type="date" [ngModel]="date()" (ngModelChange)="date.set($event)" />
        </app-field>
        <app-field label="ผู้อนุมัติ">
          <input hlmInput [ngModel]="approvedBy()" (ngModelChange)="approvedBy.set($event)" />
        </app-field>
        <label class="flex items-center gap-2 text-sm md:col-span-2">
          <hlm-switch [checked]="continueStage()" (checkedChange)="continueStage.set($event)" />
          เรียนต่อในโรงเรียนเมื่อจบช่วงชั้น (อ.3 → ป.1, ป.6 → ม.1, ม.3 → ม.4) · ม.6 จบการศึกษาเสมอ
        </label>
        <label class="flex items-center gap-2 text-sm md:col-span-2">
          <hlm-switch [checked]="switchYear()" (checkedChange)="switchYear.set($event)" />
          ตั้งปีการศึกษา {{ toYear() }} ภาคเรียนที่ 1 เป็นปีปัจจุบันหลังประมวลผล
        </label>
      </div>
    </section>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <app-stat-card label="นักเรียนที่ประมวลผล" [value]="plan().length" icon="lucideUsers" />
      <app-stat-card label="เลื่อนชั้น" [value]="count('PROMOTE')" icon="lucideChevronsUp" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="ซ้ำชั้น" [value]="count('REPEAT')" icon="lucideRepeat" iconClass="bg-amber-100 text-amber-700" />
      <app-stat-card label="จบการศึกษา" [value]="count('GRADUATE')" icon="lucideGraduationCap" iconClass="bg-violet-100 text-violet-700" />
      <app-stat-card label="ไม่พบห้องปลายทาง" [value]="missing()" icon="lucideTriangleAlert" iconClass="bg-red-100 text-red-700" />
    </div>

    @if (alreadyPlaced() > 0) {
      <div hlmAlert class="mb-4">
        <ng-icon name="lucideInfo" />
        <h4 hlmAlertTitle>มีนักเรียน {{ alreadyPlaced() }} คนที่จัดห้องในปี {{ toYear() }} แล้ว</h4>
        <p hlmAlertDescription>รายการเหล่านี้จะถูกข้ามเมื่อประมวลผล</p>
      </div>
    }

    <section hlmCard>
      <div hlmCardHeader>
        <h3 hlmCardTitle>แผนการเลื่อนชั้นแยกตามห้อง</h3>
        <p hlmCardDescription>ปรับผลรายคนได้ในตารางด้านล่าง · ห้องปลายทางเลือกจากแผนการเรียนและหมายเลขห้องเดียวกัน</p>
        <div hlmCardAction>
          <button hlmBtn (click)="execute()" [disabled]="!plan().length || running()">
            <ng-icon name="lucideTrendingUp" /> ประมวลผลเลื่อนชั้น
          </button>
        </div>
      </div>
      <div hlmCardContent class="mb-2 flex flex-wrap gap-2">
        <button hlmBtn size="sm" [variant]="filterRoom() === '' ? 'default' : 'outline'" (click)="filterRoom.set('')">ทุกห้อง</button>
        @for (g of groups(); track g.roomId) {
          <button hlmBtn size="sm" [variant]="filterRoom() === g.roomId ? 'default' : 'outline'" (click)="filterRoom.set(g.roomId)">
            {{ g.code }} <span class="opacity-70">{{ g.count }}</span>
          </button>
        }
      </div>
      <div hlmCardContent>
        <div hlmTableContainer class="max-h-[60vh] overflow-y-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>ห้องเดิม</th>
                <th hlmTh class="text-right">เลขที่</th>
                <th hlmTh>เลขประจำตัว</th>
                <th hlmTh>ชื่อ-นามสกุล</th>
                <th hlmTh>ผล</th>
                <th hlmTh>ห้องปีถัดไป</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of visibleRows(); track r.row.from_class_id) {
                <tr hlmTr>
                  <td hlmTd>{{ r.fromCode }}</td>
                  <td hlmTd class="text-right tabular-nums">{{ r.no }}</td>
                  <td hlmTd><a class="font-mono text-xs hover:underline" [routerLink]="['/admin/students', r.row.student_id]">{{ r.row.student_id }}</a></td>
                  <td hlmTd>{{ r.name }}</td>
                  <td hlmTd>
                    <hlm-native-select size="sm" [ngModel]="r.row.action" (ngModelChange)="setAction(r.row, $event)">
                      @for (a of actions; track a[0]) {
                        <option hlmNativeSelectOption [value]="a[0]">{{ a[1] }}</option>
                      }
                    </hlm-native-select>
                  </td>
                  <td hlmTd>
                    @if (r.row.action !== 'GRADUATE') {
                      <hlm-native-select size="sm" [ngModel]="r.row.to_room_id ?? ''" (ngModelChange)="setRoom(r.row, $event)">
                        <option hlmNativeSelectOption value="">- เลือกห้อง -</option>
                        @for (t of targetsFor(r.row); track t.classroom_id) {
                          <option hlmNativeSelectOption [value]="t.classroom_id">{{ t.classroom_code }}</option>
                        }
                      </hlm-native-select>
                    } @else {
                      <span class="text-muted-foreground text-xs">บันทึก ST_GRADUATION</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="6" class="text-muted-foreground py-8 text-center">ไม่มีนักเรียนที่รอเลื่อนชั้นในปี {{ fromYear() }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `,
})
export class PromotionPage {
  private readonly store = inject(AdmissionStore);
  protected readonly reg = inject(RegistryService);
  protected readonly actions = Object.entries(ACTION_LABEL) as [PromotionAction, string][];

  protected readonly fromYear = signal(this.reg.currentYear());
  protected readonly continueStage = signal(true);
  protected readonly switchYear = signal(true);
  protected readonly approvedBy = signal('นายวิชัย ประเสริฐศักดิ์ (ผู้อำนวยการ)');
  protected readonly filterRoom = signal('');
  protected readonly running = signal(false);

  protected readonly toYear = computed(() => String(Number(this.fromYear()) + 1));
  protected readonly toExists = computed(() => !!yearRow(this.reg.db(), this.toYear()));
  protected readonly date = linkedSignal(() => yearRow(this.reg.db(), this.fromYear(), 2)?.end_date ?? this.store.now().slice(0, 10));
  protected readonly plan = linkedSignal<PromotionRow[]>(() => buildPromotionPlan(this.reg.db(), this.fromYear(), this.continueStage()));

  private readonly rows = computed(() => {
    const db = this.reg.db();
    const students = new Map(db.students.map((s) => [s.student_id, s]));
    const classes = new Map(db.studentClasses.map((c) => [c.student_class_id, c]));
    const seq = new Map(db.mGradeLevel.map((l) => [l.level_code, l.seq]));
    return this.plan()
      .map((row) => {
        const room = this.reg.rooms().get(row.from_room_id);
        return {
          row,
          fromCode: room?.classroom_code ?? '-',
          seq: seq.get(room?.level_code ?? '') ?? 0,
          no: classes.get(row.from_class_id)?.student_no ?? 0,
          name: this.reg.fullName(students.get(row.student_id)!),
        };
      })
      .sort((a, b) => a.seq - b.seq || a.fromCode.localeCompare(b.fromCode) || a.no - b.no);
  });

  protected readonly groups = computed(() => {
    const map = new Map<string, { roomId: string; code: string; count: number }>();
    for (const r of this.rows()) {
      const g = map.get(r.row.from_room_id) ?? { roomId: r.row.from_room_id, code: r.fromCode, count: 0 };
      g.count++;
      map.set(r.row.from_room_id, g);
    }
    return [...map.values()];
  });

  protected readonly visibleRows = computed(() => this.rows().filter((r) => !this.filterRoom() || r.row.from_room_id === this.filterRoom()));
  protected readonly missing = computed(() => this.plan().filter((r) => r.action !== 'GRADUATE' && !r.to_room_id).length);
  protected readonly alreadyPlaced = computed(() => {
    const to = yearRow(this.reg.db(), this.toYear());
    if (!to) return 0;
    const placed = new Set(this.reg.db().studentClasses.filter((c) => c.academic_year_id === to.academic_year_id && !c.leave_date).map((c) => c.student_id));
    return this.plan().filter((r) => placed.has(r.student_id)).length;
  });

  protected count(action: PromotionAction): number {
    return this.plan().filter((r) => r.action === action).length;
  }

  protected targetsFor(row: PromotionRow) {
    const db = this.reg.db();
    const from = this.reg.rooms().get(row.from_room_id);
    const level = from ? this.reg.levels().get(from.level_code) : undefined;
    const code = row.action === 'REPEAT' ? level?.level_code : level?.next_level_code;
    return db.classrooms.filter((r) => r.level_code === code);
  }

  protected setAction(row: PromotionRow, action: PromotionAction): void {
    const updated = { ...row, action };
    updated.to_room_id = action === 'GRADUATE' ? null : action === 'REPEAT' ? row.from_room_id : (this.targetsFor(updated)[0]?.classroom_id ?? null);
    this.plan.update((list) => list.map((r) => (r.from_class_id === row.from_class_id ? updated : r)));
  }

  protected setRoom(row: PromotionRow, roomId: string): void {
    this.plan.update((list) => list.map((r) => (r.from_class_id === row.from_class_id ? { ...r, to_room_id: roomId || null } : r)));
  }

  protected async execute(): Promise<void> {
    if (this.missing() > 0) {
      toast.error(`มีนักเรียน ${this.missing()} คนที่ยังไม่ได้เลือกห้องปลายทาง`);
      return;
    }
    if (!confirm(`ยืนยันประมวลผลเลื่อนชั้นจากปี ${this.fromYear()} ไปปี ${this.toYear()} (${this.plan().length} คน)?`)) return;
    this.running.set(true);
    try {
      const plan = this.plan();
      const toYear = this.toYear();
      const result = await this.store.mutate(
        ['academicYears', 'studentClasses', 'students', 'statusHistory', 'graduations'],
        (db) => {
          addAcademicYear(db, toYear);
          const r = executePromotion(db, toYear, plan, this.date(), this.approvedBy(), this.store.now());
          if (this.switchYear()) setCurrentYear(db, `AY-${toYear}-1`);
          return r;
        },
      );
      toast.success(`ประมวลผลแล้ว: เลื่อนชั้น ${result.promoted} · ซ้ำชั้น ${result.repeated} · จบการศึกษา ${result.graduated} คน`);
      if (this.switchYear()) this.fromYear.set(toYear);
    } finally {
      this.running.set(false);
    }
  }
}
