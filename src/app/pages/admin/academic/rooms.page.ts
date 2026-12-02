import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import { DAYS, PERIODS, ROOM_TYPES } from '../../../core/academic/master';
import type { AcRoom, RoomType } from '../../../core/academic/models';
import { periodsOf } from '../../../core/academic/ops';
import { labelOf } from '../../../core/master-data';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { StatCardComponent } from '../../../shared/stat-card.component';
import { UI } from '../../../shared/ui';
import { TermSelectComponent } from './shared';

const SLOTS = PERIODS.length * DAYS.length;

@Component({
  selector: 'app-rooms-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, StatCardComponent, TermSelectComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ห้องเรียน / สถานที่ (ROOM)" description="ห้องเรียนประจำ ห้องปฏิบัติการ และสนาม ที่ใช้ในการจัดตารางเรียน พร้อมอัตราการใช้งาน">
      <app-term-select />
      <button hlmBtn size="sm" (click)="open(null)"><ng-icon name="lucidePlus" /> เพิ่มห้อง</button>
    </app-page-header>

    <div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-stat-card label="ห้อง/สถานที่ทั้งหมด" [value]="rows().length" icon="lucideBuilding2" />
      <app-stat-card label="ห้องเรียนประจำ" [value]="countOf('CLASSROOM')" icon="lucideDoorOpen" iconClass="bg-sky-100 text-sky-700" />
      <app-stat-card label="ห้องปฏิบัติการ/ห้องพิเศษ" [value]="rows().length - countOf('CLASSROOM')" icon="lucideFlaskConical" iconClass="bg-violet-100 text-violet-700" />
      <app-stat-card label="อัตราใช้ห้องเฉลี่ย (%)" [value]="avgUsage()" icon="lucideChartPie" iconClass="bg-amber-100 text-amber-700" [hint]="'จาก ' + slots + ' คาบ/สัปดาห์'" />
    </div>

    <div class="mb-4 flex flex-wrap gap-2">
      <button hlmBtn size="sm" [variant]="type() === '' ? 'default' : 'outline'" (click)="type.set('')">ทั้งหมด</button>
      @for (t of roomTypes; track t.value) {
        <button hlmBtn size="sm" [variant]="type() === t.value ? 'default' : 'outline'" (click)="type.set(t.value)">{{ t.label }}</button>
      }
    </div>

    <section hlmCard>
      <div hlmCardContent>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>รหัสห้อง</th>
                <th hlmTh>ชื่อห้อง</th>
                <th hlmTh>อาคาร / ชั้น</th>
                <th hlmTh>ประเภท</th>
                <th hlmTh class="text-right">ความจุ</th>
                <th hlmTh>ห้องประจำของ</th>
                <th hlmTh>การใช้งานภาคนี้</th>
                <th hlmTh></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (r of filtered(); track r.room_id) {
                <tr hlmTr [class.opacity-50]="r.status !== 'ACTIVE'">
                  <td hlmTd class="font-mono">{{ r.room_code }}</td>
                  <td hlmTd>{{ r.room_name }}</td>
                  <td hlmTd class="text-xs">{{ r.building }} · ชั้น {{ r.floor }}</td>
                  <td hlmTd><span hlmBadge variant="outline">{{ typeLabel(r.room_type) }}</span></td>
                  <td hlmTd class="text-right tabular-nums">{{ r.capacity }}</td>
                  <td hlmTd>{{ r.homeroom_classroom_id ? ac.reg.roomCode(r.homeroom_classroom_id) : '-' }}</td>
                  <td hlmTd class="min-w-44">
                    <div class="flex items-center gap-2">
                      <hlm-progress class="h-1.5 flex-1" [value]="r.usage"><hlm-progress-indicator /></hlm-progress>
                      <span class="w-16 text-right text-xs tabular-nums">{{ r.used }}/{{ slots }}</span>
                    </div>
                  </td>
                  <td hlmTd class="text-right whitespace-nowrap">
                    <a hlmBtn variant="ghost" size="sm" routerLink="/admin/academic/schedule" [queryParams]="{ view: 'room', target: r.room_id }">
                      <ng-icon name="lucideCalendarDays" /> ตาราง
                    </a>
                    <button hlmBtn variant="ghost" size="sm" (click)="open(r)"><ng-icon name="lucidePencilLine" /></button>
                    <button hlmBtn variant="ghost" size="sm" (click)="remove(r)"><ng-icon name="lucideTrash2" /></button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ editingId ? 'แก้ไขห้อง' : 'เพิ่มห้อง' }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="รหัสห้อง" [required]="true">
            <input hlmInput [(ngModel)]="form.room_code" [disabled]="!!editingId" />
          </app-field>
          <app-field label="ประเภท" [required]="true">
            <hlm-native-select [(ngModel)]="form.room_type">
              @for (t of roomTypes; track t.value) {
                <option hlmNativeSelectOption [value]="t.value">{{ t.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ชื่อห้อง" [required]="true" class="sm:col-span-2">
            <input hlmInput [(ngModel)]="form.room_name" />
          </app-field>
          <app-field label="อาคาร">
            <input hlmInput [(ngModel)]="form.building" />
          </app-field>
          <app-field label="ชั้น">
            <input hlmInput type="number" [(ngModel)]="form.floor" />
          </app-field>
          <app-field label="ความจุ (คน)">
            <input hlmInput type="number" [(ngModel)]="form.capacity" />
          </app-field>
          <app-field label="สถานะ">
            <hlm-native-select [(ngModel)]="form.status">
              <option hlmNativeSelectOption value="ACTIVE">ใช้งาน</option>
              <option hlmNativeSelectOption value="INACTIVE">ปิดปรับปรุง</option>
            </hlm-native-select>
          </app-field>
          <app-field label="เป็นห้องประจำของห้องเรียน" class="sm:col-span-2">
            <hlm-native-select [(ngModel)]="form.homeroom_classroom_id">
              <option hlmNativeSelectOption value="">- ไม่ใช่ห้องประจำ -</option>
              @for (c of ac.reg.db().classrooms; track c.classroom_id) {
                <option hlmNativeSelectOption [value]="c.classroom_id">{{ c.classroom_code }}</option>
              }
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
export class RoomsPage {
  protected readonly ac = inject(AcademicService);
  protected readonly roomTypes = ROOM_TYPES;
  protected readonly slots = SLOTS;
  protected readonly type = signal<RoomType | ''>('');
  protected readonly formOpen = signal(false);
  protected editingId = '';
  protected form = this.blank();

  protected readonly rows = computed(() => {
    const termIds = new Set(this.ac.sections().map((s) => s.section_id));
    const used = new Map<string, number>();
    for (const e of this.ac.db().schedules) {
      if (e.status !== 'ACTIVE' || !termIds.has(e.section_id)) continue;
      used.set(e.room_id, (used.get(e.room_id) ?? 0) + periodsOf(e).length);
    }
    return this.ac.db().rooms.map((r) => {
      const n = used.get(r.room_id) ?? 0;
      return { ...r, used: n, usage: Math.round((n / SLOTS) * 100) };
    });
  });

  protected readonly filtered = computed(() => this.rows().filter((r) => !this.type() || r.room_type === this.type()));
  protected readonly avgUsage = computed(() => {
    const active = this.rows().filter((r) => r.status === 'ACTIVE' && r.room_type !== 'MEETING');
    return active.length ? Math.round(active.reduce((s, r) => s + r.usage, 0) / active.length) : 0;
  });

  protected countOf(type: RoomType): number {
    return this.rows().filter((r) => r.room_type === type).length;
  }

  protected typeLabel(type: RoomType): string {
    return labelOf(ROOM_TYPES, type);
  }

  private blank() {
    return { room_code: '', room_name: '', building: 'อาคาร 5', floor: 1, room_type: 'CLASSROOM' as RoomType, capacity: 40, homeroom_classroom_id: '', status: 'ACTIVE' as AcRoom['status'] };
  }

  protected open(r: AcRoom | null): void {
    this.editingId = r?.room_id ?? '';
    this.form = r
      ? { room_code: r.room_code, room_name: r.room_name, building: r.building, floor: r.floor, room_type: r.room_type, capacity: r.capacity, homeroom_classroom_id: r.homeroom_classroom_id ?? '', status: r.status }
      : this.blank();
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const code = f.room_code.trim();
    if (!code || !f.room_name.trim()) {
      toast.error('กรุณากรอกรหัสห้องและชื่อห้อง');
      return;
    }
    const id = this.editingId || `R-${code}`;
    if (!this.editingId && this.ac.db().rooms.some((r) => r.room_id === id)) {
      toast.error(`มีห้อง ${code} อยู่แล้ว`);
      return;
    }
    const homeroom = f.homeroom_classroom_id || null;
    const taken = homeroom && this.ac.db().rooms.find((r) => r.homeroom_classroom_id === homeroom && r.room_id !== id);
    if (taken) {
      toast.error(`${this.ac.reg.roomCode(homeroom)} มีห้องประจำแล้ว (${taken.room_code})`);
      return;
    }
    await this.ac.store.mutate(['rooms'], (db) => {
      const values = {
        room_name: f.room_name.trim(),
        building: f.building.trim(),
        floor: Number(f.floor) || 1,
        room_type: f.room_type,
        capacity: Number(f.capacity) || 0,
        homeroom_classroom_id: homeroom,
        status: f.status,
      };
      const row = db.rooms.find((r) => r.room_id === id);
      if (row) Object.assign(row, values);
      else db.rooms.push({ room_id: id, room_code: code, ...values });
    });
    this.formOpen.set(false);
    toast.success(`บันทึกห้อง ${code} แล้ว`);
  }

  protected async remove(r: AcRoom): Promise<void> {
    const db = this.ac.db();
    if (db.schedules.some((e) => e.room_id === r.room_id) || db.sections.some((s) => s.room_id === r.room_id)) {
      toast.error('ลบไม่ได้ ห้องนี้ถูกใช้ในตารางเรียนแล้ว (เปลี่ยนสถานะเป็นปิดปรับปรุงแทน)');
      return;
    }
    if (!confirm(`ลบห้อง ${r.room_code}?`)) return;
    await this.ac.store.mutate(['rooms'], (d) => {
      d.rooms = d.rooms.filter((x) => x.room_id !== r.room_id);
    });
    toast.success('ลบห้องแล้ว');
  }
}
