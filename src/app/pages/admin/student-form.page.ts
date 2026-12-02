import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import type { TableKey } from '../../core/api/admission-api';
import { AdmissionStore } from '../../core/admission-store';
import { BLOOD_GROUPS, PARENT_TYPE_LABEL, PROGRAMS, STUDENT_DOCUMENT_TYPES, labelOf, teacherName } from '../../core/master-data';
import type { AddressType, ParentType, StHealth, StParent, StStudentAddress } from '../../core/models';
import { registerStudent, updateStudent, yearRow, type StudentCore } from '../../core/registry-ops';
import { RegistryService } from '../../core/registry.service';
import { isValidCitizenId, resizeImage } from '../../core/utils';
import { FieldComponent } from '../../shared/field.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { UI } from '../../shared/ui';

type AddressForm = Omit<StStudentAddress, 'address_id' | 'student_id'>;
type ParentForm = Omit<StParent, 'parent_id' | 'student_id'>;
type HealthForm = Omit<StHealth, 'health_id' | 'student_id'>;

const SAVE_TABLES: TableKey[] = ['students', 'studentAddresses', 'studentParents', 'health', 'studentClasses', 'statusHistory', 'transfers', 'studentDocuments'];

function blankAddress(type: AddressType): AddressForm {
  return { address_type: type, house_no: '', village: '', moo: '', soi: '', road: '', province_code: '', district_code: '', subdistrict_code: '', zipcode: '' };
}

function blankParent(type: ParentType): ParentForm {
  return {
    relation_type: type,
    prefix_name: type === 'MOTHER' ? 'นาง' : 'นาย',
    first_name: '',
    last_name: '',
    occupation: '',
    workplace: '',
    income: null,
    phone_no: '',
    email: '',
    is_primary_contact: type === 'FATHER',
  };
}

