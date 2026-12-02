import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { AcademicService } from '../../../core/academic/academic.service';
import type { AcSubject, AcSubjectType, SubjectTypeCode } from '../../../core/academic/models';
import { DEPARTMENTS } from '../../../core/master-data';
import type { DeptCode } from '../../../core/models';
import { downloadCsv } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { PageHeaderComponent } from '../../../shared/page-header.component';
import { UI } from '../../../shared/ui';

const PAGE = 50;

@Component({
  selector: 'app-subjects-page',
  imports: [FormsModule, FieldComponent, PageHeaderComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="รายวิชา (SUBJECT / SUBJECT_TYPE)" description="รายวิชาพื้นฐาน รายวิชาเพิ่มเติม และกิจกรรมพัฒนาผู้เรียน แยกตามระดับชั้นและกลุ่มสาระ">
      <button hlmBtn variant="outline" size="sm" (click)="exportCsv()"><ng-icon name="lucideDownload" /> CSV</button>
      <button hlmBtn size="sm" (click)="open(null)"><ng-icon name="lucidePlus" /> เพิ่มรายวิชา</button>
    </app-page-header>

    <hlm-tabs tab="subjects">
      <hlm-tabs-list>
        <button hlmTabsTrigger="subjects">รายวิชา ({{ filtered().length }})</button>
        <button hlmTabsTrigger="types">ประเภทวิชา</button>
      </hlm-tabs-list>

      <div hlmTabsContent="subjects">
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <input hlmInput class="h-8 w-56" placeholder="ค้นหารหัส / ชื่อวิชา" [ngModel]="q()" (ngModelChange)="q.set($event); page.set(1)" />
          <hlm-native-select size="sm" [ngModel]="level()" (ngModelChange)="level.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกระดับชั้น</option>
            @for (l of levels(); track l.level_code) {
              <option hlmNativeSelectOption [value]="l.level_code">{{ l.name_th }}</option>
            }
          </hlm-native-select>
          <hlm-native-select size="sm" [ngModel]="dept()" (ngModelChange)="dept.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกกลุ่มสาระ</option>
            @for (d of depts; track d[0]) {
              <option hlmNativeSelectOption [value]="d[0]">{{ d[1] }}</option>
            }
          </hlm-native-select>
          <hlm-native-select size="sm" [ngModel]="type()" (ngModelChange)="type.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกประเภท</option>
            @for (t of ac.db().subjectTypes; track t.code) {
              <option hlmNativeSelectOption [value]="t.code">{{ t.name_th }}</option>
            }
          </hlm-native-select>
          <hlm-native-select size="sm" [ngModel]="curriculum()" (ngModelChange)="curriculum.set($event); page.set(1)">
            <option hlmNativeSelectOption value="">ทุกหลักสูตร</option>
            @for (c of ac.db().curricula; track c.curriculum_id) {
              <option hlmNativeSelectOption [value]="c.curriculum_id">{{ c.curriculum_code }}</option>
            }
          </hlm-native-select>
        </div>

        <section hlmCard>
          <div hlmCardContent>
            <div hlmTableContainer>
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>รหัสวิชา</th>
                    <th hlmTh>ชื่อวิชา</th>
                    <th hlmTh>ประเภท</th>
                    <th hlmTh>กลุ่มสาระ</th>
                    <th hlmTh>ระดับชั้น</th>
                    <th hlmTh>ภาคเรียน</th>
                    <th hlmTh class="text-right">หน่วยกิต</th>
                    <th hlmTh class="text-right">ชม./สัปดาห์</th>
                    <th hlmTh class="text-right">เปิดสอน</th>
                    <th hlmTh></th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (s of paged(); track s.subject_id) {
                    <tr hlmTr [class.opacity-50]="s.status !== 'ACTIVE'">
                      <td hlmTd class="font-mono">{{ s.subject_code }}</td>
                      <td hlmTd>
                        {{ s.subject_name }}
                        <span class="text-muted-foreground block text-xs">{{ s.subject_name_en }}</span>
                      </td>
                      <td hlmTd><span hlmBadge [variant]="s.subject_type === 'BASIC' ? 'default' : s.subject_type === 'ADDITIONAL' ? 'secondary' : 'outline'">{{ typeName(s.subject_type) }}</span></td>
                      <td hlmTd class="text-xs">{{ deptName(s.dept) }}</td>
                      <td hlmTd>{{ ac.reg.levelName(s.level_code) }}</td>
                      <td hlmTd class="text-xs">{{ s.semester === 0 ? 'ทั้งปี' : 'ภาค ' + s.semester }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ s.credit || '-' }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ s.hours_per_week }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ offered().get(s.subject_id) ?? 0 }}</td>
                      <td hlmTd class="text-right whitespace-nowrap">
                        <button hlmBtn variant="ghost" size="sm" (click)="open(s)"><ng-icon name="lucidePencilLine" /></button>
                        <button hlmBtn variant="ghost" size="sm" (click)="remove(s)"><ng-icon name="lucideTrash2" /></button>
                      </td>
                    </tr>
                  } @empty {
                    <tr hlmTr><td hlmTd colspan="10" class="text-muted-foreground py-8 text-center">ไม่พบรายวิชา</td></tr>
                  }
                </tbody>
              </table>
            </div>
            @if (pages() > 1) {
              <div class="mt-3 flex items-center justify-end gap-2 text-sm">
                <button hlmBtn variant="outline" size="sm" [disabled]="page() === 1" (click)="page.set(page() - 1)"><ng-icon name="lucideChevronLeft" /></button>
                <span class="tabular-nums">หน้า {{ page() }} / {{ pages() }}</span>
                <button hlmBtn variant="outline" size="sm" [disabled]="page() === pages()" (click)="page.set(page() + 1)"><ng-icon name="lucideChevronRight" /></button>
              </div>
            }
          </div>
        </section>
      </div>

      <div hlmTabsContent="types">
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ประเภทวิชา (SUBJECT_TYPE)</h3>
            <p hlmCardDescription>กำหนดว่าเป็นวิชาบังคับ/เลือก และนำไปคิดเกรดเฉลี่ย (GPA) หรือประเมินผ่าน/ไม่ผ่าน</p>
          </div>
          <div hlmCardContent>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>รหัส</th>
                  <th hlmTh>ชื่อประเภท</th>
                  <th hlmTh>บังคับเรียน</th>
                  <th hlmTh>นำไปคิด GPA</th>
                  <th hlmTh class="text-right">จำนวนรายวิชา</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (t of ac.db().subjectTypes; track t.code) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono">{{ t.code }}</td>
                    <td hlmTd><input hlmInput class="h-8" [ngModel]="t.name_th" (change)="updateType(t, { name_th: $any($event.target).value })" /></td>
                    <td hlmTd><hlm-switch [checked]="t.is_required" (checkedChange)="updateType(t, { is_required: $event })" /></td>
                    <td hlmTd>
                      <div class="flex items-center gap-2">
                        <hlm-switch [checked]="t.counts_gpa" (checkedChange)="updateType(t, { counts_gpa: $event })" />
                        <span class="text-muted-foreground text-xs">{{ t.counts_gpa ? 'ตัดเกรด 0–4' : 'ผ่าน (ผ) / ไม่ผ่าน (มผ)' }}</span>
                      </div>
                    </td>
                    <td hlmTd class="text-right tabular-nums">{{ typeCount().get(t.code) ?? 0 }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </hlm-tabs>

    <hlm-dialog [state]="formOpen() ? 'open' : 'closed'" (closed)="formOpen.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>{{ editingId ? 'แก้ไขรายวิชา' : 'เพิ่มรายวิชา' }}</h3>
        </hlm-dialog-header>
        <div class="grid gap-3 sm:grid-cols-3">
          <app-field label="รหัสวิชา" [required]="true">
            <input hlmInput [(ngModel)]="form.subject_code" [disabled]="!!editingId" placeholder="เช่น ค21101" />
          </app-field>
          <app-field label="ชื่อวิชา (ไทย)" [required]="true" class="sm:col-span-2">
            <input hlmInput [(ngModel)]="form.subject_name" />
          </app-field>
          <app-field label="ชื่อวิชา (อังกฤษ)" class="sm:col-span-3">
            <input hlmInput [(ngModel)]="form.subject_name_en" />
          </app-field>
          <app-field label="ประเภทวิชา" [required]="true">
            <hlm-native-select [(ngModel)]="form.subject_type">
              @for (t of ac.db().subjectTypes; track t.code) {
                <option hlmNativeSelectOption [value]="t.code">{{ t.name_th }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="กลุ่มสาระ" [required]="true">
            <hlm-native-select [(ngModel)]="form.dept">
              @for (d of depts; track d[0]) {
                <option hlmNativeSelectOption [value]="d[0]">{{ d[1] }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="หลักสูตร" [required]="true">
            <hlm-native-select [(ngModel)]="form.curriculum_id">
              @for (c of ac.db().curricula; track c.curriculum_id) {
                <option hlmNativeSelectOption [value]="c.curriculum_id">{{ c.curriculum_code }} · {{ c.curriculum_name }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ระดับชั้น" [required]="true">
            <hlm-native-select [(ngModel)]="form.level_code">
              @for (l of levels(); track l.level_code) {
                <option hlmNativeSelectOption [value]="l.level_code">{{ l.full_name_th }}</option>
              }
            </hlm-native-select>
          </app-field>
          <app-field label="ภาคเรียนที่สอน">
            <hlm-native-select [(ngModel)]="form.semester">
              <option hlmNativeSelectOption [value]="0">ทั้งปี (ทั้ง 2 ภาค)</option>
              <option hlmNativeSelectOption [value]="1">ภาคเรียนที่ 1</option>
              <option hlmNativeSelectOption [value]="2">ภาคเรียนที่ 2</option>
            </hlm-native-select>
          </app-field>
          <app-field label="ชั่วโมง/สัปดาห์" [required]="true">
            <input hlmInput type="number" min="1" max="10" [(ngModel)]="form.hours_per_week" />
          </app-field>
          <app-field label="หน่วยกิต" hint="มัธยม: 1 ชม./สัปดาห์ = 0.5 นก. · ประถมใช้ชั่วโมงแทน (0)">
            <input hlmInput type="number" step="0.5" min="0" [(ngModel)]="form.credit" />
          </app-field>
          <app-field label="สถานะ">
            <hlm-native-select [(ngModel)]="form.status">
              <option hlmNativeSelectOption value="ACTIVE">ใช้งาน</option>
              <option hlmNativeSelectOption value="INACTIVE">ปิดใช้งาน</option>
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
export class SubjectsPage {
  protected readonly ac = inject(AcademicService);
  readonly curriculumParam = input<string>('', { alias: 'curriculum' });
  readonly levelParam = input<string>('', { alias: 'level' });

  protected readonly depts = Object.entries(DEPARTMENTS) as [DeptCode, string][];
  protected readonly q = signal('');
  protected readonly level = linkedSignal(() => this.levelParam() ?? '');
  protected readonly curriculum = linkedSignal(() => this.curriculumParam() ?? '');
  protected readonly dept = signal('');
  protected readonly type = signal('');
  protected readonly page = signal(1);
  protected readonly formOpen = signal(false);
  protected editingId = '';
  protected form = this.blank();

  protected readonly levels = computed(() => this.ac.reg.db().mGradeLevel.filter((l) => l.stage !== 'KINDERGARTEN'));

  protected readonly offered = computed(() => {
    const map = new Map<string, number>();
    for (const s of this.ac.sections()) if (s.status !== 'CANCELLED') map.set(s.subject_id, (map.get(s.subject_id) ?? 0) + 1);
    return map;
  });

  protected readonly typeCount = computed(() => {
    const map = new Map<string, number>();
    for (const s of this.ac.db().subjects) map.set(s.subject_type, (map.get(s.subject_type) ?? 0) + 1);
    return map;
  });

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    const seq = new Map(this.ac.reg.db().mGradeLevel.map((l) => [l.level_code, l.seq]));
    return this.ac
      .db()
      .subjects.filter(
        (s) =>
          (!this.level() || s.level_code === this.level()) &&
          (!this.dept() || s.dept === this.dept()) &&
          (!this.type() || s.subject_type === this.type()) &&
          (!this.curriculum() || s.curriculum_id === this.curriculum()) &&
          (!q || s.subject_code.toLowerCase().includes(q) || s.subject_name.toLowerCase().includes(q) || s.subject_name_en.toLowerCase().includes(q)),
      )
      .sort((a, b) => (seq.get(a.level_code) ?? 0) - (seq.get(b.level_code) ?? 0) || a.subject_code.localeCompare(b.subject_code, 'th'));
  });

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE)));
  protected readonly paged = computed(() => this.filtered().slice((this.page() - 1) * PAGE, this.page() * PAGE));

  protected typeName(code: SubjectTypeCode): string {
    return this.ac.db().subjectTypes.find((t) => t.code === code)?.name_th ?? code;
  }

  protected deptName(code: DeptCode): string {
    return DEPARTMENTS[code] ?? code;
  }

  private blank() {
    return {
      subject_code: '',
      subject_name: '',
      subject_name_en: '',
      subject_type: 'BASIC' as SubjectTypeCode,
      dept: 'THAI' as DeptCode,
      curriculum_id: 'CUR-LS-2566',
      level_code: 'M1',
      semester: 1,
      hours_per_week: 2,
      credit: 1,
      status: 'ACTIVE' as AcSubject['status'],
    };
  }

  protected open(s: AcSubject | null): void {
    this.editingId = s?.subject_id ?? '';
    if (s) {
      const { subject_id: _id, ...rest } = s;
      this.form = { ...rest };
    } else {
      const level = this.level() || 'M1';
      const stage = this.ac.reg.levels().get(level)?.stage;
      const cur = this.ac.db().curricula.find((c) => c.status === 'ACTIVE' && c.education_level === stage);
      this.form = { ...this.blank(), level_code: level, curriculum_id: cur?.curriculum_id ?? this.blank().curriculum_id };
    }
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    const f = { ...this.form, semester: Number(this.form.semester), hours_per_week: Number(this.form.hours_per_week), credit: Number(this.form.credit) || 0 };
    const code = f.subject_code.trim();
    if (!code || !f.subject_name.trim() || !f.hours_per_week) {
      toast.error('กรุณากรอกรหัสวิชา ชื่อวิชา และชั่วโมงต่อสัปดาห์');
      return;
    }
    if (f.hours_per_week < 1 || f.hours_per_week > 10) {
      toast.error('ชั่วโมงต่อสัปดาห์ต้องอยู่ระหว่าง 1–10');
      return;
    }
    const id = this.editingId || `SUB-${code}`;
    if (!this.editingId && this.ac.db().subjects.some((s) => s.subject_id === id)) {
      toast.error(`มีรหัสวิชา ${code} อยู่แล้ว`);
      return;
    }
    await this.ac.store.mutate(['subjects'], (db) => {
      const row = db.subjects.find((s) => s.subject_id === id);
      const values = { ...f, subject_code: code, subject_name: f.subject_name.trim(), subject_name_en: f.subject_name_en.trim() };
      if (row) Object.assign(row, values);
      else db.subjects.push({ subject_id: id, ...values });
    });
    this.formOpen.set(false);
    toast.success(`บันทึกรายวิชา ${code} แล้ว`);
  }

  protected async remove(s: AcSubject): Promise<void> {
    if (this.ac.db().sections.some((x) => x.subject_id === s.subject_id)) {
      toast.error('ลบไม่ได้ รายวิชานี้เคยเปิดสอนแล้ว (เปลี่ยนสถานะเป็นปิดใช้งานแทน)');
      return;
    }
    if (!confirm(`ลบรายวิชา ${s.subject_code} ${s.subject_name}?`)) return;
    await this.ac.store.mutate(['subjects'], (db) => {
      db.subjects = db.subjects.filter((x) => x.subject_id !== s.subject_id);
    });
    toast.success('ลบรายวิชาแล้ว');
  }

  protected async updateType(t: AcSubjectType, patch: Partial<AcSubjectType>): Promise<void> {
    await this.ac.store.mutate(['subjectTypes'], (db) => {
      const row = db.subjectTypes.find((x) => x.code === t.code);
      if (row) Object.assign(row, patch);
    });
    toast.success(`บันทึกประเภท ${t.code} แล้ว`);
  }

  protected exportCsv(): void {
    downloadCsv('subjects.csv', [
      ['รหัสวิชา', 'ชื่อวิชา', 'ชื่อภาษาอังกฤษ', 'ประเภท', 'กลุ่มสาระ', 'ระดับชั้น', 'ภาคเรียน', 'หน่วยกิต', 'ชม./สัปดาห์', 'หลักสูตร'],
      ...this.filtered().map((s) => [
        s.subject_code,
        s.subject_name,
        s.subject_name_en,
        this.typeName(s.subject_type),
        this.deptName(s.dept),
        this.ac.reg.levelName(s.level_code),
        s.semester || 'ทั้งปี',
        s.credit,
        s.hours_per_week,
        s.curriculum_id,
      ]),
    ]);
  }
}
