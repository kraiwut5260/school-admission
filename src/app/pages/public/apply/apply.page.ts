import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  type AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  type ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { distinctUntilChanged, startWith } from 'rxjs';
import * as ops from '../../../core/admission-ops';
import { AdmissionStore } from '../../../core/admission-store';
import {
  APPLICATION_DOCUMENTS,
  BLOOD_GROUPS,
  ENTRY_GRADES,
  GRADE_LEVELS,
  PREFIXES,
  PROGRAMS,
  RELATIONSHIPS,
  RELIGIONS,
  requiredDocumentTypes,
  ROUNDS,
} from '../../../core/master-data';
import type { DocumentType, GradeLevel, Gender, ProgramCode, RoundCode } from '../../../core/models';
import { DISTRICTS, PROVINCES } from '../../../core/thai-address';
import { ageAt, fileSize, isValidCitizenId, readFileAsDataUrl, resizeImage } from '../../../core/utils';
import { FieldComponent } from '../../../shared/field.component';
import { FilePickerComponent } from '../../../shared/file-picker.component';
import { PIPES } from '../../../shared/pipes';
import { UI } from '../../../shared/ui';

interface PendingDoc {
  file_name: string;
  file_size: number;
  mime_type: string;
  data_url: string | null;
}

function citizenIdValidator(c: AbstractControl): ValidationErrors | null {
  return !c.value || isValidCitizenId(c.value) ? null : { citizenId: true };
}

const PHONE = Validators.pattern(/^0\d{8,9}$/);