@Component({
  selector: 'app-student-form-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, FieldComponent, ...UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a hlmBtn variant="ghost" size="sm" [routerLink]="id() ? ['/admin/students', id()] : '/admin/students'" class="mb-4">
      <ng-icon name="lucideArrowLeft" /> {{ id() ? 'กลับไปหน้าข้อมูลนักเรียน' : 'ข้อมูลนักเรียน' }}
    </a>
    <app-page-header
      [title]="id() ? 'แก้ไขข้อมูลนักเรียน ' + id() : 'เพิ่มนักเรียน / รับย้ายเข้า'"
      description="บันทึกข้อมูลส่วนตัว ที่อยู่ ผู้ปกครอง สุขภาพ และการเข้าเรียน (ST_STUDENT, ST_STUDENT_ADDRESS, ST_PARENT, ST_HEALTH)"
    >
      <button hlmBtn size="sm" (click)="save()" [disabled]="saving()">
        <ng-icon name="lucideSave" /> บันทึก
      </button>
    </app-page-header>

    @if (errors().length) {
      <div hlmAlert variant="destructive" class="mb-4">
        <ng-icon name="lucideTriangleAlert" />
        <h4 hlmAlertTitle>กรุณาตรวจสอบข้อมูล</h4>
        <ul hlmAlertDescription class="list-inside list-disc">
          @for (e of errors(); track e) {
            <li>{{ e }}</li>
          }
        </ul>
      </div>
    }

    <div class="space-y-6">
      @if (!id()) {
        <section hlmCard>
          <div hlmCardHeader>
            <h3 hlmCardTitle>การเข้าเรียน</h3>
            <p hlmCardDescription>ระบบจะสร้างเลขประจำตัวนักเรียนจากปีที่เข้าเรียน และบันทึกประวัติสถานะ (ST_STUDENT_STATUS_HISTORY)</p>
          </div>
          <div hlmCardContent class="grid gap-4 md:grid-cols-4">
            <app-field label="ประเภท" [required]="true">
              <hlm-native-select [(ngModel)]="regForm.mode">
                <option hlmNativeSelectOption value="ACTIVE">นักเรียนใหม่ (ไม่ผ่านระบบรับสมัคร)</option>
                <option hlmNativeSelectOption value="TRANSFER_IN">รับย้ายเข้า (TRANSFER_IN)</option>
              </hlm-native-select>
            </app-field>
            <app-field label="ปีการศึกษาที่เข้าเรียน" [required]="true">
              <hlm-native-select [(ngModel)]="regForm.entry_year">
                @for (y of reg.years(); track y) {
                  <option hlmNativeSelectOption [value]="y">{{ y }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="วันที่เข้าเรียน" [required]="true">
              <input hlmInput type="date" [(ngModel)]="student.admission_date" />
            </app-field>
            <app-field label="ระดับชั้น" [required]="true">
              <hlm-native-select [ngModel]="regForm.level_code" (ngModelChange)="regForm.level_code = $event; regForm.classroom_id = ''">
                <option hlmNativeSelectOption value="">เลือกระดับชั้น</option>
                @for (l of reg.db().mGradeLevel; track l.level_code) {
                  <option hlmNativeSelectOption [value]="l.level_code">{{ l.full_name_th }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="ห้องเรียน" [required]="true" class="md:col-span-2">
              <hlm-native-select [(ngModel)]="regForm.classroom_id">
                <option hlmNativeSelectOption value="">เลือกห้องเรียน</option>
                @for (r of roomOptions(); track r.classroom_id) {
                  <option hlmNativeSelectOption [value]="r.classroom_id">{{ r.label }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="หมายเหตุ" class="md:col-span-2">
              <input hlmInput [(ngModel)]="regForm.remark" placeholder="เช่น รับย้ายตามหนังสือส่งตัวเลขที่ ..." />
            </app-field>
            @if (regForm.mode === 'TRANSFER_IN') {
              <app-field label="ย้ายมาจากโรงเรียน" [required]="true" class="md:col-span-2">
                <input hlmInput [(ngModel)]="regForm.school_name" />
              </app-field>
              <app-field label="จังหวัดของโรงเรียนเดิม">
                <hlm-native-select [(ngModel)]="regForm.school_province">
                  <option hlmNativeSelectOption value="">-</option>
                  @for (p of reg.db().mProvince; track p.province_code) {
                    <option hlmNativeSelectOption [value]="p.name_th">{{ p.name_th }}</option>
                  }
                </hlm-native-select>
              </app-field>
              <app-field label="เหตุผลการย้าย">
                <input hlmInput [(ngModel)]="regForm.reason" />
              </app-field>
            }
          </div>
          <div hlmCardContent>
            <p class="mb-2 text-sm font-medium">เอกสารที่ได้รับ (ST_STUDENT_DOCUMENT)</p>
            <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              @for (d of docTypes; track d.type) {
                <label class="flex items-center gap-2 rounded-md border p-2 text-sm">
                  <hlm-checkbox [checked]="docs().includes(d.type)" (checkedChange)="toggleDoc(d.type, $event)" />
                  {{ d.label }}
                </label>
              }
            </div>
          </div>
        </section>
      }

      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>ข้อมูลส่วนตัว</h3></div>
        <div hlmCardContent class="grid gap-4 md:grid-cols-[auto_1fr]">
          <div class="flex flex-col items-center gap-2">
            @if (student.photo_path) {
              <img [src]="student.photo_path" alt="" class="aspect-[3/4] w-28 rounded-md border object-cover" />
            } @else {
              <div class="bg-muted flex aspect-[3/4] w-28 items-center justify-center rounded-md">
                <ng-icon name="lucideUser" class="text-muted-foreground text-3xl" />
              </div>
            }
            <button hlmBtn variant="outline" size="sm" type="button" (click)="photoInput.click()">
              <ng-icon name="lucideUpload" /> รูปถ่าย
            </button>
            <input #photoInput type="file" accept="image/*" class="hidden" (change)="pickPhoto($event)" />
          </div>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <app-field label="เลขประจำตัวประชาชน" [required]="true" class="lg:col-span-2">
              <input hlmInput maxlength="13" inputmode="numeric" [(ngModel)]="student.citizen_id" />
            </app-field>
            <app-field label="เพศ" [required]="true">
              <hlm-native-select [(ngModel)]="student.gender">
                <option hlmNativeSelectOption value="M">ชาย</option>
                <option hlmNativeSelectOption value="F">หญิง</option>
              </hlm-native-select>
            </app-field>
            <app-field label="วันเกิด" [required]="true">
              <input hlmInput type="date" [(ngModel)]="student.birth_date" />
            </app-field>
            <app-field label="คำนำหน้า (M_PREFIX)" [required]="true">
              <hlm-native-select [(ngModel)]="student.prefix_code">
                <option hlmNativeSelectOption value="">เลือก</option>
                @for (p of reg.db().mPrefix; track p.code) {
                  <option hlmNativeSelectOption [value]="p.code">{{ p.name_th }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="ชื่อ (ไทย)" [required]="true">
              <input hlmInput [(ngModel)]="student.first_name_th" />
            </app-field>
            <app-field label="นามสกุล (ไทย)" [required]="true" class="lg:col-span-2">
              <input hlmInput [(ngModel)]="student.last_name_th" />
            </app-field>
            <app-field label="First name">
              <input hlmInput [(ngModel)]="student.first_name_en" />
            </app-field>
            <app-field label="Last name">
              <input hlmInput [(ngModel)]="student.last_name_en" />
            </app-field>
            <app-field label="กรุ๊ปเลือด">
              <hlm-native-select [(ngModel)]="student.blood_group">
                <option hlmNativeSelectOption value="">-</option>
                @for (b of bloodGroups; track b) {
                  <option hlmNativeSelectOption [value]="b">{{ b }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="ศาสนา (M_RELIGION)">
              <hlm-native-select [(ngModel)]="student.religion_code">
                @for (r of reg.db().mReligion; track r.code) {
                  <option hlmNativeSelectOption [value]="r.code">{{ r.name_th }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="สัญชาติ (M_NATIONALITY)">
              <hlm-native-select [(ngModel)]="student.nationality_code">
                @for (r of reg.db().mNationality; track r.code) {
                  <option hlmNativeSelectOption [value]="r.code">{{ r.name_th }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="เชื้อชาติ (M_ETHNICITY)">
              <hlm-native-select [(ngModel)]="student.ethnicity_code">
                @for (r of reg.db().mEthnicity; track r.code) {
                  <option hlmNativeSelectOption [value]="r.code">{{ r.name_th }}</option>
                }
              </hlm-native-select>
            </app-field>
            <app-field label="โทรศัพท์">
              <input hlmInput [(ngModel)]="student.phone_no" />
            </app-field>
            <app-field label="อีเมล" class="lg:col-span-2">
              <input hlmInput type="email" [(ngModel)]="student.email" />
            </app-field>
          </div>
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ที่อยู่ (ST_STUDENT_ADDRESS)</h3>
          <div hlmCardAction>
            <label class="flex items-center gap-2 text-sm">
              <hlm-checkbox [checked]="sameAddress()" (checkedChange)="sameAddress.set($event)" />
              ที่อยู่ตามทะเบียนบ้านเหมือนที่อยู่ปัจจุบัน
            </label>
          </div>
        </div>
        @for (a of addresses; track a.address_type; let i = $index) {
          @if (i === 0 || !sameAddress()) {
            <div hlmCardContent class="space-y-2">
              <p class="text-sm font-medium">{{ i === 0 ? 'ที่อยู่ปัจจุบัน (CURRENT)' : 'ที่อยู่ตามทะเบียนบ้าน (REGISTERED)' }}</p>
              <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <app-field label="บ้านเลขที่"><input hlmInput [(ngModel)]="a.house_no" /></app-field>
                <app-field label="หมู่บ้าน / อาคาร"><input hlmInput [(ngModel)]="a.village" /></app-field>
                <app-field label="หมู่ที่"><input hlmInput [(ngModel)]="a.moo" /></app-field>
                <app-field label="ซอย"><input hlmInput [(ngModel)]="a.soi" /></app-field>
                <app-field label="ถนน"><input hlmInput [(ngModel)]="a.road" /></app-field>
                <app-field label="จังหวัด">
                  <hlm-native-select [ngModel]="a.province_code" (ngModelChange)="setProvince(a, $event)">
                    <option hlmNativeSelectOption value="">เลือกจังหวัด</option>
                    @for (p of reg.db().mProvince; track p.province_code) {
                      <option hlmNativeSelectOption [value]="p.province_code">{{ p.name_th }}</option>
                    }
                  </hlm-native-select>
                </app-field>
                <app-field label="อำเภอ / เขต">
                  <hlm-native-select [ngModel]="a.district_code" (ngModelChange)="setDistrict(a, $event)">
                    <option hlmNativeSelectOption value="">เลือกอำเภอ</option>
                    @for (d of districtsOf(a.province_code); track d.district_code) {
                      <option hlmNativeSelectOption [value]="d.district_code">{{ d.name_th }}</option>
                    }
                  </hlm-native-select>
                </app-field>
                <app-field label="ตำบล / แขวง">
                  <hlm-native-select [ngModel]="a.subdistrict_code" (ngModelChange)="setSubdistrict(a, $event)">
                    <option hlmNativeSelectOption value="">เลือกตำบล</option>
                    @for (s of subdistrictsOf(a.district_code); track s.subdistrict_code) {
                      <option hlmNativeSelectOption [value]="s.subdistrict_code">{{ s.name_th }}</option>
                    }
                  </hlm-native-select>
                </app-field>
                <app-field label="รหัสไปรษณีย์"><input hlmInput maxlength="5" [(ngModel)]="a.zipcode" /></app-field>
              </div>
            </div>
          }
        }
      </section>

      <section hlmCard>
        <div hlmCardHeader>
          <h3 hlmCardTitle>ผู้ปกครอง (ST_PARENT)</h3>
          <div hlmCardAction class="flex gap-2">
            <button hlmBtn variant="outline" size="sm" (click)="addParent('GUARDIAN')"><ng-icon name="lucidePlus" /> เพิ่มผู้ปกครอง</button>
          </div>
        </div>
        <div hlmCardContent class="space-y-4">
          @for (p of parents; track $index; let i = $index) {
            <div class="rounded-lg border p-4">
              <div class="mb-3 flex items-center justify-between gap-2">
                <hlm-native-select [(ngModel)]="p.relation_type" size="sm" class="w-40">
                  @for (t of parentTypes; track t[0]) {
                    <option hlmNativeSelectOption [value]="t[0]">{{ t[1] }}</option>
                  }
                </hlm-native-select>
                <div class="flex items-center gap-3">
                  <label class="flex items-center gap-2 text-sm">
                    <input type="radio" name="primary" [checked]="p.is_primary_contact" (change)="setPrimary(i)" />
                    ผู้ติดต่อหลัก
                  </label>
                  <button hlmBtn variant="ghost" size="icon-sm" (click)="removeParent(i)" [disabled]="parents.length === 1">
                    <ng-icon name="lucideTrash2" />
                  </button>
                </div>
              </div>
              <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <app-field label="คำนำหน้า">
                  <hlm-native-select [(ngModel)]="p.prefix_name">
                    @for (x of parentPrefixes; track x) {
                      <option hlmNativeSelectOption [value]="x">{{ x }}</option>
                    }
                  </hlm-native-select>
                </app-field>
                <app-field label="ชื่อ"><input hlmInput [(ngModel)]="p.first_name" /></app-field>
                <app-field label="นามสกุล"><input hlmInput [(ngModel)]="p.last_name" /></app-field>
                <app-field label="โทรศัพท์"><input hlmInput [(ngModel)]="p.phone_no" /></app-field>
                <app-field label="อาชีพ"><input hlmInput [(ngModel)]="p.occupation" /></app-field>
                <app-field label="สถานที่ทำงาน"><input hlmInput [(ngModel)]="p.workplace" /></app-field>
                <app-field label="รายได้ต่อเดือน"><input hlmInput type="number" [(ngModel)]="p.income" /></app-field>
                <app-field label="อีเมล"><input hlmInput type="email" [(ngModel)]="p.email" /></app-field>
              </div>
            </div>
          }
        </div>
      </section>

      <section hlmCard>
        <div hlmCardHeader><h3 hlmCardTitle>ข้อมูลสุขภาพ (ST_HEALTH)</h3></div>
        <div hlmCardContent class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <app-field label="น้ำหนัก (กก.)"><input hlmInput type="number" [(ngModel)]="health.weight" /></app-field>
          <app-field label="ส่วนสูง (ซม.)"><input hlmInput type="number" [(ngModel)]="health.height" /></app-field>
          <app-field label="แพ้อาหาร"><input hlmInput [(ngModel)]="health.allergy_food" /></app-field>
          <app-field label="แพ้ยา"><input hlmInput [(ngModel)]="health.allergy_drug" /></app-field>
          <app-field label="โรคประจำตัว" class="lg:col-span-2"><input hlmInput [(ngModel)]="health.congenital_disease" /></app-field>
          <app-field label="ผู้ติดต่อฉุกเฉิน"><input hlmInput [(ngModel)]="health.emergency_contact" /></app-field>
          <app-field label="โทรฉุกเฉิน"><input hlmInput [(ngModel)]="health.emergency_phone" /></app-field>
        </div>
      </section>

      <div class="flex justify-end gap-2">
        <a hlmBtn variant="outline" [routerLink]="id() ? ['/admin/students', id()] : '/admin/students'">ยกเลิก</a>
        <button hlmBtn (click)="save()" [disabled]="saving()"><ng-icon name="lucideSave" /> บันทึกข้อมูลนักเรียน</button>
      </div>
    </div>
  `,
})
export class StudentFormPage implements OnInit {
  readonly id = input<string>();
  private readonly store = inject(AdmissionStore);
  protected readonly reg = inject(RegistryService);
  private readonly router = inject(Router);

  protected readonly bloodGroups = BLOOD_GROUPS;
  protected readonly docTypes = STUDENT_DOCUMENT_TYPES;
  protected readonly parentTypes = Object.entries(PARENT_TYPE_LABEL) as [ParentType, string][];
  protected readonly parentPrefixes = ['นาย', 'นาง', 'นางสาว', 'ดร.'];

  protected student: StudentCore = this.blankStudent();
  protected addresses: AddressForm[] = [blankAddress('CURRENT'), blankAddress('REGISTERED')];
  protected parents: ParentForm[] = [blankParent('FATHER'), blankParent('MOTHER')];
  protected health: HealthForm = {
    weight: null,
    height: null,
    blood_group: '',
    allergy_food: '',
    allergy_drug: '',
    congenital_disease: '',
    emergency_contact: '',
    emergency_phone: '',
  };
  protected regForm = {
    mode: 'ACTIVE' as 'ACTIVE' | 'TRANSFER_IN',
    entry_year: this.reg.currentYear(),
    level_code: '',
    classroom_id: '',
    remark: '',
    school_name: '',
    school_province: '',
    reason: '',
  };
  protected readonly sameAddress = signal(true);
  protected readonly docs = signal<string[]>(['BIRTH_CERTIFICATE', 'HOUSE_REGISTRATION', 'STUDENT_PHOTO']);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  private readonly cdr = inject(ChangeDetectorRef);

  protected roomOptions() {
    const db = this.reg.db();
    const year = yearRow(db, this.regForm.entry_year);
    return db.classrooms
      .filter((r) => r.level_code === this.regForm.level_code)
      .map((r) => {
        const count = db.studentClasses.filter((c) => c.academic_year_id === year?.academic_year_id && c.classroom_id === r.classroom_id && !c.leave_date).length;
        return { ...r, label: `${r.classroom_code} · ${labelOf(PROGRAMS, r.program)} · ${teacherName(r.homeroom_teacher_id)} (${count}/${r.max_student})` };
      });
  }

  ngOnInit(): void {
    const id = this.id();
    if (!id) return;
    const db = this.store.db();
    const s = db.students.find((x) => x.student_id === id);
    if (!s) return;
    const { student_id, student_code, current_status, graduate_date, created_at, updated_at, ...core } = s;
    this.student = structuredClone(core);
    const addr = db.studentAddresses.filter((a) => a.student_id === id);
    const pick = (type: AddressType) => {
      const found = addr.find((a) => a.address_type === type);
      if (!found) return blankAddress(type);
      const { address_id, student_id: _s, ...rest } = found;
      return rest;
    };
    this.addresses = [pick('CURRENT'), pick('REGISTERED')];
    this.sameAddress.set(JSON.stringify({ ...this.addresses[0], address_type: '' }) === JSON.stringify({ ...this.addresses[1], address_type: '' }));
    const parents = db.studentParents.filter((p) => p.student_id === id).map(({ parent_id, student_id: _s, ...rest }) => rest);
    if (parents.length) this.parents = parents;
    const h = db.health.find((x) => x.student_id === id);
    if (h) {
      const { health_id, student_id: _s, ...rest } = h;
      this.health = rest;
    }
  }

  private blankStudent(): StudentCore {
    return {
      application_no: null,
      citizen_id: '',
      prefix_code: '',
      first_name_th: '',
      last_name_th: '',
      first_name_en: '',
      last_name_en: '',
      gender: 'M',
      birth_date: '',
      blood_group: '',
      religion_code: '01',
      nationality_code: '099',
      ethnicity_code: '099',
      phone_no: '',
      email: '',
      photo_path: null,
      admission_date: this.store.now().slice(0, 10),
    };
  }

  protected districtsOf(provinceCode: string) {
    return this.reg.db().mDistrict.filter((d) => d.province_code === provinceCode);
  }

  protected subdistrictsOf(districtCode: string) {
    return this.reg.db().mSubdistrict.filter((s) => s.district_code === districtCode);
  }

  protected setProvince(a: AddressForm, code: string): void {
    Object.assign(a, { province_code: code, district_code: '', subdistrict_code: '', zipcode: '' });
  }

  protected setDistrict(a: AddressForm, code: string): void {
    Object.assign(a, { district_code: code, subdistrict_code: '', zipcode: '' });
  }

  protected setSubdistrict(a: AddressForm, code: string): void {
    a.subdistrict_code = code;
    a.zipcode = this.reg.db().mSubdistrict.find((s) => s.subdistrict_code === code)?.zipcode ?? a.zipcode;
  }

  protected addParent(type: ParentType): void {
    this.parents = [...this.parents, { ...blankParent(type), is_primary_contact: false }];
  }

  protected removeParent(i: number): void {
    const wasPrimary = this.parents[i].is_primary_contact;
    this.parents = this.parents.filter((_, idx) => idx !== i);
    if (wasPrimary && this.parents.length) this.parents[0].is_primary_contact = true;
  }

  protected setPrimary(i: number): void {
    this.parents.forEach((p, idx) => (p.is_primary_contact = idx === i));
  }

  protected toggleDoc(type: string, on: boolean): void {
    this.docs.update((list) => (on ? [...new Set([...list, type])] : list.filter((x) => x !== type)));
  }

  protected async pickPhoto(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      this.student = { ...this.student, photo_path: await resizeImage(file, 300) };
      this.cdr.markForCheck();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  private validate(): string[] {
    const s = this.student;
    const errors: string[] = [];
    if (!isValidCitizenId(s.citizen_id)) errors.push('เลขประจำตัวประชาชนไม่ถูกต้อง (13 หลัก)');
    else if (this.store.db().students.some((x) => x.citizen_id === s.citizen_id && x.student_id !== this.id()))
      errors.push('เลขประจำตัวประชาชนนี้มีอยู่ในทะเบียนแล้ว');
    if (!s.prefix_code) errors.push('กรุณาเลือกคำนำหน้า');
    if (!s.first_name_th.trim() || !s.last_name_th.trim()) errors.push('กรุณากรอกชื่อ-นามสกุล (ไทย)');
    if (!s.birth_date) errors.push('กรุณากรอกวันเกิด');
    if (!this.parents.some((p) => p.first_name.trim())) errors.push('กรุณากรอกข้อมูลผู้ปกครองอย่างน้อย 1 คน');
    if (!this.id()) {
      if (!s.admission_date) errors.push('กรุณากรอกวันที่เข้าเรียน');
      if (!this.regForm.classroom_id) errors.push('กรุณาเลือกห้องเรียน');
      if (this.regForm.mode === 'TRANSFER_IN' && !this.regForm.school_name.trim()) errors.push('กรุณากรอกโรงเรียนเดิม');
    }
    return errors;
  }

  protected async save(): Promise<void> {
    const errors = this.validate();
    this.errors.set(errors);
    if (errors.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const addresses = this.sameAddress()
      ? [this.addresses[0], { ...this.addresses[0], address_type: 'REGISTERED' as const }]
      : this.addresses;
    const input = {
      student: { ...this.student, first_name_th: this.student.first_name_th.trim(), last_name_th: this.student.last_name_th.trim() },
      addresses,
      parents: this.parents.filter((p) => p.first_name.trim()).map((p) => ({ ...p, income: p.income ? Number(p.income) : null })),
      health: {
        ...this.health,
        blood_group: this.student.blood_group,
        weight: this.health.weight ? Number(this.health.weight) : null,
        height: this.health.height ? Number(this.health.height) : null,
      },
    };
    this.saving.set(true);
    try {
      const now = this.store.now();
      const id = this.id();
      if (id) {
        await this.store.mutate(SAVE_TABLES, (db) => updateStudent(db, id, input, now));
        toast.success('บันทึกข้อมูลนักเรียนแล้ว');
        this.router.navigate(['/admin/students', id]);
        return;
      }
      const f = this.regForm;
      const newId = await this.store.mutate(SAVE_TABLES, (db) =>
        registerStudent(
          db,
          input,
          {
            entry_year: f.entry_year,
            classroom_id: f.classroom_id,
            status: f.mode,
            remark: f.remark || (f.mode === 'TRANSFER_IN' ? 'รับย้ายเข้า' : 'ขึ้นทะเบียนนักเรียนใหม่'),
            approved_by: 'เจ้าหน้าที่ฝ่ายทะเบียน',
            transfer: f.mode === 'TRANSFER_IN' ? { school_name: f.school_name, province: f.school_province, reason: f.reason } : undefined,
            documents: this.docs().map((type) => ({
              document_type: type,
              file_name: `${STUDENT_DOCUMENT_TYPES.find((d) => d.type === type)?.label ?? type}.pdf`,
            })),
          },
          now,
        ),
      );
      toast.success(`ขึ้นทะเบียนนักเรียนแล้ว เลขประจำตัว ${newId}`);
      this.router.navigate(['/admin/students', newId]);
    } finally {
      this.saving.set(false);
    }
  }
}
