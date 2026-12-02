import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import type { AcCurriculum } from '../../../core/academic/models';
import { GRADE_LEVELS } from '../../../core/master-data';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';

@Component({
  selector: 'app-curricula-page',
  imports: [FormsModule, RouterLink, FieldComponent, PageHeaderComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="หลักสูตร (CURRICULUM)" description="หลักสูตรสถานศึกษาแยกตามช่วงชั้น · รายวิชาต้องสังกัดหลักสูตรที่ใช้งานอยู่จึงจะเปิดสอนได้">
      <button hlmBtn size="sm" (click)="open(null)"><ng-icon name="lucidePlus" /> เพิ่มหลักสูตร</button>
    </app-page-header>

    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      @for (c of rows(); track c.curriculum_id) {
        <section hlmCard [class.opacity-60]="c.status !== 'ACTIVE'">
          <div hlmCardHeader>
            <h3 hlmCardTitle class="flex items-center gap-2">
              <ng-icon name="lucideLibraryBig" class="text-primary" />
              {{ c.curriculum_name }}
            </h3>
            <p hlmCardDescription>
              <span class="font-mono">{{ c.curriculum_code }}</span> · {{ c.education_level | label: 'grade' }} · ใช้ตั้งแต่ปี {{ c.start_year }}{{ c.end_year ? ' ถึง ' + c.end_year : '' }}
            </p>
            <div hlmCardAction>
              @if (c.status === 'ACTIVE') {
                <span hlmBadge>ใช้งาน</span>
              } @else {
                <span hlmBadge variant="secondary">ยกเลิกใช้</span>
              }
            </div>
          </div>
          <div hlmCardContent class="grid grid-cols-3 gap-2 text-center text-sm">
            <div class="rounded-md border p-2">
              <p class="text-lg font-semibold tabular-nums">{{ c.subjects }}</p>
              <p class="text-muted-foreground text-xs">รายวิชา</p>
            </div>
            <div class="rounded-md border p-2">
              <p class="text-lg font-semibold tabular-nums">{{ c.levels }}</p>
              <p class="text-muted-foreground text-xs">ระดับชั้น</p>
            </div>
            <div class="rounded-md border p-2">
              <p class="text-lg font-semibold tabular-nums">{{ c.sections }}</p>
              <p class="text-muted-foreground text-xs">เปิดสอนภาคนี้</p>
            </div>
          </div>
          <div hlmCardFooter class="flex flex-wrap gap-2">
            <a hlmBtn variant="outline" size="sm" routerLink="/admin/academic/subjects" [queryParams]="{ curriculum: c.curriculum_id }">
              <ng-icon name="lucideBookOpen" /> ดูรายวิชา
            </a>
            <button hlmBtn variant="ghost" size="sm" (click)="open(c)"><ng-icon name="lucidePencilLine" /> แก้ไข</button>
            <button hlmBtn variant="ghost" size="sm" (click)="toggle(c)">
              <ng-icon [name]="c.status === 'ACTIVE' ? 'lucideLock' : 'lucideLockOpen'" />
              {{ c.status === 'ACTIVE' ? 'ยกเลิกใช้' : 'เปิดใช้' }}
            </button>
            @if (!c.subjects) {
              <button hlmBtn variant="ghost" size="sm" (click)="remove(c)"><ng-icon name="lucideTrash2" /> ลบ</button>
            }
          </div>
        </section>
      }
    </div>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ editingId ? 'แก้ไขหลักสูตร' : 'เพิ่มหลักสูตร' }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-2">
          <app-field label="รหัสหลักสูตร" [required]="true">
            <input hlmInput [(ngModel)]="form.curriculum_code" [disabled]="!!editingId" />
          </app-field>
          <app-field label="ช่วงชั้น" [required]="true">
            <hlm-native-select [(ngModel)]="form.education_level">
              @for (g of gradeLevels; track g.value) {
                <option hlmNativeSelectOption [value]="g.value">{{ g.label }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ชื่อหลักสูตร" [required]="true" class="sm:col-span-2">
            <input hlmInput [(ngModel)]="form.curriculum_name" />
          </app-field>
          <app-field label="ปีที่เริ่มใช้ (พ.ศ.)" [required]="true">
            <input hlmInput type="number" [(ngModel)]="form.start_year" />
          </app-field>
          <app-field label="ปีที่สิ้นสุด (ถ้ามี)">
            <input hlmInput type="number" [(ngModel)]="form.end_year" />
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
export class CurriculaPage {
  protected readonly ac = inject(AcademicService);
  protected readonly gradeLevels = GRADE_LEVELS;
  protected readonly formOpen = signal(false);
  protected editingId = '';
  protected form = this.blank();

  protected readonly rows = computed(() => {
    const db = this.ac.db();
    const termSubjects = new Set(this.ac.sections().map((s) => s.subject_id));
    return db.curricula.map((c) => {
      const subjects = db.subjects.filter((s) => s.curriculum_id === c.curriculum_id);
      return {
        ...c,
        subjects: subjects.length,
        levels: new Set(subjects.map((s) => s.level_code)).size,
        sections: this.ac.sections().filter((s) => s.subject?.curriculum_id === c.curriculum_id).length,
        offered: subjects.filter((s) => termSubjects.has(s.subject_id)).length,
      };
    });
  });

  private blank() {
    return { curriculum_code: '', curriculum_name: '', education_level: 'LOWER_SECONDARY' as AcCurriculum['education_level'], start_year: 2569, end_year: null as number | null };
  }

  protected open(c: AcCurriculum | null): void {
    this.editingId = c?.curriculum_id ?? '';
    this.form = c
      ? { curriculum_code: c.curriculum_code, curriculum_name: c.curriculum_name, education_level: c.education_level, start_year: c.start_year, end_year: c.end_year }
      : this.blank();
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = this.form;
    const code = f.curriculum_code.trim();
    if (!code || !f.curriculum_name.trim() || !f.start_year) {
      toast.error('กรุณากรอกรหัส ชื่อ และปีที่เริ่มใช้');
      return;
    }
    const end = f.end_year ? Number(f.end_year) : null;
    if (end && end < Number(f.start_year)) {
      toast.error('ปีที่สิ้นสุดต้องไม่น้อยกว่าปีที่เริ่มใช้');
      return;
    }
    if (!this.editingId && this.ac.db().curricula.some((c) => c.curriculum_code === code)) {
      toast.error(`มีรหัสหลักสูตร ${code} อยู่แล้ว`);
      return;
    }
    const id = this.editingId || `CUR-${code}`;
    await this.ac.store.mutate(['curricula'], (db) => {
      const values = { curriculum_name: f.curriculum_name.trim(), education_level: f.education_level, start_year: Number(f.start_year), end_year: end };
      const row = db.curricula.find((c) => c.curriculum_id === id);
      if (row) Object.assign(row, values);
      else db.curricula.push({ curriculum_id: id, curriculum_code: code, status: 'ACTIVE', ...values });
    });
    this.formOpen.set(false);
    toast.success('บันทึกหลักสูตรแล้ว');
  }

  protected async toggle(c: AcCurriculum): Promise<void> {
    await this.ac.store.mutate(['curricula'], (db) => {
      const row = db.curricula.find((x) => x.curriculum_id === c.curriculum_id);
      if (row) row.status = row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    });
    toast.success(c.status === 'ACTIVE' ? 'ยกเลิกใช้หลักสูตรแล้ว (รายวิชาในหลักสูตรจะไม่ถูกเปิดอัตโนมัติ)' : 'เปิดใช้หลักสูตรแล้ว');
  }

  protected async remove(c: AcCurriculum): Promise<void> {
    if (!confirm(`ลบหลักสูตร ${c.curriculum_name}?`)) return;
    await this.ac.store.mutate(['curricula'], (db) => {
      db.curricula = db.curricula.filter((x) => x.curriculum_id !== c.curriculum_id);
    });
    toast.success('ลบหลักสูตรแล้ว');
  }
}