@Component({
  selector: 'app-apply-page',
  imports: [ReactiveFormsModule, RouterLink, FieldComponent, FilePickerComponent, ...UI, ...PIPES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './apply.page.html',
})
export class ApplyPage {
  protected readonly store = inject(AdmissionStore);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly steps = ['ข้อมูลผู้สมัคร', 'ผู้ปกครอง', 'การศึกษาเดิม', 'ระดับชั้นที่สมัคร', 'อัปโหลดเอกสาร', 'ตรวจสอบและยืนยัน'];
  protected readonly step = signal(0);
  protected readonly submitting = signal(false);

  protected readonly prefixes = PREFIXES;
  protected readonly religions = RELIGIONS;
  protected readonly bloodGroups = BLOOD_GROUPS;
  protected readonly relationships = RELATIONSHIPS;
  protected readonly provinces = PROVINCES;
  protected readonly gradeLevels = GRADE_LEVELS;
  protected readonly programs = PROGRAMS;
  protected readonly rounds = ROUNDS;
  protected readonly documentSpecs = APPLICATION_DOCUMENTS;
  protected readonly fileSize = fileSize;

  protected readonly form = this.fb.group({
    personal: this.fb.group({
      citizen_id: ['', [Validators.required, citizenIdValidator]],
      prefix_name: ['', Validators.required],
      first_name: ['', Validators.required],
      last_name: ['', Validators.required],
      first_name_en: ['', [Validators.required, Validators.pattern(/^[A-Za-z .'-]+$/)]],
      last_name_en: ['', [Validators.required, Validators.pattern(/^[A-Za-z .'-]+$/)]],
      gender: ['' as Gender | '', Validators.required],
      birth_date: ['', Validators.required],
      religion: ['พุทธ', Validators.required],
      nationality: ['ไทย', Validators.required],
      ethnicity: ['ไทย', Validators.required],
      blood_group: [''],
    }),
    contact: this.fb.group({
      address: ['', Validators.required],
      province: ['', Validators.required],
      district: ['', Validators.required],
      subdistrict: ['', Validators.required],
      zipcode: ['', [Validators.required, Validators.pattern(/^\d{5}$/)]],
      phone_no: ['', [Validators.required, PHONE]],
      email: ['', [Validators.email]],
      line_id: [''],
    }),
    father: this.parentGroup(),
    mother: this.parentGroup(),
    guardian: this.fb.group({
      relationship: ['', Validators.required],
      full_name: ['', Validators.required],
      address: ['', Validators.required],
      phone_no: ['', [Validators.required, PHONE]],
      email: ['', [Validators.email]],
    }),
    education: this.fb.group({
      school_name: ['', Validators.required],
      province: ['', Validators.required],
      previous_grade: ['', Validators.required],
      gpa: [null as number | null, [Validators.min(0), Validators.max(4)]],
      graduate_year: [null as number | null],
      previous_student_id: [''],
    }),
    selection: this.fb.group({
      grade_level: ['' as GradeLevel | '', Validators.required],
      entry_grade: ['', Validators.required],
      program: ['REGULAR' as ProgramCode, Validators.required],
      round: ['REGULAR' as RoundCode, Validators.required],
    }),
    consent: [false, Validators.requiredTrue],
  });

  protected readonly f = this.form.controls;

  private readonly personal = toSignal(this.f.personal.valueChanges.pipe(startWith(this.f.personal.value)), {
    requireSync: true,
  });
  private readonly contact = toSignal(this.f.contact.valueChanges.pipe(startWith(this.f.contact.value)), {
    requireSync: true,
  });
  protected readonly selection = toSignal(this.f.selection.valueChanges.pipe(startWith(this.f.selection.value)), {
    requireSync: true,
  });
  protected readonly snapshot = signal(this.form.getRawValue());

  protected readonly age = computed(() => {
    const b = this.personal().birth_date;
    return b ? ageAt(b, this.store.settings().age_reference_date) : null;
  });
  protected readonly districtOptions = computed(() => Object.keys(DISTRICTS[this.contact().province ?? ''] ?? {}));
  protected readonly subdistrictOptions = computed(() => {
    const c = this.contact();
    return DISTRICTS[c.province ?? '']?.[c.district ?? ''] ?? [];
  });
  protected readonly hasAddressData = computed(() => this.districtOptions().length > 0);
  protected readonly entryGrades = computed(() => {
    const level = this.selection().grade_level;
    return level ? ENTRY_GRADES[level] : [];
  });
  protected readonly isKindergarten = computed(() => this.selection().grade_level === 'KINDERGARTEN');
  protected readonly fee = computed(() => {
    const level = this.selection().grade_level;
    return level ? this.store.settings().application_fee[level] : 0;
  });
  protected readonly minGpa = computed(() => {
    const p = this.selection().program;
    return p ? (this.store.settings().program_rules[p]?.min_gpa ?? 0) : 0;
  });

  protected readonly docs = signal<Partial<Record<DocumentType, PendingDoc>>>({});
  protected readonly requiredDocs = computed(() => {
    const level = this.selection().grade_level;
    return level ? requiredDocumentTypes(level) : [];
  });
  protected readonly missingDocs = computed(() => this.requiredDocs().filter((t) => !this.docs()[t]));
  protected readonly docCount = computed(() => Object.keys(this.docs()).length);

  constructor() {
    const c = this.f.contact.controls;
    c.province.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe(() => this.onProvinceChange());
    c.district.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe(() => this.onDistrictChange());
    c.subdistrict.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe(() => this.onSubdistrictChange());
    this.f.selection.controls.grade_level.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.onGradeLevelChange());
  }

  private parentGroup() {
    return this.fb.group({
      full_name: [''],
      occupation: [''],
      company_name: [''],
      phone_no: ['', PHONE],
      income: [null as number | null, Validators.min(0)],
    });
  }

  private onProvinceChange(): void {
    this.f.contact.patchValue({ district: '', subdistrict: '', zipcode: '' });
  }

  private onDistrictChange(): void {
    this.f.contact.patchValue({ subdistrict: '', zipcode: '' });
  }

  private onSubdistrictChange(): void {
    const c = this.f.contact.getRawValue();
    const sub = DISTRICTS[c.province]?.[c.district]?.find((s) => s.name === c.subdistrict);
    if (sub) this.f.contact.controls.zipcode.setValue(sub.zipcode);
  }

  private onGradeLevelChange(): void {
    const level = this.f.selection.controls.grade_level.value;
    this.f.selection.controls.entry_grade.setValue(level ? ENTRY_GRADES[level][0] : '');
    const edu = this.f.education;
    if (level === 'KINDERGARTEN') {
      edu.controls.school_name.clearValidators();
      edu.controls.province.clearValidators();
      edu.controls.previous_grade.clearValidators();
    } else {
      edu.controls.school_name.setValidators(Validators.required);
      edu.controls.province.setValidators(Validators.required);
      edu.controls.previous_grade.setValidators(Validators.required);
    }
    edu.controls.school_name.updateValueAndValidity();
    edu.controls.province.updateValueAndValidity();
    edu.controls.previous_grade.updateValueAndValidity();
  }

  protected copyGuardianFrom(type: 'father' | 'mother'): void {
    const p = this.f[type].getRawValue();
    const c = this.f.contact.getRawValue();
    this.f.guardian.patchValue({
      relationship: type === 'father' ? 'บิดา' : 'มารดา',
      full_name: p.full_name,
      phone_no: p.phone_no,
      address: [c.address, c.subdistrict, c.district, c.province, c.zipcode].filter(Boolean).join(' '),
    });
  }

  protected async onFile(type: DocumentType, file: File): Promise<void> {
    try {
      const isImage = file.type.startsWith('image/');
      if (type === 'PHOTO' && !isImage) {
        toast.error('รูปถ่ายต้องเป็นไฟล์ภาพ');
        return;
      }
      const data_url = isImage
        ? await resizeImage(file, type === 'PHOTO' ? 360 : 1000, type === 'PHOTO' ? 0.85 : 0.7)
        : file.size < 150_000
          ? await readFileAsDataUrl(file)
          : null;
      this.docs.update((d) => ({
        ...d,
        [type]: { file_name: file.name, file_size: file.size, mime_type: file.type, data_url },
      }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  protected onRejected(message: string): void {
    toast.error(message);
  }

  protected removeDoc(type: DocumentType): void {
    this.docs.update((d) => {
      const next = { ...d };
      delete next[type];
      return next;
    });
  }

  private stepControl(index: number): AbstractControl[] {
    switch (index) {
      case 0:
        return [this.f.personal, this.f.contact];
      case 1:
        return [this.f.father, this.f.mother, this.f.guardian];
      case 2:
        return [this.f.education];
      case 3:
        return [this.f.selection];
      default:
        return [];
    }
  }

  protected next(): void {
    const controls = this.stepControl(this.step());
    controls.forEach((c) => c.markAllAsTouched());
    if (controls.some((c) => c.invalid)) {
      toast.error('กรุณากรอกข้อมูลให้ครบถ้วนและถูกต้อง');
      return;
    }
    if (this.step() === 0) {
      const citizenId = this.f.personal.controls.citizen_id.value;
      const existing = this.store
        .applicants()
        .find((a) => a.citizen_id === citizenId && a.academic_year === this.store.settings().academic_year);
      if (existing) {
        toast.error(`เลขประจำตัวประชาชนนี้สมัครแล้ว (เลขที่สมัคร ${existing.application_no})`, {
          description: 'ไม่สามารถสมัครซ้ำได้ กรุณาตรวจสอบสถานะจากเมนูตรวจสอบสถานะ',
        });
        return;
      }
    }
    if (this.step() === 4 && this.missingDocs().length) {
      toast.error('กรุณาอัปโหลดเอกสารบังคับให้ครบ');
      return;
    }
    this.snapshot.set(this.form.getRawValue());
    this.step.update((s) => Math.min(s + 1, this.steps.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected back(): void {
    this.step.update((s) => Math.max(s - 1, 0));
  }

  protected goTo(index: number): void {
    if (index < this.step()) this.step.set(index);
  }

  protected async submit(): Promise<void> {
    this.f.consent.markAsTouched();
    if (this.form.invalid) {
      toast.error('กรุณาตรวจสอบข้อมูลและยอมรับเงื่อนไขการสมัคร');
      return;
    }
    if (!this.store.isOpen()) {
      toast.error('ขณะนี้อยู่นอกช่วงเวลารับสมัคร');
      return;
    }
    const v = this.form.getRawValue();
    const docs = this.docs();
    this.submitting.set(true);
    try {
      const no = await this.store.mutate(['applicants', 'parents', 'educations', 'documents', 'payments', 'settings'], (db) =>
        ops.createApplication(
          db,
          {
            applicant: {
              ...v.personal,
              gender: v.personal.gender as Gender,
              ...v.contact,
              photo_data_url: docs.PHOTO?.data_url ?? null,
              grade_level: v.selection.grade_level as GradeLevel,
              entry_grade: v.selection.entry_grade,
              program: v.selection.program,
              round: v.selection.round,
            },
            parents: [
              { parent_type: 'FATHER', relationship: 'บิดา', address: '', email: '', ...v.father },
              { parent_type: 'MOTHER', relationship: 'มารดา', address: '', email: '', ...v.mother },
              { parent_type: 'GUARDIAN', occupation: '', company_name: '', income: null, ...v.guardian },
            ],
            education: v.education,
            documents: (Object.entries(docs) as [DocumentType, PendingDoc][]).map(([document_type, d]) => ({
              document_type,
              ...d,
            })),
          },
          this.store.now(),
        ),
      );
      toast.success(`สมัครสำเร็จ เลขที่สมัคร ${no}`, { description: 'กรุณาชำระค่าสมัครเพื่อดำเนินการต่อ' });
      await this.router.navigate(['/applicant', no], { queryParams: { new: 1 } });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
