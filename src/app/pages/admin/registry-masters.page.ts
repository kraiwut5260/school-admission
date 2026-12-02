import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import type { TableKey } from '../../core/api/admission-api';
import { AdmissionStore } from '../../core/admission-store';
import { GRADE_LEVELS, labelOf } from '../../core/master-data';
import type { AdmissionDb, MCode } from '../../core/models';
import { addAcademicYear, setCurrentYear } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { PIPES } from '../../shared/pipes';
import { UI } from '../../shared/ui';

type CodeTable = 'mReligion' | 'mNationality' | 'mEthnicity';

@Component({
  selector: 'app-code-table',
  imports: [FormsModule, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div hlmCard>
      <div hlmCardHeader>
        <h3 hlmCardTitle>{{ title() }}</h3>
        <p hlmCardDescription>{{ rows().length }} รายการ · ลบได้เฉพาะรหัสที่ยังไม่ถูกใช้งาน</p>
      </div>
      <div hlmCardContent class="grid gap-2 sm:grid-cols-[8rem_1fr_1fr_auto]">
        <input hlmInput placeholder="รหัส" [(ngModel)]="draft.code" />
        <input hlmInput placeholder="ชื่อ (ไทย)" [(ngModel)]="draft.name_th" />
        <input hlmInput placeholder="Name (EN)" [(ngModel)]="draft.name_en" />
        <button hlmBtn (click)="submit()"><ng-icon name="lucidePlus" /> เพิ่ม</button>
      </div>
      <div hlmCardContent>
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh class="w-24">รหัส</th>
              <th hlmTh>ชื่อ (ไทย)</th>
              <th hlmTh>Name (EN)</th>
              <th hlmTh class="text-right">ใช้งาน</th>
              <th hlmTh></th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (r of rows(); track r.code) {
              <tr hlmTr>
                <td hlmTd class="font-mono">{{ r.code }}</td>
                <td hlmTd>{{ r.name_th }}</td>
                <td hlmTd>{{ r.name_en }}</td>
                <td hlmTd class="text-right tabular-nums">{{ usage().get(r.code) ?? 0 }}</td>
                <td hlmTd class="text-right">
                  <button hlmBtn variant="ghost" size="icon-sm" [disabled]="(usage().get(r.code) ?? 0) > 0" (click)="remove.emit(r.code)">
                    <ng-icon name="lucideTrash2" />
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class CodeTableComponent {
  readonly title = input.required<string>();
  readonly rows = input.required<MCode[]>();
  readonly usage = input.required<Map<string, number>>();
  readonly add = output<MCode>();
  readonly remove = output<string>();
  protected draft: MCode = { code: '', name_th: '', name_en: '' };

  protected submit(): void {
    const d = { code: this.draft.code.trim(), name_th: this.draft.name_th.trim(), name_en: this.draft.name_en.trim() };
    if (!d.code || !d.name_th) {
      toast.error('กรุณากรอกรหัสและชื่อ');
      return;
    }
    if (this.rows().some((r) => r.code === d.code)) {
      toast.error(`มีรหัส ${d.code} อยู่แล้ว`);
      return;
    }
    this.add.emit(d);
    this.draft = { code: '', name_th: '', name_en: '' };
  }
}

@Component({
  selector: 'app-registry-masters-page',
  imports: [FormsModule, PageHeaderComponent, CodeTableComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ข้อมูลพื้นฐานระบบทะเบียน" description="ปีการศึกษา (ST_ACADEMIC_YEAR) และตารางอ้างอิง M_PREFIX, M_RELIGION, M_NATIONALITY, M_ETHNICITY, M_PROVINCE, M_DISTRICT, M_SUBDISTRICT, M_GRADE_LEVEL, M_STUDENT_STATUS" />

    <hlm-tabs tab="years">
      <hlm-tabs-list class="flex h-auto w-full flex-wrap justify-start">
        <button hlmTabsTrigger="years">ปีการศึกษา</button>
        <button hlmTabsTrigger="prefix">คำนำหน้า</button>
        <button hlmTabsTrigger="religion">ศาสนา</button>
        <button hlmTabsTrigger="nationality">สัญชาติ</button>
        <button hlmTabsTrigger="ethnicity">เชื้อชาติ</button>
        <button hlmTabsTrigger="address">จังหวัด / อำเภอ / ตำบล</button>
        <button hlmTabsTrigger="grade">ระดับชั้น</button>
        <button hlmTabsTrigger="status">สถานะนักเรียน</button>
      </hlm-tabs-list>

      <div hlmTabsContent="years">
        <div hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ปีการศึกษา / ภาคเรียน</h3>
            <p hlmCardDescription>ภาคเรียนปัจจุบัน: {{ reg.term()?.semester }}/{{ reg.term()?.academic_year }}</p>
            <div hlmCardAction class="flex gap-2">
              <input hlmInput class="h-8 w-28" type="number" [ngModel]="newYear()" (ngModelChange)="newYear.set($event)" />
              <button hlmBtn size="sm" (click)="addYear()"><ng-icon name="lucidePlus" /> เพิ่มปีการศึกษา</button>
            </div>
          </div>
          <div hlmCardContent>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>academic_year_id</th>
                  <th hlmTh>ปีการศึกษา</th>
                  <th hlmTh>ภาคเรียน</th>
                  <th hlmTh>เริ่ม</th>
                  <th hlmTh>สิ้นสุด</th>
                  <th hlmTh class="text-right">นักเรียน (ห้องเรียน)</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (y of years(); track y.academic_year_id) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono text-xs">{{ y.academic_year_id }}</td>
                    <td hlmTd>{{ y.academic_year }}</td>
                    <td hlmTd>{{ y.semester }}</td>
                    <td hlmTd class="text-xs">{{ y.start_date | thaiDate }}</td>
                    <td hlmTd class="text-xs">{{ y.end_date | thaiDate }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ y.semester === 1 ? y.students : '' }}</td>
                    <td hlmTd class="text-right">
                      @if (y.is_current) {
                        <span hlmBadge>ปัจจุบัน</span>
                      } @else {
                        <button hlmBtn variant="outline" size="sm" (click)="setCurrent(y.academic_year_id)">ตั้งเป็นปัจจุบัน</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div hlmTabsContent="prefix">
        <div hlmCard>
          <div hlmCardHeader><h3 hlmCardTitle>คำนำหน้าชื่อ (M_PREFIX)</h3></div>
          <div hlmCardContent class="grid gap-2 sm:grid-cols-[8rem_1fr_1fr_8rem_auto]">
            <input hlmInput placeholder="รหัส" [(ngModel)]="prefixDraft.code" />
            <input hlmInput placeholder="ชื่อ (ไทย)" [(ngModel)]="prefixDraft.name_th" />
            <input hlmInput placeholder="Name (EN)" [(ngModel)]="prefixDraft.name_en" />
            <hlm-native-select [(ngModel)]="prefixDraft.gender">
              <option hlmNativeSelectOption value="">ไม่ระบุเพศ</option>
              <option hlmNativeSelectOption value="M">ชาย</option>
              <option hlmNativeSelectOption value="F">หญิง</option>
            </hlm-native-select>
            <button hlmBtn (click)="addPrefix()"><ng-icon name="lucidePlus" /> เพิ่ม</button>
          </div>
          <div hlmCardContent>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>รหัส</th>
                  <th hlmTh>ชื่อ (ไทย)</th>
                  <th hlmTh>Name (EN)</th>
                  <th hlmTh>เพศ</th>
                  <th hlmTh class="text-right">ใช้งาน</th>
                  <th hlmTh></th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (p of reg.db().mPrefix; track p.code) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono">{{ p.code }}</td>
                    <td hlmTd>{{ p.name_th }}</td>
                    <td hlmTd>{{ p.name_en }}</td>
                    <td hlmTd>{{ p.gender === 'M' ? 'ชาย' : p.gender === 'F' ? 'หญิง' : '-' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ usage().prefix.get(p.code) ?? 0 }}</td>
                    <td hlmTd class="text-right">
                      <button hlmBtn variant="ghost" size="icon-sm" [disabled]="(usage().prefix.get(p.code) ?? 0) > 0" (click)="removePrefix(p.code)">
                        <ng-icon name="lucideTrash2" />
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div hlmTabsContent="religion">
        <app-code-table title="ศาสนา (M_RELIGION)" [rows]="reg.db().mReligion" [usage]="usage().religion" (add)="addCode('mReligion', $event)" (remove)="removeCode('mReligion', $event)" />
      </div>
      <div hlmTabsContent="nationality">
        <app-code-table title="สัญชาติ (M_NATIONALITY)" [rows]="reg.db().mNationality" [usage]="usage().nationality" (add)="addCode('mNationality', $event)" (remove)="removeCode('mNationality', $event)" />
      </div>
      <div hlmTabsContent="ethnicity">
        <app-code-table title="เชื้อชาติ (M_ETHNICITY)" [rows]="reg.db().mEthnicity" [usage]="usage().ethnicity" (add)="addCode('mEthnicity', $event)" (remove)="removeCode('mEthnicity', $event)" />
      </div>

      <div hlmTabsContent="address">
        <div class="grid gap-4 lg:grid-cols-3">
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>จังหวัด (M_PROVINCE)</h3>
              <p hlmCardDescription>{{ reg.db().mProvince.length }} จังหวัด · รหัสตามกรมการปกครอง</p>
            </div>
            <div hlmCardContent class="max-h-[60vh] space-y-1 overflow-y-auto">
              @for (p of reg.db().mProvince; track p.province_code) {
                <button type="button" class="flex w-full justify-between rounded-md px-2 py-1 text-left text-sm" [class]="province() === p.province_code ? 'bg-primary/10 font-medium' : 'hover:bg-muted'" (click)="province.set(p.province_code); district.set('')">
                  <span>{{ p.name_th }}</span>
                  <span class="text-muted-foreground font-mono text-xs">{{ p.province_code }}</span>
                </button>
              }
            </div>
          </div>
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>อำเภอ / เขต (M_DISTRICT)</h3>
              <p hlmCardDescription>{{ districts().length }} รายการ</p>
            </div>
            <div hlmCardContent class="max-h-[60vh] space-y-1 overflow-y-auto">
              @for (d of districts(); track d.district_code) {
                <button type="button" class="flex w-full justify-between rounded-md px-2 py-1 text-left text-sm" [class]="district() === d.district_code ? 'bg-primary/10 font-medium' : 'hover:bg-muted'" (click)="district.set(d.district_code)">
                  <span>{{ d.name_th }}</span>
                  <span class="text-muted-foreground font-mono text-xs">{{ d.district_code }}</span>
                </button>
              } @empty {
                <p class="text-muted-foreground text-sm">เลือกจังหวัด (ข้อมูลตัวอย่างมีเฉพาะบางจังหวัด)</p>
              }
            </div>
          </div>
          <div hlmCard>
            <div hlmCardHeader>
              <h3 hlmCardTitle>ตำบล / แขวง (M_SUBDISTRICT)</h3>
              <p hlmCardDescription>{{ subdistricts().length }} รายการ</p>
            </div>
            <div hlmCardContent class="max-h-[60vh] overflow-y-auto">
              <table hlmTable>
                <tbody hlmTBody>
                  @for (s of subdistricts(); track s.subdistrict_code) {
                    <tr hlmTr>
                      <td hlmTd>{{ s.name_th }}</td>
                      <td hlmTd class="font-mono text-xs">{{ s.subdistrict_code }}</td>
                      <td hlmTd class="text-right font-mono text-xs">{{ s.zipcode }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div hlmTabsContent="grade">
        <div hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>ระดับชั้น (M_GRADE_LEVEL)</h3>
            <p hlmCardDescription>ใช้กำหนดลำดับการเลื่อนชั้น (next_level_code) และชั้นสุดท้ายของช่วงชั้น</p>
          </div>
          <div hlmCardContent>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>level_code</th>
                  <th hlmTh>ชื่อย่อ</th>
                  <th hlmTh>ชื่อเต็ม</th>
                  <th hlmTh>English</th>
                  <th hlmTh>ช่วงชั้น</th>
                  <th hlmTh>เลื่อนไป</th>
                  <th hlmTh>จบช่วงชั้น</th>
                  <th hlmTh class="text-right">ห้องเรียน</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (l of reg.db().mGradeLevel; track l.level_code) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono">{{ l.level_code }}</td>
                    <td hlmTd>{{ l.name_th }}</td>
                    <td hlmTd>{{ l.full_name_th }}</td>
                    <td hlmTd>{{ l.name_en }}</td>
                    <td hlmTd class="text-xs">{{ stageLabel(l.stage) }}</td>
                    <td hlmTd class="font-mono">{{ l.next_level_code ?? '-' }}</td>
                    <td hlmTd>{{ l.is_final ? '✓' : '' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ roomCount().get(l.level_code) ?? 0 }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div hlmTabsContent="status">
        <div hlmCard>
          <div hlmCardHeader><h3 hlmCardTitle>สถานะนักเรียน (M_STUDENT_STATUS)</h3></div>
          <div hlmCardContent>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>status_code</th>
                  <th hlmTh>ชื่อ</th>
                  <th hlmTh>นับเป็นกำลังศึกษา</th>
                  <th hlmTh class="text-right">นักเรียน (สถานะปัจจุบัน)</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (s of reg.db().mStudentStatus; track s.status_code) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono">{{ s.status_code }}</td>
                    <td hlmTd>{{ s.name_th }}</td>
                    <td hlmTd>{{ s.is_studying ? '✓' : '' }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ statusCount().get(s.status_code) ?? 0 }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </hlm-tabs>
  `,
})
export class RegistryMastersPage {
  private readonly store = inject(AdmissionStore);
  protected readonly reg = inject(RegistryService);

  protected readonly newYear = signal(String(Number(this.reg.years().at(-1) ?? '2570') + 1));
  protected readonly province = signal('10');
  protected readonly district = signal('');
  protected prefixDraft = { code: '', name_th: '', name_en: '', gender: '' };

  protected readonly years = computed(() => {
    const db = this.reg.db();
    return [...db.academicYears]
      .sort((a, b) => b.academic_year.localeCompare(a.academic_year) || a.semester - b.semester)
      .map((y) => ({ ...y, students: db.studentClasses.filter((c) => c.academic_year_id === y.academic_year_id).length }));
  });

  protected readonly usage = computed(() => {
    const students = this.reg.db().students;
    const count = (key: 'prefix_code' | 'religion_code' | 'nationality_code' | 'ethnicity_code') => {
      const map = new Map<string, number>();
      for (const s of students) map.set(s[key], (map.get(s[key]) ?? 0) + 1);
      return map;
    };
    return { prefix: count('prefix_code'), religion: count('religion_code'), nationality: count('nationality_code'), ethnicity: count('ethnicity_code') };
  });

  protected readonly districts = computed(() => this.reg.db().mDistrict.filter((d) => d.province_code === this.province()));
  protected readonly subdistricts = computed(() => this.reg.db().mSubdistrict.filter((s) => s.district_code === this.district()));
  protected readonly roomCount = computed(() => {
    const map = new Map<string, number>();
    for (const r of this.reg.db().classrooms) map.set(r.level_code, (map.get(r.level_code) ?? 0) + 1);
    return map;
  });
  protected readonly statusCount = computed(() => {
    const map = new Map<string, number>();
    for (const s of this.reg.db().students) map.set(s.current_status, (map.get(s.current_status) ?? 0) + 1);
    return map;
  });

  protected stageLabel(stage: (typeof GRADE_LEVELS)[number]['value']): string {
    return labelOf(GRADE_LEVELS, stage);
  }

  protected async addYear(): Promise<void> {
    const y = String(this.newYear()).trim();
    if (!/^25\d{2}$/.test(y)) {
      toast.error('กรุณาระบุปีการศึกษา พ.ศ. 4 หลัก');
      return;
    }
    if (this.reg.years().includes(y)) {
      toast.error(`มีปีการศึกษา ${y} แล้ว`);
      return;
    }
    await this.store.mutate(['academicYears'], (db) => addAcademicYear(db, y));
    this.newYear.set(String(Number(y) + 1));
    toast.success(`เพิ่มปีการศึกษา ${y} (2 ภาคเรียน) แล้ว`);
  }

  protected async setCurrent(id: string): Promise<void> {
    await this.store.mutate(['academicYears'], (db) => setCurrentYear(db, id));
    toast.success('ตั้งภาคเรียนปัจจุบันแล้ว');
  }

  protected async addPrefix(): Promise<void> {
    const d = this.prefixDraft;
    if (!d.code.trim() || !d.name_th.trim()) {
      toast.error('กรุณากรอกรหัสและชื่อ');
      return;
    }
    if (this.reg.db().mPrefix.some((p) => p.code === d.code.trim())) {
      toast.error(`มีรหัส ${d.code} อยู่แล้ว`);
      return;
    }
    const row = { code: d.code.trim(), name_th: d.name_th.trim(), name_en: d.name_en.trim(), gender: (d.gender || null) as 'M' | 'F' | null };
    await this.store.mutate(['mPrefix'], (db) => void db.mPrefix.push(row));
    this.prefixDraft = { code: '', name_th: '', name_en: '', gender: '' };
  }

  protected async removePrefix(code: string): Promise<void> {
    await this.store.mutate(['mPrefix'], (db) => {
      db.mPrefix = db.mPrefix.filter((p) => p.code !== code);
    });
  }

  protected async addCode(table: CodeTable, row: MCode): Promise<void> {
    await this.store.mutate([table as TableKey], (db: AdmissionDb) => void db[table].push(row));
    toast.success('เพิ่มข้อมูลแล้ว');
  }

  protected async removeCode(table: CodeTable, code: string): Promise<void> {
    await this.store.mutate([table as TableKey], (db: AdmissionDb) => {
      db[table] = db[table].filter((r) => r.code !== code);
    });
  }
}
